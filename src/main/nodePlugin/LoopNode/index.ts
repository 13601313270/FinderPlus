import type { NodePluginManifest } from '../manifest'
import { LoopNode } from './node'
import render from './render.vue'

export const manifest: NodePluginManifest = {
  type: LoopNode.TYPE,
  nodeClass: LoopNode,
  title: { zh: '循环', en: 'Loop' },
  render,
  detailPanel: () => import('./LoopNodeDetailPanel.vue'),
  category: 'flow',
  platforms: ['mac'],
}

export default manifest
