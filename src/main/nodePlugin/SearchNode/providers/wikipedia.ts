/**
 * Wikipedia REST API — Adapter
 *
 * 完全免费、无需 Key。但不是通用搜索引擎——只能查维基词条。
 * 用两步查询：先搜 /v1/search/{query} 拿到候选词条列表，再逐个调 /v1/page/summary/{title} 拿详情。
 *
 * 文档：https://www.mediawiki.org/wiki/REST_API
 */

import type { SearchProvider, SearchResult } from '../../../../shared/searchProviders'

const WIKI_SEARCH = 'https://en.wikipedia.org/api/rest_v1/page/title/'
const WIKI_SUMMARY = 'https://en.wikipedia.org/api/rest_v1/page/summary/'

const STRIP_TAGS = /<[^>]+>/g

interface WikiSearchResp {
  // page/title 是 exact match 的候选
  batchcomplete?: string
  query?: {
    search?: Array<{
      title: string
      pageid: number
      snippet?: string
    }>
  }
}

interface WikiSummaryResp {
  type?: string
  title?: string
  canonicalurl?: string
  extract?: string
  extract_html?: string
  description?: string
  description_source?: string
  timestamp?: string
  pageid?: number
}

function stripHtml(html: string): string {
  return html.replace(STRIP_TAGS, '').replace(/\s+/g, ' ').trim()
}

export const wikipediaAdapter: SearchProvider = {
  id: 'wikipedia',

  async search(query: string, count: number): Promise<SearchResult[]> {
    // Step 1: 用 MediaWiki action API 搜词条（REST v1 没有专门的 search endpoint）
    const searchUrl =
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}` +
      `&srlimit=${Math.min(count, 10)}&format=json&srprop=snippet&utf8=1`

    const searchResp = await fetch(searchUrl)
    if (!searchResp.ok) {
      throw new Error(`Wikipedia search HTTP ${searchResp.status}`)
    }
    const searchData = (await searchResp.json()) as {
      query?: { search?: Array<{ title: string; pageid: number; snippet?: string }> }
    }

    const candidates = searchData.query?.search ?? []
    if (candidates.length === 0) return []

    // Step 2: 并行调 summary endpoint 拿详情
    const results: SearchResult[] = []

    const summaryPromises = candidates.slice(0, count).map(async (c) => {
      try {
        const summaryUrl = WIKI_SUMMARY + encodeURIComponent(c.title.replace(/ /g, '_'))
        const r = await fetch(summaryUrl)
        if (!r.ok) return null
        const data = (await r.json()) as WikiSummaryResp
        return data
      } catch {
        return null
      }
    })

    const summaries = await Promise.all(summaryPromises)

    for (let i = 0; i < candidates.length && results.length < count; i++) {
      const summary = summaries[i]
      const candidate = candidates[i]

      if (!summary) {
        // summary 拿不到就用搜索 snippet 兜底
        const snippet = stripHtml(candidate.snippet ?? '')
        results.push({
          title: candidate.title,
          url: `https://en.wikipedia.org/wiki/${encodeURIComponent(candidate.title.replace(/ /g, '_'))}`,
          content: snippet
        })
        continue
      }

      const content = summary.extract_html
        ? stripHtml(summary.extract_html).slice(0, 500)
        : summary.description ?? ''

      results.push({
        title: summary.title ?? candidate.title,
        url: summary.canonicalurl ?? `https://en.wikipedia.org/wiki/${encodeURIComponent(candidate.title.replace(/ /g, '_'))}`,
        content,
        publishedDate: summary.timestamp,
        siteName: 'Wikipedia'
      })
    }

    return results
  }
}
