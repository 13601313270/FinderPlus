/**
 * Monaco 编辑器 AI 改代码 —— renderer 层 LLM chat 服务。
 *
 * - HTTP provider（deepseek / openai / kimi / aliyun / glm / groq 等）：直接 fetch chat/completions
 * - local provider（node-llama-cpp）：走 window.localLlmApi.chat() IPC
 * - Provider / Model 可外部指定；不指定时自动从配置挑一个有 key 的 HTTP provider，没就用 local
 */

import { readProviderKey, type AiProviderId } from '../../../shared/aiProviders'
import { LLM_PROVIDERS, type LLMProvider } from '@renderer/composables/useLLMSettings'

// —— System Prompt ——

const CODE_EDIT_SYSTEM = `你是一个代码助手。用户会给你一段现有代码和一个修改需求。
请直接输出修改后的完整代码，不要解释、不要 markdown、不要代码块标记（不要 \`\`\` 包裹），只输出纯代码文本。
如果是 HTML/CSS/JSON/YAML/其他非代码文本，同样只输出修改后的完整内容。`

const CODE_EDIT_LANGUAGE_HINT = (lang: string) =>
  `当前文件语言：${lang}。请确保输出的代码使用正确的 ${lang} 语法。`

// —— 自动选 provider ——

/** 自动选一个可用的 provider：优先返回第一个有 key 的 HTTP provider；全都没 key 时 fallback 到 local */
export function pickAvailableProvider(): { provider: AiProviderId; model: string } {
  const priority: LLMProvider[] = ['deepseek', 'openai', 'aliyun', 'kimi', 'glm', 'siliconflow', 'groq', 'minimax', 'mistral', 'tokenplan']
  for (const p of priority) {
    const key = readProviderKey(p)
    if (key && key.trim()) {
      const preset = LLM_PROVIDERS[p]
      if (preset) return { provider: p as AiProviderId, model: preset.defaultModel }
    }
  }
  return { provider: 'local', model: '' }
}

// —— Chat 调用 ——

export interface AiCodeEditOptions {
  /** 用户原始需求 */
  requirement: string
  /** 当前编辑器里的代码 */
  currentCode: string
  /** 代码语言，用于 system prompt hint */
  language: string
  /** 指定 provider；不指定则自动选 */
  provider?: AiProviderId
  /** 指定 model；不指定则用 provider 的 default */
  model?: string
  /** local provider 下必填：本地模型的完整路径 */
  localModelPath?: string
  /** AbortSignal 取消请求 */
  signal?: AbortSignal
}

export interface AiCodeEditResult {
  /** AI 原始回复 */
  rawContent: string
  /** 提取后的纯代码（剥掉 ``` 代码块包裹） */
  code: string
}

/**
 * AI 改代码主入口。
 * 返回 Promise，reject 时 message 就是要显示给用户的错误文本。
 */
export async function aiCodeEdit(opts: AiCodeEditOptions): Promise<AiCodeEditResult> {
  const { requirement, currentCode, language, signal } = opts

  let provider = opts.provider
  let model = opts.model

  // 自动选 provider
  if (!provider) {
    const picked = pickAvailableProvider()
    provider = picked.provider
    model = model || picked.model
  }

  // —— 构建 messages ——
  const messages = [
    { role: 'system' as const, content: `${CODE_EDIT_SYSTEM}\n\n${CODE_EDIT_LANGUAGE_HINT(language)}` },
    { role: 'user' as const, content: buildUserPrompt(requirement, currentCode) }
  ]

  // —— local provider：走 IPC ——
  if (provider === 'local') {
    const localApi = (window as any).localLlmApi
    if (!localApi?.chat) {
      throw new Error('本地 LLM 不可用，请先启动本地模型或配置在线 API Key')
    }
    // local 下 model 字段存的是完整路径；没填的话让用户填
    const modelPath = opts.localModelPath || model
    if (!modelPath) {
      throw new Error('本地 LLM 需要指定模型路径')
    }
    // 取消信号
    let onAbort: (() => void) | null = null
    if (signal) {
      if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
      onAbort = () => localApi.cancelChat?.(modelPath)
      signal.addEventListener('abort', onAbort, { once: true })
    }
    let result
    try {
      result = await localApi.chat({ modelPath, system: messages[0].content, prompt: messages[1].content })
    } finally {
      if (signal && onAbort) signal.removeEventListener('abort', onAbort)
    }
    if (!result?.ok) {
      throw new Error(result?.error || '本地 LLM 调用失败')
    }
    const raw = result.content || ''
    return { rawContent: raw, code: stripCodeFence(raw) }
  }

  // —— HTTP provider ——
  const key = readProviderKey(provider)
  if (!key) {
    throw new Error(`Provider "${provider}" 未配置 API Key`)
  }
  const preset = LLM_PROVIDERS[provider as LLMProvider]
  if (!preset) {
    throw new Error(`未知的 provider：${provider}`)
  }
  const finalModel = (model && model.trim()) || preset.defaultModel

  const body: Record<string, unknown> = {
    model: finalModel,
    messages,
    stream: false
  }

  const res = await fetch(preset.url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${key}`
    },
    body: JSON.stringify(body),
    signal
  })

  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const msg = data?.error?.message || `HTTP ${res.status}`
    throw new Error(msg)
  }

  const raw: string = typeof data?.choices?.[0]?.message?.content === 'string'
    ? data.choices[0].message.content
    : ''

  return { rawContent: raw, code: stripCodeFence(raw) }
}

// —— 工具 ——

function buildUserPrompt(requirement: string, currentCode: string): string {
  return `修改需求：
${requirement}

--- 当前代码 ---
${currentCode}
--- 结束 ---

请输出修改后的完整代码，只输出代码本身，不要解释。`
}

/**
 * 从 AI 回复里提取纯代码。
 * AI 可能用各种形式包裹代码：```lang ... ```、`...`、或者直接给代码。
 * 只剥离最外层的一个 fence 对，内部如果还有 fence 就不动。
 */
function stripCodeFence(text: string): string {
  const trimmed = text.trim()
  // 匹配开头 ``` 或 ```lang
  const fenceMatch = trimmed.match(/^```[a-zA-Z0-9_]*\s*\n?/)
  if (!fenceMatch) {
    // 没 fence，检查结尾有没有残留
    const tailMatch = trimmed.match(/```\s*$/)
    if (tailMatch) return trimmed.slice(0, -tailMatch[0].length).trim()
    return trimmed
  }
  // 找最后一个 ```（避免把代码内部的 ``` 当成闭合）
  const startIdx = fenceMatch[0].length
  const rest = trimmed.slice(startIdx)
  const lastFence = rest.lastIndexOf('```')
  if (lastFence === -1) {
    // 只有开头没结尾——直接去掉开头
    return rest.trim()
  }
  return rest.slice(0, lastFence).trim()
}
