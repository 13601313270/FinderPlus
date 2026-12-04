import type { NodePluginManifest } from '../manifest'
import { AccumulatorNode } from './node'
import render from './render.vue'

import AccumulatorIcon from '@renderer/assets/node-icons/AccumulatorNode.svg'

export const manifest: NodePluginManifest = {
  type: AccumulatorNode.TYPE,
  nodeClass: AccumulatorNode,
  title: {
    zh: '累加器',
    en: 'Accumulator',
    ja: 'アキュムレータ',
    ko: '누적기',
    es: 'Acumulador',
    ar: 'المجمع',
    fr: 'Accumulateur',
    pt: 'Acumulador',
    ru: 'Аккумулятор',
    hi: 'संचयक',
    id: 'Akumulator',
    de: 'Akkumulator',
    vi: 'Bộ tích lũy',
    tr: 'Biriktirici',
    it: 'Accumulatore'
  },
  render,
  iconImage: AccumulatorIcon,
  category: 'flow',
  platforms: ['mac']
}

export default manifest
