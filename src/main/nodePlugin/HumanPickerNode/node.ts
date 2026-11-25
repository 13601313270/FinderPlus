import { NumberValue } from '../../engine/data/NumberValue'
import { StringValue } from '../../engine/data/StringValue'
import { BoolValue } from '../../engine/data/BoolValue'
import { JsonValue } from '../../engine/data/JsonValue'
import { FileValue } from '../../engine/data/FileValue'
import { ImgFileValue } from '../../engine/data/ImgFileValue'
import { TxtFileValue } from '../../engine/data/TxtFileValue'
import { HtmlFileValue } from '../../engine/data/HtmlFileValue'
import { JsonFileValue } from '../../engine/data/JsonFileValue'
import { PdfFileValue } from '../../engine/data/PdfFileValue'
import { VideoFileValue } from '../../engine/data/VideoFileValue'
import { AudioFileValue } from '../../engine/data/AudioFileValue'
import { CollectionValue } from '../../engine/data/CollectionValue'
import { NumberCollectionValue } from '../../engine/data/NumberCollectionValue'
import { StringCollectionValue } from '../../engine/data/StringCollectionValue'
import { BoolCollectionValue } from '../../engine/data/BoolCollectionValue'
import { JsonCollectionValue } from '../../engine/data/JsonCollectionValue'
import { ImgFileCollectionValue } from '../../engine/data/ImgFileCollectionValue'
import { TxtFileCollectionValue } from '../../engine/data/TxtFileCollectionValue'
import { HtmlFileCollectionValue } from '../../engine/data/HtmlFileCollectionValue'
import { JsonFileCollectionValue } from '../../engine/data/JsonFileCollectionValue'
import { PdfFileCollectionValue } from '../../engine/data/PdfFileCollectionValue'
import { VideoFileCollectionValue } from '../../engine/data/VideoFileCollectionValue'
import { AudioFileCollectionValue } from '../../engine/data/AudioFileCollectionValue'
import { MixFileCollectionValue } from '../../engine/data/mixFileCollectionValue'
import { InputPort } from '../../engine/port/InputPort'
import { OutputPort } from '../../engine/port/OutputPort'
import { Node } from '../../engine/node/Node'
import type { Value } from '../../engine/data/Value'

const NODE_HEIGHT = 220

// —— CollectionKind 枚举（与 LoopNode 共用同一套） ——

/** HumanPickerNode DetailPanel 可配置的 CollectionValue 类型 */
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

/** 默认类型 */
export const DEFAULT_KIND: CollectionKind = 'stringcollection'

/** UI 显示标签（DetailPanel 用） */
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

/** CollectionKind → CollectionValue 构造器（输入端口 accepts 用） */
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

/** CollectionKind → 对应的子 Value 子类（输出端口 valueClass 用） */
const KIND_TO_ITEM_CLASS: Record<
  CollectionKind,
  { readonly VALUE_NAME: string; prototype: Value; new (...args: any[]): Value }
> = {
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
 * 人工选择节点：DetailPanel 里选一种 CollectionValue 类型，
 * 上游推这种集合 → 一条条排队让用户挑元素 → 把选中的元素本身透传到输出端口。
 *
 * 与 HumanReviewNode 同构（FIFO queue / current），差别只在：
 * - 入队项是 CollectionValue，用户挑集合里一个元素透传
 * - CollectionKind 由 DetailPanel 配置（非运行时从上游动态推导）
 *   → 输入端口 accepts 自动收紧到该 CollectionValue 子类
 *   → 输出端口 valueClass 自动收紧到对应子 Value 子类
 *
 * DetailPanel 切 kind → rebuildAllDynamicPorts() → 旧连线断开（破坏性）+ 队列清空
 * （队列里原有集合类型跟新 kind 不匹配，留着没用）。
 */
export class HumanPickerNode extends Node {
  static readonly TYPE = 'human-picker'
  readonly type = HumanPickerNode.TYPE

  // —— 动态端口（随 kind 重建） ——

  /** 输入端口 */
  private _input!: InputPort
  get input(): InputPort { return this._input }

  /** 输出端口 */
  private _selectionOutput!: OutputPort
  get selectionOutput(): OutputPort { return this._selectionOutput }

  // —— 配置（DetailPanel 里改） ——

  /** CollectionValue 类型 */
  private _kind: CollectionKind = DEFAULT_KIND
  get kind(): CollectionKind { return this._kind }

  // —— 运行时状态 ——

  /** FIFO 待处理集合队列（不含 current） */
  private readonly queue: CollectionValue<Value>[] = []

  /** 当前正在挑选的集合；undefined 表示队列为空 */
  private current: CollectionValue<Value> | undefined

  constructor(id: string) {
    super(id)
    // 一次性建好端口（跟 LoopNode 同构）
    this.rebuildAllDynamicPorts()
    this.setBox(220, NODE_HEIGHT)
  }

  isPositionAcceptFileDrop(_relativeX: number, _relativeY: number): boolean {
    return false
  }

  onFileDrop(_sourcePath: string): void {
    // 本节点不接收文件拖入
  }

  // —— 渲染层读的状态 ——

  /** 当前集合里的候选元素列表（只读）；无 current 返回空数组 */
  get candidates(): readonly Value[] {
    return this.current?.items ?? []
  }

  /** 队列中还有多少个集合（不含 current） */
  get pendingCount(): number {
    return this.queue.length
  }

  /** 是否有 current */
  get hasCurrent(): boolean {
    return this.current !== undefined
  }

  /** 当前集合的 displayLabel */
  get currentLabel(): string {
    return this.current?.displayLabel ?? ''
  }

  /** 输出端口当前元素类型的 VALUE_NAME（DetailPanel 提示用） */
  get displayItemKind(): string {
    return KIND_TO_ITEM_CLASS[this._kind].VALUE_NAME
  }

  // —— 配置修改（破坏性：重建端口 + 断边 + 清队列） ——

  /** DetailPanel 调：切 CollectionKind → 重建端口 → 清空队列（旧类型不匹配） */
  setKind(kind: CollectionKind): void {
    if (!ALL_COLLECTION_KINDS.includes(kind)) return
    if (kind === this._kind) return
    this._kind = kind
    this.queue.length = 0
    this.current = undefined
    this.rebuildAllDynamicPorts()
    this.notifyChanged()
    // 端口重建后可能没有边了 → completeRun 让节点稳定
    this.completeRun()
  }

  /** 移除旧端口 → 按当前 kind 建新的 */
  private rebuildAllDynamicPorts(): void {
    if (this._input) this.removeInput(this._input)
    if (this._selectionOutput) this.removeOutput(this._selectionOutput)

    // 建输入端口：accepts 收紧到 kind 对应的 CollectionValue 子类
    const InCollectionClass = KIND_TO_COLLECTION_CLASS[this._kind]
    this._input = new InputPort('input', {
      accepts: [InCollectionClass],
      label: { zh: '集合输入', en: 'Collection Input' },
    })
    this.addInput(this._input)

    // 建输出端口：valueClass = kind 对应的子 Value 子类
    const OutItemClass = KIND_TO_ITEM_CLASS[this._kind]
    this._selectionOutput = new OutputPort('selection', OutItemClass, {
      zh: '选中项',
      en: 'Selection',
    })
    this.addOutput(this._selectionOutput)
  }

  // —— 输入通知 & 队列 ——

  inputPortReceiveValue(_ports: InputPort[]): void {
    const values = this.input.value
    const hasEdges = this.input.incomingEdgeCount > 0

    if (!hasEdges) {
      // 上游完全断开 → 停止接收新项，但保留已有队列（队列里的集合是用户要处理的）
      // 端口在 setKind 时已固定，不需要在断开时重建
      if (this.current === undefined) {
        this.notifyChanged()
        this.completeRun()
      } else {
        this.notifyChanged()
        // 保持 dirty：有 current 等用户选
      }
      return
    }

    if (values.length === 0) {
      // 有连线但还没值 → stable（端口已固定，不需要对齐）
      this.notifyChanged()
      this.completeRun()
      return
    }

    // 入队
    const value = values[0]
    // 类型守卫：端口 accepts 已收紧到 kind 对应的具体集合类，
    // 理论上不会走到这里；防御性兜底
    const ExpectedClass = KIND_TO_COLLECTION_CLASS[this._kind]
    if (!(value instanceof ExpectedClass)) {
      this.notifyChanged()
      this.completeRun()
      return
    }

    const col = value as CollectionValue<Value>
    if (this.current === undefined) {
      this.current = col
    } else {
      this.queue.push(col)
    }
    this.notifyChanged()
    // 保持 dirty：有待处理集合等用户挑
  }

  /** 用户从 current 里挑第 index 个元素 → 透传并弹出 current，爆下一个 */
  selectItem(index: number): void {
    const items = this.current?.items
    if (!items) return
    if (index < 0 || index >= items.length) return

    this.selectionOutput.commit(items[index], { force: true })
    this.current = this.queue.shift()
    this.notifyChanged()
    if (this.current === undefined) {
      // 队列空了 → stable
      this.completeRun()
    }
  }

  // —— 持久化 ——

  getSaveDataByState(): Record<string, unknown> {
    return {
      ...super.getSaveDataByState(),
      kind: this._kind,
      box: [...this.box],
    }
  }

  initStateBySaveData(state: Record<string, unknown>): void {
    super.initStateBySaveData(state)

    let needRebuild = false

    const storedKind = state.kind
    if (typeof storedKind === 'string' && (ALL_COLLECTION_KINDS as readonly string[]).includes(storedKind)) {
      this._kind = storedKind as CollectionKind
      needRebuild = true
    }

    if (needRebuild) {
      this.rebuildAllDynamicPorts()
    }

    const box = state.box as unknown
    if (Array.isArray(box) && box.length === 2 && typeof box[0] === 'number' && typeof box[1] === 'number') {
      this.setBox(box[0], box[1])
    }
    // 运行态不持久化——队列由上游重新 commit 时自动重建
  }
}
