/**
 * Tavily Search API — Adapter
 *
 * 免费额度：1000 次/月（注册拿 tvly- 开头的 Key）
 * 文档：https://docs.tavily.com/api-reference/endpoint/search
 *
 * 接口：
 *   POST https://api.tavily.com/search
 *   Headers: Content-Type: application/json
 *   Body:
 *     { api_key, query, max_results, search_depth: 'basic'|'advanced',
 *       include_answer: true, include_raw_content: false }
 *
 * 响应：
 *   {
 *     query: string,
 *     answer?: string,
 *     results: [{
 *       title, url, content, score, published_date, raw_content?
 *     }]
 *   }
 */

import type { SearchProvider, SearchResult } from '../../../../shared/searchProviders'

export const tavilyAdapter: SearchProvider = {
  id: 'tavily',

  async search(query: string, count: number, key?: string, signal?: AbortSignal): Promise<SearchResult[]> {
    if (!key) {
      throw new Error('Tavily 需要 API Key，请在全局设置 → 联网搜索 中填入')
    }

    const resp = await fetch('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: key,
        query,
        max_results: Math.min(count, 20),
        search_depth: 'basic',
        include_answer: false,
        include_raw_content: false
      }),
      signal
    })

    if (!resp.ok) {
      const body = await resp.text().catch(() => '')
      throw new Error(`Tavily HTTP ${resp.status}: ${body.slice(0, 200)}`)
    }

    const data = (await resp.json()) as {
      results?: Array<{
        title?: string
        url?: string
        content?: string
        score?: number
        published_date?: string
      }>
    }

    return (data.results ?? [])
      .filter(r => r.title && r.url)
      .map(r => ({
        title: r.title!,
        url: r.url!,
        content: r.content ?? '',
        score: typeof r.score === 'number' ? r.score : undefined,
        publishedDate: r.published_date
      }))
  }
}
