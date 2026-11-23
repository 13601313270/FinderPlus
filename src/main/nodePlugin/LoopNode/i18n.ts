import type { LocalizedText } from '../../../shared/language'

export const collectionLabel: LocalizedText = { zh: '集合 ←', en: 'Collection ←' }
export const indexLabel: LocalizedText = { zh: '当前轮次', en: 'Index' }
export const callLabel: LocalizedText = { zh: '调用 →', en: 'Call →' }
export const callbackLabel: LocalizedText = { zh: '回调 ←', en: 'Callback ←' }
export const resultLabel: LocalizedText = { zh: '结果 ↓', en: 'Result ↓' }

export const messages = {
  progress: { zh: '进度', en: 'Progress' } satisfies LocalizedText,
  noChildHint: { zh: '拖入一个节点作为循环体', en: 'Drop a node as loop body' } satisfies LocalizedText,
  waitingCollection: { zh: '等待输入集合…', en: 'Waiting for collection…' } satisfies LocalizedText,
  runningPrefix: { zh: '迭代中', en: 'Iterating' } satisfies LocalizedText,
  done: { zh: '完成', en: 'Done' } satisfies LocalizedText,
}
