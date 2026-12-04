import { AudioFileCollectionValue } from '../../engine/data/AudioFileCollectionValue'
import { AudioFileValue } from '../../engine/data/AudioFileValue'
import { BoolCollectionValue } from '../../engine/data/BoolCollectionValue'
import { BoolValue } from '../../engine/data/BoolValue'
import { FileValue } from '../../engine/data/FileValue'
import { HtmlFileCollectionValue } from '../../engine/data/HtmlFileCollectionValue'
import { HtmlFileValue } from '../../engine/data/HtmlFileValue'
import { ImgFileCollectionValue } from '../../engine/data/ImgFileCollectionValue'
import { ImgFileValue } from '../../engine/data/ImgFileValue'
import { JsonCollectionValue } from '../../engine/data/JsonCollectionValue'
import { JsonFileCollectionValue } from '../../engine/data/JsonFileCollectionValue'
import { JsonFileValue } from '../../engine/data/JsonFileValue'
import { JsonValue } from '../../engine/data/JsonValue'
import { MixFileCollectionValue } from '../../engine/data/mixFileCollectionValue'
import { MultiModalValue } from '../../engine/data/MultiModalValue'
import { NumberCollectionValue } from '../../engine/data/NumberCollectionValue'
import { NumberValue } from '../../engine/data/NumberValue'
import { PdfFileCollectionValue } from '../../engine/data/PdfFileCollectionValue'
import { PdfFileValue } from '../../engine/data/PdfFileValue'
import { StringCollectionValue } from '../../engine/data/StringCollectionValue'
import { StringValue } from '../../engine/data/StringValue'
import { TxtFileCollectionValue } from '../../engine/data/TxtFileCollectionValue'
import { TxtFileValue } from '../../engine/data/TxtFileValue'
import { VideoFileCollectionValue } from '../../engine/data/VideoFileCollectionValue'
import { VideoFileValue } from '../../engine/data/VideoFileValue'
import { InputPort } from '../../engine/port/InputPort'
import { Node, type InputPortChangeSource, type NodeMenuItem } from '../../engine/node/Node'

/**
 * 累加器节点：每次收到上游输入就把计数器 +1。
 *
 * - 一个 InputPort，accepts 覆盖所有内置 Value 子类（仿照 WireNode）
 * - 无输出端口——产出就是"视觉展示"
 * - 右键菜单提供「重置计数」
 * - 支持持久化（画布重启后计数不丢）
 * - 复制节点时计数器自动归零（modifyStateDataBeforeCopy）
 */
export class AccumulatorNode extends Node {
  static readonly TYPE = 'accumulator'
  readonly type = AccumulatorNode.TYPE

  /** 所有内置 Value 子类（全类型接受） */
  private static readonly ALL_VALUE_CLASSES = [
    // 标量
    StringValue, NumberValue, BoolValue, JsonValue, MultiModalValue,
    // 文件
    FileValue, ImgFileValue, TxtFileValue, VideoFileValue, AudioFileValue, HtmlFileValue, JsonFileValue, PdfFileValue,
    // 标量集合
    StringCollectionValue, NumberCollectionValue, BoolCollectionValue, JsonCollectionValue,
    // 文件集合
    AudioFileCollectionValue, ImgFileCollectionValue, TxtFileCollectionValue, VideoFileCollectionValue,
    HtmlFileCollectionValue, JsonFileCollectionValue, PdfFileCollectionValue, MixFileCollectionValue
  ]

  /** 输入端口：接受任何 Value */
  readonly inputPort: InputPort

  /** 当前计数值 */
  private count: number = 0

  constructor(id: string) {
    super(id)
    this.inputPort = new InputPort('in', {
      accepts: AccumulatorNode.ALL_VALUE_CLASSES,
      label: {
        zh: '输入',
        en: 'Input',
        ja: '入力',
        ko: '입력',
        es: 'Entrada',
        ar: 'إدخال',
        fr: 'Entrée',
        pt: 'Entrada',
        ru: 'Ввод',
        hi: 'इनपुट',
        id: 'Masukan',
        de: 'Eingabe',
        vi: 'Nhập',
        tr: 'Giriş',
        it: 'Ingresso'
      },
      isHiddenLabel: true
    })
    this.addInput(this.inputPort)
    this.setBox(120, 100)
  }

  isPositionAcceptFileDrop(_relativeX: number, _relativeY: number): boolean {
    return false
  }

  onFileDrop(_sourcePath: string): void {
    // 不接收文件
  }

  /** 对外暴露计数值（渲染层用） */
  get value(): number {
    return this.count
  }

  /** 重置计数 */
  reset(): void {
    this.count = 0
    this.notifyChanged()
  }

  /** 每次收到新输入就 +1。只在 receive（上游推值）时累加，bindEdge/unbindEdge 等拓扑变化不累加 */
  inputPortReceiveValue(_ports: InputPort[], source: InputPortChangeSource): void {
    if (source === 'receive') {
      this.count++
    }
    this.notifyChanged()
    this.completeRun()
  }

  // —— 右键菜单：基类的复制/删除 + 自己的「重置计数」 ——

  contextMenuItems(): NodeMenuItem[] {
    return [
      ...super.contextMenuItems(),
      {
        id: 'reset',
        label: '重置计数',
        run: () => this.reset()
      }
    ]
  }

  // —— 持久化 ——

  getSaveDataByState(): Record<string, unknown> {
    return {
      ...super.getSaveDataByState(),
      count: this.count
    }
  }

  initStateBySaveData(state: Record<string, unknown>): void {
    super.initStateBySaveData(state)
    if (typeof state.count === 'number' && state.count >= 0) {
      this.count = state.count
    }
  }

  /** 复制节点时重置计数器——新节点应从 0 开始 */
  async modifyStateDataBeforeCopy(state: Record<string, unknown>): Promise<Record<string, unknown>> {
    return {
      ...state,
      count: 0
    }
  }
}
