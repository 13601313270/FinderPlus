import { AudioFileValue } from '../../engine/data/AudioFileValue'
import { NumberValue } from '../../engine/data/NumberValue'
import { StringValue } from '../../engine/data/StringValue'
import { InputPort } from '../../engine/port/InputPort'
import { MethodPort } from '../../engine/port/MethodPort'
import { OutputPort } from '../../engine/port/OutputPort'
import { Node, type InputPortChangeSource } from '../../engine/node/Node'
import { bytesToBase64 } from '../../engine/data/base64'
import { readProviderKey as _readUnifiedKey } from '../../../shared/aiProviders'
import {
  resolveTtsEndpoint,
  getTtsModelIdsByProvider,
  getDefaultTtsModel,
  resolveCustomizationUrl,
  TTS_LANGUAGE_TYPES,
  TTS_SAMPLE_RATES,
  DEFAULT_SAMPLE_RATE,
  isMaasModel,
  isTokenPlanModel,
  supportsReferenceAudio,
  supportsCustomVoice,
  isCustomVoiceId,
  TTS_MODELS,
  type TtsProviderId,
  type TtsModelId,
  type TtsLanguageType,
  type TtsSampleRate,
  type CustomVoice,
} from './providers'

type TtsStatus = 'idle' | 'loading' | 'done' | 'error'

export class TTSNode extends Node {
  static readonly TYPE = 'tts-gen'
  readonly type = TTSNode.TYPE

  // —— 端口 ——

  /** 输入端口：待合成文本。未接线时用本地 textarea 值。 */
  readonly textInput = new InputPort('text', {
    accepts: [StringValue],
    label: {
      zh: '文本',
      en: 'Text',
      ja: 'テキスト',
      ko: '텍스트',
      es: 'Texto',
      ar: 'نص',
      fr: 'Texte',
      pt: 'Texto',
      ru: 'Текст',
      hi: 'पाठ',
      id: 'Teks',
      de: 'Text',
      vi: 'Văn bản',
      tr: 'Metin',
      it: 'Testo'
    }
  })

  /** 输入端口：参考音频（音色克隆，仅 qwen-audio-3.1-tts-next 有效） */
  readonly referenceAudioInput = new InputPort('reference_audio', {
    accepts: [AudioFileValue],
    label: {
      zh: '参考音频',
      en: 'Reference Audio',
      ja: '参照音声',
      ko: '참조 오디오',
      es: 'Audio de referencia',
      ar: 'الصوت المرجعي',
      fr: 'Audio de référence',
      pt: 'Áudio de referência',
      ru: 'Опорный аудио',
      hi: 'संदर्भ ऑडियो',
      id: 'Audio Referensi',
      de: 'Referenz-Audio',
      vi: 'Âm thanh tham chiếu',
      tr: 'Referans Ses',
      it: 'Audio di riferimento'
    }
  })

  /** 输出端口：合成后的音频文件 */
  readonly audioOutput = new OutputPort('audio', AudioFileValue, {
    zh: '音频',
    en: 'Audio',
    ja: '音声',
    ko: '오디오',
    es: 'Audio',
    ar: 'صوت',
    fr: 'Audio',
    pt: 'Áudio',
    ru: 'Аудио',
    hi: 'ऑडियो',
    id: 'Audio',
    de: 'Audio',
    vi: 'Âm thanh',
    tr: 'Ses',
    it: 'Audio'
  })

  /** 输出端口：音频时长（秒） */
  readonly durationOutput = new OutputPort('duration', NumberValue, {
    zh: '时长（秒）',
    en: 'Duration (s)',
    ja: '長さ（秒）',
    ko: '길이 (초)',
    es: 'Duración (s)',
    ar: 'المدة (ث)',
    fr: 'Durée (s)',
    pt: 'Duração (s)',
    ru: 'Длительность (с)',
    hi: 'अवधि (स)',
    id: 'Durasi (dtk)',
    de: 'Dauer (s)',
    vi: 'Thời lượng (s)',
    tr: 'Süre (s)',
    it: 'Durata (s)'
  })

  /** 输出端口：失败原因（API 出错时 commit 错误字符串；成功时 clear） */
  readonly errorOutput = new OutputPort('error', StringValue, {
    zh: '错误信息',
    en: 'Error',
    ja: 'エラー',
    ko: '오류',
    es: 'Error',
    ar: 'خطأ',
    fr: 'Erreur',
    pt: 'Erro',
    ru: 'Ошибка',
    hi: 'त्रुटि',
    id: 'Kesalahan',
    de: 'Fehler',
    vi: 'Lỗi',
    tr: 'Hata',
    it: 'Errore'
  })

  /** 方法端口：外部触发一次合成 */
  readonly generateMethod = new MethodPort('generate', {
    label: {
      zh: '触发生成',
      en: 'Trigger Generate',
      ja: '生成実行',
      ko: '생성 트리거',
      es: 'Activar generación',
      ar: 'تشغيل التوليد',
      fr: 'Déclencher la génération',
      pt: 'Acionar geração',
      ru: 'Запустить генерацию',
      hi: 'जनरेट ट्रिगर',
      id: 'Picu Generasi',
      de: 'Generierung auslösen',
      vi: 'Kích hoạt tạo',
      tr: 'Üretimi tetikle',
      it: 'Attiva generazione'
    }
  })

  // —— 节点级配置 ——

  private provider: TtsProviderId = 'aliyun'
  private model: TtsModelId = getDefaultTtsModel('aliyun')
  private voice = 'Cherry'
  private languageType: TtsLanguageType = 'Chinese'
  private instructions = '' // 仅 qwen3-tts-instruct-flash 有效
  private workspaceId = '' // 仅 MAAS 端点有效：业务空间 ID
  private sampleRate: TtsSampleRate = DEFAULT_SAMPLE_RATE // MAAS 端点的输出采样率

  /** 本地缓存文本（textInput 未接线时用这个） */
  private localText = ''
  /** 用户对外部传入文本的手动覆盖。null 表示没改过，用原始值；非 null 时 displayText 优先返回这里 */
  private editedText: string | null = null
  /** 本地参考音频 base64（referenceAudioInput 未接线时用这个） */
  private localReferenceAudioBase64 = ''
  /** 是否自动触发：textInput 收到字符串值时立即调用合成 */
  private autoGenerate = false

  // —— 运行态 ——

  private status: TtsStatus = 'idle'
  private errorMessage = ''
  private resultFile: File | null = null
  private resultHash = ''

  /** stale-call 保护：每次请求递增，响应回来时比一下 */
  private requestId = 0
  private abortController: AbortController | null = null

  // —— 复刻音色（customization API）——

  /** 从 customization API 拉回来的复刻音色列表（缓存，只保留 OK 状态的） */
  private customVoices: CustomVoice[] = []
  /** 复刻音色列表的加载状态 */
  private customVoiceLoadState: 'idle' | 'loading' | 'done' | 'error' = 'idle'
  private customVoiceLoadError = ''
  /** 创建复刻音色的状态 */
  private customVoiceCreateState: 'idle' | 'loading' | 'done' | 'error' = 'idle'
  private customVoiceCreateError = ''

  constructor(id: string) {
    super(id)
    this.addInput(this.textInput)
    this.addInput(this.referenceAudioInput)
    this.addOutput(this.audioOutput)
    this.addOutput(this.durationOutput)
    this.addOutput(this.errorOutput)
    this.addMethod(this.generateMethod)
    this.generateMethod.onTrigger(() => this.manualTrigger())
    this.setBox(240, 246)
  }

  // —— UI 读写 ——

  get displayProvider(): TtsProviderId { return this.provider }
  setProvider(v: TtsProviderId): void {
    if (this.provider === v) return
    this.provider = v
    // 切 provider 时模型要落到新 provider 支持的范围内
    const valid = getTtsModelIdsByProvider(v)
    if (!valid.includes(this.model)) {
      this.model = getDefaultTtsModel(v)
    }
    this.notifyChanged()
  }

  get displayModel(): TtsModelId { return this.model }
  setModel(v: TtsModelId): void {
    const valid = getTtsModelIdsByProvider(this.provider)
    if (!valid.includes(v)) return
    if (this.model === v) return
    this.model = v
    if (v !== 'qwen3-tts-instruct-flash') this.instructions = ''
    this.notifyChanged()
  }

  get displayVoice(): string { return this.voice }
  setVoice(v: string): void {
    if (this.voice === v) return
    this.voice = v
    this.notifyChanged()
  }

  get displayLanguage(): TtsLanguageType { return this.languageType }
  setLanguage(v: TtsLanguageType): void {
    if (this.languageType === v) return
    this.languageType = v
    this.notifyChanged()
  }

  get displayInstructions(): string { return this.instructions }
  setInstructions(v: string): void {
    if (this.instructions === v) return
    this.instructions = v
    this.notifyChanged()
  }

  get displayWorkspaceId(): string { return this.workspaceId }
  setWorkspaceId(v: string): void {
    const trimmed = v.trim()
    if (this.workspaceId === trimmed) return
    this.workspaceId = trimmed
    this.notifyChanged()
  }

  get displaySampleRate(): TtsSampleRate { return this.sampleRate }
  setSampleRate(v: number): void {
    const rate = v as TtsSampleRate
    if (!TTS_SAMPLE_RATES.includes(rate)) return
    if (this.sampleRate === rate) return
    this.sampleRate = rate
    this.notifyChanged()
  }

  /** referenceAudioInput 是否已接线 */
  get referenceAudioConnected(): boolean {
    return this.referenceAudioInput.incomingEdgeCount > 0
  }

  /** referenceAudioInput 端口值（AudioFileValue | null） */
  get displayReferenceAudio(): AudioFileValue | null {
    const [first] = this.referenceAudioInput.value
    return first instanceof AudioFileValue ? first : null
  }

  setLocalReferenceAudio(base64: string): void {
    this.localReferenceAudioBase64 = base64
    this.notifyChanged()
  }

  get displayReferenceAudioBase64(): string { return this.localReferenceAudioBase64 }

  /** textInput 端口当前原始值（可能为空字符串）。没接线时返回 null */
  private get portRawText(): string | null {
    const [first] = this.textInput.value
    if (first instanceof StringValue && !first.isNull && first.value !== undefined) {
      return first.value
    }
    return null
  }

  get displayText(): string {
    // 1) editedText 不为 null → 用户手动覆盖过，优先用
    if (this.editedText !== null) return this.editedText
    // 2) 端口接了有值 → 用端口值
    const portText = this.portRawText
    if (portText !== null && portText.trim()) return portText.trim()
    // 3) 退回 localText
    return this.localText
  }

  /** 上游 textInput 当前原始值（trim 过）。没接线时等同于 displayText */
  get upstreamText(): string {
    const portText = this.portRawText
    if (portText !== null && portText.trim()) return portText.trim()
    return this.localText
  }

  /** 端口是否有接线 */
  get textPortConnected(): boolean {
    return this.textInput.incomingEdgeCount > 0
  }

  /** 用户是否手动编辑过文本（覆盖了上游或 localText） */
  get isTextEdited(): boolean {
    return this.editedText !== null
  }

  /** UI 调用：用户在 textarea 里输入时，统一走这个 */
  setLocalText(v: string): void {
    if (this.textPortConnected) {
      // 接了端口 → 改的是 editedText（覆盖）
      if (this.editedText === v) return
      this.editedText = v
    } else {
      // 没接端口 → 直接改 localText
      if (this.localText === v) return
      this.localText = v
      // 如果之前有残留的 editedText（例如刚断开接线），清掉
      this.editedText = null
    }
    this.notifyChanged()
  }

  /** UI 调用：把编辑框重置回上游原始值（清空 editedText） */
  resetEditedText(): void {
    if (this.editedText === null) return
    this.editedText = null
    this.notifyChanged()
  }

  get displayAutoGenerate(): boolean { return this.autoGenerate }
  setAutoGenerate(v: boolean): void {
    if (this.autoGenerate === v) return
    this.autoGenerate = v
    this.notifyChanged()
  }

  get displayStatus(): TtsStatus { return this.status }
  get displayError(): string { return this.errorMessage }
  get previewFile(): File | null { return this.resultFile }
  get previewHash(): string { return this.resultHash }

  /** 当前 provider 是否配了 Key */
  get hasProviderKey(): boolean {
    const key = _readUnifiedKey(this.provider)
    if (!key) return false
    // DashScope MAAS 端点还需要 WorkspaceId（Token Plan 不需要）
    if (isMaasModel(this.model)) {
      return this.workspaceId.length > 0
    }
    return true
  }

  /** 是否使用 MAAS 端点（DashScope 按量付费的 qwen-audio-3.1 系列，需要 WorkspaceId） */
  get isMaasMode(): boolean {
    return isMaasModel(this.model)
  }

  /** 是否 Token Plan 模型（SpeechSynthesizer 端点，不需要 WorkspaceId） */
  get isTokenPlanMode(): boolean {
    return isTokenPlanModel(this.model)
  }

  /** 当前模型是否支持参考音频音色克隆（仅 DashScope qwen-audio-3.1-tts-next） */
  get supportsRefAudio(): boolean {
    return supportsReferenceAudio(this.model)
  }

  /** 当前模型是否支持 instructions */
  get modelSupportsInstructions(): boolean {
    return resolveTtsEndpoint(this.provider, this.model).supportsInstructions
  }

  /** 可用音色选项 */
  get availableVoices(): readonly { id: string; label: string }[] {
    const preset = resolveTtsEndpoint(this.provider, this.model)
    const voices = preset.voices ?? []
    return voices.map(v => ({
      id: v.id,
      label: `${v.label.zh} / ${v.label.en}`
    }))
  }

  /** 可用语言选项 */
  get availableLanguages(): readonly string[] { return TTS_LANGUAGE_TYPES }

  /** 当前 provider 下可用的模型选项 */
  get availableModels(): readonly TtsModelId[] { return getTtsModelIdsByProvider(this.provider) }

  /** 当前模型是否支持复刻音色（customization API） */
  get supportsCustomVoiceMode(): boolean {
    return supportsCustomVoice(this.model)
  }

  /** 当前选中的 voice 是否是复刻音色的 voice_id */
  get isCurrentVoiceCustom(): boolean {
    return isCustomVoiceId(this.voice)
  }

  /** 已加载的复刻音色列表（只保留 OK 状态的） */
  get displayCustomVoices(): readonly CustomVoice[] {
    return this.customVoices
  }
  get displayCustomVoiceLoadState(): 'idle' | 'loading' | 'done' | 'error' { return this.customVoiceLoadState }
  get displayCustomVoiceLoadError(): string { return this.customVoiceLoadError }
  get displayCustomVoiceCreateState(): 'idle' | 'loading' | 'done' | 'error' { return this.customVoiceCreateState }
  get displayCustomVoiceCreateError(): string { return this.customVoiceCreateError }

  // —— 复刻音色 customization API ——

  /**
   * 拉取当前账号下所有复刻音色，缓存到 customVoices。
   * 调用方：DetailPanel 在切换到"复刻音色"tab 或用户点击刷新时触发。
   */
  async listCustomVoices(prefix?: string): Promise<void> {
    if (!this.supportsCustomVoiceMode) return
    if (!this.workspaceId) {
      this.customVoiceLoadState = 'error'
      this.customVoiceLoadError = '复刻音色需要填写 Workspace ID（在百炼控制台「业务空间」页面可找到）'
      this.notifyChanged()
      return
    }
    const key = _readUnifiedKey('aliyun')
    if (!key) {
      this.customVoiceLoadState = 'error'
      this.customVoiceLoadError = '阿里云百炼 API Key 未配置'
      this.notifyChanged()
      return
    }

    this.customVoiceLoadState = 'loading'
    this.customVoiceLoadError = ''
    this.notifyChanged()

    try {
      const url = resolveCustomizationUrl(this.workspaceId)
      const body: Record<string, unknown> = {
        model: 'voice-enrollment',
        input: {
          action: 'list_voice',
          page_size: 50,
          page_index: 0,
          ...(prefix ? { prefix } : {})
        }
      }
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify(body)
      })
      const data = await res.json()
      if (!res.ok) {
        const msg = (data as Record<string, unknown>)?.message ?? `请求失败（${res.status}）`
        throw new Error(String(msg))
      }
      const output = (data as Record<string, unknown>)?.output as Record<string, unknown> | undefined
      const list = (output?.voice_list as CustomVoice[] | undefined) ?? []
      // 过滤 OK 状态，DEPLOYING 的也保留（让 UI 知道正在审核）
      this.customVoices = list.filter(v => v && v.voice_id)
      this.customVoiceLoadState = 'done'
    } catch (err) {
      this.customVoiceLoadState = 'error'
      this.customVoiceLoadError = (err as Error).message || String(err)
    } finally {
      this.notifyChanged()
    }
  }

  /**
   * 创建一个复刻音色。
   * @param audioDataUri 参考音频 Data URI，如 `data:audio/wav;base64,...`
   * @param prefix 音色名前缀（数字+字母，≤10 字符）
   */
  async createCustomVoice(audioDataUri: string, prefix: string): Promise<void> {
    if (!this.supportsCustomVoiceMode) return
    if (!this.workspaceId) {
      this.customVoiceCreateState = 'error'
      this.customVoiceCreateError = '复刻音色需要填写 Workspace ID（在百炼控制台「业务空间」页面可找到）'
      this.notifyChanged()
      return
    }
    const key = _readUnifiedKey('aliyun')
    if (!key) {
      this.customVoiceCreateState = 'error'
      this.customVoiceCreateError = '阿里云百炼 API Key 未配置'
      this.notifyChanged()
      return
    }
    if (!audioDataUri) {
      this.customVoiceCreateState = 'error'
      this.customVoiceCreateError = '请先选择参考音频文件'
      this.notifyChanged()
      return
    }

    // prefix 校验：仅数字字母，≤10 字符
    const cleanPrefix = prefix.trim().toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10) || 'myvoice'

    this.customVoiceCreateState = 'loading'
    this.customVoiceCreateError = ''
    this.notifyChanged()

    try {
      const url = resolveCustomizationUrl(this.workspaceId)
      const body = {
        model: 'voice-enrollment',
        input: {
          action: 'create_voice',
          target_model: this.model, // 必须和后续合成模型一致
          prefix: cleanPrefix,
          audio: audioDataUri,
          language_hints: ['zh'],
          enable_volume_normalization: 'false'
        }
      }
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify(body)
      })
      const data = await res.json()
      if (!res.ok) {
        const msg = (data as Record<string, unknown>)?.message ?? `创建失败（${res.status}）`
        throw new Error(String(msg))
      }
      const output = (data as Record<string, unknown>)?.output as Record<string, unknown> | undefined
      const voiceId = output?.voice_id as string | undefined
      if (!voiceId) throw new Error('创建成功但未返回 voice_id')

      this.customVoiceCreateState = 'done'
      // 自动选上新创建的音色
      this.voice = voiceId
      // 重新拉列表
      await this.listCustomVoices()
    } catch (err) {
      this.customVoiceCreateState = 'error'
      this.customVoiceCreateError = (err as Error).message || String(err)
      this.notifyChanged()
    }
  }

  /** 重置创建状态（UI 关闭弹窗时调） */
  resetCustomVoiceCreateState(): void {
    this.customVoiceCreateState = 'idle'
    this.customVoiceCreateError = ''
    this.notifyChanged()
  }

  // —— 触发生成 ——

  manualTrigger(): void {
    const text = this.displayText.trim()
    if (!text) {
      this.status = 'error'
      this.errorMessage = '请输入要合成的文本'
      this.errorOutput.commit(new StringValue(this.errorMessage))
      this.failRun()
      this.notifyChanged()
      return
    }
    // DashScope MAAS 端点（qwen-audio-3.1 系列）需要 WorkspaceId；Token Plan 和旧 DashScope 端点不需要
    if (this.isMaasMode && !this.workspaceId) {
      this.status = 'error'
      this.errorMessage = '请先填写业务空间 ID（Workspace ID）——可在百炼控制台「业务空间」页面找到'
      this.errorOutput.commit(new StringValue(this.errorMessage))
      this.failRun()
      this.notifyChanged()
      return
    }
    // Token Plan 下参考音频音色克隆不可用——如果用户选了 DashScope 的 3.1-next 模型
    // 但 provider 是 tokenplan（不应该发生，因为 setModel 会过滤），
    // 或者接了参考音频端口但当前模型不支持。
    // 这里做个防御性清理：Token Plan 模型直接不读取 referenceAudio。
    this.fetchAndCommit(text)
  }

  /** 取消当前 in-flight 请求 */
  cancel(): void {
    this.requestId++ // stale-call：后续响应回来会被丢掉
    this.abortController?.abort()
    this.abortController = null
    // 直接重置状态 + 通知 UI —— 不依赖 catch/finally 里的 stale 判断
    if (this.status === 'loading') {
      this.status = 'idle'
      this.errorMessage = ''
      this.resultFile = null
      this.failRun()
      this.notifyChanged()
    }
  }

  /** 核心：发 TTS 请求 → 下载 → 落盘 → commit（支持两套 API） */
  private async fetchAndCommit(text: string): Promise<void> {
    const myRequestId = ++this.requestId
    const controller = new AbortController()
    this.abortController = controller

    this.beginRun()
    this.status = 'loading'
    this.errorMessage = ''
    this.notifyChanged()

    try {
      const endpoint = resolveTtsEndpoint(this.provider, this.model, this.workspaceId)
      if (!endpoint.key) {
        let label: string
        if (this.provider === 'deepseek') {
          label = 'DeepSeek API Key 未配置。请先在设置页填写 DeepSeek 的 API Key。'
        } else if (this.provider === 'tokenplan') {
          label = '千问 Token Plan API Key 未配置。请先在设置页填写千问 Token Plan 的 API Key。'
        } else {
          label = '阿里云百炼 API Key 未配置。请先在设置页填写阿里云百炼的 API Key。'
        }
        throw new Error(label)
      }

      // voice 兜底：
      //  - 复刻 voice_id（customization API 注册的）直接用，不走系统音色列表校验
      //  - 系统音色：必须在当前模型的 voices 列表里，否则 fallback 到默认音色
      const isCustomVoice = isCustomVoiceId(this.voice)
      const availableVoiceIds = new Set((endpoint.voices ?? []).map(v => v.id))
      let effectiveVoice: string
      if (isCustomVoice) {
        effectiveVoice = this.voice
        // 复刻 voice_id 可以用于 DashScope MAAS (3.1-flash/plus) 或 Token Plan (3.0-plus) 的 simple 格式
        if (endpoint.requestFormat !== 'dashscope-maas' && endpoint.requestFormat !== 'tokenplan-simple') {
          throw new Error(`复刻音色（${effectiveVoice}）只能用于 qwen-audio-3.1-tts-flash / plus 或 qwen-audio-3.0-tts-plus 模型`)
        }
      } else {
        effectiveVoice = (this.voice && availableVoiceIds.has(this.voice))
          ? this.voice
          : (endpoint.defaultVoice ?? this.voice)
      }

      // —— 1. 构造请求体（根据 requestFormat 走不同分支） ——
      let bodyStr: string
      let outMime = 'audio/wav'
      let outExt = 'wav'

      if (endpoint.requestFormat === 'dashscope-sync') {
        // DashScope 旧端点 multimodal-generation：qwen3-tts-flash / qwen3-tts-instruct-flash
        const body: Record<string, unknown> = {
          model: endpoint.model,
          input: { text, voice: effectiveVoice, language_type: this.languageType }
        }
        if (endpoint.supportsInstructions && this.instructions.trim()) {
          body.input = { ...(body.input as Record<string, unknown>), instructions: this.instructions.trim() }
          body.parameters = { optimize_instructions: true }
        }
        bodyStr = JSON.stringify(body)
      } else if (endpoint.requestFormat === 'dashscope-maas') {
        // DashScope MAAS SpeechSynthesizer simple：qwen-audio-3.1-tts-flash
        const input: Record<string, unknown> = {
          text,
          voice: effectiveVoice,
          format: endpoint.defaultFormat ?? 'wav',
          sample_rate: this.sampleRate
        }
        if (endpoint.supportsInstructions && this.instructions.trim()) {
          input.instruction = this.instructions.trim()
        }
        bodyStr = JSON.stringify({ model: endpoint.model, input })
      } else if (endpoint.requestFormat === 'tokenplan-simple') {
        // Token Plan SpeechSynthesizer：qwen-audio-3.0-tts-flash / qwen-audio-3.0-tts-plus
        // 仅支持 text + voice + format + sample_rate，无 instruction 等扩展字段
        const audiogenInput: Record<string, unknown> = {
          text,
          voice: effectiveVoice,
          format: endpoint.defaultFormat ?? 'wav',
          sample_rate: this.sampleRate
        };
        // 收集参考音频：优先 referenceAudioInput 端口，fallback 本地
        const refAudios: Array<{ audio_data: string }> = []
        const portAudio = this.displayReferenceAudio
        if (portAudio?.file) {
          const refBytes = new Uint8Array(await portAudio.file.arrayBuffer())
          const refB64 = bytesToBase64(refBytes)
          const refMime = portAudio.file.type || 'audio/wav'
          refAudios.push({ audio_data: `data:${refMime};base64,${refB64}` })
        } else if (this.localReferenceAudioBase64) {
          refAudios.push({ audio_data: `data:audio/wav;base64,${this.localReferenceAudioBase64}` })
        }
        if (refAudios.length > 0) audiogenInput.references = refAudios

        bodyStr = JSON.stringify({
          model: endpoint.model,
          input: audiogenInput
        })
      } else if (endpoint.requestFormat === 'deepseek-tts') {
        // DeepSeek TTS：POST /v1/tools/tts
        // 请求体字段名是 voice_id（不是 voice），语言自动检测，输出直接是二进制音频流
        bodyStr = JSON.stringify({
          text,
          voice_id: effectiveVoice,
          format: endpoint.defaultFormat ?? 'wav',
          filter_markdown: true
        })
      } else {
        // DashScope MAAS Audiogen：qwen-audio-3.1-tts-next（支持参考音频音色克隆）
        const audiogenInput: Record<string, unknown> = {
          text_prompt: text,
          format: endpoint.defaultFormat ?? 'wav',
          sample_rate: this.sampleRate
        }

        // 收集参考音频：优先 referenceAudioInput 端口，fallback 本地
        const refAudios: Array<{ audio_data: string }> = []
        const portAudio = this.displayReferenceAudio
        if (portAudio?.file) {
          const refBytes = new Uint8Array(await portAudio.file.arrayBuffer())
          const refB64 = bytesToBase64(refBytes)
          const refMime = portAudio.file.type || 'audio/wav'
          refAudios.push({ audio_data: `data:${refMime};base64,${refB64}` })
        } else if (this.localReferenceAudioBase64) {
          refAudios.push({ audio_data: `data:audio/wav;base64,${this.localReferenceAudioBase64}` })
        }
        if (refAudios.length > 0) audiogenInput.references = refAudios

        bodyStr = JSON.stringify({ model: endpoint.model, input: audiogenInput })
      }

      // 最多尝试 3 次（含首次），AbortError（用户主动取消）不重试，4xx 客户端错误不重试
      const MAX_ATTEMPTS = 3
      let fetchRes: Response | null = null
      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        try {
          fetchRes = await fetch(endpoint.url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${endpoint.key}`
            },
            body: bodyStr,
            signal: controller.signal
          })
        } catch (e) {
          console.error('aaaaa-1', e)
          if ((e as Error).name === 'AbortError') throw e // 用户取消，直接透传
          fetchRes = null
          if (attempt < MAX_ATTEMPTS) {
            console.warn(`[TTS] 请求第 ${attempt} 次网络异常，${MAX_ATTEMPTS - attempt} 次重试剩余`)
            await new Promise(r => setTimeout(r, 1000))
            continue
          } else {
            throw e
          }
        }

        // 拿到响应：2xx 直接跳出；4xx 客户端错误不重试，直接失败；5xx 可重试
        if (fetchRes.ok) break
        if (fetchRes.status < 500) break // 4xx 直接跳出，后面统一抛错
        // 5xx 服务端错误，还有次数就重试
        if (attempt < MAX_ATTEMPTS) {
          console.warn(`[TTS] 请求第 ${attempt} 次返回 ${fetchRes.status}，${MAX_ATTEMPTS - attempt} 次重试剩余`)
          fetchRes = null
          await new Promise(r => setTimeout(r, 500))
        }
      }
      // fetchRes 此时一定不为 null，要么从 ok 跳出，要么从 4xx/最后一次 5xx 跳出，要么 throw 了
      const res = fetchRes as Response

      if (this.requestId !== myRequestId) return // stale

      let bytes: Uint8Array
      let actualMime: string
      let actualExt: string

      if (endpoint.requestFormat === 'deepseek-tts') {
        // —— DeepSeek：成功直接返回二进制音频流，失败返回 JSON 错误
        if (!res.ok) {
          // 尝试解析 JSON 错误体
          let errMsg = `DeepSeek TTS 请求失败（${res.status} ${res.statusText}）`
          try {
            const errData = await res.json()
            const errObj = errData as Record<string, unknown>
            errMsg = String(errObj?.message ?? errObj?.error ?? errMsg)
          } catch { /* 解析失败用默认消息 */ }
          throw new Error(errMsg)
        }
        const serverContentType = res.headers.get('content-type') ?? 'audio/wav'
        const blob = await res.blob()
        actualMime = blob.type || serverContentType.split(';')[0].trim() || outMime
        actualExt = mimeToExt(actualMime) ?? outExt
        bytes = new Uint8Array(await blob.arrayBuffer())
        console.log('[TTS/DeepSeek] bytes.length:', bytes.length, 'mime:', actualMime)
      } else {
        // —— 阿里云系：先解析 JSON，拿 output.audio.url 再二次下载
        const data = await res.json()
        const root = data as Record<string, unknown>
        const output = root?.output as Record<string, unknown> | undefined
        if (!res.ok) {
          const msg = root?.message ?? output?.message ?? `TTS 请求失败（${res.status} ${res.statusText}）`
          throw new Error(String(msg))
        }

        if (this.requestId !== myRequestId) return // stale

        // 2. 从响应体抠 audio URL：output.audio.url
        const audio = output?.audio as Record<string, unknown> | undefined
        const audioUrl = audio?.url
        if (typeof audioUrl !== 'string' || !audioUrl) {
          throw new Error('响应里没找到音频 URL')
        }

        // 3. 下载（http → https 绕过 CSP connect-src 限制）
        const httpsUrl = audioUrl.replace(/^http:\/\//i, 'https://')
        const audioRes = await fetch(httpsUrl, { signal: controller.signal })
        if (!audioRes.ok) throw new Error(`下载音频失败（${audioRes.status} ${audioRes.statusText}）`)
        const serverContentType = audioRes.headers.get('content-type') ?? '(none)'
        console.log('[TTS] server content-type:', serverContentType, 'url:', audioUrl)
        const blob = await audioRes.blob()
        console.log('[TTS] blob.size:', blob.size, 'blob.type:', blob.type)
        bytes = new Uint8Array(await blob.arrayBuffer())
        console.log('[TTS] bytes.length:', bytes.length, 'first 16 bytes (hex):',
          Array.from(bytes.slice(0, 16)).map(b => b.toString(16).padStart(2, '0')).join(' '))
        actualMime = blob.type || serverContentType.split(';')[0].trim() || outMime
        actualExt = mimeToExt(actualMime) ?? outExt
      }

      if (this.requestId !== myRequestId) return // stale

      const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
      const fileName = `tts-${Date.now()}.${actualExt}`
      const file = new File([ab], fileName, { type: actualMime })
      console.log('[TTS] File created:', 'name=', fileName, 'size=', file.size, 'type=', file.type)
      const hash = djb2(bytesToBase64(bytes))

      if (this.requestId !== myRequestId) return // stale

      // 4. commit
      const callBack = (duration: number) => {
        this.errorOutput.clear()
        this.audioOutput.commit(new AudioFileValue(file, hash))
        console.log('11111', duration)
        if (duration != null && duration > 0 && isFinite(duration)) {
          this.durationOutput.commit(new NumberValue(Number(duration.toFixed(3))), { force: true })
        }
        this.resultFile = file
        this.resultHash = hash
        this.status = 'done'
        this.errorMessage = ''
        if (this.requestId === myRequestId) this.completeRun()
      }
      const audioObj = new Audio();
      audioObj.src = URL.createObjectURL(file);
      audioObj.onloadedmetadata = () => {
        const d = audioObj.duration || 0
        if (d > 0 && isFinite(d)) {
          callBack(Number(d.toFixed(3)))
        }
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        this.status = 'idle'
        this.errorMessage = ''
        this.errorOutput.clear()
      } else {
        this.status = 'error'
        this.errorMessage = (err as Error).message || String(err)
        this.errorOutput.commit(new StringValue(this.errorMessage))
        // 系统通知（仅真实错误，用户主动取消不弹）
        const w = window as unknown as {
          notificationApi?: { show: (t: string, b?: string, m?: Record<string, unknown>) => Promise<unknown> }
          getCurrentCanvasId?: () => string
        }
        if (w.notificationApi) {
          const canvasId = w.getCurrentCanvasId?.()
          w.notificationApi.show('语音合成失败', this.errorMessage, {
            ...(canvasId ? { canvasId } : {}),
            nodeId: this.id
          }).catch(() => { /* noop */ })
        }
      }
      if (this.requestId === myRequestId) this.failRun()
    } finally {
      if (this.abortController === controller) this.abortController = null
      if (this.requestId === myRequestId) this.notifyChanged()
    }
  }

  // —— 文件拖入 ——

  /** 本节点不接受文件拖入 */
  isPositionAcceptFileDrop(_relativeX: number, _relativeY: number): boolean { return false }
  onFileDrop(_sourcePath: string): void { /* 不处理 */ }

  // —— 端口变化 ——

  inputPortReceiveValue(_ports: InputPort[], _source: InputPortChangeSource): void {
    // textInput 收到新值 → 自动清空用户之前的覆盖，让用户重新决定要不要编辑
    // （只在 editedText 不为 null 时清，避免无意义的 notifyChanged）
    if (this.editedText !== null) {
      this.editedText = null
    }
    this.notifyChanged()
    // 自动触发模式：每次收到字符串值立即合成
    if (this.autoGenerate && this.status !== 'loading') {
      const text = this.displayText.trim()
      if (text) {
        this.manualTrigger()
      }
    }
  }

  // —— 持久化 ——

  getSaveDataByState(): Record<string, unknown> {
    return {
      ...super.getSaveDataByState(),
      provider: this.provider,
      model: this.model,
      voice: this.voice,
      languageType: this.languageType,
      instructions: this.instructions,
      localText: this.localText,
      editedText: this.editedText,
      workspaceId: this.workspaceId,
      sampleRate: this.sampleRate,
      autoGenerate: this.autoGenerate
    }
  }

  initStateBySaveData(state: Record<string, unknown>): void {
    super.initStateBySaveData(state)

    // provider：有存就用存的；没有存（兼容旧数据），根据 model 反推
    const storedProvider = state.provider as TtsProviderId | string | undefined
    if (storedProvider === 'aliyun' || storedProvider === 'dashscope' || storedProvider === 'tokenplan' || storedProvider === 'deepseek') {
      // dashscope 归一化为 aliyun
      this.provider = storedProvider === 'dashscope' ? 'aliyun' : (storedProvider as TtsProviderId)
    } else {
      // 旧数据无 provider 字段：按 model 名推断
      const m = state.model as TtsModelId | undefined
      if (m && TTS_MODELS[m]?.provider === 'tokenplan') this.provider = 'tokenplan'
    }

    // model：必须属于当前 provider 的可用列表
    const m = state.model as TtsModelId | undefined
    if (m && getTtsModelIdsByProvider(this.provider).includes(m)) {
      this.model = m
    } else {
      this.model = getDefaultTtsModel(this.provider)
    }

    if (typeof state.voice === 'string') this.voice = state.voice
    if (typeof state.languageType === 'string') this.languageType = state.languageType as TtsLanguageType
    if (typeof state.instructions === 'string') this.instructions = state.instructions
    if (typeof state.localText === 'string') this.localText = state.localText
    // editedText 是用户对外部值的覆盖：存了就恢复，没存保持 null
    if (typeof state.editedText === 'string') this.editedText = state.editedText
    if (typeof state.workspaceId === 'string') this.workspaceId = state.workspaceId.trim()
    const sr = state.sampleRate as number | undefined
    if (sr && TTS_SAMPLE_RATES.includes(sr as TtsSampleRate)) this.sampleRate = sr as TtsSampleRate
    if (typeof state.autoGenerate === 'boolean') this.autoGenerate = state.autoGenerate
  }

  beforeDestroy(): void {
    this.cancel()
    super.beforeDestroy()
  }

  /**
   * 由 render.vue 在 audio loadedmetadata 时调——
   * 双保险：fetchAndCommit 里 parseWavDuration 可能因 chunk 布局差异返回 null，
   * render.vue 的 <audio> 元素用浏览器解码器能拿到任何格式的准确时长。
   */
  commitDuration(seconds: number): void {
    this.durationOutput.commit(new NumberValue(seconds))
    this.notifyChanged()
  }
}

// —— 内部辅助 ——

/** MIME → 扩展名（仅覆盖 TTS 常见格式） */
function mimeToExt(mime: string): string | null {
  const m = mime.toLowerCase()
  if (m.includes('wav') || m.includes('wave')) return 'wav'
  if (m.includes('mp3')) return 'mp3'
  if (m.includes('ogg')) return 'ogg'
  if (m.includes('flac')) return 'flac'
  if (m.includes('m4a') || m.includes('mp4')) return 'm4a'
  return null
}

/** 从 ImageGenNode/imageGenerationService 照搬的 djb2 哈希，做 FileValue fingerprint */
function djb2(str: string): string {
  let h = 5381
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) + h + str.charCodeAt(i)) | 0
  }
  return (h >>> 0).toString(36)
}

/**
 * 解析 WAV 文件头，返回时长（秒）。
 *
 * 百炼返回的是 RIFF/WAVE 格式，用 DataView 按小端读。
 * 正确的做法是遍历所有 chunk，找到 fmt 和 data 两类——
 * 不要假定 fmt 紧接 RIFF header，因为中间可能夹着 JUNK/fact LIST 等 chunk。
 */
export function parseWavDuration(bytes: Uint8Array): number | null {
  if (bytes.length < 44) return null
  // RIFF 校验
  if (bytes[0] !== 0x52 || bytes[1] !== 0x49 || bytes[2] !== 0x46 || bytes[3] !== 0x46) return null
  if (bytes[8] !== 0x57 || bytes[9] !== 0x41 || bytes[10] !== 0x56 || bytes[11] !== 0x45) return null

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)

  let fmtDataOffset = -1 // fmt chunk 数据区起始 offset（"fmt " 之后的内容）
  let dataSize = -1

  // 遍历所有 chunk，同时抓 fmt 和 data
  let offset = 12
  while (offset + 8 <= bytes.length) {
    const id = String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3])
    const chunkSize = view.getUint32(offset + 4, true)
    if (id === 'fmt ') {
      fmtDataOffset = offset + 8
      // 如果同时找到了 data，可以提前退出
      if (dataSize > 0) break
    } else if (id === 'data') {
      dataSize = chunkSize
      if (fmtDataOffset > 0) break
    }
    offset += 8 + chunkSize
    if (chunkSize % 2 !== 0) offset += 1
    // 防死循环
    if (chunkSize === 0 || offset > bytes.length) break
  }
  if (fmtDataOffset < 0 || dataSize <= 0) return null
  if (fmtDataOffset + 16 > bytes.length) return null

  // fmt chunk 数据区：audioFormat(2) + channels(2) + sampleRate(4) + byteRate(4) + blockAlign(2) + bitsPerSample(2)
  const channels = view.getUint16(fmtDataOffset + 2, true)
  const sampleRate = view.getUint32(fmtDataOffset + 4, true)
  const bitsPerSample = view.getUint16(fmtDataOffset + 14, true)
  if (channels === 0 || sampleRate === 0 || bitsPerSample === 0) return null

  const bytesPerSecond = sampleRate * channels * (bitsPerSample / 8)
  if (bytesPerSecond === 0) return null
  return dataSize / bytesPerSecond
}
