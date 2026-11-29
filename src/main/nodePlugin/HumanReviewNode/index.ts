import type { NodePluginManifest } from '../manifest'
import { HumanReviewNode } from './node'
import render from './render.vue'

import HumanReviewIcon from '@renderer/assets/node-icons/HumanReviewNode.svg'

export const manifest: NodePluginManifest = {
  type: HumanReviewNode.TYPE,
  nodeClass: HumanReviewNode,
  title: {
    zh: '审阅',
    en: 'Review',
    ja: 'レビュー',
    ko: '검토',
    es: 'Revisión',
    ar: 'مراجعة',
    fr: 'Révision',
    pt: 'Revisão',
    ru: 'Проверка',
    hi: 'समीक्षा',
    id: 'Tinjauan',
    de: 'Prüfung',
    vi: 'Xem xét',
    tr: 'İnceleme',
    it: 'Revisione'
  },
  render,
  detailPanel: () => import('./HumanReviewDetailPanel.vue'),
  iconImage: HumanReviewIcon,
  category: 'flow',
  help: () => import('./HumanReviewHelpDialog.vue'),
  platforms: ["mac"],
}

export default manifest
