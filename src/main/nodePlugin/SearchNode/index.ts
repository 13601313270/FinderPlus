import type { NodePluginManifest } from '../manifest'
import { SearchNode } from './node'
import render from './render.vue'

export const manifest: NodePluginManifest = {
  type: SearchNode.TYPE,
  nodeClass: SearchNode,
  title: {
    zh: '联网搜索',
    en: 'Web Search',
    ja: 'ウェブ検索',
    ko: '웹 검색',
    es: 'Búsqueda web',
    ar: 'بحث على الويب',
    fr: 'Recherche web',
    pt: 'Pesquisa na web',
    ru: 'Веб-поиск',
    hi: 'वेब खोज',
    id: 'Pencarian web',
    de: 'Websuche',
    vi: 'Tìm kiếm web',
    tr: 'Web arama',
    it: 'Ricerca web'
  },
  render,
  category: 'tool',
  detailPanel: () => import('./SearchDetailPanel.vue'),
  platforms: ['mac']
}

export default manifest
