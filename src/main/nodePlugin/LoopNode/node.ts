import { ContainerNode } from '../../engine/node/ContainerNode'
import type { InputPortChangeSource } from '../../engine/node/Node'
import { InputPort } from '../../engine/port/InputPort'
import { OutputPort } from '../../engine/port/OutputPort'

// —— Value 基类 + 所有具体子类 ——
import type { Value } from '../../engine/data/Value'
import { NumberValue } from '../../engine/data/NumberValue'
import { StringValue } from '../../engine/data/StringValue'
import { BoolValue } from '../../engine/data/BoolValue'
import { JsonValue } from '../../engine/data/JsonValue'
import { FileValue } from '../../engine/data/FileValue'
import { ImgFileValue } from '../../engine/data/ImgFileValue'
import { TxtFileValue } from '../../engine/data/TxtFileValue'
import { HtmlFileValue } from '../../engine/data/HtmlFileValue'
import { VideoFileValue } from '../../engine/data/VideoFileValue'
import { JsonFileValue } from '../../engine/data/JsonFileValue'
import { PdfFileValue } from '../../engine/data/PdfFileValue'
import { AudioFileValue } from '../../engine/data/AudioFileValue'

// —— CollectionValue 基类 + 所有具体子类 ——
import { CollectionValue } from '../../engine/data/CollectionValue'
import { NumberCollectionValue } from '../../engine/data/NumberCollectionValue'
import { StringCollectionValue } from '../../engine/data/StringCollectionValue'
import { BoolCollectionValue } from '../../engine/data/BoolCollectionValue'
import { JsonCollectionValue } from '../../engine/data/JsonCollectionValue'
import { ImgFileCollectionValue } from '../../engine/data/ImgFileCollectionValue'
import { TxtFileCollectionValue } from '../../engine/data/TxtFileCollectionValue'
import { HtmlFileCollectionValue } from '../../engine/data/HtmlFileCollectionValue'
import { VideoFileCollectionValue } from '../../engine/data/VideoFileCollectionValue'
import { JsonFileCollectionValue } from '../../engine/data/JsonFileCollectionValue'
import { PdfFileCollectionValue } from '../../engine/data/PdfFileCollectionValue'
import { AudioFileCollectionValue } from '../../engine/data/AudioFileCollectionValue'
import { MixFileCollectionValue } from '../../engine/data/mixFileCollectionValue'

/** 所有 LoopNode collectionInput 接受的 CollectionValue 子类（12 种，不含 abstract 的 FileCollectionValue） */
const ALL_COLLECTION_VALUES = [
  NumberCollectionValue, StringCollectionValue, BoolCollectionValue,
  JsonCollectionValue,
  ImgFileCollectionValue, TxtFileCollectionValue,
  HtmlFileCollectionValue, VideoFileCollectionValue, JsonFileCollectionValue,
  PdfFileCollectionValue, AudioFileCollectionValue, MixFileCollectionValue
] as const

/** 所有 LoopNode callbackInput 接受的 Value 子类 */
const ALL_ITEM_VALUES = [
  NumberValue, StringValue, BoolValue, JsonValue,
  FileValue, ImgFileValue, TxtFileValue, HtmlFileValue,
  VideoFileValue, JsonFileValue, PdfFileValue, AudioFileValue
] as const

/**
 * 循环节点（LoopNode）：收到一个 CollectionValue，自动迭代其中的每个 Value，
 * 串行发给容器内的循环体子节点执行，每轮等 callback 返回，全部完成后把
 * 所有 callback 结果打包成同类型 CollectionValue 输出。
 *
 * 端口：
 *   InputPort  collection  ← CollectionValue<T>（任意子类，运行时自动识别）
 *   OutputPort index       → NumberValue（当前迭代索引，子节点可读）
 *   OutputPort call        → 动态类型 T（每次迭代 commit 原始 item）
 *   InputPort  callback    ← 任意 Value（子节点处理完返回的结果）
 *   OutputPort result      → CollectionValue<U>（自动推断 callback 结果类型）
 *
 * 运行时：
 *   collection 到了 → 开始迭代 items[i]
 *   ├── commit index + call(items[i])
 *   ├── 等 callback 回来
 *   ├── 收集结果 → 下一轮
 *   └── 全部完成 → 按 callback 结果类型打包 CollectionValue commit 到 result
 *
 * 类型自动适配：
 *   输入 StringCollectionValue → callOutput 每次传 StringValue
 *   callback 也都返回 StringValue → resultOutput 产出 StringCollectionValue
 *   callback 返回混合类型 → 兜底用 JsonCollectionValue
 */
export class LoopNode extends ContainerNode {
  static readonly TYPE = 'loop'
  readonly type = LoopNode.TYPE

  // —— 固定端口 ——

  /** 输入：任意 CollectionValue 子类 */
  readonly collectionInput = new InputPort('collection', {
    accepts: ALL_COLLECTION_VALUES,
    label: { zh: '集合 ←', en: 'Collection ←' }
  })

  /** 调试输出：当前迭代索引（0-based） */
  readonly indexOutput = new OutputPort('index', NumberValue, {
    zh: '当前轮次', en: 'Index'
  })

  /**
   * 每次迭代 commit 的原始 item（类型由 collectionInput 决定）。
   * OutputPort.commit 不校验 valueClass，所以这里 valueClass 用 JsonValue 兜底，
   * 实际 commit 时可以传任何 Value 子类。
   */
  readonly callOutput = new OutputPort('call', JsonValue, {
    zh: '调用 →', en: 'Call →'
  })

  /** 子节点处理完回调回来的结果（任意 Value 子类） */
  readonly callbackInput = new InputPort('callback', {
    accepts: ALL_ITEM_VALUES,
    label: { zh: '回调 ←', en: 'Callback ←' }
  })

  /**
   * 全部迭代完成后的汇总。类型自动从 callback 结果推断。
   * 同 callOutput，valueClass 只是 UI 展示兜底，commit 时传真实类型。
   */
  readonly resultOutput = new OutputPort('result', JsonCollectionValue, {
    zh: '结果 ↓', en: 'Result ↓'
  })

  // —— 运行时状态 ——

  /** 当前迭代索引（0-based）；非 running 态为 0 */
  private currentIndex = 0

  /** 本次迭代的 items 数组（从输入 CollectionValue 拆出来的） */
  private items: readonly Value[] = []

  /** 已收集的 callback 结果（与 currentIndex 对齐） */
  private results: Value[] = []

  /** 是否正在迭代 */
  private running = false

  constructor(id: string) {
    super(id)
    this.minBox = [140, 100]
    this.nodeWidth = 400
    this.baseHeight = 40
    this.perPortHeight = 24

    this.addInput(this.collectionInput)
    this.addOutput(this.indexOutput)
    this.addOutput(this.callOutput)
    this.addCallback(this.callbackInput)
    this.addOutput(this.resultOutput)

    this.updateBox()
  }

  // —— 渲染层读的状态 ——

  /** 当前迭代进度 */
  get displayProgress(): { current: number; total: number } {
    return { current: this.currentIndex, total: this.items.length }
  }

  // —— 核心：运行时调度 ——

  inputPortReceiveValue(ports: InputPort[], source: InputPortChangeSource): void {
    if (source !== 'receive') return
    const port = ports[0]
    if (!port) return

    // 1. CollectionValue 到了 → 启动迭代
    if (port === this.collectionInput) {
      const [col] = this.collectionInput.value
      if (col === undefined) return
      if (!(col instanceof CollectionValue)) return
      // null CollectionValue → 清空结果，不启动
      if (col.isNull || !col.items) {
        this.resultOutput.clear()
        return
      }
      this.startLoop(col.items)
      return
    }

    // 2. callback 回来 → 推进迭代
    if (port === this.callbackInput && this.running) {
      const [cbValue] = this.callbackInput.value
      if (cbValue !== undefined) this.results.push(cbValue)
      this.currentIndex++
      this.step()
      return
    }
  }

  /** 启动循环：重置状态 + beginRun + step */
  private startLoop(items: readonly Value[]): void {
    // 正在跑旧循环 → 先停
    if (this.running) {
      this.failRun()
      this.running = false
    }

    this.items = items
    this.currentIndex = 0
    this.results = []
    this.resultOutput.clear()
    this.running = true
    this.beginRun()
    this.step()
  }

  /** 迭代推进：commit call + index → 等 callback → 或收口 */
  private step(): void {
    // 收口：全部迭代完成
    if (this.currentIndex >= this.items.length) {
      this.finishLoop()
      return
    }

    // commit 当前索引
    this.indexOutput.commit(new NumberValue(this.currentIndex))

    // commit 当前 item（就是 CollectionValue 里拆出来的原始元素，完整类型信息保留）
    const item = this.items[this.currentIndex]
    this.callOutput.commit(item, { force: true })

    this.notifyChanged()
  }

  /** 循环收口：按 callback 结果自动推断 CollectionValue 类型 → completeRun */
  private finishLoop(): void {
    const collection = this.buildResultCollection(this.results)
    this.resultOutput.commit(collection)
    this.running = false
    this.completeRun()
  }

  /**
   * 把 callback 结果数组打包成合适的 CollectionValue 子类。
   * 规则：所有结果同类型 → 用对应的强类型 CollectionValue；混合或未知 → JsonCollectionValue 兜底。
   */
  private buildResultCollection(results: Value[]): CollectionValue<Value> {
    if (results.length === 0) {
      // 空集合也返回 JsonCollectionValue 空壳（isNull=false, items=[]）
      return new JsonCollectionValue([]) as unknown as CollectionValue<Value>
    }

    // 收集每个结果的 VALUE_NAME
    const kinds = new Set(results.map(r => (r.constructor as typeof Value).VALUE_NAME))
    if (kinds.size === 1) {
      // 所有结果同类型 → 用强类型 CollectionValue
      const kind = kinds.values().next().value as string
      const typed = results as unknown[]
      switch (kind) {
        case 'number': return new NumberCollectionValue(typed as NumberValue[]) as unknown as CollectionValue<Value>
        case 'string': return new StringCollectionValue(typed as StringValue[]) as unknown as CollectionValue<Value>
        case 'bool':   return new BoolCollectionValue(typed as BoolValue[]) as unknown as CollectionValue<Value>
        case 'json':   return new JsonCollectionValue(typed as JsonValue[]) as unknown as CollectionValue<Value>
        case 'file':   return new MixFileCollectionValue(typed as FileValue[]) as unknown as CollectionValue<Value>
        case 'imgfile':return new ImgFileCollectionValue(typed as ImgFileValue[]) as unknown as CollectionValue<Value>
        case 'txtfile':return new TxtFileCollectionValue(typed as TxtFileValue[]) as unknown as CollectionValue<Value>
        case 'htmlfile':return new HtmlFileCollectionValue(typed as HtmlFileValue[]) as unknown as CollectionValue<Value>
        case 'videofile':return new VideoFileCollectionValue(typed as VideoFileValue[]) as unknown as CollectionValue<Value>
        case 'jsonfile':return new JsonFileCollectionValue(typed as JsonFileValue[]) as unknown as CollectionValue<Value>
        case 'pdffile': return new PdfFileCollectionValue(typed as PdfFileValue[]) as unknown as CollectionValue<Value>
        case 'audiofile':return new AudioFileCollectionValue(typed as AudioFileValue[]) as unknown as CollectionValue<Value>
        default: break // 未知类型，兜底
      }
    }

    // 混合类型或未知类型 → 兜底 JsonCollectionValue
    const jsonItems = results.map(r => this.toJsonValue(r))
    return new JsonCollectionValue(jsonItems) as unknown as CollectionValue<Value>
  }

  /** 非 JsonValue 的 Value 转 JsonValue（兜底用） */
  private toJsonValue(v: Value): JsonValue {
    if (v instanceof JsonValue) return v
    return new JsonValue({ fingerprint: v.fingerprint, kind: (v.constructor as typeof Value).VALUE_NAME })
  }

  // —— 尺寸 ——

  /** 按当前端口数量更新内容区高度（基类有 6 个端口：2 input + 1 call + 1 callback + 2 output） */
  private updateBox(): void {
    this.updateBoxByPortCount(5) // 5 个端口行
  }

  // —— 持久化（基类 ContainerNode 自动处理 box + childIds） ——

  getSaveDataByState(): Record<string, unknown> {
    return {
      ...super.getSaveDataByState(),
      currentIndex: this.currentIndex,
      totalItems: this.items.length
    }
  }

  initStateBySaveData(state: Record<string, unknown>): void {
    super.initStateBySaveData(state)

    // 循环不持久化运行态（items/results/running 都是临时的）——
    // 重新触发靠 collectionInput 上游重新推送。

    // 所有恢复完成后，恢复用户保存的 box
    this.restoreBox()
  }
}
