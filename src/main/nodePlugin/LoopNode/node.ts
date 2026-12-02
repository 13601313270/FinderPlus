import { ContainerNode } from '../../engine/node/ContainerNode'
import type { InputPortChangeSource } from '../../engine/node/Node'
import { InputPort } from '../../engine/port/InputPort'
import { OutputPort } from '../../engine/port/OutputPort'

// —— Value 子类 ——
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

// —— CollectionValue 子类 ——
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

// —— 类型注册表 ——

/** LoopNode DetailPanel 可配置的 CollectionValue 类型（输入/输出侧共用同一枚举） */
export type CollectionKind =
  | 'numbercollection' | 'stringcollection' | 'boolcollection' | 'jsoncollection'
  | 'filecollection'
  | 'imgfilecollection' | 'txtfilecollection' | 'htmlfilecollection'
  | 'jsonfilecollection' | 'pdffilecollection'
  | 'videocollection' | 'audiocollection'

/** 所有合法 CollectionKind，持久化校验用 */
export const ALL_COLLECTION_KINDS: readonly CollectionKind[] = [
  'numbercollection', 'stringcollection', 'boolcollection', 'jsoncollection',
  'filecollection',
  'imgfilecollection', 'txtfilecollection', 'htmlfilecollection',
  'jsonfilecollection', 'pdffilecollection',
  'videocollection', 'audiocollection',
] as const

/** 默认输入侧类型 */
export const DEFAULT_COLLECTION_KIND: CollectionKind = 'stringcollection'
/** 默认输出侧类型（跟上输入侧） */
export const DEFAULT_OUTPUT_KIND: CollectionKind = 'stringcollection'

/** UI 显示标签（不含后缀 " collection"，DetailPanel 标题里已经说明了） */
export const COLLECTION_KIND_LABELS: Record<CollectionKind, string> = {
  numbercollection: 'number collection',
  stringcollection: 'string collection',
  boolcollection: 'bool collection',
  jsoncollection: 'json collection',
  filecollection: 'file collection',
  imgfilecollection: 'img file collection',
  txtfilecollection: 'txt file collection',
  htmlfilecollection: 'html file collection',
  jsonfilecollection: 'json file collection',
  pdffilecollection: 'pdf file collection',
  videocollection: 'video collection',
  audiocollection: 'audio collection',
}

/** CollectionKind → CollectionValue 构造器 + VALUE_NAME */
const KIND_TO_COLLECTION_CLASS: Record<
  CollectionKind,
  { readonly VALUE_NAME: string; prototype: CollectionValue<Value>; new (...args: any[]): CollectionValue<Value> }
> = {
  numbercollection: NumberCollectionValue,
  stringcollection: StringCollectionValue,
  boolcollection: BoolCollectionValue,
  jsoncollection: JsonCollectionValue,
  filecollection: MixFileCollectionValue,
  imgfilecollection: ImgFileCollectionValue,
  txtfilecollection: TxtFileCollectionValue,
  htmlfilecollection: HtmlFileCollectionValue,
  jsonfilecollection: JsonFileCollectionValue,
  pdffilecollection: PdfFileCollectionValue,
  videocollection: VideoFileCollectionValue,
  audiocollection: AudioFileCollectionValue,
}

/** CollectionKind → 对应的子 Value 子类（callOutput / callbackInput 用） */
const KIND_TO_ITEM_CLASS: Record<CollectionKind, { readonly VALUE_NAME: string; prototype: Value; new (...args: any[]): Value }> = {
  numbercollection: NumberValue,
  stringcollection: StringValue,
  boolcollection: BoolValue,
  jsoncollection: JsonValue,
  filecollection: FileValue,
  imgfilecollection: ImgFileValue,
  txtfilecollection: TxtFileValue,
  htmlfilecollection: HtmlFileValue,
  jsonfilecollection: JsonFileValue,
  pdffilecollection: PdfFileValue,
  videocollection: VideoFileValue,
  audiocollection: AudioFileValue,
}

/**
 * 循环节点（LoopNode）——一种节点类型，DetailPanel 里选两侧 CollectionKind。
 *
 * 两个配置独立：
 *   - collectionKind（输入侧）：上游必须连这一种 CollectionValue，callOutput 每次迭代发对应子 Value
 *   - outputKind（输出侧）：子节点每轮 callback 返回这一种子 Value，resultOutput 汇总成对应 CollectionValue
 *
 * DetailPanel 切 kind → rebuildAllDynamicPorts() → 旧连线断开（破坏性）。
 *
 * 端口（全随 kind 动态重建）：
 *   InputPort  collection  ← 按 collectionKind.accepts 收紧到具体 CollectionValue
 *   OutputPort index       → NumberValue（固定，不重建）
 *   callPort   call        → valueClass = KIND_TO_ITEM_CLASS[collectionKind]
 *   InputPort  callback    ← accepts = [KIND_TO_ITEM_CLASS[outputKind]]（子节点每轮返回类型）
 *   OutputPort result      → valueClass = KIND_TO_COLLECTION_CLASS[outputKind]（汇总输出类型）
 *
 * finishLoop：强制按 outputKind 打包（不再从 callback 结果自动推断）。
 * 容器能力 / 尺寸 / 持久化 全部继承自 ContainerNode。
 */
export class LoopNode extends ContainerNode {
  static readonly TYPE = 'loop'
  readonly type = LoopNode.TYPE

  // —— 固定端口（不随 kind 变化） ——

  /** 调试输出：当前迭代索引（0-based） */
  readonly indexOutput = new OutputPort('index', NumberValue, {
    zh: '当前轮次', en: 'Index'
  })

  // —— 动态端口（随 collectionKind / outputKind 重建） ——

  /** collectionInput 内部存储 */
  private _collectionInput!: InputPort
  get collectionInput(): InputPort { return this._collectionInput }

  /** callOutput 内部存储 */
  private _callOutput!: OutputPort<Value>
  get callOutput(): OutputPort<Value> { return this._callOutput }

  /** callbackInput 内部存储 */
  private _callbackInput!: InputPort
  get callbackInput(): InputPort { return this._callbackInput }

  /** resultOutput 内部存储 */
  private _resultOutput!: OutputPort<Value>
  get resultOutput(): OutputPort<Value> { return this._resultOutput }

  // —— 配置（DetailPanel 里改） ——

  /** 输入侧 CollectionValue 类型 */
  private _collectionKind: CollectionKind = DEFAULT_COLLECTION_KIND
  get collectionKind(): CollectionKind { return this._collectionKind }

  /** 输出侧 CollectionValue 类型 */
  private _outputKind: CollectionKind = DEFAULT_OUTPUT_KIND
  get outputKind(): CollectionKind { return this._outputKind }

  // —— 运行时状态 ——

  private currentIndex = 0
  private items: readonly Value[] = []
  private results: Value[] = []
  private running = false

  constructor(id: string) {
    super(id)
    this.minBox = [140, 100]
    this.nodeWidth = 400
    this.baseHeight = 40
    this.perPortHeight = 24

    // 固定端口
    this.addOutput(this.indexOutput)

    // 4 个动态端口：按默认 collectionKind + outputKind 一次性建好
    this.rebuildAllDynamicPorts()

    this.updateBox()
  }

  // —— 渲染层读的状态 ——

  get displayProgress(): { current: number; total: number } {
    return { current: this.currentIndex, total: this.items.length }
  }

  /** callOutput 当前子类型的 VALUE_NAME */
  get displayCallItemKind(): string {
    return KIND_TO_ITEM_CLASS[this._collectionKind].VALUE_NAME
  }

  /** callbackInput 期望的子类型 VALUE_NAME */
  get displayCallbackItemKind(): string {
    return KIND_TO_ITEM_CLASS[this._outputKind].VALUE_NAME
  }

  // —— 配置修改（破坏性：重建端口 → 旧连线断开） ——

  /** DetailPanel 调：切输入侧 kind → 重建 collectionInput + callOutput */
  setCollectionKind(kind: CollectionKind): void {
    if (!ALL_COLLECTION_KINDS.includes(kind)) return
    if (kind === this._collectionKind) return
    this._collectionKind = kind
    this.rebuildAllDynamicPorts()
    this.notifyChanged()
  }

  /** DetailPanel 调：切输出侧 kind → 重建 callbackInput + resultOutput */
  setOutputKind(kind: CollectionKind): void {
    if (!ALL_COLLECTION_KINDS.includes(kind)) return
    if (kind === this._outputKind) return
    this._outputKind = kind
    this.rebuildAllDynamicPorts()
    this.notifyChanged()
  }

  /**
   * 移除旧的 4 个动态端口 → 按当前 collectionKind + outputKind 建新的。
   * - collectionInput.accepts = [KIND_TO_COLLECTION_CLASS[collectionKind]] （上游类型约束）
   * - callOutput.valueClass   = KIND_TO_ITEM_CLASS[collectionKind]        （迭代每轮发出的 item）
   * - callbackInput.accepts   = [KIND_TO_ITEM_CLASS[outputKind]]         （子节点每轮必须返回的类型）
   * - resultOutput.valueClass = KIND_TO_COLLECTION_CLASS[outputKind]     （最终汇总 CollectionValue 类型）
   */
  private rebuildAllDynamicPorts(): void {
    // 移除旧端口
    if (this._collectionInput) this.removeInput(this._collectionInput)
    if (this._callOutput) this.removeCall(this._callOutput)
    if (this._callbackInput) this.removeCallback(this._callbackInput)
    if (this._resultOutput) this.removeOutput(this._resultOutput)

    // 建 collectionInput：accepts 收紧到输入侧 kind 对应的 CollectionValue 子类
    const InCollectionClass = KIND_TO_COLLECTION_CLASS[this._collectionKind]
    this._collectionInput = new InputPort('collection', {
      accepts: [InCollectionClass],
      label: { zh: '集合 ←', en: 'Collection ←' }
    })
    this.addInput(this._collectionInput)

    // 建 callOutput：valueClass = 输入侧 kind 对应的子 Value 子类
    const callItemClass = KIND_TO_ITEM_CLASS[this._collectionKind]
    this._callOutput = new OutputPort('call', callItemClass, {
      zh: '调用 →', en: 'Call →'
    })
    this.addCall(this._callOutput)

    // 建 callbackInput：accepts 收紧到输出侧 kind 对应的子 Value 子类
    const cbItemClass = KIND_TO_ITEM_CLASS[this._outputKind]
    this._callbackInput = new InputPort('callback', {
      accepts: [cbItemClass],
      label: { zh: '回调 ←', en: 'Callback ←' }
    })
    this.addCallback(this._callbackInput)

    // 建 resultOutput：valueClass = 输出侧 kind 对应的 CollectionValue 子类
    const OutCollectionClass = KIND_TO_COLLECTION_CLASS[this._outputKind]
    this._resultOutput = new OutputPort('result', OutCollectionClass, {
      zh: '结果 ↓', en: 'Result ↓'
    })
    this.addOutput(this._resultOutput)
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
      // 类型守卫：上游 CollectionValue 必须匹配 collectionKind
      const expectedInClass = KIND_TO_COLLECTION_CLASS[this._collectionKind]
      if (!(col instanceof expectedInClass)) {
        this._resultOutput.clear()
        return
      }
      if (col.isNull || !col.items) {
        this._resultOutput.clear()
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
    if (this.running) {
      this.failRun()
      this.running = false
    }
    this.items = items
    this.currentIndex = 0
    this.results = []
    this._resultOutput.clear()
    this.running = true
    this.beginRun()
    this.step()
  }

  /** 迭代推进 */
  private step(): void {
    if (this.currentIndex >= this.items.length) {
      this.finishLoop()
      return
    }
    this.indexOutput.commit(new NumberValue(this.currentIndex))
    const item = this.items[this.currentIndex]
    this._callOutput.commit(item, { force: true })
    this.notifyChanged()
  }

  /** 循环收口：强制按 outputKind 打包 → completeRun */
  private finishLoop(): void {
    const OutCollectionClass = KIND_TO_COLLECTION_CLASS[this._outputKind]
    const collection = new OutCollectionClass(this.results)
    this._resultOutput.commit(collection)
    this.running = false
    this.completeRun()
  }

  // —— 尺寸 ——

  private updateBox(): void {
    this.updateBoxByPortCount(5)
  }

  // —— 持久化 ——

  getSaveDataByState(): Record<string, unknown> {
    return {
      ...super.getSaveDataByState(),
      collectionKind: this._collectionKind,
      outputKind: this._outputKind,
    }
  }

  initStateBySaveData(state: Record<string, unknown>): void {
    super.initStateBySaveData(state)

    let needRebuild = false

    const storedIn = state.collectionKind
    if (typeof storedIn === 'string' && (ALL_COLLECTION_KINDS as readonly string[]).includes(storedIn)) {
      this._collectionKind = storedIn as CollectionKind
      needRebuild = true
    }

    const storedOut = state.outputKind
    if (typeof storedOut === 'string' && (ALL_COLLECTION_KINDS as readonly string[]).includes(storedOut)) {
      this._outputKind = storedOut as CollectionKind
      needRebuild = true
    }

    if (needRebuild) this.rebuildAllDynamicPorts()

    // 运行态不持久化——重新触发靠上游 collectionInput 推送
    this.restoreBox()
  }
}
