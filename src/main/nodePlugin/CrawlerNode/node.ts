import { StringValue } from '../../engine/data/StringValue'
import { JsonValue } from '../../engine/data/JsonValue'
import { InputPort } from '../../engine/port/InputPort'
import { MethodPort } from '../../engine/port/MethodPort'
import { OutputPort } from '../../engine/port/OutputPort'
import { Node } from '../../engine/node/Node'

/** 提取模式 */
export type ExtractMode = 'text' | 'html' | 'attr'

/** 爬虫状态（UI 据此决定按钮可点 / 结果区样式） */
export type CrawlerStatus = 'idle' | 'running' | 'done' | 'error'

/** Key-Value 对，用于 Headers 和 Cookies 的可视化编辑 */
export interface KV {
  key: string
  value: string
}

/** 默认超时：毫秒 */
const DEFAULT_TIMEOUT = 15_000

/** 可用的提取模式列表（UI 下拉用） */
const ALL_MODES: readonly ExtractMode[] = ['text', 'html', 'attr']

/**
 * 爬虫节点：给一个 URL 和 CSS 选择器，主进程抓 HTML + cheerio 解析，
 * 把匹配元素按选定模式提取后以 JSON 数组输出。
 *
 * URL 支持 $1 $2 … 占位符（同 HttpRequestNode），由动态输入端口注入。
 * 输出端口 results 是 JsonValue（数组），rawHtml 是可选原始 HTML（StringValue）。
 */
export class CrawlerNode extends Node {
  static readonly TYPE = 'crawler'
  readonly type = CrawlerNode.TYPE

  /** 输出端口：提取结果数组（JSON） */
  readonly resultsOutput = new OutputPort('results', JsonValue, {
    zh: '提取结果',
    en: 'Results',
    ja: '抽出結果',
    ko: '추출 결과',
    es: 'Resultados',
    ar: 'النتائج',
    fr: 'Résultats',
    pt: 'Resultados',
    ru: 'Результаты',
    hi: 'परिणाम',
    id: 'Hasil',
    de: 'Ergebnisse',
    vi: 'Kết quả',
    tr: 'Sonuçlar',
    it: 'Risultati'
  })

  /** 输出端口：原始 HTML */
  readonly rawHtmlOutput = new OutputPort('rawHtml', StringValue, {
    zh: '原始 HTML',
    en: 'Raw HTML',
    ja: '生 HTML',
    ko: '원본 HTML',
    es: 'HTML sin procesar',
    ar: 'HTML الخام',
    fr: 'HTML brut',
    pt: 'HTML bruto',
    ru: 'Исходный HTML',
    hi: 'कच्चा HTML',
    id: 'HTML mentah',
    de: 'Roh-HTML',
    vi: 'HTML gốc',
    tr: 'Ham HTML',
    it: 'HTML grezzo'
  })

  /** 输出端口：请求失败（含重试耗尽）时的错误详情，下游可据此做容错处理 */
  readonly errorOutput = new OutputPort('error', JsonValue, {
    zh: '错误',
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

  /** 方法端口：上游 commit 任意值即触发一次抓取 */
  readonly triggerPort = new MethodPort('trigger', {
    label: {
      zh: '抓取',
      en: 'Scrape',
      ja: 'スクレイプ',
      ko: '스크레이프',
      es: 'Rastrear',
      ar: 'تتبع',
      fr: 'Extraire',
      pt: 'Raspar',
      ru: 'Собрать',
      hi: 'स्क्रैप',
      id: 'Scrape',
      de: 'Scrapen',
      vi: 'Thu thập',
      tr: 'Kazımak',
      it: 'Raccogli'
    }
  })

  // —— 持久化字段 ——

  /** URL 模板（含 $N 占位符） */
  private urlTemplate = ''

  /** CSS 选择器 */
  private selector = ''

  /** 提取模式 */
  private extractMode: ExtractMode = 'text'

  /** 当 extractMode='attr' 时要提取的属性名 */
  private attrName = ''

  /** 超时毫秒 */
  private timeoutMs = DEFAULT_TIMEOUT

  /** 自定义 Headers（Key-Value 对列表） */
  private headers: KV[] = []

  /** Cookie（Key-Value 对列表） */
  private cookies: KV[] = []

  /** 可选的自定义 User-Agent；为空时主进程用内置 Chrome UA */
  private userAgent = ''

  /** 端口 id 自增序号 */
  private portSeq = 0

  // —— 派生状态（不持久化） ——

  /** 按模板 + 当前输入值生成的最终 URL */
  private resolvedUrl = ''

  private status: CrawlerStatus = 'idle'
  private lastStatus = 0
  private lastCount = 0
  private lastError = ''
  private lastResultsPreview = ''

  constructor(id: string) {
    super(id)
    this.addOutput(this.rawHtmlOutput)
    this.addOutput(this.resultsOutput)
    this.addOutput(this.errorOutput)
    this.addMethod(this.triggerPort)
    this.triggerPort.onTrigger(() => { void this.run() })
    // 默认给一个输入端口，方便直接开用
    this.addInputPort()
    // 内容区硬约束
    this.setBox(260, 178)
  }

  /** 拖入文件落点命中本节点时被调用；本节点不接收文件，返回 false */
  isPositionAcceptFileDrop(_relativeX: number, _relativeY: number): boolean {
    return false
  }

  onFileDrop(_sourcePath: string): void {
    // 不处理
  }

  // —— 渲染层读的状态 ——

  /** URL 模板原文 */
  get displayUrlTemplate(): string {
    return this.urlTemplate
  }

  /** 最终 URL */
  get displayResolvedUrl(): string {
    return this.resolvedUrl
  }

  /** CSS 选择器 */
  get displaySelector(): string {
    return this.selector
  }

  /** 当前提取模式 */
  get displayExtractMode(): ExtractMode {
    return this.extractMode
  }

  /** 可用模式列表 */
  get availableModes(): readonly ExtractMode[] {
    return ALL_MODES
  }

  /** 属性名 */
  get displayAttrName(): string {
    return this.attrName
  }

  /** 超时毫秒 */
  get displayTimeout(): number {
    return this.timeoutMs
  }

  /** Headers 列表（返回副本，外部不能直接改内部数组） */
  get displayHeaders(): KV[] {
    return this.headers.map((h) => ({ ...h }))
  }

  /** Cookies 列表（返回副本） */
  get displayCookies(): KV[] {
    return this.cookies.map((c) => ({ ...c }))
  }

  /** 输入端口数量 */
  get inputCount(): number {
    return this.inputPorts.length
  }

  get displayStatus(): CrawlerStatus {
    return this.status
  }

  get displayLastStatus(): number {
    return this.lastStatus
  }

  get displayLastCount(): number {
    return this.lastCount
  }

  get displayLastError(): string {
    return this.lastError
  }

  /** 结果预览（前 200 字符） */
  get displayLastResultsPreview(): string {
    return this.lastResultsPreview
  }

  /** 提取模式是否需要 attrName */
  get modeNeedsAttr(): boolean {
    return this.extractMode === 'attr'
  }

  // —— 用户操作 ——

  /** 设置 URL 模板 */
  setUrlTemplate(text: string): void {
    if (text === this.urlTemplate) return
    this.urlTemplate = text
    this.recompute()
    this.notifyChanged()
  }

  /** 设置 CSS 选择器 */
  setSelector(text: string): void {
    if (text === this.selector) return
    this.selector = text
    this.notifyChanged()
  }

  /** 设置提取模式 */
  setExtractMode(mode: ExtractMode): void {
    if (mode === this.extractMode) return
    this.extractMode = mode
    this.notifyChanged()
  }

  /** 设置属性名 */
  setAttrName(text: string): void {
    if (text === this.attrName) return
    this.attrName = text
    this.notifyChanged()
  }

  /** 设置超时 */
  setTimeoutMs(ms: number): void {
    const clamped = Math.max(1000, Math.min(600_000, Math.round(ms)))
    if (clamped === this.timeoutMs) return
    this.timeoutMs = clamped
    this.notifyChanged()
  }

  /** Headers — 追加一行 */
  addHeader(): void {
    this.headers.push({ key: '', value: '' })
    this.notifyChanged()
  }

  /** Headers — 删除指定索引 */
  removeHeader(i: number): void {
    if (i < 0 || i >= this.headers.length) return
    this.headers.splice(i, 1)
    this.notifyChanged()
  }

  /** Headers — 设置 key */
  setHeaderKey(i: number, key: string): void {
    if (i < 0 || i >= this.headers.length || this.headers[i].key === key) return
    this.headers[i].key = key
    this.notifyChanged()
  }

  /** Headers — 设置 value */
  setHeaderValue(i: number, value: string): void {
    if (i < 0 || i >= this.headers.length || this.headers[i].value === value) return
    this.headers[i].value = value
    this.notifyChanged()
  }

  /** Cookies — 追加一行 */
  addCookie(): void {
    this.cookies.push({ key: '', value: '' })
    this.notifyChanged()
  }

  /** Cookies — 删除指定索引 */
  removeCookie(i: number): void {
    if (i < 0 || i >= this.cookies.length) return
    this.cookies.splice(i, 1)
    this.notifyChanged()
  }

  /** Cookies — 设置 key */
  setCookieKey(i: number, key: string): void {
    if (i < 0 || i >= this.cookies.length || this.cookies[i].key === key) return
    this.cookies[i].key = key
    this.notifyChanged()
  }

  /** Cookies — 设置 value */
  setCookieValue(i: number, value: string): void {
    if (i < 0 || i >= this.cookies.length || this.cookies[i].value === value) return
    this.cookies[i].value = value
    this.notifyChanged()
  }

  /** User-Agent 读取 */
  get displayUserAgent(): string {
    return this.userAgent
  }

  /** 设置 User-Agent（空串用主进程默认） */
  setUserAgent(text: string): void {
    if (text === this.userAgent) return
    this.userAgent = text
    this.notifyChanged()
  }

  /**
   * 从一条 curl 命令字符串导入配置。
   * 成功返回 null；失败返回错误提示。会自动回填：
   * - URL（模板）
   * - Headers（KV[]）
   * - Cookies（KV[]）
   * - User-Agent（如果 curl 里有）
   *
   * 支持的 curl 语法：
   * - curl URL / curl --url URL / curl -X GET URL
   * - -H / --header 'Name: Value'
   * - -b / --cookie 'a=1; b=2'
   * - -A / --user-agent '...'
   * - 单引号 / 双引号 / 反引号 / 反斜杠转义 / 多行反斜杠续行
   */
  importFromCurl(raw: string): string | null {
    const tokens = this.tokenizeCurl(raw)
    if (tokens.length === 0) return 'curl 命令为空'

    const newHeaders: KV[] = []
    const newCookies: KV[] = []
    let newUrl = ''
    let newUA = ''

    let i = 0
    while (i < tokens.length) {
      const t = tokens[i]

      // —— URL ——
      if (t === '--url') {
        i++
        if (i < tokens.length) newUrl = tokens[i]
      } else if (/^https?:\/\//i.test(t)) {
        // 裸的 URL token，且当前不在某个 flag 等待值的位置
        if (!newUrl) newUrl = t
      } else if (t === '-X' || t === '--request' || t === '-A' || t === '--user-agent'
        || t === '-b' || t === '--cookie' || t === '-H' || t === '--header'
        || t === '-e' || t === '--referer' || t === '--data' || t === '-d'
        || t === '-G' || t === '--get' || t === '-I' || t === '--head'
        || t === '-s' || t === '--silent' || t === '-L' || t === '--location'
        || t === '-v' || t === '--verbose' || t === '--insecure' || t === '-k') {
        // flag：-X -A -b -H -e 带值；-G -I -s -L -v -k 是开关
        switch (t) {
          case '-A':
          case '--user-agent':
            i++
            if (i < tokens.length) newUA = tokens[i]
            break
          case '-b':
          case '--cookie': {
            i++
            if (i < tokens.length) this.splitCookiesInto(tokens[i], newCookies)
            break
          }
          case '-H':
          case '--header': {
            i++
            if (i < tokens.length) {
              const h = tokens[i]
              const m = h.match(/^([^:]+):\s*(.*)$/)
              if (m) {
                const name = m[1]!.trim()
                const value = m[2]!.trim()
                // Cookie 和 User-Agent 单独拎出来
                if (name.toLowerCase() === 'cookie') {
                  this.splitCookiesInto(value, newCookies)
                } else if (name.toLowerCase() === 'user-agent' && !newUA) {
                  newUA = value
                } else {
                  newHeaders.push({ key: name, value })
                }
              } else {
                // 没有冒号的 header 行，原样放进去
                newHeaders.push({ key: h.trim(), value: '' })
              }
            }
            break
          }
          // -X / --request、--data / -d、-e / --referer 等我们不关心的 flag
          default:
            // 如果这个 flag 带值就跳过下一个 token
            if (['-X', '--request', '-e', '--referer', '--data', '-d', '--data-binary', '--data-urlencode'].includes(t)) {
              i++
            }
            break
        }
      }
      // 其他 token 忽略

      i++
    }

    // —— 没拿到 URL 也算解析成功，但提示用户 ——
    if (!newUrl) return '未在 curl 中识别到 URL'

    // —— 应用到节点 ——
    // 只在解析到新 UA 时覆盖；否则保持原值
    if (newUA) this.userAgent = newUA
    this.urlTemplate = newUrl
    this.headers = newHeaders
    this.cookies = newCookies
    // 确保 URL 里的占位符（不太可能，但保险）不会触发重算报错
    this.recompute()
    this.notifyChanged()
    return null
  }

  /**
   * 把 cookie 字符串 "a=1; b=2; c" 拆进 out 数组（不会清空 out）。
   */
  private splitCookiesInto(cookieStr: string, out: KV[]): void {
    cookieStr
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean)
      .forEach((pair) => {
        const eq = pair.indexOf('=')
        if (eq < 0) {
          out.push({ key: pair, value: '' })
        } else {
          out.push({ key: pair.slice(0, eq).trim(), value: pair.slice(eq + 1).trim() })
        }
      })
  }

  /**
   * 简易 shell 分词器：处理 'single' / "double" / `backtick` 引号、\ 转义、行尾 \ 续行。
   * 只覆盖 curl 复制粘贴场景，不追求 100% POSIX 兼容。
   */
  private tokenizeCurl(raw: string): string[] {
    // 行尾 \ + 换行 → 去掉（curl 多行续行）
    const src = raw.replace(/\\[ \t]*\r?\n/g, ' ')
    const out: string[] = []
    let buf = ''
    let inSingle = false
    let inDouble = false
    let inBacktick = false
    let i = 0

    const isQuoteStart = (c: string): boolean => {
      return !inSingle && !inDouble && !inBacktick
        && (c === "'" || c === '"' || c === '`')
    }

    while (i < src.length) {
      const c = src[i]!

      if (isQuoteStart(c)) {
        // 进入引号（吃掉引号字符本身）
        if (c === "'") inSingle = true
        else if (c === '"') inDouble = true
        else inBacktick = true
        i++
        continue
      }

      if (inSingle && c === "'") {
        inSingle = false
        i++
        continue
      }
      if (inDouble && c === '"') {
        inDouble = false
        i++
        continue
      }
      if (inBacktick && c === '`') {
        inBacktick = false
        i++
        continue
      }

      // 反斜杠转义：引号内保留 \ 后的字符；引号外只在 \" \' \\ \$ \` 等少数场景转义
      if (c === '\\' && i + 1 < src.length) {
        const next = src[i + 1]!
        if (inSingle) {
          // 单引号里除了单引号本身什么都不转义，\ 是字面量
          buf += c
        } else {
          buf += next
          i += 2
          continue
        }
        i++
        continue
      }

      // 空白 + 不在引号内 → token 边界
      if (!inSingle && !inDouble && !inBacktick && /\s/.test(c)) {
        if (buf.length > 0) {
          out.push(buf)
          buf = ''
        }
        i++
        continue
      }

      buf += c
      i++
    }

    if (buf.length > 0) out.push(buf)
    return out
  }

  /** 追加一个输入端口 */
  addInputPort(): void {
    this.portSeq += 1
    const port = new InputPort(`p${this.portSeq}`, {
      accepts: [StringValue],
      label: { zh: `$${this.inputPorts.length + 1}`, en: `$${this.inputPorts.length + 1}` }
    })
    this.addInput(port)
    this.recompute()
  }

  /** 移除末尾输入端口；至少保留 1 个 */
  removeLastInputPort(): void {
    if (this.inputPorts.length <= 1) return
    const last = this.inputPorts[this.inputPorts.length - 1]
    if (!last) return
    this.removeInput(last)
    this.recompute()
  }

  /** 任一输入到达 → 检测所有端口是否占满，满了自动加一个；然后重算 URL */
  inputPortReceiveValue(_ports: InputPort[]): void {
    if (this.allPortsFull()) {
      this.addInputPort()
    }
    this.recompute()
    this.notifyChanged()
  }

  /** 是否所有输入端口都已被连边占用 */
  private allPortsFull(): boolean {
    if (this.inputPorts.length === 0) return false
    return this.inputPorts.every((p) => p.incomingEdgeCount > 0)
  }

  /** 把模板里的 $1 $2 $3 … 按输入端口当前值替换掉 */
  private replacePlaceholders(text: string): string {
    return text.replace(/\$\$|\$(\d+)/g, (_match, digits: string | undefined) => {
      if (digits === undefined) return '$'
      const index = Number(digits) - 1
      const port = this.inputPorts[index]
      if (!port) return ''
      const [first] = port.value
      return first instanceof StringValue && !first.isNull ? first.value! : ''
    })
  }

  /** 重算 URL 的占位符替换结果 */
  private recompute(): void {
    this.resolvedUrl = this.replacePlaceholders(this.urlTemplate)
  }

  /**
   * 把 KV[] 列表序列化成 Record<string, string>（渲染进程发给主进程前用）。
   * 空 key 的行会被忽略，最后一个重复 key 会覆盖之前的。
   */
  private serializeHeaders(): Record<string, string> | undefined {
    const out: Record<string, string> = {}
    let any = false
    for (const h of this.headers) {
      const k = h.key.trim()
      if (!k) continue
      out[k] = h.value
      any = true
    }
    return any ? out : undefined
  }

  /**
   * 把 Cookies KV[] 序列化成 "a=1; b=2" 字符串。
   * 空 key 的行会被忽略。
   */
  private serializeCookies(): string | undefined {
    const parts: string[] = []
    for (const c of this.cookies) {
      const k = c.key.trim()
      if (!k) continue
      parts.push(`${k}=${c.value}`)
    }
    return parts.length > 0 ? parts.join('; ') : undefined
  }

  /**
   * 执行抓取。UI 的「抓取」按钮 / MethodPort trigger 都会调这里。
   */
  async run(): Promise<void> {
    // eslint-disable-next-line no-console
    console.log('[CrawlerNode] run() START', { id: this.id, urlTemplate: this.urlTemplate, selector: this.selector, mode: this.extractMode })

    // 跑之前强制重算一次 URL
    this.recompute()

    // strip 首尾的反引号 / 引号，避免用户从 Markdown 里复制粘贴进来
    const url = this.resolvedUrl.trim().replace(/^[`"'\s]+|[`"'\s]+$/g, '')
    if (!url) {
      // eslint-disable-next-line no-console
      console.warn('[CrawlerNode] run() ABORT: URL empty')
      this.status = 'error'
      this.lastError = 'URL 不能为空'
      this.lastStatus = 0
      this.lastCount = 0
      this.lastResultsPreview = ''
      this.errorOutput.commit(new JsonValue({
        ok: false,
        stage: 'validation',
        url: this.resolvedUrl,
        error: 'URL 不能为空',
        timestamp: Date.now()
      }), { force: true })
      this.notifyChanged()
      return
    }
    if (!this.selector.trim() && this.extractMode === 'attr') {
      this.status = 'error'
      this.lastError = '属性名不能为空（提取模式为 attr 时）'
      this.lastStatus = 0
      this.lastCount = 0
      this.lastResultsPreview = ''
      this.errorOutput.commit(new JsonValue({
        ok: false,
        stage: 'validation',
        url,
        error: '属性名不能为空（提取模式为 attr 时）',
        timestamp: Date.now()
      }), { force: true })
      this.notifyChanged()
      return
    }

    // 上一次还没跑完就不重复触发
    if (this.status === 'running') {
      // eslint-disable-next-line no-console
      console.warn('[CrawlerNode] run() SKIP: already running')
      return
    }

    // 序列化 headers / cookies
    const parsedHeaders = this.serializeHeaders()
    const cookieStr = this.serializeCookies()

    this.status = 'running'
    this.lastStatus = 0
    this.lastCount = 0
    this.lastError = ''
    this.lastResultsPreview = ''
    this.notifyChanged()

    // eslint-disable-next-line no-console
    console.log('[CrawlerNode] IPC scrape CALL', { url, selector: this.selector.trim(), mode: this.extractMode, hasHeaders: !!parsedHeaders, timeout: this.timeoutMs })

    let result:
      | { ok: true; status: number; count: number; results: unknown[]; rawHtml?: string }
      | { ok: false; error: string }
    try {
      // @ts-ignore — 渲染进程里 window.crawlerApi 一定存在
      result = await window.crawlerApi.scrape({
        url,
        headers: parsedHeaders,
        cookie: cookieStr,
        timeout: this.timeoutMs,
        selector: this.selector.trim(),
        extractMode: this.extractMode,
        attrName: this.extractMode === 'attr' ? this.attrName.trim() : undefined,
        includeRawHtml: true,  // 始终让主进程返回 rawHtml，简化下游取值
        userAgent: this.userAgent.trim() || undefined
      })
    } catch (err) {
      result = { ok: false, error: err instanceof Error ? err.message : String(err) }
    }

    // eslint-disable-next-line no-console
    console.log('[CrawlerNode] IPC scrape RETURN', result)

    if (result.ok) {
      this.status = 'done'
      this.lastStatus = result.status
      this.lastCount = result.count
      this.lastError = ''
      // 结果预览
      const jsonStr = JSON.stringify(result.results)
      this.lastResultsPreview = jsonStr.length > 200 ? jsonStr.slice(0, 200) + '…' : jsonStr

      // 成功时清掉 errorOutput——如果下游之前因 error 连了边，这里显式告知"这次没有错误"
      this.errorOutput.clear()

      // —— 检查输出端口下游连边情况 ——
      // eslint-disable-next-line no-console
      console.log('[CrawlerNode] resultsOutput edges:', this.resultsOutput.edges.size, 'rawHtmlOutput edges:', this.rawHtmlOutput.edges.size)

      // commit 输出
      const resultsValue = new JsonValue(result.results)
      // eslint-disable-next-line no-console
      console.log('[CrawlerNode] commit resultsOutput', { fingerprint: resultsValue.fingerprint, valueKind: resultsValue.constructor.name, edgeCount: this.resultsOutput.edges.size })
      this.resultsOutput.commit(resultsValue, {
        force: true,
      })

      // rawHtml 始终 commit——任何网址都有原始 HTML，不应该让用户开开关才能拿
      const rawValue = new StringValue(result.rawHtml ?? '')
      // eslint-disable-next-line no-console
      console.log('[CrawlerNode] commit rawHtmlOutput', { len: result.rawHtml?.length ?? 0, edgeCount: this.rawHtmlOutput.edges.size })
      this.rawHtmlOutput.commit(rawValue)
      this.completeRun()
    } else {
      this.status = 'error'
      this.lastStatus = 0
      this.lastCount = 0
      this.lastError = result.error
      this.lastResultsPreview = ''
      // eslint-disable-next-line no-console
      console.error('[CrawlerNode] scrape FAILED:', result.error)
      this.errorOutput.commit(new JsonValue({
        ok: false,
        stage: 'scrape',
        url,
        error: result.error,
        timestamp: Date.now()
      }), { force: true })
      this.failRun()
    }
    this.notifyChanged()
  }

  // —— 持久化 ——

  getSaveDataByState(): Record<string, unknown> {
    return {
      ...super.getSaveDataByState(),
      urlTemplate: this.urlTemplate,
      selector: this.selector,
      extractMode: this.extractMode,
      attrName: this.attrName,
      timeoutMs: this.timeoutMs,
      headers: this.headers,
      cookies: this.cookies,
      userAgent: this.userAgent,
      inputCount: this.inputPorts.length
    }
  }

  initStateBySaveData(state: Record<string, unknown>): void {
    super.initStateBySaveData(state)

    if (typeof state.urlTemplate === 'string') this.urlTemplate = state.urlTemplate
    if (typeof state.selector === 'string') this.selector = state.selector
    if (typeof state.extractMode === 'string' && ALL_MODES.includes(state.extractMode as ExtractMode)) {
      this.extractMode = state.extractMode as ExtractMode
    }
    if (typeof state.attrName === 'string') this.attrName = state.attrName
    if (typeof state.timeoutMs === 'number') {
      this.timeoutMs = Math.max(1000, Math.min(600_000, Math.round(state.timeoutMs)))
    }

    // Headers：新格式是 KV[]；老版本存的是 headersText（JSON 字符串），做一次兼容转换
    if (Array.isArray(state.headers)) {
      this.headers = state.headers
        .filter((h): h is Record<string, unknown> => !!h && typeof h === 'object')
        .map((h) => ({
          key: typeof h.key === 'string' ? h.key : '',
          value: typeof h.value === 'string' ? h.value : ''
        }))
    } else if (typeof state.headersText === 'string' && state.headersText.trim()) {
      // 老存档里可能是 JSON object 格式 {"Accept": "xxx"} — 转成 KV[]
      try {
        const obj = JSON.parse(state.headersText) as Record<string, unknown>
        this.headers = Object.entries(obj).map(([k, v]) => ({ key: k, value: v !== null && v !== undefined ? String(v) : '' }))
      } catch {
        this.headers = []
      }
    } else {
      this.headers = []
    }

    // Cookies：新格式是 KV[]；老版本存的是 cookieText（"; " 分隔字符串）
    if (Array.isArray(state.cookies)) {
      this.cookies = state.cookies
        .filter((c): c is Record<string, unknown> => !!c && typeof c === 'object')
        .map((c) => ({
          key: typeof c.key === 'string' ? c.key : '',
          value: typeof c.value === 'string' ? c.value : ''
        }))
    } else if (typeof state.cookieText === 'string' && state.cookieText.trim()) {
      this.cookies = state.cookieText
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((pair) => {
          const eq = pair.indexOf('=')
          if (eq < 0) return { key: pair, value: '' }
          return { key: pair.slice(0, eq).trim(), value: pair.slice(eq + 1).trim() }
        })
    } else {
      this.cookies = []
    }

    if (typeof state.userAgent === 'string') this.userAgent = state.userAgent

    // 重建端口
    const wanted = typeof state.inputCount === 'number' ? Math.max(1, Math.floor(state.inputCount)) : this.inputPorts.length
    while (this.inputPorts.length > 0) {
      const p = this.inputPorts[this.inputPorts.length - 1]!
      this.removeInput(p)
    }
    for (let i = 0; i < wanted; i += 1) {
      this.addInputPort()
    }
    this.recompute()
    this.notifyChanged()
  }
}
