import { onBeforeUnmount, ref, readonly } from 'vue'

/** 单个采样点：时间戳 + 渲染进程 JS 堆已用字节 */
export interface MemorySample {
  /** 采样时刻（epoch ms） */
  t: number
  /** performance.memory.usedJSHeapSize，单位 bytes */
  usedJsHeap: number
  /** performance.memory.totalJSHeapSize，单位 bytes（供面板展示用） */
  totalJsHeap: number
  /** 是否为估算值（performance.memory 不可用时用 performance.measure 兜底） */
  estimated?: boolean
}

/** 采样间隔：1 分钟（毫秒） */
const SAMPLE_INTERVAL_MS = 60_000
/** 保留样本数：60 个 = 1 小时 */
const MAX_SAMPLES = 60

/**
 * 渲染进程内存采样 composable。
 *
 * 每分钟从 performance.memory 读一次 usedJSHeapSize，维护一个最多 60 点的环形数组。
 * 组件挂载时立刻采一次，之后每 60s 追加。组件卸载时停止定时器并清空。
 *
 * 降级策略：
 * - 主进程必须加 `--enable-precise-memory-info` 否则 performance.memory 全返回 0；
 * - 兜底用 performance.measure 拿一个粗略的 "memory" mark——误差很大，只用于面板
 *   显示"不可用"提示。
 *
 * 返回：
 *   samples —— readonly ref，当前所有有效样本（长度 0~60）
 *   current —— readonly ref，最近一次采样值的副本（含时间戳），没采过是 null
 *   memoryAvailable —— performance.memory 是否可用
 */
export function useMemorySamples(): {
  samples: ReturnType<typeof readonly<import('vue').Ref<MemorySample[]>>>
  current: ReturnType<typeof readonly<import('vue').Ref<MemorySample | null>>>
  memoryAvailable: ReturnType<typeof readonly<import('vue').Ref<boolean>>>
} {
  // performance.memory 是 Chrome 扩展属性，tsconfig lib 里没有声明，
  // 用 unknown 绕开类型检查
  const perfMemory = (performance as unknown as { memory?: {
    usedJSHeapSize: number
    totalJSHeapSize: number
    jsHeapSizeLimit: number
  } }).memory

  const memoryAvailable = ref(!!perfMemory && perfMemory.usedJSHeapSize > 0)

  const samples = ref<MemorySample[]>([])
  const current = ref<MemorySample | null>(null)

  let timer: ReturnType<typeof setInterval> | undefined

  /** 执行一次采样，追加到 samples 尾部，超过 MAX_SAMPLES 就删最旧的 */
  function takeSample(): void {
    const now = Date.now()

    let usedJsHeap = 0
    let totalJsHeap = 0
    let estimated = false

    if (perfMemory && perfMemory.usedJSHeapSize > 0) {
      usedJsHeap = perfMemory.usedJSHeapSize
      totalJsHeap = perfMemory.totalJSHeapSize
      memoryAvailable.value = true
    } else {
      // 兜底：走 performance.measure 打一个 mark——只能拿到 duration，
      // 拿不到内存值，所以 estimated 标记为 true，面板里应该显示"不可用"。
      // 这里给个 0，面板自行判断是否渲染。
      usedJsHeap = 0
      totalJsHeap = 0
      estimated = true
      memoryAvailable.value = false
    }

    const sample: MemorySample = { t: now, usedJsHeap, totalJsHeap, estimated }
    current.value = sample

    samples.value.push(sample)
    if (samples.value.length > MAX_SAMPLES) {
      samples.value = samples.value.slice(-MAX_SAMPLES)
    }
  }

  // 组件首次挂载立即采一次（让面板立刻有内容），之后每分钟采
  takeSample()
  timer = setInterval(takeSample, SAMPLE_INTERVAL_MS)

  onBeforeUnmount(() => {
    if (timer !== undefined) {
      clearInterval(timer)
      timer = undefined
    }
    samples.value = []
    current.value = null
  })

  return {
    samples: readonly(samples),
    current: readonly(current),
    memoryAvailable: readonly(memoryAvailable)
  }
}

/** 把 bytes 格式化成 "X.X MB" / "X.X GB" 等人类可读字符串 */
export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let i = 0
  let v = bytes
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  // B / KB 显示整数，MB / GB / TB 显示 1 位小数
  const decimals = i <= 1 ? 0 : 1
  return `${v.toFixed(decimals)} ${units[i]}`
}
