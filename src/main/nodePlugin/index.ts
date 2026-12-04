import type { Node } from '../engine/node/Node'
import type { NodePluginManifest } from './manifest'
import { FileNode } from './FileNode/node'
import { manifest as textInputManifest } from './TextInputNode'
import { manifest as multimodalInputManifest } from './MultimodalInputNode'
import { manifest as textDisplayManifest } from './TextDisplayNode'
import { manifest as numberDisplayManifest } from './NumberDisplayNode'
import { manifest as numberInputManifest } from './NumberInputNode'
import { manifest as boolInputManifest } from './BoolInputNode'
import { manifest as boolDisplayManifest } from './BoolDisplayNode'
import { manifest as radioManifest } from './RadioNode'
import { manifest as txtFileManifest } from './TxtFileNode'
import { manifest as htmlFileManifest } from './HtmlFileNode'
import { manifest as jsonFileManifest } from './JsonFileNode'
import { manifest as imgFileManifest } from './ImgFileNode'
import { manifest as audioFileManifest } from './AudioFileNode'
import { manifest as videoFileManifest } from './VideoFileNode'
import { manifest as pdfFileManifest } from './PdfFileNode'
import { manifest as anyFileManifest } from './AnyFileNode'
import { manifest as fileInfoManifest } from './FileInfoNode'
import { manifest as imagePreviewManifest } from './ImagePreviewNode'
import { manifest as imageCompressManifest } from './ImageCompressNode'
import { manifest as imageQualityManifest } from './ImageQualityNode'
import { manifest as folderManifest } from './FolderNode'
import { manifest as imgFolderManifest } from './ImgFolderNode'
import { manifest as audioFolderManifest } from './AudioFolderNode'
import { manifest as llmManifest } from './LLMNode'
import { manifest as imageGenManifest } from './ImageGenNode'
import { manifest as ttsManifest } from './TTSNode'
import { manifest as sttManifest } from './STTNode'
import { manifest as s2vManifest } from './S2VNode'
import { manifest as recorderManifest } from './RecorderNode'
import { manifest as audioTrimManifest } from './AudioTrimNode'
import { manifest as audioSpeedManifest } from './AudioSpeedNode'
import { manifest as audioPlayManifest } from './AudioPlayNode'
import { manifest as audioMergeManifest } from './AudioMergeNode'
import { manifest as humanReviewManifest } from './HumanReviewNode'
import { manifest as humanPickerManifest } from './HumanPickerNode'
import { manifest as stringConcatManifest } from './StringConcatNode'
import { manifest as commandManifest } from './CommandNode'
import { manifest as codeManifest } from './CodeNode'
import { manifest as backgroundRemoveManifest } from './BackgroundRemoveNode'
import { manifest as imageOverlayManifest } from './ImageOverlayNode'
import { manifest as switchManifest } from './SwitchNode'
import { manifest as wireManifest } from './WireNode'
import { manifest as accumulatorManifest } from './AccumulatorNode'
import { manifest as delayManifest } from './DelayNode'
import { manifest as stackManifest } from './StackNode'
import { manifest as queueManifest } from './QueueNode'
import { manifest as httpRequestManifest } from './HttpRequestNode'
import { manifest as crawlerManifest } from './CrawlerNode'
import { manifest as browserManifest } from './BrowserNode'
import { manifest as ossManifest } from './OssNode'
import { manifest as ossExistsManifest } from './OssExistsNode'
import { manifest as ossDownloadManifest } from './OssDownloadNode'
import { manifest as jsonDisplayManifest } from './JsonDisplayNode'
import { manifest as imageCropManifest } from './ImageCropNode'
import { manifest as imageToPdfManifest } from './ImageToPdfNode'
import { manifest as promiseAllManifest } from './PromiseAllNode'
import { manifest as tableManifest } from './TableNode'
import { manifest as scheduleManifest } from './ScheduleNode'
import { manifest as mergeManifest } from './MergeNode'
import { manifest as notifyManifest } from './NotifyNode'
import { manifest as convertManifest } from './ConvertNode'
import { manifest as externalCallManifest } from './ExternalCallNode'
import { manifest as manualTriggerManifest } from './ManualTriggerNode'
import { manifest as feishuReceiveManifest } from './FeishuReceiveNode'
import { manifest as feishuSendManifest } from './FeishuSendNode'
import { manifest as harnessManifest } from './HarnessNode'
import { manifest as proxyManifest } from './ProxyNode'
import { manifest as loopManifest } from './LoopNode'
import { manifest as searchManifest } from './SearchNode'

/**
 * 插件注册表：所有节点插件的 manifest 汇总。
 *
 * 使用方只认这里的 type -> manifest 映射，不再自己 import 具体 node.ts / render.vue，
 * 「节点类 ↔ 渲染组件」的配对由各插件 index.ts 声明、这里统一收口。
 *
 * 数组顺序很重要：resolveByExtension 单遍扫描，先命中先返回。
 * 所以拆成三组 merge：功能节点 → 具体文件节点 → 兜底文件节点。
 * 多个兜底节点之间按 anyFileGroup 内声明顺序决定优先级。
 */
const functionalManifests: NodePluginManifest[] = [
  textInputManifest,
  multimodalInputManifest,
  textDisplayManifest,
  numberDisplayManifest,
  numberInputManifest,
  boolInputManifest,
  boolDisplayManifest,
  radioManifest,
  fileInfoManifest,
  imagePreviewManifest,
  imageCompressManifest,
  imageQualityManifest,
  backgroundRemoveManifest,
  imageOverlayManifest,
  folderManifest,
  imgFolderManifest,
  audioFolderManifest,
  llmManifest,
  harnessManifest,
  imageGenManifest,
  ttsManifest,
  sttManifest,
  s2vManifest,
  recorderManifest,
  audioTrimManifest,
  audioSpeedManifest,
  audioPlayManifest,
  audioMergeManifest,
  humanReviewManifest,
  humanPickerManifest,
  stringConcatManifest,
  convertManifest,
  commandManifest,
  codeManifest,
  externalCallManifest,
  switchManifest,
  wireManifest,
  accumulatorManifest,
  delayManifest,
  promiseAllManifest,
  stackManifest,
  queueManifest,
  mergeManifest,
  httpRequestManifest,
  crawlerManifest,
  browserManifest,
  ossManifest,
  ossExistsManifest,
  ossDownloadManifest,
  jsonDisplayManifest,
  imageCropManifest,
  imageToPdfManifest,
  notifyManifest,
  tableManifest,
  scheduleManifest,
  feishuReceiveManifest,
  feishuSendManifest,
  manualTriggerManifest,
  proxyManifest,
  loopManifest,
  searchManifest
]

const fileManifests: NodePluginManifest[] = [
  txtFileManifest,
  htmlFileManifest,
  jsonFileManifest,
  imgFileManifest,
  audioFileManifest,
  videoFileManifest,
  pdfFileManifest
]

const fallbackManifests: NodePluginManifest[] = [
  anyFileManifest
]

export const nodeManifests: readonly NodePluginManifest[] = [
  ...functionalManifests,
  ...fileManifests,
  ...fallbackManifests
]

/**
 * 调色板专用列表：功能节点 + 文件类型节点。
 * 文件类型节点（txt-file、img-file、any-file）既支持外部拖入创建，
 * 也支持从调色板放入空节点后通过输入端口传入文件路径。
 */
export const paletteManifests: readonly NodePluginManifest[] = [
  ...functionalManifests,
  ...fileManifests,
  ...fallbackManifests
]

const byType = new Map<string, NodePluginManifest>(nodeManifests.map((m) => [m.type, m]))

/** 按节点 type 取 manifest；未知类型返回 undefined */
export function getNodeManifest(type: string): NodePluginManifest | undefined {
  return byType.get(type)
}

/** 按节点实例取 manifest（包装 getNodeManifest，少一个 extraneous 参数） */
export function manifestFor(node: Node): NodePluginManifest | undefined {
  return byType.get(node.type)
}

/**
 * 根据文件后缀反查承接该后缀的 FileNode 子类 manifest。
 *
 * 用于拖拽分发：App.vue 拖入文件后，拿到后缀（如 'txt'），
 * 用这个函数找到 TxtFileNode 的 manifest，然后构造节点、走跟随/放置流程。
 *
 * 匹配逻辑：大小写不敏感；后缀带不带点都能识别（传 'txt' 或 '.txt' 都行）。
 * 单遍扫描 nodeManifests 数组，先命中先返回——数组顺序（功能节点 →
 * 具体文件节点 → 兜底文件节点）天然保证兜底排在最后。
 */
export function resolveByExtension(ext: string): NodePluginManifest | undefined {
  // 归一化：小写 + 确保以点开头
  const normalized = ext.toLowerCase().startsWith('.') ? ext.toLowerCase() : `.${ext.toLowerCase()}`

  for (const manifest of nodeManifests) {
    const cls = manifest.nodeClass
    if (!(cls.prototype instanceof FileNode)) continue
    const fileCls = cls as unknown as typeof FileNode
    if (fileCls.acceptsExtension(normalized)) {
      return manifest
    }
  }
  return undefined
}