/**
 * Brave Search API — Adapter
 *
 * 免费额度：2000 次/天（注册拿 BSAKEY-xxx 开头的 Key）
 * 文档：https://api.search.brave.com/app/documentation/web-search/query
 *
 * 接口：
 *   GET https://api.search.brave.com/res/v1/web/search?q=xxx&count=5
 *   Headers:
 *     Authorization: Bearer BSAKEY-xxx
 *     X-Subscription-Token: BSAKEY-xxx
 *     Accept: application/json
 *
 * 响应结构：
 *   { web: { results: [{ title, url, description, age, score }] } }
 */

import type { SearchProvider, SearchResult } from '../../../../shared/searchProviders'

export const braveAdapter: SearchProvider = {
  id: 'brave',

  async search(query: string, count: number, key?: string, signal?: AbortSignal): Promise<SearchResult[]> {
    if (!key) {
      throw new Error('Brave Search 需要 API Key，请在全局设置 → 联网搜索 中填入')
    }

    const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${Math.min(count, 20)}`

    const resp = await fetch(url, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${key}`,
        'X-Subscription-Token': key,
        'Accept': 'application/json'
      },
      signal
    })

    if (!resp.ok) {
      const body = await resp.text().catch(() => '')
      throw new Error(`Brave Search HTTP ${resp.status}: ${body.slice(0, 200)}`)
    }

    const data = (await resp.json()) as {
      web?: { results?: Array<{
        title?: string
        url?: string
        description?: string
        age?: string
        score?: number
      }> }
    }

    const rawResults = data?.web?.results ?? []

    return rawResults.map(r => ({
      title: r.title ?? '',
      url: r.url ?? '',
      content: r.description ?? '',
      score: typeof r.score === 'number' ? r.score : undefined,
      extra: { age: r.age }
    })).filter(r => r.title && r.url)
  }
}
