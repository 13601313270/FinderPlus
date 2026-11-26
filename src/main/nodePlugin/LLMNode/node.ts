import { StringValue } from '../../engine/data/StringValue'
import { JsonValue } from '../../engine/data/JsonValue'
import { MultiModalValue, wrapAsMultiModal } from '../../engine/data/MultiModalValue'
import { ImgFileValue } from '../../engine/data/ImgFileValue'
import { InputPort } from '../../engine/port/InputPort'
import { MethodPort } from '../../engine/port/MethodPort'
import { OutputPort } from '../../engine/port/OutputPort'
import type { InputPortChangeSource } from '../../engine/node/Node'
import { Node } from '../../engine/node/Node'
import { readProviderKey } from '../../../shared/aiProviders'
// 本地 LLM 引擎动态 import——不在模块顶层加载，避免 vite 解析 node-llama-cpp 原生 binding 时阻塞

/**
 * 大语言模型节点：
 * - system prompt 从上游 InputPort 传入
 * - prompt 支持两种来源：上游 InputPort（接了边就用它）或节点内部文本框（没接边时用）
 * - 输出一条 LLM 回复字符串
 *
 * 架构（v2）：
 * - Provider 选择、Model 名称、JSON 输出模式 → 节点级配置（存 getSaveDataByState/readState）
 * - API Key → 全局配置（localStorage canvasdesk.llm.config），所有节点共享各 provider 的 key
 *
 * Stale-call 取消策略：用递增的 requestId 标记每次请求，
 * 并发的后发请求回来时 ID 不匹配就丢弃，避免旧响应覆盖新响应。
 */

type LLMStatus = 'idle' | 'loading' | 'done' | 'error'

/** 一条对话消息（连续对话历史的基本单元） */
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string | Array<{ type: string; [k: string]: unknown }>
  tool_call_id?: string
  name?: string
  tool_calls?: Array<{
    id: string
    type: 'function'
    function: { name: string; arguments: string }
  }>
}

export type LLMProviderId =
  | 'deepseek' | 'openai' | 'kimi' | 'aliyun' | 'glm'
  | 'minimax' | 'groq' | 'mistral' | 'siliconflow' | 'tokenplan'
  | 'local'  // ← 本地 LLM（node-llama-cpp 原生推理）

// 兼容旧数据：节点保存的 provider 可能是 qwen（旧）或 aliyun（新）
function normalizeLlmProviderId(p: string): LLMProviderId {
  const all = ['deepseek', 'openai', 'kimi', 'aliyun', 'glm', 'minimax', 'groq', 'mistral', 'siliconflow', 'tokenplan', 'local']
  const normalized = p === 'qwen' ? 'aliyun' : p
  return (all.includes(normalized) ? normalized : 'deepseek') as LLMProviderId
}

/** 旧 storage key 定义已删除，Key 统一走 shared/aiProviders.ts */

/** LLM 原始请求的返回结构，供 HarnessNode 等外部消费者使用 */
export interface RawChatResponse {
  /** assistant 的文本回复，可能为 null（只有 tool_calls 没有文本时） */
  content: string | null
  /** function calling 的工具调用列表，无工具调用时为 undefined */
  tool_calls?: Array<{
    id: string
    type: 'function'
    function: { name: string; arguments: string }
  }>
  /** content_blocks 模式下的原始 content 数组（供 chatHistory 多轮回传用）；standard 模式下 undefined */
  rawContentBlocks?: Array<{ type: string; [k: string]: unknown }>
}

// ─── Provider 能力抽象层 ───

/** 服务端原生联网工具的声明格式（塞进 Chat Completions API 的 tools 数组） */
export interface NativeWebToolDecl {
  /** Chat Completions API 下的 type 字段，如 "deepseek_web_search" / "deepseek_read_url" */
  type: string
}

/** Provider 能力描述——查表驱动，无硬编码 provider 特判 */
interface ProviderCapabilities {
  /** 是否支持服务端原生联网工具（search / read_url 等） */
  supportsNativeWebTools: boolean
  /** 开启联网时要塞进 Chat Completions API tools 数组的声明列表 */
  nativeWebTools?: NativeWebToolDecl[]
  /** 是否支持 response_format: { type: 'json_object' } 强制 JSON 输出 */
  supportsJsonMode: boolean
  /** response.message.content 是纯 string 还是 content[] 块数组 */
  responseFormat: 'standard' | 'content_blocks'
}

/**
 * 所有 Provider 的能力声明。
 * 当前只有 deepseek-flash 完整支持服务端原生联网；其他 Provider 先填默认值，
 * 等确认各自的原生联网接口后再补对应字段（只改这张表，不动其他代码）。
 */
const PROVIDER_CAPABILITIES: Record<LLMProviderId, ProviderCapabilities> = {
  deepseek: {
    supportsNativeWebTools: true,
    nativeWebTools: [
      { type: 'deepseek_web_search' },
      { type: 'deepseek_read_url' }
    ],
    supportsJsonMode: true,
    responseFormat: 'content_blocks'
  },
  openai:        { supportsNativeWebTools: false, supportsJsonMode: true,  responseFormat: 'standard' },
  kimi:          { supportsNativeWebTools: false, supportsJsonMode: true,  responseFormat: 'standard' },
  aliyun:        { supportsNativeWebTools: false, supportsJsonMode: true,  responseFormat: 'standard' },
  glm:           { supportsNativeWebTools: false, supportsJsonMode: true,  responseFormat: 'standard' },
  minimax:       { supportsNativeWebTools: false, supportsJsonMode: true,  responseFormat: 'standard' },
  groq:          { supportsNativeWebTools: false, supportsJsonMode: true,  responseFormat: 'standard' },
  mistral:       { supportsNativeWebTools: false, supportsJsonMode: true,  responseFormat: 'standard' },
  siliconflow:   { supportsNativeWebTools: false, supportsJsonMode: true,  responseFormat: 'standard' },
  tokenplan:     { supportsNativeWebTools: false, supportsJsonMode: true,  responseFormat: 'standard' },
  local:         { supportsNativeWebTools: false, supportsJsonMode: false, responseFormat: 'standard' }
}

/** Provider 预设（与渲染层 useLLMSettings 的 LLM_PROVIDERS 保持一致） */
const PROVIDER_PRESETS: Record<LLMProviderId, { url: string; defaultModel: string }> = {
  deepseek:    { url: 'https://api.deepseek.com/chat/completions',                          defaultModel: 'deepseek-flash' },
  openai:      { url: 'https://api.openai.com/v1/chat/completions',                           defaultModel: 'gpt-4o-mini' },
  kimi:        { url: 'https://api.moonshot.cn/v1/chat/completions',                           defaultModel: 'moonshot-v1-8k' },
  aliyun:      { url: 'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions',   defaultModel: 'qwen-plus' },
  glm:         { url: 'https://open.bigmodel.cn/api/paas/v4/chat/completions',                defaultModel: 'glm-4' },
  minimax:     { url: 'https://api.minimax.chat/v1/text/chatcompletion_v2',                   defaultModel: 'abab6.5s-chat' },
  groq:        { url: 'https://api.groq.com/openai/v1/chat/completions',                       defaultModel: 'llama-3.3-70b-versatile' },
  mistral:     { url: 'https://api.mistral.ai/v1/chat/completions',                            defaultModel: 'mistral-small-latest' },
  siliconflow: { url: 'https://api.siliconflow.cn/v1/chat/completions',                        defaultModel: 'Qwen/Qwen2.5-7B-Instruct' },
  // 千问 Token Plan（sk-sp- 前缀 Key，独立计费，端点完全不同于 DashScope）
  tokenplan:   { url: 'https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1/chat/completions', defaultModel: 'qwen3.7-plus' },
  // 本地 LLM（node-llama-cpp 原生推理引擎）
  // 不走 HTTP fetch，通过 IPC 调用主进程 LlmRunner
  local:       { url: 'canvasdesk-local://llm', defaultModel: '' }
}

/** 节点可用的 provider 列表（遍历这个就行） */
export const ALL_PROVIDERS: readonly LLMProviderId[] = Object.keys(PROVIDER_PRESETS) as LLMProviderId[]

// Key 读取直接委托给 shared/aiProviders.ts 的 readProviderKey（已做 qwen→aliyun 归一化）

/** 从节点级 provider + model 算出最终的 URL 和 model 名 */
function resolveEndpoint(
  provider: LLMProviderId,
  model: string
): { url: string; model: string } {
  const preset = PROVIDER_PRESETS[provider]
  return {
    url: preset.url,
    model: (model && model.trim()) || preset.defaultModel
  }
}

/** 输出端口的多语言标签（JSON / String 共用） */
const OUTPUT_PORT_LABEL = {
  zh: '回复',
  en: 'Reply',
  ja: '返信',
  ko: '응답',
  es: 'Respuesta',
  ar: 'رد',
  fr: 'Réponse',
  pt: 'Resposta',
  ru: 'Ответ',
  hi: 'उत्तर',
  id: 'Balasan',
  de: 'Antwort',
  vi: 'Trả lời',
  tr: 'Yanıt',
  it: 'Risposta'
} as const

/** 把 MultiModalValue 转成 OpenAI 兼容的 user message content：纯文本 → string，含图片 → content[] 数组 */
async function buildUserContent(
  mm: MultiModalValue
): Promise<string | Array<{ type: string; [k: string]: unknown }>> {
  if (mm.isNull || mm.parts.length === 0) return ''

  if (mm.parts.every(p => p.type === 'text')) {
    return mm.textContent
  }

  const content: Array<{ type: string; [k: string]: unknown }> = []
  for (const part of mm.parts) {
    if (part.type === 'text') {
      content.push({ type: 'text', text: part.text })
    } else if (part.type === 'image') {
      const dataUrl = await fileToDataURL(part.file)
      content.push({ type: 'image_url', image_url: { url: dataUrl } })
    }
  }
  return content
}

/** File → data URL（图片转 base64 供多模态 API 使用） */
function fileToDataURL(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

/** prompt 是否为空：既没有非空文本、也没有图片 */
function isPromptEmpty(mm: MultiModalValue): boolean {
  return mm.parts.length === 0 || (mm.textContent.trim().length === 0 && mm.imageFiles.length === 0)
}

export class LLMNode extends Node {
  static readonly TYPE = 'llm'
  readonly type = LLMNode.TYPE

  // —— 节点级配置 ——
  private provider: LLMProviderId = 'deepseek'
  private model = ''       // 空串表示用 PROVIDER_PRESETS[provider].defaultModel
  private jsonMode = false // 仅 deepseek 有效

  /** 是否启用服务端原生联网（仅对 supportsNativeWebTools 的 provider 生效，如 deepseek-flash） */
  private enableWebSearch = false

  /** 输入端口：系统提示词 */
  readonly systemInput = new InputPort('system', {
    accepts: [StringValue],
    label: {
      zh: '系统设定system',
      en: 'System',
      ja: 'システム設定',
      ko: '시스템 설정',
      es: 'Sistema',
      ar: 'النظام',
      fr: 'Système',
      pt: 'Sistema',
      ru: 'Система',
      hi: 'सिस्टम',
      id: 'Sistem',
      de: 'System',
      vi: 'Hệ thống',
      tr: 'Sistem',
      it: 'Sistema'
    }
  })

  /** 输入端口：用户提示词（接了边就用端口值，没接边就用内部文本框） */
  readonly promptInput = new InputPort('prompt', {
    accepts: [StringValue, ImgFileValue, MultiModalValue],
    label: {
      zh: '用户设定prompt',
      en: 'User prompt',
      ja: 'ユーザープロンプト',
      ko: '사용자 프롬프트',
      es: 'Prompt de usuario',
      ar: 'موجه المستخدم',
      fr: 'Prompt utilisateur',
      pt: 'Prompt de usuário',
      ru: 'Пользовательский промпт',
      hi: 'उपयोगकर्ता prompt',
      id: 'Prompt pengguna',
      de: 'Benutzer-prompt',
      vi: 'Prompt người dùng',
      tr: 'Kullanıcı prompt’u',
      it: 'Prompt utente'
    }
  })

  /** 输出端口：模型回复（类型随 jsonMode 切换：StringValue ↔ JsonValue） */
  private textOutput!: OutputPort

  /** 方法端口：上游 commit 任意值即清空对话历史 */
  readonly clearHistoryPort = new MethodPort('clearHistory', {
    label: {
      zh: '清空对话',
      en: 'Clear History',
      ja: '履歴をクリア',
      ko: '기록 지우기',
      es: 'Limpiar historial',
      ar: 'مسح السجل',
      fr: 'Effacer l’historique',
      pt: 'Limpar histórico',
      ru: 'Очистить историю',
      hi: 'इतिहास साफ़ करें',
      id: 'Hapus riwayat',
      de: 'Verlauf löschen',
      vi: 'Xóa lịch sử',
      tr: 'Geçmişi temizle',
      it: 'Cancella cronologia'
    }
  })

  /** 方法端口：上游 commit 任意值即触发一次发送 */
  readonly sendPort = new MethodPort('send', {
    label: {
      zh: '发送',
      en: 'Send',
      ja: '送信',
      ko: '전송',
      es: 'Enviar',
      ar: 'إرسال',
      fr: 'Envoyer',
      pt: 'Enviar',
      ru: 'Отправить',
      hi: 'भेजें',
      id: 'Kirim',
      de: 'Senden',
      vi: 'Gửi',
      tr: 'Gönder',
      it: 'Invia'
    }
  })

  /** 内部 system 文本（仅 systemInput 未接边或无值时使用） */
  private localSystem = ''

  /** 内部 prompt 文本（仅 promptInput 未接边时使用） */
  private localPrompt = ''

  private response = ''
  private status: LLMStatus = 'idle'
  private errorMessage = ''

  /** 请求序列号，用于防止 stale 响应覆盖新响应 */
  private requestId = 0

  /** 当前请求的 AbortController；cancel() / beforeDestroy 时 abort 掉 in-flight fetch */
  private abortController: AbortController | null = null

  /** 防抖定时器：两个输入端口快速连续到达时合并成一次 fetch */
  private debounceTimer: ReturnType<typeof setTimeout> | null = null

  /** 是否自动调用：收到上游输入时自动触发 fetch；默认 false，需用户手动点发送按钮 */
  private autoCall = false

  /** autoCall 开启时，system 端口变化是否也触发自动 fetch；默认 false，仅 prompt 触发 */
  private autoCallOnSystem = false

  /** 是否开启连续对话模式：每次 prompt 追加到 history，下次请求带上完整历史 */
  private chatMode = false

  /** 连续对话历史（chatMode 开启时才生效） */
  private chatHistory: ChatMessage[] = []

  constructor(id: string) {
    super(id)
    this.textOutput = this.buildOutputPort(this.jsonMode)
    this.addInput(this.systemInput)
    this.addInput(this.promptInput)
    this.addOutput(this.textOutput)
    this.addMethod(this.clearHistoryPort)
    this.clearHistoryPort.onTrigger(() => { this.clearHistory() })
    this.addMethod(this.sendPort)
    this.sendPort.onTrigger(() => { this.manualTrigger() })
    this.setBox(320, 300)
  }

  /** 按 jsonMode 构建对应 Value 类型的输出端口 */
  private buildOutputPort(json: boolean): OutputPort {
    return new OutputPort('text', json ? JsonValue : StringValue, OUTPUT_PORT_LABEL)
  }

  // —— 节点级配置的 getter / setter ——

  get displayProvider(): LLMProviderId { return this.provider }
  setProvider(v: LLMProviderId): void {
    if (this.provider === v) return
    this.provider = v
    this.notifyChanged()
  }

  get displayModel(): string { return this.model }
  setModel(v: string): void {
    if (this.model === v) return
    this.model = v
    this.notifyChanged()
  }

  get displayJsonMode(): boolean { return this.jsonMode }
  setJsonMode(v: boolean): void {
    if (this.jsonMode === v) return
    this.jsonMode = v
    this.removeOutput(this.textOutput) // 自动断开旧边
    this.textOutput = this.buildOutputPort(v)
    this.addOutput(this.textOutput)
    this.response = ''
    this.notifyChanged()
  }

  /** 当前 provider 是否支持服务端原生联网 —— UI 据此决定要不要显示联网开关 */
  get providerSupportsNativeWeb(): boolean {
    return PROVIDER_CAPABILITIES[this.provider]?.supportsNativeWebTools ?? false
  }

  /** 当前 provider 是否支持 JSON 强制输出（response_format: { type: 'json_object' }）—— UI 据此决定要不要显示 JSON 开关 */
  get providerSupportsJsonMode(): boolean {
    return PROVIDER_CAPABILITIES[this.provider]?.supportsJsonMode ?? false
  }

  /** 是否启用服务端原生联网 —— UI 读/写；仅 providerSupportsNativeWeb=true 时生效 */
  get displayEnableWebSearch(): boolean { return this.enableWebSearch }
  setEnableWebSearch(v: boolean): void {
    if (this.enableWebSearch === v) return
    this.enableWebSearch = v
    this.response = '' // 模式切换后清掉旧的联网回复，避免残留
    this.notifyChanged()
  }

  /** 当前 provider 是否已配全局 Key —— UI 读它决定是否显示警告；local 不需要 Key，直接 true */
  get hasProviderKey(): boolean {
    if (this.provider === 'local') return true
    return readProviderKey(this.provider).length > 0
  }

  /** 当前是否自动调用 —— UI 读它决定是显示发送按钮还是静默自动 */
  get displayAutoCall(): boolean {
    return this.autoCall
  }

  /** 设置自动调用开关；UI 切换时调用 */
  setAutoCall(value: boolean): void {
    if (this.autoCall === value) return
    this.autoCall = value
    this.notifyChanged()
  }

  /** 当前 autoCall 开启时，system 端口变化是否也触发自动 fetch */
  get displayAutoCallOnSystem(): boolean {
    return this.autoCallOnSystem
  }

  /** 设置 autoCallOnSystem 开关；UI 切换时调用 */
  setAutoCallOnSystem(value: boolean): void {
    if (this.autoCallOnSystem === value) return
    this.autoCallOnSystem = value
    this.notifyChanged()
  }

  // —— 连续对话模式 ——

  /** 是否开启连续对话模式 —— UI 读它决定是否显示历史区 */
  get displayChatMode(): boolean {
    return this.chatMode
  }

  /** 设置连续对话开关；关闭时自动清空历史 */
  setChatMode(value: boolean): void {
    if (this.chatMode === value) return
    this.chatMode = value
    if (!value) {
      this.chatHistory = []
    }
    this.notifyChanged()
  }

  /** 当前对话历史条数 —— UI 可显示 "N 条消息" */
  get historyCount(): number {
    return this.chatHistory.length
  }

  /** 对话历史快照（UI 渲染预览用，返回副本） */
  get displayHistory(): readonly ChatMessage[] {
    return this.chatHistory.slice()
  }

  /** 清空对话历史 */
  clearHistory(): void {
    if (this.chatHistory.length === 0) return
    this.chatHistory = []
    this.notifyChanged()
  }

  /** systemInput 是否接了边 —— UI 据此决定是否提示上游会覆盖内部内容 */
  get displaySystemConnected(): boolean {
    return this.systemInput.incomingEdgeCount > 0
  }

  /** 当前内部 system 内容（UI 渲染用） */
  get displayLocalSystem(): string {
    return this.localSystem
  }

  /** 设置内部 system；UI 文本框 change 事件调用 */
  setSystem(text: string): void {
    this.localSystem = text
    this.notifyChanged()
  }

  /** promptInput 是否接了边 —— UI 据此决定显示内部文本框还是隐藏 */
  get displayPromptConnected(): boolean {
    return this.promptInput.incomingEdgeCount > 0
  }

  /** 当前内部 prompt 内容（UI 渲染用） */
  get displayLocalPrompt(): string {
    return this.localPrompt
  }

  /** 设置内部 prompt；UI 文本框 change 事件调用 */
  setPrompt(text: string): void {
    this.localPrompt = text
    this.notifyChanged()
  }

  /** 手动触发推理；UI 的发送按钮点击时调用 */
  manualTrigger(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer)
      this.debounceTimer = null
    }
    this.doFetch()
  }

  /**
   * 取消当前进行中的推理：
   * - abort 掉 in-flight fetch（HTTP provider）
   * - 通知主进程 abort 本地 LLM 的 session.prompt()（local provider）
   * - 递增 requestId 防 stale 响应
   * - 切回 idle，清空 response + errorMessage
   */
  cancel(): void {
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer)
      this.debounceTimer = null
    }
    this.abortController?.abort()
    this.abortController = null
    // 本地 LLM：额外通知主进程 abort 正在跑的 session.prompt()
    // fire-and-forget——取消本身不需要等返回
    if (this.provider === 'local' && this.model && typeof window !== 'undefined') {
      void (window as any).localLlmApi?.cancelChat(this.model)
    }
    this.requestId++
    if (this.status === 'loading') {
      this.status = 'idle'
      this.errorMessage = ''
      this.response = ''
      this.failRun() // running → dirty 兜底回到 stable
      this.notifyChanged()
    }
  }

  /** 拖入文件落点命中本节点时被调用；本节点不接收文件，返回 false */
  isPositionAcceptFileDrop(_relativeX: number, _relativeY: number): boolean {
    return false
  }

  onFileDrop(_sourcePath: string): void {
    // 本节点不接收文件，不处理
  }

  /** 当前展示的 LLM 响应（或错误信息） */
  get displayResponse(): string {
    if (this.status === 'error') return this.errorMessage
    return this.response
  }

  /** 当前状态 —— UI 读它决定显示 loading spinner / 普通输出 / 错误样式 */
  get displayStatus(): LLMStatus {
    return this.status
  }

  /**
   * 上游任意一个输入端口有新值到达。
   * 仅当 autoCall 为 true 时才自动触发（300ms 防抖窗口合并快速到达的输入），
   * 否则等用户手动点发送按钮。
   */
  inputPortReceiveValue(ports: InputPort[], _source: InputPortChangeSource): void {
    if (!this.autoCall) return
    // 默认只有 promptInput 变化才自动触发；autoCallOnSystem 开启时 systemInput 也触发
    let shouldTrigger = ports.includes(this.promptInput)
    if (!shouldTrigger && this.autoCallOnSystem) {
      shouldTrigger = ports.includes(this.systemInput)
    }
    if (!shouldTrigger) return
    if (this.debounceTimer) {
      clearTimeout(this.debounceTimer)
    }
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null
      this.doFetch()
    }, 300)
  }

  /**
   * system / prompt 均支持两种来源：上游 InputPort（接了边且有值就用它）或节点内部文本框（没接边或无值时用）。
   */
  private resolveInputs(): { system: string; promptMm: MultiModalValue } {
    let system = this.localSystem
    const [sysFirst] = this.systemInput.value
    if (sysFirst instanceof StringValue && !sysFirst.isNull && sysFirst.value) {
      system = sysFirst.value!
    }

    // 有连线 → 取端口值（可能是 StringValue / ImgFileValue / MultiModalValue），统一包装成 MultiModalValue；
    // 没连线或上游为空 → 回退内部文本框
    const [promptFirst] = this.promptInput.value
    if (promptFirst !== undefined) {
      const wrapped = wrapAsMultiModal(promptFirst)
      if (!isPromptEmpty(wrapped)) {
        return { system, promptMm: wrapped }
      }
    }
    return {
      system,
      promptMm: new MultiModalValue(
        this.localPrompt ? [{ type: 'text', text: this.localPrompt }] : []
      )
    }
  }

  /** 真正执行取值 + 检查 + fetch；由防抖定时器或手动触发 */
  private doFetch(): void {
    const { system, promptMm } = this.resolveInputs()

    // 本地 LLM：只吃纯文本，跳过 API Key 校验，走 IPC 而不是 fetch
    if (this.provider === 'local') {
      const prompt = promptMm.textContent
      if (!prompt.trim()) {
        this.status = 'idle'
        this.response = ''
        this.errorMessage = ''
        this.notifyChanged()
        return
      }
      const myRequestId = ++this.requestId
      void this.localChatAndCommit(system, prompt, myRequestId)
      return
    }

    const key = readProviderKey(this.provider)

    if (!key) {
      this.status = 'error'
      this.errorMessage = `请在全局设置中为 ${PROVIDER_PRESETS[this.provider].url} 配置 API Key`
      this.response = ''
      this.notifyChanged()
      return
    }

    if (isPromptEmpty(promptMm)) {
      this.status = 'idle'
      this.response = ''
      this.errorMessage = ''
      this.notifyChanged()
      return
    }

    const myRequestId = ++this.requestId
    void this.fetchAndCommit(system, promptMm, myRequestId)
  }

  /**
   * 抽出来的原始 fetch：provider + model 配置在本节点，messages + tools 由调用方传入。
   * Provider 原生联网工具（如 deepseek_web_search）由 enableWebSearch 开关控制查表注入，
   * 不硬编码 provider 特判——所有联网能力走 PROVIDER_CAPABILITIES 表驱动。
   */
  private async doRawFetch(
    messages: ChatMessage[],
    tools?: unknown[],
    signal?: AbortSignal
  ): Promise<RawChatResponse> {
    const key = readProviderKey(this.provider)
    if (!key) {
      throw new Error(`LLM 节点未配置 API Key（provider: ${this.provider}）`)
    }
    const { url, model } = resolveEndpoint(this.provider, this.model)
    const caps = PROVIDER_CAPABILITIES[this.provider]

    // —— 合并 tools：调用方传入的 function calling tools + provider 原生联网工具声明 ——
    const toolList: unknown[] = []
    if (tools && tools.length > 0) {
      toolList.push(...tools)
    }
    if (this.enableWebSearch && caps?.supportsNativeWebTools && caps.nativeWebTools) {
      for (const decl of caps.nativeWebTools) {
        toolList.push({ type: decl.type })
      }
    }

    const body: Record<string, unknown> = {
      model,
      messages,
      stream: false
    }
    if (toolList.length > 0) {
      body.tools = toolList
    }
    if (this.jsonMode && caps?.supportsJsonMode) {
      body.response_format = { type: 'json_object' }
    }

    // 最多尝试 3 次，AbortError 不重试，4xx 客户端错误不重试
    const MAX_ATTEMPTS = 3
    let res: Response | null = null
    let lastErr: unknown = null
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${key}`
          },
          body: JSON.stringify(body),
          signal
        })
      } catch (e) {
        if ((e as Error).name === 'AbortError') throw e
        res = null
        lastErr = e
        if (attempt < MAX_ATTEMPTS) {
          console.warn(`[LLM] 请求第 ${attempt} 次网络异常，${MAX_ATTEMPTS - attempt} 次重试剩余`)
          await new Promise(r => setTimeout(r, 500))
          continue
        } else {
          throw e
        }
      }
      if (res.ok) break
      if (res.status < 500) break
      lastErr = new Error(`HTTP ${res.status}`)
      if (attempt < MAX_ATTEMPTS) {
        console.warn(`[LLM] 请求第 ${attempt} 次返回 ${res.status}，${MAX_ATTEMPTS - attempt} 次重试剩余`)
        res = null
        await new Promise(r => setTimeout(r, 500))
      }
    }

    if (!res) {
      throw lastErr instanceof Error ? lastErr : new Error('网络请求异常')
    }
    const data = await res.json()
    if (!res.ok) {
      throw new Error(data?.error?.message ?? `请求失败（${res.status} ${res.statusText}）`)
    }

    const msg = data?.choices?.[0]?.message
    const rawContent = msg?.content

    // —— 响应解析：content 可能是 string（标准模式）或 content[] 数组块（服务端原生联网模式）——
    if (typeof rawContent === 'string') {
      // standard 模式：纯字符串回复
      return {
        content: rawContent.length > 0 ? rawContent : null,
        tool_calls: Array.isArray(msg?.tool_calls) ? msg.tool_calls : undefined
      }
    }

    if (Array.isArray(rawContent)) {
      // content_blocks 模式（如 deepseek-flash 开了原生联网）
      // 从 content 数组里提取所有 type='text' 块的 text 字段，用 "\n" 拼接成最终回复
      const textParts: string[] = []
      for (const block of rawContent) {
        if (block && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string') {
          textParts.push(block.text)
        }
      }
      const text = textParts.join('\n')
      return {
        content: text.length > 0 ? text : null,
        // content_blocks 模式下 tool_calls 一般不出现（服务端原生工具不算 function calling），
        // 但兜底解析一下防止意外
        tool_calls: Array.isArray(msg?.tool_calls) ? msg.tool_calls : undefined,
        // 原样保存 content[] 数组——多轮对话时需要回传（deepseek 要求 content_blocks 原样回传）
        rawContentBlocks: rawContent as Array<{ type: string; [k: string]: unknown }>
      }
    }

    // 兜底：既不是 string 也不是数组 → content 为 null
    return {
      content: null,
      tool_calls: Array.isArray(msg?.tool_calls) ? msg.tool_calls : undefined
    }
  }

  /**
   * 公共 chat 接口：供 HarnessNode 等外部消费者调用。
   * 本方法只负责 fetch + 解析 response，不修改节点内部状态（status/response/chatHistory）、
   * 不 commit 输出端口、不调 beginRun/completeRun。
   *
   * @param messages 完整的对话消息数组，HarnessNode 自行构建并维护历史
   * @param tools    可选的 function calling 工具描述
   */
  async chat(
    messages: ChatMessage[],
    tools?: unknown[]
  ): Promise<RawChatResponse> {
    return this.doRawFetch(messages, tools)
  }

  /** 异步调用 Provider API，完成后写 response + commit 到输出端口 */
  private async fetchAndCommit(
    system: string,
    promptMm: MultiModalValue,
    myRequestId: number
  ): Promise<void> {
    this.beginRun()
    this.status = 'loading'
    this.errorMessage = ''
    this.notifyChanged()

    // 构建 messages：system 始终放最前面；chatMode 开启时带上历史；
    // 最后拼当前 prompt（纯文本 → string，含图片 → content[] 数组）
    const userContent = await buildUserContent(promptMm)
    const messages: ChatMessage[] = [
      { role: 'system', content: system || 'You are a helpful assistant.' }
    ]
    if (this.chatMode) {
      for (const msg of this.chatHistory) {
        messages.push({ role: msg.role, content: msg.content })
      }
    }
    messages.push({ role: 'user', content: userContent })

    const controller = new AbortController()
    this.abortController = controller

    let content: string | null = null
    let errMsg = ''
    let aborted = false
    /** doRawFetch 的完整返回（含 rawContentBlocks，供 chatHistory 多轮回传用） */
    let fetchResp: RawChatResponse | null = null

    try {
      fetchResp = await this.doRawFetch(messages, undefined, controller.signal)
      content = fetchResp.content
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        aborted = true
      } else {
        errMsg = err instanceof Error ? err.message : '网络请求异常'
      }
    } finally {
      if (this.abortController === controller) this.abortController = null
    }

    if (aborted) return

    // —— Stale-call 守卫 ——
    if (this.requestId !== myRequestId) return

    if (content !== null && content.length > 0) {
      this.response = content
      this.status = 'done'

      // 连续对话模式：追加 user + assistant 到历史
      // content_blocks 模式下 assistant.content 存完整的 content[] 数组（deepseek 多轮要求原样回传）
      // standard 模式下存 string（原有行为）
      if (this.chatMode) {
        this.chatHistory.push({ role: 'user', content: userContent })
        const assistantContent: string | Array<{ type: string; [k: string]: unknown }> = fetchResp?.rawContentBlocks
          ? fetchResp.rawContentBlocks
          : (content ?? '')
        this.chatHistory.push({ role: 'assistant', content: assistantContent })
      }

      if (this.jsonMode) {
        try {
          const parsed = JSON.parse(content)
          this.textOutput.commit(new JsonValue(parsed), { force: true })
        } catch {
          // 模型没按 JSON 格式返回，降级为字符串
          this.textOutput.commit(new StringValue(content), { force: true })
        }
      } else {
        this.textOutput.commit(new StringValue(content), { force: true })
      }
      this.completeRun() // 成功产出 → stable
    } else {
      this.response = ''
      this.errorMessage = errMsg || '响应为空'
      this.status = 'error'
      this.failRun() // 失败 → running 兜底回到 dirty
    }
    this.notifyChanged()
  }

  /**
   * 检测"模型未加载"错误，弹 confirm 让用户一键加载并重试。renderer 环境专用。
   * 主进程环境没有 UI，直接原样返回。
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private async tryAutoLoadLocalModel(
    result: { ok: true; content: string } | { ok: false; error: string },
    modelPath: string,
    system: string,
    prompt: string
  ): Promise<{ ok: true; content: string } | { ok: false; error: string }> {
    // 成功 / 不是未加载错误 → 原样返回
    if (result.ok || !result.error.includes('模型未加载')) return result
    // 没 window 就没法弹 UI（main 环境静默）
    if (typeof window === 'undefined') return result

    const showConfirm = (window as any).showConfirm
    const showAlert = (window as any).showAlert
    const api = (window as any).localLlmApi
    if (!showConfirm || !api?.loadModel) return result

    const modelName = modelPath.split(/[\\/]/).pop() ?? modelPath
    const confirmed = await showConfirm(
      '本地模型未加载',
      `模型 "${modelName}" 当前未加载到内存，是否现在启动？`
    )
    if (!confirmed) return result

    // 用户点了"是"——调主进程加载
    const loadResult = await api.loadModel(modelPath)
    if (!loadResult?.ok) {
      if (showAlert) await showAlert('加载失败', loadResult?.error ?? '未知错误')
      return result // 加载失败，还是原来的 error result
    }

    // 加载成功 → 自动重试一次
    try {
      return await api.chat({ modelPath, system, prompt })
    } catch (err) {
      // AbortError rethrow 让上层 cancel 流程接住
      const isAbort = (err instanceof DOMException && err.name === 'AbortError')
        || (err instanceof Error && err.name === 'AbortError')
      if (isAbort) throw err
      const msg = err instanceof Error ? err.message : String(err)
      return { ok: false, error: `本地 LLM 调用异常：${msg}` }
    }
  }

  /**
   * 本地 LLM 推理：动态 import LlmRunner，不走 HTTP fetch。
   * 结构和 fetchAndCommit 一致——beginRun → 推理 → commit → completeRun/failRun → notifyChanged。
   *
   * 多模型：this.model 存本地模型的完整路径（modelPath）。
   *
   * 注意：LLMNode 类在 renderer 和 main 进程各有一份实例，
   * renderer 不能碰 Node API（node-llama-cpp 需要原生 binding），
   * 所以 renderer 环境走 IPC window.localLlmApi.chat() 发给 main，
   * 只有 main 环境才本地动态 import LlmRunner。
   */
  private async localChatAndCommit(
    system: string,
    prompt: string,
    myRequestId: number
  ): Promise<void> {
    this.beginRun()
    this.status = 'loading'
    this.errorMessage = ''
    this.notifyChanged()

    // this.model 在 local provider 下存的是模型完整路径
    const modelPath = this.model
    let result: { ok: true; content: string } | { ok: false; error: string }

    if (!modelPath) {
      result = { ok: false, error: '请在节点里选择要使用的本地模型（model 字段填完整路径）' }
    } else if (typeof window !== 'undefined' && (window as any).localLlmApi?.chat) {
      // renderer 环境：走 preload bridge 的 IPC，让 main 进程执行推理
      // 主进程 abort 时会 rethrow AbortError，IPC invoke 正常 reject
      try {
        result = await (window as any).localLlmApi.chat({ modelPath, system, prompt })
      } catch (err) {
        const isAbort = (err instanceof DOMException && err.name === 'AbortError')
          || (err instanceof Error && err.name === 'AbortError')
        if (isAbort) {
          // 用户主动取消——cancel() 已经把 status 切回 idle 了，这里什么都不做直接返回
          return
        }
        // 其他异常包装成 error result 统一走下面的错误分支
        const msg = err instanceof Error ? err.message : String(err)
        result = { ok: false, error: `本地 LLM 调用异常：${msg}` }
      }
    } else {
      // main 环境：动态 import LlmRunner 原生引擎
      // @vite-ignore：阻止 vite/esbuild 尝试静态解析 node-llama-cpp 依赖链
      // （renderer 环境的代码也会被 vite 扫描，需要彻底跳过对 LlmRunner 的解析）
      try {
        const mod = await import(/* @vite-ignore */ '../../localModels/LlmRunner')
        result = await mod.chat(modelPath, system || 'You are a helpful assistant.', prompt)
      } catch (err) {
        const isAbort = (err instanceof DOMException && err.name === 'AbortError')
          || (err instanceof Error && err.name === 'AbortError')
        if (isAbort) return // 同上——主环境也静默
        const msg = err instanceof Error ? err.message : String(err)
        result = { ok: false, error: `本地 LLM 调用异常：${msg}` }
      }
    }

    // —— 模型未加载 → 弹 confirm → 自动加载 + 重试（renderer 环境专用）——
    if (modelPath) {
      result = await this.tryAutoLoadLocalModel(result, modelPath, system, prompt)
    }

    // —— Stale-call 守卫 ——
    if (this.requestId !== myRequestId) return

    if (result.ok && result.content.length > 0) {
      this.response = result.content
      this.status = 'done'

      // 连续对话模式：追加 user + assistant 到历史
      if (this.chatMode) {
        this.chatHistory.push({ role: 'user', content: prompt })
        this.chatHistory.push({ role: 'assistant', content: result.content })
      }

      if (this.jsonMode) {
        try {
          const parsed = JSON.parse(result.content)
          this.textOutput.commit(new JsonValue(parsed), { force: true })
        } catch {
          this.textOutput.commit(new StringValue(result.content), { force: true })
        }
      } else {
        this.textOutput.commit(new StringValue(result.content), { force: true })
      }
      this.completeRun()
    } else {
      this.response = ''
      this.errorMessage = !result.ok ? result.error : '响应为空'
      this.status = 'error'
      this.failRun()
    }
    this.notifyChanged()
  }

  getSaveDataByState(): Record<string, unknown> {
    return {
      ...super.getSaveDataByState(),
      provider: this.provider,
      model: this.model,
      jsonMode: this.jsonMode,
      enableWebSearch: this.enableWebSearch,
      autoCall: this.autoCall,
      autoCallOnSystem: this.autoCallOnSystem,
      localSystem: this.localSystem,
      localPrompt: this.localPrompt,
      chatMode: this.chatMode,
      chatHistory: this.chatHistory.slice()
    }
  }

  initStateBySaveData(state: Record<string, unknown>): void {
    super.initStateBySaveData(state)

    if (typeof state.provider === 'string') {
      const normalized = normalizeLlmProviderId(state.provider)
      // normalized 一定会在 PROVIDER_PRESETS 里（normalizeLlmProviderId 会兜底）
      this.provider = normalized
    }
    if (typeof state.model === 'string') {
      this.model = state.model
    }
    if (typeof state.jsonMode === 'boolean' && state.jsonMode !== this.jsonMode) {
      this.jsonMode = state.jsonMode
      this.removeOutput(this.textOutput)
      this.textOutput = this.buildOutputPort(state.jsonMode)
      this.addOutput(this.textOutput)
    }
    if (typeof state.autoCall === 'boolean') {
      this.autoCall = state.autoCall
    }
    if (typeof state.autoCallOnSystem === 'boolean') {
      this.autoCallOnSystem = state.autoCallOnSystem
    }
    if (typeof state.localSystem === 'string') {
      this.localSystem = state.localSystem
    }
    if (typeof state.localPrompt === 'string') {
      this.localPrompt = state.localPrompt
    }
    if (typeof state.chatMode === 'boolean') {
      this.chatMode = state.chatMode
    }
    if (typeof state.enableWebSearch === 'boolean') {
      this.enableWebSearch = state.enableWebSearch
    }
    if (Array.isArray(state.chatHistory)) {
      const cleaned: ChatMessage[] = []
      for (const item of state.chatHistory) {
        if (
          item && typeof item === 'object' &&
          (item.role === 'user' || item.role === 'assistant')
        ) {
          // content 可能是 string（standard 模式）或 content_blocks 数组（服务端原生联网模式）
          const content = item.content
          if (
            (typeof content === 'string' && content.length > 0) ||
            (Array.isArray(content) && content.length > 0)
          ) {
            cleaned.push({ role: item.role, content })
          }
        }
      }
      this.chatHistory = cleaned
    }
  }

  /** 节点销毁时清理防抖定时器 + abort 进行中的请求 */
  async beforeDestroy(): Promise<void> {
    this.cancel()
  }
}
