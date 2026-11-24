/**
 * SearchNode —— 联网搜索节点
 *
 * 一次搜索动作产出两个端口：
 *   resultsOutput: JsonCollectionValue → N 个 JsonValue，每个是一条 SearchResult
 *   metaOutput:    JsonValue           → SearchMeta（query / provider / count / answer / error）
 *
 * Provider 从全局设置读取（canvasdesk.search.config），节点可覆盖。
 * 已实现 adapter：brave、duckduckgo；其他 provider 选中后会在 meta.error 里提示"未实现"。
 */

import { JsonCollectionValue } from '../../engine/data/JsonCollectionValue'
import { JsonValue } from '../../engine/data/JsonValue'
import { StringValue } from '../../engine/data/StringValue'
import { InputPort } from '../../engine/port/InputPort'
import { MethodPort } from '../../engine/port/MethodPort'
import { OutputPort } from '../../engine/port/OutputPort'
import { Node } from '../../engine/node/Node'
import {
  createSearchProvider,
  getSelectedSearchProvider,
  readSearchProviderKey,
  SEARCH_PROVIDERS,
  type SearchMeta,
  type SearchProviderId,
  type SearchResult
} from '../../../shared/searchProviders'

/** 节点状态：UI 据此决定按钮可点 / 结果区样式 */
export type SearchStatus = 'idle' | 'running' | 'done' | 'error'

/** OutputPort label（多语言） */
const RESULTS_LABEL = {
  zh: '搜索结果',
  en: 'Results',
  ja: '検索結果',
  ko: '검색 결과',
  es: 'Resultados',
  ar: 'نتائج',
  fr: 'Résultats',
  pt: 'Resultados',
  ru: 'Результаты',
  hi: 'परिणाम',
  id: 'Hasil',
  de: 'Ergebnisse',
  vi: 'Kết quả',
  tr: 'Sonuçlar',
  it: 'Risultati'
} as const

const META_LABEL = {
  zh: '元信息',
  en: 'Meta',
  ja: 'メタ情報',
  ko: '메타 정보',
  es: 'Meta',
  ar: 'البيانات الوصفية',
  fr: 'Méta',
  pt: 'Meta',
  ru: 'Мета',
  hi: 'मेटा',
  id: 'Meta',
  de: 'Meta',
  vi: 'Meta',
  tr: 'Meta',
  it: 'Meta'
} as const

export class SearchNode extends Node {
  static readonly TYPE = 'search'
  readonly type = SearchNode.TYPE

  // —— 端口 ——

  /** 方法端口：手动触发搜索 */
  readonly runPort = new MethodPort('run', {
    label: {
      zh: '搜索', en: 'Search', ja: '検索', ko: '검색',
      es: 'Buscar', ar: 'بحث', fr: 'Rechercher', pt: 'Pesquisar',
      ru: 'Поиск', hi: 'खोजें', id: 'Cari', de: 'Suchen',
      vi: 'Tìm kiếm', tr: 'Ara', it: 'Cerca'
    }
  })

  /** 输入端口：上游 commit 搜索词 → 触发执行 */
  readonly queryInput = new InputPort('query', {
    accepts: [StringValue],
    label: { zh: '搜索词', en: 'Query', ja: '検索語', ko: '검색어' }
  })

  /** 输出端口：搜索结果集合（N 个 SearchResult） */
  readonly resultsOutput = new OutputPort('results', JsonCollectionValue, RESULTS_LABEL)

  /** 输出端口：搜索元信息（SearchMeta） */
  readonly metaOutput = new OutputPort('meta', JsonValue, META_LABEL)

  // —— 持久化字段 ——

  /** 内置搜索词（queryInput 没值时用这个） */
  private _query = ''

  /** 返回结果数量（1-20） */
  private _count = 5

  /** Provider 覆盖（空串 = 读全局设置） */
  private _providerOverride: SearchProviderId | '' = ''

  // —— 运行时状态 ——

  private _status: SearchStatus = 'idle'
  private _lastError = ''
  private _lastProvider = ''
  private _lastQuery = ''
  private _lastCount = 0
  private _running = false

  constructor(id: string) {
    super(id)
    this.addInput(this.queryInput)
    this.addMethod(this.runPort)
    this.addOutput(this.resultsOutput)
    this.addOutput(this.metaOutput)
    this.runPort.onTrigger(() => { void this.runOnce() })
    this.setBox(235, 160)
  }

  isPositionAcceptFileDrop(_relativeX: number, _relativeY: number): boolean { return false }
  onFileDrop(_sourcePath: string): void { /* 不处理 */ }

  /** queryInput 上游 commit → 刷新状态，不自动执行；由用户点按钮触发 */
  inputPortReceiveValue(_ports: InputPort[]): void {
    this.notifyChanged()
  }

  // —— 公共 getter ——

  get query(): string { return this._query }
  get count(): number { return this._count }
  get providerOverride(): SearchProviderId | '' { return this._providerOverride }
  get status(): SearchStatus { return this._status }
  get lastError(): string { return this._lastError }
  get lastProvider(): string { return this._lastProvider }
  get lastQuery(): string { return this._lastQuery }
  get lastCount(): number { return this._lastCount }

  /** 最终使用的 provider id（override → 全局 → duckduckgo 兜底） */
  get effectiveProvider(): SearchProviderId {
    if (this._providerOverride && SEARCH_PROVIDERS[this._providerOverride]) return this._providerOverride
    try {
      return getSelectedSearchProvider()
    } catch {
      return 'duckduckgo'
    }
  }

  // —— 公共 setter（notifyChanged） ——

  setQuery(v: string): void {
    if (this._query === v) return
    this._query = v
    this.notifyChanged()
  }

  setCount(v: number): void {
    const clamped = Math.max(1, Math.min(20, Math.round(v)))
    if (this._count === clamped) return
    this._count = clamped
    this.notifyChanged()
  }

  setProviderOverride(v: SearchProviderId | ''): void {
    if (this._providerOverride === v) return
    this._providerOverride = v
    this.notifyChanged()
  }

  // —— 触发执行 ——

  /** 用户点击 MethodPort 按钮 / render.vue 里点搜索按钮 */
  run(): void {
    void this.runOnce()
  }

  /**
   * 执行搜索：beginRun → 搜索 → commit → completeRun/failRun → notifyChanged
   *
   * 触发源：
   *   1) queryInput.commit → 上游节点 commit 了搜索词 → 自动用它执行
   *   2) runPort.runOnce()   → 用户手动点按钮 → 用节点内置 query 或 queryInput 的值
   */
  async runOnce(): Promise<void> {
    console.log('[SearchNode] runOnce called, _running=', this._running, '_query=', JSON.stringify(this._query))
    console.log('[SearchNode] queryInput.value=', this.queryInput.value.length, 'items', this.queryInput.value.map(v => v?.constructor?.name + ':' + String((v as any)?.value ?? '<null>')))
    if (this._running) return
    this._running = true

    // —— 1. 确定搜索词 ——
    let query = ''

    // 优先 queryInput 上游最近一次 commit 的值
    const [upstream] = this.queryInput.value
    console.log('[SearchNode] upstream=', upstream ? upstream.constructor.name : 'undefined', 'instanceof StringValue?', upstream instanceof StringValue)
    if (upstream instanceof StringValue && !upstream.isNull && upstream.value?.trim()) {
      query = upstream.value.trim()
      console.log('[SearchNode] query from upstream:', query)
    }

    // 再退回节点内置
    if (!query) query = this._query.trim()
    console.log('[SearchNode] final query=', JSON.stringify(query))

    if (!query) {
      this._status = 'error'
      this._lastError = '搜索词为空，请填写节点内置搜索词或连接上游节点 commit 搜索词'
      this._running = false
      this.notifyChanged()
      this.commitMeta({
        query: '', provider: '', count: 0, error: this._lastError
      })
      return
    }

    // —— 2. 确定 provider ——
    const providerId = this.effectiveProvider
    const preset = SEARCH_PROVIDERS[providerId]

    // —— 3. 构造 adapter ——
    const adapter = createSearchProvider(providerId)
    if (!adapter) {
      this._status = 'error'
      this._lastError = `Provider "${preset.label}" 适配器未实现，当前只有 Brave 和 DuckDuckGo HTML 可用。请切换 provider。`
      this._running = false
      this.notifyChanged()
      this.commitMeta({
        query, provider: providerId, count: this._count, error: this._lastError
      })
      return
    }

    const key = preset.requiresKey ? readSearchProviderKey(providerId) : undefined
    if (preset.requiresKey && !key) {
      this._status = 'error'
      this._lastError = `Provider "${preset.label}" 需要 API Key，请在全局设置 → 联网搜索 中填入`
      this._running = false
      this.notifyChanged()
      this.commitMeta({
        query, provider: providerId, count: this._count, error: this._lastError
      })
      return
    }

    // —— 4. 执行 ——
    this._status = 'running'
    this._lastError = ''
    this._lastQuery = query
    this._lastCount = this._count
    this._lastProvider = providerId
    this.notifyChanged()

    const t0 = performance.now()
    let results: SearchResult[]
    let err: string | undefined

    try {
      results = await adapter.search(query, this._count, key)
    } catch (e) {
      results = []
      err = e instanceof Error ? e.message : String(e)
    }
    const durationMs = Math.round(performance.now() - t0)

    if (err) {
      this._status = 'error'
      this._lastError = err
    } else {
      this._status = 'done'
      this._lastError = ''
    }

    // —— 5. commit 两个端口 ——
    this.commitResults(results)
    this.commitMeta({
      query,
      provider: providerId,
      count: results.length,
      truncated: results.length >= this._count,
      durationMs,
      error: err
    })

    this._running = false
    this.notifyChanged()
  }

  // —— commit 辅助 ——

  private commitResults(results: SearchResult[]): void {
    const items = results.map(r => new JsonValue(r))
    const collection = new JsonCollectionValue(items)
    this.resultsOutput.commit(collection, { force: true })
  }

  private commitMeta(meta: SearchMeta): void {
    this.metaOutput.commit(new JsonValue(meta), { force: true })
  }

  // —— 持久化 ——

  override getSaveDataByState(): Record<string, unknown> {
    return {
      ...super.getSaveDataByState(),
      q: this._query,
      c: this._count,
      p: this._providerOverride
    }
  }

  override initStateBySaveData(state: Record<string, unknown>): void {
    super.initStateBySaveData(state)
    if (typeof state.q === 'string') this._query = state.q
    if (typeof state.c === 'number') this._count = Math.max(1, Math.min(20, state.c))
    if (typeof state.p === 'string') this._providerOverride = state.p as SearchProviderId | ''
  }
}
