import { Value } from 'src/main/engine/data/Value'
import { BoolValue } from '../../engine/data/BoolValue'
import { FileValue } from '../../engine/data/FileValue'
import { ImgFileValue } from '../../engine/data/ImgFileValue'
import { JsonValue } from '../../engine/data/JsonValue'
import { NumberValue } from '../../engine/data/NumberValue'
import { StringValue } from '../../engine/data/StringValue'
import { ContainerNode } from '../../engine/node/ContainerNode'
import type { InputPortChangeSource } from '../../engine/node/Node'
import { InputPort } from '../../engine/port/InputPort'
import { OutputPort, ValueClass } from '../../engine/port/OutputPort'

/** ProxyNode 可选的数据类型（与 BufferNode 完全一致） */
export type Kind = 'number' | 'string' | 'bool' | 'file' | 'imgfile' | 'json'

/** kind → Value 子类（端口构建时用） */
const KIND_CLASSES: Record<Kind, ValueClass<Value>> = {
  number: NumberValue,
  string: StringValue,
  bool: BoolValue,
  file: FileValue,
  imgfile: ImgFileValue,
  json: JsonValue
}

/** 所有合法 kind，readState 反序列化校验用 */
const ALL_KINDS: readonly Kind[] = ['number', 'string', 'bool', 'file', 'imgfile', 'json']

/** 默认新建端口的类型 */
const DEFAULT_KIND: Kind = 'number'

/** 端口最小数量 */
const MIN_PORT_COUNT = 1

/**
 * 汇流（Proxy）节点：多入 + 多出，逐值即时透传，每个端口独立类型。
 *
 * - 每个输入端口独立选择类型，配对一个同类型的 call 端口（in_i ↔ call_i）。
 * - 每个输出端口独立选择类型，配对一个同类型的 callback 端口（out_j ↔ callback_j）。
 * - 某个输入端口收到新值 → 立即 force=true commit 到配对的 call 端口。
 * - 某个 callback 端口收到新值 → 立即 force=true commit 到配对的输出端口。
 *
 * 切换端口类型是破坏性操作：旧端口被移除时自动断边（同 BufferNode），
 * 运行时连线不会自动恢复，需用户重新连接。
 *
 * 容器能力（收养子节点 / 拖拽接受 / 持久化 / 销毁前释放）全部继承自 ContainerNode。
 */
export class ProxyNode extends ContainerNode {
  static readonly TYPE = 'proxy'
  readonly type = ProxyNode.TYPE

  /** 每个输入端口的类型，下标与 inputPorts 一一对应 */
  private inputKinds: Kind[]

  /** 每个输出端口的类型，下标与 outputPorts 一一对应 */
  private outputKinds: Kind[]

  constructor(id: string, initialInputCount = MIN_PORT_COUNT, initialOutputCount = MIN_PORT_COUNT) {
    super(id)
    this.minBox = [120, 100]
    this.nodeWidth = 500
    this.baseHeight = 60
    this.perPortHeight = 34
    const inputCount = Math.max(MIN_PORT_COUNT, initialInputCount)
    const outputCount = Math.max(MIN_PORT_COUNT, initialOutputCount)
    this.inputKinds = new Array(inputCount).fill(DEFAULT_KIND)
    this.outputKinds = new Array(outputCount).fill(DEFAULT_KIND)
    for (let i = 0; i < inputCount; i++) {
      this.addInputPort(i)
    }
    for (let i = 0; i < outputCount; i++) {
      this.addOutputPort(i)
    }
    this.updateBox()
  }

  async onFileDrop(_sourcePath: string): Promise<void> {
    // ProxyNode 自己不碰 IPC，文件复制/构造由 App 层 onCanvasDrop 处理后调 adoptNode。
    // 保留 override 以避免基类被调用——即使不做事，也明确表达"我是容器，我接受文件"的意图。
  }

  // —— 渲染层读的状态 ——

  /** 所有输入端口的类型数组（readonly 暴露） */
  get displayInputKinds(): readonly Kind[] {
    return this.inputKinds
  }

  /** 所有输出端口的类型数组（readonly 暴露） */
  get displayOutputKinds(): readonly Kind[] {
    return this.outputKinds
  }

  /** 当前输入端口数量 */
  get displayInputPortCount(): number {
    return this.inputKinds.length
  }

  /** 当前输出端口数量 */
  get displayOutputPortCount(): number {
    return this.outputKinds.length
  }

  // —— 用户操作：单个端口切类型 ——

  /** 切换第 index 个输入端口的类型。破坏性：断旧连线，重建端口 */
  setInputPortKind(index: number, kind: Kind): void {
    if (index < 0 || index >= this.inputKinds.length) return
    if (kind === this.inputKinds[index]) return
    this.inputKinds[index] = kind
    this.rebuildAllPorts()
    this.notifyChanged()
  }

  /** 切换第 index 个输出端口的类型。破坏性：断旧连线，重建端口 */
  setOutputPortKind(index: number, kind: Kind): void {
    if (index < 0 || index >= this.outputKinds.length) return
    if (kind === this.outputKinds[index]) return
    this.outputKinds[index] = kind
    this.rebuildAllPorts()
    this.notifyChanged()
  }

  // —— 用户操作：增删端口 ——

  /** 在末尾追加一个输入端口（默认类型 number） */
  addInputPortAtEnd(): void {
    this.inputKinds.push(DEFAULT_KIND)
    this.addInputPort(this.inputKinds.length - 1)
    this.updateBox()
    this.notifyChanged()
  }

  /** 移除末尾一个输入端口 */
  removeInputPortAtEnd(): void {
    if (this.inputKinds.length <= MIN_PORT_COUNT) return
    const lastIndex = this.inputKinds.length - 1
    const inputPort = this.inputPorts[lastIndex]
    const callPort = this.callPorts[lastIndex]
    if (inputPort) this.removeInput(inputPort)
    if (callPort) this.removeCall(callPort)
    this.inputKinds.pop()
    this.updateBox()
    this.notifyChanged()
  }

  /** 在末尾追加一个输出端口（默认类型 number） */
  addOutputPortAtEnd(): void {
    this.outputKinds.push(DEFAULT_KIND)
    this.addOutputPort(this.outputKinds.length - 1)
    this.updateBox()
    this.notifyChanged()
  }

  /** 移除末尾一个输出端口 */
  removeOutputPortAtEnd(): void {
    if (this.outputKinds.length <= MIN_PORT_COUNT) return
    const lastIndex = this.outputKinds.length - 1
    const outputPort = this.outputPorts[lastIndex]
    const callbackPort = this.callbackPorts[lastIndex]
    if (outputPort) this.removeOutput(outputPort)
    if (callbackPort) this.removeCallback(callbackPort)
    this.outputKinds.pop()
    this.updateBox()
    this.notifyChanged()
  }

  inputPortReceiveValue(ports: InputPort[], source: InputPortChangeSource): void {
    if (source === 'receive') {
      const isReceiveInput = this.inputPorts.includes(ports[0]);
      const isReceiveCallback = this.callbackPorts.includes(ports[0]);
      if (isReceiveInput) {
        this.beginRun()
        for (const port of ports) {
          const [value] = port.value
          // 输入端口 → 配对的 call 端口
          const inputIdx = this.inputPorts.indexOf(port)
          if (inputIdx !== -1) {
            const callPort = this.callPorts[inputIdx]
            if (callPort) callPort.commit(value, { force: true })
            continue
          }
        }
        this.notifyChanged()
      }
      if (isReceiveCallback) {
        for (const port of ports) {
          const [value] = port.value
          const callbackIdx = this.callbackPorts.indexOf(port)
          if (callbackIdx !== -1) {
            const outputPort = this.outputPorts[callbackIdx]
            if (outputPort) outputPort.commit(value, { force: true })
          }
        }
        this.notifyChanged()
        this.completeRun()
      }
    }
  }

  // —— 端口构建 ——

  /**
   * 构建并登记第 index 个输入端口 + 配对的 call 端口。
   * id 由 index 决定（in_0, call_0, in_1, call_1, ...）。
   */
  private addInputPort(index: number): void {
    const kind = this.inputKinds[index] ?? DEFAULT_KIND
    const inputPort = new InputPort(`in_${index}`, {
      accepts: [KIND_CLASSES[kind]],
      label: { zh: `入 ${index + 1}`, en: `In ${index + 1}` }
    })
    this.addInput(inputPort)

    const callPort = new OutputPort(`call_${index}`, KIND_CLASSES[kind], { zh: `调用 ${index + 1}`, en: `Call ${index + 1}` })
    this.addCall(callPort)
  }

  /**
   * 构建并登记第 index 个输出端口 + 配对的 callback 端口。
   * id 由 index 决定（out_0, callback_0, out_1, callback_1, ...）。
   */
  private addOutputPort(index: number): void {
    const kind = this.outputKinds[index] ?? DEFAULT_KIND
    const outputPort = new OutputPort(`out_${index}`, KIND_CLASSES[kind], { zh: `出 ${index + 1}`, en: `Out ${index + 1}` })
    this.addOutput(outputPort)

    const callbackPort = new InputPort(`callback_${index}`, {
      accepts: [KIND_CLASSES[kind]],
      label: { zh: `回调 ${index + 1}`, en: `Callback ${index + 1}` }
    })
    this.addCallback(callbackPort)
  }

  /** 按当前 inputKinds / outputKinds 全量重建端口（断开旧边、保持 id 连续） */
  private rebuildAllPorts(): void {
    // 输入 + call
    for (const p of [...this.inputPorts]) this.removeInput(p)
    for (const p of [...this.callPorts]) this.removeCall(p)
    for (let i = 0; i < this.inputKinds.length; i++) {
      this.addInputPort(i)
    }

    // 输出 + callback
    for (const p of [...this.outputPorts]) this.removeOutput(p)
    for (const p of [...this.callbackPorts]) this.removeCallback(p)
    for (let i = 0; i < this.outputKinds.length; i++) {
      this.addOutputPort(i)
    }
  }

  /** 按当前端口数量更新内容区高度（委托基类） */
  private updateBox(): void {
    const maxCount = Math.max(this.inputKinds.length, this.outputKinds.length)
    this.updateBoxByPortCount(maxCount)
  }

  // —— 持久化（基类 ContainerNode 自动处理 box + childIds） ——

  getSaveDataByState(): Record<string, unknown> {
    return {
      ...super.getSaveDataByState(),
      inputKinds: [...this.inputKinds],
      outputKinds: [...this.outputKinds]
    }
  }

  initStateBySaveData(state: Record<string, unknown>): void {
    super.initStateBySaveData(state)

    let needRebuild = false

    // —— 输入端口 kind 恢复 ——
    let newInputKinds = this.inputKinds
    const storedInputKinds = state.inputKinds
    if (Array.isArray(storedInputKinds)) {
      const parsed: Kind[] = []
      for (const k of storedInputKinds) {
        if (typeof k === 'string' && ALL_KINDS.includes(k as Kind)) {
          parsed.push(k as Kind)
        }
      }
      if (parsed.length > 0) {
        if (parsed.length !== this.inputKinds.length || parsed.some((k, i) => k !== this.inputKinds[i])) {
          newInputKinds = parsed
          needRebuild = true
        }
      }
    } else if (typeof state.kind === 'string' && ALL_KINDS.includes(state.kind as Kind)) {
      // 旧数据兼容：没有 inputKinds 时从全局 kind + inputPortCount 推导
      const count = typeof state.inputPortCount === 'number' && state.inputPortCount >= MIN_PORT_COUNT
        ? state.inputPortCount : this.inputKinds.length
      newInputKinds = new Array(count).fill(state.kind as Kind)
      needRebuild = true
    } else if (typeof state.inputPortCount === 'number' && state.inputPortCount !== this.inputKinds.length) {
      // 只有数量变化：扩展或截断当前 kinds 数组
      const target = state.inputPortCount
      if (target > this.inputKinds.length) {
        newInputKinds = [...this.inputKinds, ...new Array(target - this.inputKinds.length).fill(DEFAULT_KIND)]
      } else {
        newInputKinds = this.inputKinds.slice(0, target)
      }
      needRebuild = true
    }

    // —— 输出端口 kind 恢复 ——
    let newOutputKinds = this.outputKinds
    const storedOutputKinds = state.outputKinds
    if (Array.isArray(storedOutputKinds)) {
      const parsed: Kind[] = []
      for (const k of storedOutputKinds) {
        if (typeof k === 'string' && ALL_KINDS.includes(k as Kind)) {
          parsed.push(k as Kind)
        }
      }
      if (parsed.length > 0) {
        if (parsed.length !== this.outputKinds.length || parsed.some((k, i) => k !== this.outputKinds[i])) {
          newOutputKinds = parsed
          needRebuild = true
        }
      }
    } else if (typeof state.kind === 'string' && ALL_KINDS.includes(state.kind as Kind)) {
      // 旧数据兼容：没有 outputKinds 时从全局 kind + outputPortCount 推导
      const count = typeof state.outputPortCount === 'number' && state.outputPortCount >= MIN_PORT_COUNT
        ? state.outputPortCount : this.outputKinds.length
      newOutputKinds = new Array(count).fill(state.kind as Kind)
      needRebuild = true
    } else if (typeof state.outputPortCount === 'number' && state.outputPortCount !== this.outputKinds.length) {
      const target = state.outputPortCount
      if (target > this.outputKinds.length) {
        newOutputKinds = [...this.outputKinds, ...new Array(target - this.outputKinds.length).fill(DEFAULT_KIND)]
      } else {
        newOutputKinds = this.outputKinds.slice(0, target)
      }
      needRebuild = true
    }

    if (needRebuild) {
      this.inputKinds = newInputKinds
      this.outputKinds = newOutputKinds
      this.rebuildAllPorts()
      this.updateBox()
      this.notifyChanged()
    }

    // 所有 rebuild / 自动撑高操作完成后，恢复用户持久化保存的 box
    // （基类 initStateBySaveData 只暂存 pendingBox，不直接 setBox，避免被上方 updateBox 覆盖）
    this.restoreBox()
  }
}
