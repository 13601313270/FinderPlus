import type { NodePluginManifest } from '../manifest'
import { HumanPickerNode } from './node'
import render from './render.vue'
import HumanPickerIcon from '@renderer/assets/node-icons/HumanPickerNode.svg'

export const manifest: NodePluginManifest = {
  type: HumanPickerNode.TYPE,
  nodeClass: HumanPickerNode,
  title: {
    zh: '人工选择',
    en: 'Human Picker',
    ja: '人工選択',
    ko: '수동 선택',
    es: 'Selección manual',
    ar: 'اختيار يدوي',
    fr: 'Sélection manuelle',
    pt: 'Seleção manual',
    ru: 'Ручной выбор',
    hi: 'मानव चयन',
    id: 'Pilihan Manual',
    de: 'Manuelle Auswahl',
    vi: 'Chọn thủ công',
    tr: 'Manuel Seçim',
    it: 'Selezione manuale',
  },
  render,
  detailPanel: () => import('./HumanPickerDetailPanel.vue'),
  iconImage: HumanPickerIcon,
  category: 'flow',
  platforms: ['mac'],
}

export default manifest
