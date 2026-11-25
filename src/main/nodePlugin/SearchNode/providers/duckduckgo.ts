/**
 * DuckDuckGo HTML — 免费兜底 Adapter
 *
 * 无需 Key，直接 fetch html.duckduckgo.com/html/?q=xxx
 *
 * ⚠️ 反爬风险：高频会被验证码拦截，只能低 QPS 兜底用。
 *    作为零配置 fallback，在 Electron renderer 里因为带完整浏览器 UA，
 *    反爬比服务端 HTTP 请求宽松一些。
 */

import type { SearchProvider, SearchResult } from '../../../../shared/searchProviders'

const RESULT_SELECTOR = /class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g
const SNIPPET_SELECTOR = /class="result__snippet"[^>]*>([\s\S]*?)<\/a>/g
const STRIP_TAGS = /<[^>]+>/g

function stripHtmlTags(html: string): string {
  return html.replace(STRIP_TAGS, '').replace(/\s+/g, ' ').trim()
}

export const duckduckgoAdapter: SearchProvider = {
  id: 'duckduckgo',

  async search(query: string, count: number, _key?: string, signal?: AbortSignal): Promise<SearchResult[]> {
    const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`

    const resp = await fetch(url, {
      method: 'GET',
      headers: {
        // 伪装成 Chrome，否则 DuckDuckGo 直接返回验证码
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
      },
      signal
    })

    if (!resp.ok) {
      throw new Error(`DuckDuckGo HTTP ${resp.status}`)
    }

    const html = await resp.text()

    // 检测是否被反爬拦截（验证码页面）
    if (html.includes('Please complete the following challenge') || html.includes('duckduckgo.com/challenge')) {
      throw new Error('DuckDuckGo 触发反爬验证，请换 Brave/Tavily 等需要 Key 的 provider')
    }

    // 正则解析 result 列表
    const results: SearchResult[] = []
    const snippets: string[] = []

    // 先提取所有 snippet
    let sm: RegExpExecArray | null
    while ((sm = SNIPPET_SELECTOR.exec(html)) !== null) {
      snippets.push(stripHtmlTags(sm[1]))
    }

    // 再提取标题 + URL
    let i = 0
    let m: RegExpExecArray | null
    while ((m = RESULT_SELECTOR.exec(html)) !== null && i < count) {
      const href = m[1]
      const title = stripHtmlTags(m[2])

      // DuckDuckGo 的 result__a href 通常是绝对 URL；如果是跳转链接（以 //duckduckgo.com/l/?uddg= 开头）
      // 则需要解码 uddg 参数
      let realUrl = href
      if (href.startsWith('//duckduckgo.com/l/?uddg=')) {
        try {
          const u = new URL('https:' + href)
          const uddg = u.searchParams.get('uddg')
          if (uddg) realUrl = decodeURIComponent(uddg)
        } catch {
          // 解析失败就用原 href
        }
      }

      if (title && realUrl) {
        results.push({
          title,
          url: realUrl,
          content: snippets[i] ?? ''
        })
      }
      i++
    }

    return results
  }
}
