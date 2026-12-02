import type { Scene } from '../../../main/engine/graph/Scene'
import type { Edge } from '../../../main/engine/graph/Edge'
import type { Node } from '../../../main/engine/node/Node'
import { InputPort } from '../../../main/engine/port/InputPort'
import { MethodPort } from '../../../main/engine/port/MethodPort'
import { OutputPort } from '../../../main/engine/port/OutputPort'
import { type PortSide, type Vec2 } from './elements'
import { effectiveNodeBox } from './minimizedNode'
import { Value } from 'src/main/engine/data/Value'

/**
 * 连线的**纯几何**：把一条 Edge 算成「画布上从哪个端口连到哪个端口」。
 *
 * 端口自身不带 owner（OutputPort 连 owner 字段都没有），所以「这条边属于哪两个节点」
 * 由 Scene 反查：拿端口去各节点的端口集合里比对。节点数量级很小，线性扫足够。
 *
 * 端点取**端口圆点的中心**，不是卡片边线的中点：一条边本来就是「某个输出端口 -> 某个输入
 * 端口」，画到圆点上，才能一眼看出是哪个端口出去的、进了哪个端口。圆点位置由 elements.ts
 * 实测（相对卡片的偏移 + 节点世界坐标）。
 */

export interface EdgeGeometry {
  /** 这条几何属于哪条边——删除按钮要拿它去 Scene.removeEdge */
  readonly edge: Edge
  /** 起点：上游输出端口圆点的中心 */
  readonly from: Vec2
  /** 终点：下游输入端口圆点的中心 */
  readonly to: Vec2
  /** 连线正中央（三次贝塞尔曲线 t=0.5），删除按钮落在这里 */
  readonly mid: Vec2
  /** 起点到终点的欧氏距离——太短时不画删除按钮，避免盖住节点 */
  readonly length: number
  /** 起点端口 side（用于画曲线时决定控制点方向） */
  readonly fromSide: PortSide
  /** 终点端口 side（用于画曲线时决定控制点方向） */
  readonly toSide: PortSide
  /** 起点端口类型（用于画曲线时决定控制点方向） */
  readonly fromType: string
  /** 终点端口类型（用于画曲线时决定控制点方向） */
  readonly toType: string
}

/** 主画布贝塞尔的控制距离下限：节点挨太近时曲线也能看出弧度 */
const BEZIER_HANDLE_MIN = 40

/**
 * 每个端口 side 对应的控制点延伸方向向量：
 * - out（右侧输出端口）：向右 → (1, 0)
 * - in（左侧输入端口）：向左 → (-1, 0)
 * - method（底部方法端口）：向上 → (0, -1)
 *
 * 控制点 = 端口锚点 + handleLength * direction
 */
const SIDE_DIRECTION: Record<PortSide, { dx: number; dy: number }> = {
  out: { dx: 1, dy: 0 },
  in: { dx: -1, dy: 0 },
  method: { dx: 0, dy: 1 },
  calls: { dx: 1, dy: 0 },
  callback: { dx: -1, dy: 0 },
}

/**
 * 算三次贝塞尔曲线的两个控制点。
 * 每个端点的控制点沿该端口 side 的方向向量延伸 handleLength。
 *
 * @param fromSide 起点端口 side（默认 'out'）
 * @param toSide   终点端口 side（默认 'in'）
 * @param minHandle 控制点的最小延伸距离（默认 40）
 */
export function bezierControls(
  from: Vec2,
  to: Vec2,
  opts?: {
    fromSide?: PortSide
    toSide?: PortSide
    minHandle?: number
  }
): { c1: Vec2; c2: Vec2 } {
  const fromSide: PortSide = opts?.fromSide ?? 'out'
  const toSide: PortSide = opts?.toSide ?? 'in'
  const minHandle: number = opts?.minHandle ?? BEZIER_HANDLE_MIN

  // 控制距离：两端点欧氏距离的 30%，下限 minHandle
  // 不按 dx 或 dy 单独算——因为端口方向可能不同（右 + 上），
  // 用总距离的比例更统一，曲线形状自然
  const dist = Math.hypot(to.x - from.x, to.y - from.y)
  const handleLength = Math.min(Math.max(dist * 0.3, minHandle), 300)

  const dFrom = SIDE_DIRECTION[fromSide]
  const dTo = SIDE_DIRECTION[toSide]
  // sadf

  return {
    c1: {
      x: from.x + dFrom.dx * handleLength,
      y: from.y + dFrom.dy * handleLength
    },
    c2: {
      x: to.x + dTo.dx * handleLength,
      y: to.y + dTo.dy * handleLength
    }
  }
}

/** 生成三次贝塞尔曲线的 SVG d 属性 */
export function bezierPath(
  from: Vec2,
  to: Vec2,
  opts?: {
    fromSide?: PortSide;
    toSide?: PortSide;
    fromType: string;
    toType: string;
    minHandle?: number
  }
): string {
  const { c1, c2 } = bezierControls(from, to, opts)
  // if (opts?.toType === 'wire' && opts?.fromType === 'wire') {
  //   return `M ${from.x} ${from.y} L ${to.x} ${to.y}`
  // } else if (opts?.toType === 'wire') {
  //   return `M ${from.x} ${from.y} Q ${c1.x} ${c1.y}, ${to.x} ${to.y}`
  // } else if (opts?.fromType === 'wire') {
  //   return `M ${from.x} ${from.y} Q ${c2.x} ${c2.y}, ${to.x} ${to.y}`
  // } else {
  //   return `M ${from.x} ${from.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${to.x} ${to.y}`
  // }
  return `M ${from.x} ${from.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${to.x} ${to.y}`
}

/** 三次贝塞尔曲线的中点（参数 t=0.5） */
export function bezierMid(
  from: Vec2,
  to: Vec2,
  opts?: {
    fromSide?: PortSide;
    toSide?: PortSide;
    minHandle?: number;
    fromType: string;
    toType: string;
  }): Vec2 {
  const { c1, c2 } = bezierControls(from, to, opts)
  // if (opts?.toType === 'wire' && opts?.fromType === 'wire') {
  //   return {
  //     x: 0.5 * from.x + 0.5 * to.x,
  //     y: 0.5 * from.y + 0.5 * to.y
  //   }
  // } else if (opts?.toType === 'wire') {
  //   // 二次贝塞尔 t=0.5：P = 0.25*from + 0.5*c1 + 0.25*to
  //   return {
  //     x: 0.25 * from.x + 0.5 * c1.x + 0.25 * to.x,
  //     y: 0.25 * from.y + 0.5 * c1.y + 0.25 * to.y
  //   }
  // } else if (opts?.fromType === 'wire') {
  //   return {
  //     x: 0.25 * from.x + 0.5 * c2.x + 0.25 * to.x,
  //     y: 0.25 * from.y + 0.5 * c2.y + 0.25 * to.y
  //   }
  // } else {
  //   // 三次贝塞尔 t=0.5：P = 0.125*from + 0.375*c1 + 0.375*c2 + 0.125*to
  //   return {
  //     x: 0.125 * from.x + 0.375 * c1.x + 0.375 * c2.x + 0.125 * to.x,
  //     y: 0.125 * from.y + 0.375 * c1.y + 0.375 * c2.y + 0.125 * to.y
  //   }
  // }
  // 三次贝塞尔 t=0.5：P = 0.125*from + 0.375*c1 + 0.375*c2 + 0.125*to
  return {
    x: 0.125 * from.x + 0.375 * c1.x + 0.375 * c2.x + 0.125 * to.x,
    y: 0.125 * from.y + 0.375 * c1.y + 0.375 * c2.y + 0.125 * to.y
  }
}

function ownsPort(node: Node, port: OutputPort<Value> | InputPort): boolean {
  // MethodPort 不在 inputPorts 数组里，需要额外检查
  const allInputLike = [
    ...node.inputPorts,
    ...(node.methodPorts ?? []),
    ...(node.callbackPorts ?? []),
  ]
  const allOutLlike = [
    ...node.outputPorts,
    ...(node.callPorts ?? []),
  ]
  return [...allOutLlike, ...allInputLike].some((candidate) => candidate === port)
}

/** 端口 -> 所属节点。节点已被移出场景时返回 undefined，调用方自然跳过这条边 */
function ownerOfPort(scene: Scene, port: OutputPort<Value> | InputPort): Node | undefined {
  return scene.allNodes.find((node) => ownsPort(node, port))
}

/**
 * 判断端口属于哪一侧：
 * - OutputPort → 'out'（右侧）
 * - MethodPort → 'method'（底部）
 * - 其他 InputPort → 'in'（左侧）
 */
function sideOfPort(port: OutputPort<Value> | InputPort): PortSide {
  // 必须先判 MethodPort——它继承 InputPort，instanceof 对 TypeScript 类型收窄有效
  if (port instanceof MethodPort) return 'method'
  if (port instanceof OutputPort) return 'out'
  return 'in'
}

/**
 * 端口锚点：圆点中心；圆点还没登记（节点刚挂载、或该节点类型没渲染 NodePorts）时，
 * 退回卡片对应侧边的中点——宁可端点粗略，也别让线凭空消失。
 *
 * 最小化节点特判：node.box 存的是展开状态的硬尺寸（比如 220×400），
 * 必须按端口数量算出真实外壳高度才能让锚点对齐视觉。effectiveNodeBox()
 * 封装了这套口径——mini 态用 80 固定宽 + max(80, 端口数×12) 自适应高，
 * 展开态直接读 node.box。
 */
function portAnchor(node: Node, port: OutputPort<Value> | InputPort, side: PortSide): Vec2 {
  const { width, height } = effectiveNodeBox(node);
  if (port instanceof OutputPort) {
    const index = node.outputPorts.indexOf(port);
    if (index !== -1) {
      return {
        x: node.worldPosition[0] + width,
        y: node.worldPosition[1] + (height / (node.outputPorts.length + 1) * (index + 1)),
      }
    } else {
      const indexCall = node.callPorts.indexOf(port);
      if (indexCall !== -1) {
        return {
          x: node.worldPosition[0] + 20,
          y: node.worldPosition[1] + (height / (node.callPorts.length + 1) * (indexCall + 1)),
        }
      }
    }
  } else if (port instanceof MethodPort) {
    const index = node.methodPorts.indexOf(port);
    if (index !== -1) {
      return {
        x: node.worldPosition[0] + (width / (node.methodPorts.length + 1) * (index + 1)),
        y: node.worldPosition[1] + height,
      }
    }
  } else if (port instanceof InputPort) {
    const index = node.inputPorts.indexOf(port);
    if (index !== -1) {
      return {
        x: node.worldPosition[0],
        y: node.worldPosition[1] + (height / (node.inputPorts.length + 1) * (index + 1)),
      }
    } else {
      const indexCallBack = node.callbackPorts.indexOf(port);
      if (indexCallBack !== -1) {
        return {
          x: node.worldPosition[0] + width - 20,
          y: node.worldPosition[1] + (height / (node.callbackPorts.length + 1) * (indexCallBack + 1)),
        }
      }
    }
  }
  const box = {
    x: node.worldPosition[0],
    y: node.worldPosition[1],
    width,
    height
  };
  if (side === 'out') {
    if (node.type === 'wire') {
      return { x: 0, y: 0 }
    } else {
      return { x: box.x + box.width, y: box.y + box.height / 2 }
    }
  } else if (side === 'method') {
    // 底部方法端口兜底：卡片底部中点
    return { x: box.x + box.width / 2, y: box.y + box.height }
  } else if (side === 'calls') {
    return { x: box.x + box.width * 0.1, y: box.y + box.height / 2 }
  } else if (side === 'callback') {
    return { x: box.x + box.width * 0.9, y: box.y + box.height / 2 }
  } else {
    return { x: box.x, y: box.y + box.height / 2 }
  }
}

/** 算一条边的画布几何；任一端查不到节点（比如节点已被移除）时返回 undefined */
export function edgeGeometry(scene: Scene, edge: Edge): EdgeGeometry | undefined {
  const startNode = ownerOfPort(scene, edge.startPort)
  const endNode = ownerOfPort(scene, edge.endPort)
  if (!startNode || !endNode) return undefined

  const startPort = edge.startPort;

  const fromSide: PortSide = startPort.getOwner()?.callPorts?.includes(startPort) ? 'calls' : 'out';
  const endSide: PortSide = edge.endPort.getOwner()?.callbackPorts?.includes(edge.endPort) ? 'callback' : sideOfPort(edge.endPort)

  const from = portAnchor(startNode, edge.startPort, fromSide)
  const to = portAnchor(endNode, edge.endPort, endSide)
  // console.log('handleLength======', fromSide, from.x, to.x)

  return {
    edge,
    from,
    to,
    mid: bezierMid(from, to, { fromSide, toSide: endSide, fromType: startNode.type || '', toType: endNode.type || '' }),
    length: Math.hypot(to.x - from.x, to.y - from.y),
    fromSide,
    toSide: endSide,
    fromType: edge.startPort.getOwner()?.type || '',
    toType: edge.endPort.getOwner()?.type || ''
  }
}

/** 过滤掉算不出几何的边，让 filter 保持类型收窄 */
export function isEdgeGeometry(geometry: EdgeGeometry | undefined): geometry is EdgeGeometry {
  return geometry !== undefined
}
