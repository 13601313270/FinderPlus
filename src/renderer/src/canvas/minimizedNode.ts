/**
 * 最小化节点的尺寸设计常量。
 *
 * 所有需要"知道 mini 节点在世界坐标下占多大"的代码（渲染层外壳、
 * edges 端口锚点、命中判定）都应该从这里 import，不要自己写 80。
 *
 * 为什么 width 固定 80、height 却随端口数自适应：
 * mini 态下端口圆点仍然要排开让用户看得出哪边连了线——端口一多时
 * height 涨到 92/104/… 才能不溢出；但 width 保持 80 作为统一的图标卡片宽度。
 */

import type { Node } from '../../../main/engine/node/Node'

/** mini 节点固定宽度（世界像素） */
export const MINIMIZED_SIZE = 80

/** 每多一个端口，外壳高度增加的像素（对应 .port 圆点直径 12px） */
export const MINIMIZED_PORT_STEP = 12

/**
 * 根据端口数算 mini 态下的外壳高度。
 *
 * 渲染层有两套端口口径：NodeShell 只算 in/out，NodeProxy 算
 * in/out/calls/callback。直接传 Node 实例进来就能自动对齐——
 * 普通节点 callPorts/callbackPorts.length 都是 0，max 自然退化成 in/out。
 */
export function miniHeightOf(node: Node): number {
  const count = Math.max(
    node.inputPorts.length,
    node.outputPorts.length,
    node.callPorts.length,
    node.callbackPorts.length
  )
  return Math.max(MINIMIZED_SIZE, count * MINIMIZED_PORT_STEP)
}

/**
 * 算一个节点的"有效外壳尺寸"——mini 状态用自适应尺寸，展开状态用 node.box。
 * edges 端口锚点、命中判定等所有需要和渲染层视觉对齐的逻辑，都应该走这个函数。
 */
export function effectiveNodeBox(node: Node): { width: number; height: number } {
  if (node.minimized) {
    return { width: MINIMIZED_SIZE, height: miniHeightOf(node) }
  }
  return { width: node.box[0], height: node.box[1] }
}
