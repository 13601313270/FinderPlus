/**
 * Web Search Provider 统一注册表 —— 单源真相。
 *
 * 存储键：canvasdesk.search.config
 * 配置结构：{ provider: 当前选中的 provider id, keys: 各家 Key }
 *
 * 和 AI Provider 体系平行：UI 设置页统一管理 Key，HarnessNode 的 web_search 内置工具
 * 读这个配置选择 provider。
 */

export const SEARCH_CONFIG_KEY = 'canvasdesk.search.config'

/** 搜索 Provider 唯一标识 */
export type SearchProviderId =
  | 'brave'       // Brave Search API — 2000次/天免费
  | 'tavily'      // Tavily Search API — 1000次/月免费
  | 'exa'         // Exa AI — 1000次/月免费
  | 'serper'      // Serper (Google SERP) — 2500次/月免费
  | 'parallel'    // Parallel — 有免费额度
  | 'linkup'      // Linkup — 有免费额度
  | 'serpapi'     // SerpAPI — 100次/月免费
  | 'perplexity'  // Perplexity Sonar — Chat API + 内置搜索
  | 'wikipedia'   // Wikipedia REST API — 完全免费、无需 Key
  | 'duckduckgo'  // DuckDuckGo HTML — 免费但有反爬风险

/** Provider 类型 */
export type SearchProviderType = 'search_api' | 'agent_api' | 'free'

export interface SearchProviderPreset {
  /** 中文展示名 */
  label: string
  /** Provider 类型 */
  type: SearchProviderType
  /** 是否需要用户填 API Key */
  requiresKey: boolean
  /** 免费额度说明 */
  freeQuota: string
  /** 简短描述 */
  description: string
  /** 官方文档 URL（设置页"查看文档"链接用） */
  docsUrl?: string
  /** 是否支持自动抓取网页正文（raw_content / highlights / excerpts 等） */
  supportsRawContent?: boolean
  /** 是否直接返回 AI 综合答案（Perplexity Sonar） */
  supportsDirectAnswer?: boolean
}

/** 统一 Search Provider 注册表 */
export const SEARCH_PROVIDERS: Readonly<Record<SearchProviderId, SearchProviderPreset>> = {
  brave: {
    label: 'Brave Search',
    type: 'search_api',
    requiresKey: true,
    freeQuota: '2000 次/天',
    description: '自有的独立搜索引擎，不依赖 Google/Bing。返回干净 JSON，专门面向 Agent 设计。',
    docsUrl: 'https://api.search.brave.com/app/documentation',
    supportsRawContent: false
  },
  tavily: {
    label: 'Tavily',
    type: 'search_api',
    requiresKey: true,
    freeQuota: '1000 次/月',
    description: 'Agent 标配搜索 API，返回 AI 提取的相关片段。可选 include_raw_content 自动抓页。',
    docsUrl: 'https://docs.tavily.com/api-reference/endpoint/search',
    supportsRawContent: true
  },
  exa: {
    label: 'Exa',
    type: 'search_api',
    requiresKey: true,
    freeQuota: '1000 次/月',
    description: '语义搜索引擎，按"意图"而非关键词匹配。默认返回完整页面文本 + 语义高亮。',
    docsUrl: 'https://docs.exa.ai/reference/web-search',
    supportsRawContent: true
  },
  serper: {
    label: 'Serper (Google SERP)',
    type: 'search_api',
    requiresKey: true,
    freeQuota: '2500 次/月',
    description: 'Google 官方 SERP 封装，返回有机排名 + People Also Ask + Knowledge Graph。',
    docsUrl: 'https://serper.dev/',
    supportsRawContent: false
  },
  parallel: {
    label: 'Parallel',
    type: 'search_api',
    requiresKey: true,
    freeQuota: '有免费额度',
    description: '返回多段压缩摘要 excerpts。支持 deep 模式自动多轮搜索 + 阅读。',
    docsUrl: 'https://docs.parallel.ai/search/search-quickstart',
    supportsRawContent: true
  },
  linkup: {
    label: 'Linkup',
    type: 'search_api',
    requiresKey: true,
    freeQuota: '有免费额度',
    description: '可配置 surface / deep 两种深度，返回结构化 content 或 raw 文本。',
    docsUrl: 'https://docs.linkup.so/',
    supportsRawContent: true
  },
  serpapi: {
    label: 'SerpAPI',
    type: 'search_api',
    requiresKey: true,
    freeQuota: '100 次/月',
    description: '最全搜索引擎覆盖（Google/Bing/Yahoo + 图片/视频/新闻/地图），但免费额度少。',
    docsUrl: 'https://serpapi.com/',
    supportsRawContent: false
  },
  perplexity: {
    label: 'Perplexity Sonar',
    type: 'agent_api',
    requiresKey: true,
    freeQuota: '有免费试用',
    description: 'Chat Completions 兼容接口，搜索 + 综合一条龙，直接返回 AI 答案 + 引用 URL。',
    docsUrl: 'https://docs.perplexity.ai/api-reference/sonar-post',
    supportsDirectAnswer: true
  },
  wikipedia: {
    label: 'Wikipedia',
    type: 'free',
    requiresKey: false,
    freeQuota: '无限',
    description: '维基百科 REST API。只能查已知词条，不是搜索引擎，但完全免费零配置。',
    docsUrl: 'https://www.mediawiki.org/wiki/REST_API',
    supportsRawContent: false
  },
  duckduckgo: {
    label: 'DuckDuckGo HTML',
    type: 'free',
    requiresKey: false,
    freeQuota: '免费（有反爬风险）',
    description: '免费兜底方案，无 Key 直接用。但高频会被验证码拦截，不建议正式使用。',
    supportsRawContent: false
  }
}

export interface SearchGlobalConfig {
  /** 当前选中的 provider id */
  provider: SearchProviderId
  /** 各家 API Key（只有 requiresKey=true 的 provider 才有值） */
  keys: Partial<Record<SearchProviderId, string>>
}

// —— 内部工具 ——

function allProviderIds(): SearchProviderId[] {
  return Object.keys(SEARCH_PROVIDERS) as SearchProviderId[]
}

function defaultGlobalConfig(): SearchGlobalConfig {
  const keys = {} as Partial<Record<SearchProviderId, string>>
  for (const id of allProviderIds()) {
    if (SEARCH_PROVIDERS[id].requiresKey) keys[id] = ''
  }
  return { provider: 'brave', keys }
}

// —— 对外 API ——

/** 从 localStorage 加载配置 */
export function loadSearchGlobalConfig(): SearchGlobalConfig {
  try {
    const raw = localStorage.getItem(SEARCH_CONFIG_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SearchGlobalConfig>
      const base = defaultGlobalConfig()
      if (parsed.provider && allProviderIds().includes(parsed.provider)) {
        base.provider = parsed.provider
      }
      if (parsed.keys && typeof parsed.keys === 'object') {
        for (const id of allProviderIds()) {
          const k = parsed.keys[id]
          if (typeof k === 'string') base.keys[id] = k
        }
      }
      return base
    }
  } catch {
    // fall through
  }
  return defaultGlobalConfig()
}

/** 保存配置 */
export function saveSearchGlobalConfig(cfg: SearchGlobalConfig): void {
  try {
    localStorage.setItem(SEARCH_CONFIG_KEY, JSON.stringify(cfg))
  } catch {
    // 静默失败
  }
}

/** 读某个 provider 的 Key */
export function readSearchProviderKey(id: SearchProviderId): string {
  const cfg = loadSearchGlobalConfig()
  return cfg.keys[id] ?? ''
}

/** 获取当前选中的 provider（没有配置 → 默认 duckduckgo 兜底） */
export function getSelectedSearchProvider(): SearchProviderId {
  const cfg = loadSearchGlobalConfig()
  return cfg.provider
}

/** 所有需要 Key 的 provider id */
export function getKeyRequiredProviderIds(): SearchProviderId[] {
  return allProviderIds().filter(id => SEARCH_PROVIDERS[id].requiresKey)
}

/** 所有不需要 Key 的 provider id */
export function getFreeProviderIds(): SearchProviderId[] {
  return allProviderIds().filter(id => !SEARCH_PROVIDERS[id].requiresKey)
}

// ============================================================
//  统一搜索结果类型 —— 所有 Provider 都 normalize 成这两个接口
// ============================================================

/** 单条搜索结果（resultsOutput 的 items 元素） */
export interface SearchResult {
  /** 结果标题 */
  title: string
  /** 目标 URL */
  url: string
  /** 给 LLM 消费的内容：provider 返回的 snippet / AI 提取的相关片段 / 摘要 */
  content: string
  /** 相关性分数（0-1，可选；Provider 没有就不填） */
  score?: number
  /** 发布日期（ISO 字符串，可选） */
  publishedDate?: string
  /** 站点/域名名（可选） */
  siteName?: string
  /** Provider 特有字段透传（可选；不影响 LLM 消费） */
  extra?: Record<string, unknown>
}

/** 搜索元信息（metaOutput 的 value） */
export interface SearchMeta {
  /** 原始查询词 */
  query: string
  /** 用的哪家 provider */
  provider: string
  /** 实际返回了几条结果 */
  count: number
  /** 是否因 count 限制截断了实际结果 */
  truncated?: boolean
  /** Tavily / Perplexity Sonar 才有：Provider 已替 LLM 综合好的答案 */
  answer?: string
  /** 搜索耗时（ms，可选） */
  durationMs?: number
  /** 错误信息（搜索失败时填；成功时 undefined） */
  error?: string
}

/** Provider 适配接口 —— 每家 Provider 实现它 */
export interface SearchProvider {
  /** Provider id（对应 SEARCH_PROVIDERS 的 key） */
  readonly id: SearchProviderId
  /**
   * 执行搜索并 normalize。
   * @param signal 可选的 AbortSignal——节点销毁 / 取消时 abort 掉 in-flight 的 fetch
   */
  search(query: string, count: number, key?: string, signal?: AbortSignal): Promise<SearchResult[]>
}

// —— 静态 import 所有已实现的 adapter（ESM 环境不能用 require） ——
import { braveAdapter } from '../main/nodePlugin/SearchNode/providers/brave'
import { duckduckgoAdapter } from '../main/nodePlugin/SearchNode/providers/duckduckgo'
import { wikipediaAdapter } from '../main/nodePlugin/SearchNode/providers/wikipedia'
import { tavilyAdapter } from '../main/nodePlugin/SearchNode/providers/tavily'

/** 根据 id 构造对应 adapter（未实现的 provider 返回 null） */
export function createSearchProvider(id: SearchProviderId): SearchProvider | null {
  switch (id) {
    case 'brave':     return braveAdapter
    case 'duckduckgo': return duckduckgoAdapter
    case 'wikipedia':  return wikipediaAdapter
    case 'tavily':     return tavilyAdapter
    default:           return null
  }
}
