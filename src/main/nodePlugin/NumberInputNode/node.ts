import { NumberValue } from '../../engine/data/NumberValue'
import { InputPort } from '../../engine/port/InputPort'
import { OutputPort } from '../../engine/port/OutputPort'
import { Node, type InputPortChangeSource } from '../../engine/node/Node'

/**
 * 数字输入框节点：框里写几就往外送几。
 *
 * 有一个可选的输入端口 set：上游传来 NumberValue，节点把自己的 content 覆盖成它，
 * 然后自动 commit 到输出端口——相当于"外部可以写我"。没有连线时这个端口不生效，节点就是纯源头。
 *
 * 形状上和 TextInputNode 是同一类（输入 + 单输出），差别只在值的类型标签：
 * 输出端口声明 'number'，提交 NumberValue——下游能不能接，由引擎按 kind 判定，节点自己不管。
 */
export class NumberInputNode extends Node {
  static readonly TYPE = 'number-input'
  readonly type = NumberInputNode.TYPE

  /** 输入端口：外部驱动节点内容 */
  readonly setInput = new InputPort('set', {
    accepts: [NumberValue],
    label: {
      zh: '外部值',
      en: 'Set',
      ja: '外部値',
      ko: '외부 값',
      es: 'Valor externo',
      ar: 'قيمة خارجية',
      fr: 'Valeur externe',
      pt: 'Valor externo',
      ru: 'Внешнее значение',
      hi: 'बाहरी मान',
      id: 'Nilai eksternal',
      de: 'Externer Wert',
      vi: 'Giá trị ngoài',
      tr: 'Dış değer',
      it: 'Valore esterno'
    }
  })

  /** 输出端口：数字 */
  readonly numberOutput = new OutputPort('number', NumberValue, {
    zh: '数字',
    en: 'Number',
    ja: '数値',
    ko: '숫자',
    es: 'Número',
    ar: 'رقم',
    fr: 'Nombre',
    pt: 'Número',
    ru: 'Число',
    hi: 'संख्या',
    id: 'Angka',
    de: 'Zahl',
    vi: 'Số',
    tr: 'Sayı',
    it: 'Numero'
  })

  private content = 0

  constructor(id: string) {
    super(id)
    this.addInput(this.setInput)
    this.addOutput(this.numberOutput)
    // 内容区硬约束：手柄 + 输入框 + padding ≈ 80px 高，宽 220px
    this.setBox(220, 82)
  }

  /** 拖入文件落点命中本节点时被调用；本节点不接收文件，返回 false */
  isPositionAcceptFileDrop(_relativeX: number, _relativeY: number): boolean {
    return false
  }

  onFileDrop(_sourcePath: string): void {
    // 本节点不接收文件，不处理
  }

  /** 框里的当前数值，UI 直接读它 */
  get number(): number {
    return this.content
  }

  /** 框里的数字变了，节点自己把新值提交出去——这就是「节点自己的节奏」 */
  setNumber(value: number): void {
    if (value === this.content) return
    this.content = value
    this.numberOutput.commit(new NumberValue(value))
    // 顺带通知观察者：卡片里那个「输出」读数是靠这里刷新的
    this.notifyChanged()
  }

  /**
   * 外部 setInput 端口值变化 → 覆盖 content 并 commit 给下游。
   * - 有 NumberValue 进来（非 null）→ setNumber（内部会 commit + notifyChanged）
   * - 有 NumberValue 进来（null）→ 不做任何事，保持自身数值
   * - 端口断边清空（value 数组空）→ 不做任何事，节点保持自己的数值
   */
  inputPortReceiveValue(_ports: InputPort[], _source: InputPortChangeSource): void {
    const [first] = this.setInput.value
    if (first === undefined) {
      // 断边清空：外部没人传值了，但不改节点自身数值，直接回 stable
      this.completeRun()
      return
    }
    if (first instanceof NumberValue && !first.isNull) {
      this.setNumber(first.value!)
    }
    // 同步节点：消化完外部输入 → 回 stable
    this.completeRun()
  }

  getSaveDataByState(): Record<string, unknown> {
    return { ...super.getSaveDataByState(), content: this.content }
  }

  initStateBySaveData(state: Record<string, unknown>): void {
    super.initStateBySaveData(state)

    // 恢复源头值 → 触发 commit，下游才能收到
    const n = typeof state.content === 'number' ? state.content : 0
    this.setNumber(n)
  }
}
