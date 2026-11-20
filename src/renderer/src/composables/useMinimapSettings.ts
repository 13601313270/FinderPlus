import { ref } from 'vue'

/**
 * 小地图显示开关（module 级单例）。
 *
 * 存储：localStorage（键 canvasdesk.minimap.visible）。
 * 默认 true，已有用户不会受影响。
 *
 * 影响范围：控制画布右下角的小地图浮层是否显示，
 * 不影响画布渲染、不影响节点连线等其它功能。
 */

const STORAGE_KEY = 'canvasdesk.minimap.visible'

function loadVisible(): boolean {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (raw === null) return true
  return raw !== 'false'
}

const showMinimap = ref<boolean>(loadVisible())

function setShowMinimap(visible: boolean): void {
  showMinimap.value = visible
  localStorage.setItem(STORAGE_KEY, visible ? 'true' : 'false')
}

export function useMinimapSettings() {
  return { showMinimap, setShowMinimap }
}
