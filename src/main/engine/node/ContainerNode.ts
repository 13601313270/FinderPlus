import { Node } from './Node'

/**
 * 容器节点基类：可以收养子节点（拖拽进入 / 从端口接收 / 持久化恢复）、
 * 有 callPorts / callbackPorts（主动调用-被动回调配对），可被删前安全释放子节点。
 *
 * 子类：ProxyNode（数据汇流）、LoopNode（循环迭代）、FolderNode（文件收纳）。
 * FolderNode 已自己实现了一套容器逻辑，但未来可逐步迁移到本基类。
 *
 * 容器模型 = 同一扁平 Scene 收养：子节点仍是 workspaceScene 里的真实节点，
 * 靠 containerNode 标记归属，position 存的是**相对本容器的局部坐标**，
 * 世界坐标靠 Node.worldPosition 沿容器链累加。边按端口对象引用连接，
 * 收养/释放都不会破坏已有 Edge。
 */
export abstract class ContainerNode extends Node {
  // —— 尺寸配置（子类构造时按需覆盖） ——

  /** 内容区最小宽高约束（resize 拖手柄的下限） */
  protected minBox: [number, number] = [100, 80]

  /** 内容区固定宽度（子类覆盖；端口数增长撑高用） */
  protected nodeWidth = 500

  /** 无端口时的基础高度（子类覆盖） */
  protected baseHeight = 60

  /** 每个端口追加的高度增量（子类覆盖） */
  protected perPortHeight = 34

  // —— 容器核心状态 ——

  /** 已收养的子节点列表（容器能力） */
  readonly children: Node[] = []

  /** 恢复收尾前暂存的待收养子节点 id（持久化用） */
  protected pendingChildIds: string[] = []

  /** 恢复阶段暂存的用户保存尺寸；子类 rebuild 完端口后调 restoreBox() 恢复 */
  protected pendingBox: [number, number] | undefined

  // —— 容器核心 API ——

  /** 把已有节点收养进本容器。position 由调用方保证已是局部坐标 */
  adoptNode(child: Node): void {
    if (child === this) return
    if (child.containerNode) return // 已被收养（含被本容器收养过）
    if (this.isDescendant(child)) return // 把祖先收养进自己 = 成环，拒绝

    child.containerNode = this
    this.children.push(child)
    this.sceneRef?.notifyChanged()
    this.notifyChanged()
  }

  /** 释放子节点回画布：补世界坐标清归属，原地保留（边按端口引用不被破坏） */
  removeChild(child: Node): void {
    const idx = this.children.indexOf(child)
    if (idx < 0) return
    this.children.splice(idx, 1)
    const [wx, wy] = this.worldPosition
    const [lx, ly] = child.position
    child.setPosition(wx + lx, wy + ly)
    child.containerNode = undefined
    this.sceneRef?.notifyChanged()
    this.notifyChanged()
  }

  /** 恢复收尾：按 pendingChildIds 逐个收养；scene 未就绪时跳过（等 App 层再调） */
  adoptAllChildren(): void {
    const scene = this.sceneRef
    if (!scene) return
    for (const id of this.pendingChildIds) {
      const child = scene.getNode(id)
      if (child && child !== this) this.adoptNode(child)
    }
    this.pendingChildIds = []
  }

  /** child 是否在我的祖先链里（收养它会成环） */
  protected isDescendant(child: Node): boolean {
    let cur: Node | undefined = this.containerNode
    while (cur) {
      if (cur === child) return true
      cur = cur.containerNode
    }
    return false
  }

  // —— 拖拽接受（容器默认支持拖入子节点） ——

  /** 接受所有未被收养、且不会成环的节点；最小化时不接受 */
  isPositionAcceptNodeDrop(source: Node): boolean {
    if (this.minimized) return false
    if (source.containerNode) return false
    if (this.isDescendant(source)) return false
    return true
  }

  /** 节点 drop 结算：世界坐标 → 局部坐标，保持落点 */
  onNodeDrop(source: Node, _startPos: readonly [number, number]): boolean {
    if (!this.isPositionAcceptNodeDrop(source)) return false
    const [swx, swy] = source.worldPosition
    const [fwx, fwy] = this.worldPosition
    source.setPosition(swx - fwx, swy - fwy)
    this.adoptNode(source)
    return true
  }

  /** 容器默认接受文件拖入；子类可 override 不接受 */
  isPositionAcceptFileDrop(_relativeX: number, _relativeY: number): boolean {
    if (this.minimized) return false
    return true
  }

  /** 文件 drop 入口；默认空实现，子类按需 override（可返回 Promise） */
  onFileDrop(_sourcePath: string): Promise<void> | void {
    // 子类实现
  }

  // —— 子节点运行时回调 ——

  /** 子节点运行出错时回调，默认让本节点也 failRun */
  onChildRunError(node: Node, error: string): void {
    console.warn(`[ContainerNode] 子节点运行错误：${node.id}`, error)
    this.failRun()
  }

  // —— 尺寸 ——

  /** 钳制最小框；resize 拖手柄和 setBox 内部都走这里 */
  override setBox(width: number, height: number): void {
    const [minW, minH] = this.minBox
    super.setBox(Math.max(minW, Math.round(width)), Math.max(minH, Math.round(height)))
  }

  /**
   * 按端口数量自动调整内容区。
   * - width：保留用户手动设置的值；仅当 box 未初始化（width=0）时才用 nodeWidth 默认值。
   * - height：取 max(当前 height, baseHeight + portCount * perPortHeight)——
   *   保证端口放得下，但不压缩用户特意拉高的尺寸。
   * 子类增删/重建端口后调一次即可。
   */
  protected updateBoxByPortCount(portCount: number): void {
    const [curW, curH] = this.box
    const autoH = this.baseHeight + portCount * this.perPortHeight
    // width：用户已设置过就保留，否则用默认 nodeWidth
    const w = curW > 0 ? curW : this.nodeWidth
    // height：只撑高、不压缩
    const h = Math.max(curH, autoH)
    this.setBox(w, h)
  }

  /**
   * 恢复持久化保存的 box。子类 initStateBySaveData 应该在**所有 rebuild 操作完成后**调它，
   * 否则会被 updateBoxByPortCount / 自己的 setBox 覆盖掉用户保存的尺寸。
   */
  protected restoreBox(): void {
    if (this.pendingBox) {
      this.setBox(this.pendingBox[0], this.pendingBox[1])
      this.pendingBox = undefined
    }
  }

  // —— 持久化 ——

  /** 保存：额外带上 childIds 和 box */
  override getSaveDataByState(): Record<string, unknown> {
    return {
      ...super.getSaveDataByState(),
      childIds: this.children.map((c) => c.id),
      box: this.box as readonly [number, number]
    }
  }

  /**
   * 恢复：暂存 box（子类 rebuild 完端口后调 restoreBox）+ 暂存 childIds。
   * 不直接 setBox——子类可能有 rebuildAllPorts / updateBoxByPortCount 等自动撑高操作，
   * 会把这里直接 setBox 的结果覆盖掉。推迟到子类末尾调 restoreBox() 才能保证用户保存的尺寸生效。
   */
  override initStateBySaveData(state: Record<string, unknown>): void {
    super.initStateBySaveData(state)

    const box = state.box as [number, number] | undefined
    if (box !== undefined) {
      this.pendingBox = [box[0], box[1]]
    }

    const ids = state.childIds
    if (Array.isArray(ids)) {
      this.pendingChildIds = ids.filter((x): x is string => typeof x === 'string')
    }
  }

  // —— 生命周期 ——

  /** 销毁前批量释放子节点回画布，避免子节点丢失 */
  override beforeDestroy(): void {
    // 先释放，保证 super.beforeDestroy 不会让 scene 把已消失的子节点当孤儿处理
    while (this.children.length > 0) {
      this.removeChild(this.children[this.children.length - 1])
    }
    super.beforeDestroy()
  }
}
