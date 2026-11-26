import { ref } from 'vue'

/**
 * 内存监控面板显示开关（module 级单例）。
 *
 * 存储：localStorage（键 canvasdesk.memoryMonitor.visible）。
 * 默认 true，首次打开应用就能看到左下角面板。
 *
 * 影响范围：控制画布左下角的内存监控浮层是否显示，
 * 不影响渲染进程内存采样逻辑——采样在 composable 内部独立跑，
 * 但面板隐藏后 DOM 会被卸载，composable 的定时器随之清掉。
 */

const STORAGE_KEY = 'canvasdesk.memoryMonitor.visible'

function loadVisible(): boolean {
  const raw = localStorage.getItem(STORAGE_KEY)
  if (raw === null) return true
  return raw !== 'false'
}

const showMemoryMonitor = ref<boolean>(loadVisible())

function setShowMemoryMonitor(visible: boolean): void {
  showMemoryMonitor.value = visible
  localStorage.setItem(STORAGE_KEY, visible ? 'true' : 'false')
}

export function useMemoryMonitorSettings() {
  return { showMemoryMonitor, setShowMemoryMonitor }
}
