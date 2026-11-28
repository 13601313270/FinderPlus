<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Node } from '../../main/engine/node/Node'
import { workspaceScene } from '../../main/engine/graph/SceneRegistry'
import { manifestFor, getNodeManifest, resolveByExtension } from '../../main/nodePlugin'
import { FileNode } from '../../main/nodePlugin/FileNode/node'
import { FileInfoNode } from '../../main/nodePlugin/FileInfoNode/node'
import { FolderNode } from '../../main/nodePlugin/FolderNode/node'
import { HarnessNode } from '../../main/nodePlugin/HarnessNode/node'
import { ContainerNode } from '../../main/engine/node/ContainerNode'
import { viewport, panViewport, zoomViewportAt, screenToWorld, setCanvasContainer, centerViewportOn, getCanvasContainer } from '@renderer/canvas/viewport'
import { effectiveNodeBox } from '@renderer/canvas/minimizedNode'

import {
  drawingMode,
  drawingPreview,
  enterDrawingMode,
  exitDrawingMode,
  addRect,
  clearDecorSelection,
  removeDecor,
  selectedDecorIds,
  restoreDecors
} from '@renderer/canvas/decor'
import EdgeLayer from './components/EdgeLayer.vue'
import DecorLayer from './components/DecorLayer.vue'
import NodeShell from './components/NodeShell.vue'
import NodeProxy from './components/NodeProxy.vue'
import NodeWire from './components/NodeWire.vue'
import ConnectionPreview from './components/ConnectionPreview.vue'
import Minimap from './components/Minimap.vue'
import MemoryMonitor from './components/MemoryMonitor.vue'
import NodePalette from './components/NodePalette.vue'
import NodeList from './components/NodeList.vue'
import ContextMenu, { type MenuItem } from './components/ContextMenu.vue'
import type { NodeMenuItem } from '../../main/engine/node/Node'
import { canvasNotice } from '@renderer/canvas/notice'
import HelpCenter from './components/HelpCenter.vue'
import NodeDetailDialog from './components/NodeDetailDialog.vue'
import OnboardingGuide from './components/OnboardingGuide.vue'
import SettingsDialog from './components/SettingsDialog.vue'
import PromptDialog from './components/PromptDialog.vue'
import AskDialog from './components/AskDialog.vue'
import CommandDialog from './components/CommandDialog.vue'
import CanvasPicker from './components/CanvasPicker.vue'
import HelpIcon from './components/icons/HelpIcon.vue'
import GearIcon from './components/icons/GearIcon.vue'
import AuthDialog from './components/AuthDialog.vue'
import MonacoHost from './components/MonacoHost.vue'
import { useHelpCenter } from '@renderer/composables/useHelpCenter'
import { useGlobalSettings } from '@renderer/composables/useGlobalSettings'
import { useLanguageSettings } from '@renderer/composables/useLanguageSettings'
import { useMinimapSettings } from '@renderer/composables/useMinimapSettings'
import { useMemoryMonitorSettings } from '@renderer/composables/useMemoryMonitorSettings'
import { useOnboarding } from '@renderer/composables/useOnboarding'
import { useAuth } from '@renderer/composables/useAuth'
import { fetchUserInfo, fetchCollaborators, requestCollaboration, fetchMyRequests, cancelAccessRequest, fetchMyBeReceived, rejectAccessRequest, resolveAccessRequest, fetchResolveList, type Collaborator, type MyAccessRequest, type ReceivedAccessRequest, type GrantedAccess } from '@renderer/api/auth'
import { IpcStorage } from '@renderer/composables/IpcStorage'
import { isSelfDragDrop, clearSelfDragDrop } from '@renderer/composables/useFileDragOut'
import { getDraggingNode, getDraggingNodeStartPos, clearDraggingNode } from '@renderer/composables/useNodePosition'

const { t } = useI18n()

/**
 * 系统应用菜单（macOS 屏幕顶部菜单栏 / Windows 菜单栏）的文案要跟着界面语言走，
 * 但菜单是主进程建的、语言却存在渲染进程的 localStorage 里，主进程读不到，
 * 所以这里把翻译好的文案推过去，主进程收到后重建菜单。
 * immediate: true 保证启动时也推一次。
 */
const { language } = useLanguageSettings()
watch(
  language,
  () => {
    window.appMenuApi?.setLabels({
      settings: t('app.settings'),
      file: t('app.fileMenu'),
      view: t('menu.view'),
      viewReload: t('menu.viewReload'),
      viewToggleDevTools: t('menu.viewToggleDevTools')
    })
  },
  { immediate: true }
)

// 空白画布：没有预置节点。所有节点都从左上角「＋」调色板添加。

// 全局帮助中心：任何地方调用 openCenter() 都会弹出带节点帮助列表的帮助对话框
const { openCenter: openHelpCenter } = useHelpCenter()

// 全局设置：工具栏按钮和系统应用菜单（macOS 顶部菜单栏「设置…」）共享同一弹窗
const { openSettings } = useGlobalSettings()

// 小地图显示开关（持久化到 localStorage）
const { showMinimap } = useMinimapSettings()
// 内存监控面板显示开关（持久化到 localStorage）
const { showMemoryMonitor } = useMemoryMonitorSettings()

// —— 本地模型运行状态（工具栏左侧展示）——
// loadedLocalLlmModels / loadedLocalImageModels 分别跟踪 LLM 和 文生图引擎
// 合并后展示为 chip，前缀区分
const loadedLocalLlmModels = ref<string[]>([])
const loadedLocalImageModels = ref<string[]>([])
const localImageBusy = ref(false)
let localModelRefreshTimer: ReturnType<typeof setInterval> | null = null

const loadedLocalModels = computed(() => {
  const llms = loadedLocalLlmModels.value.map(n => ({ name: n, kind: 'llm' as const }))
  const imgs = loadedLocalImageModels.value.map(n => ({ name: n, kind: 'image' as const }))
  return [...llms, ...imgs]
})

async function refreshLocalModelStatus(): Promise<void> {
  const llmApi = (window as any).localLlmApi
  const imgApi = (window as any).localImageApi

  if (llmApi) {
    try {
      const list = await llmApi.listModels()
      loadedLocalLlmModels.value = list.loaded
    } catch { /* 忽略 */ }
  }

  if (imgApi) {
    try {
      const list = await imgApi.listModels()
      loadedLocalImageModels.value = list.loaded
      localImageBusy.value = list.busy
    } catch { /* 忽略 */ }
  }
}

async function stopLocalModel(name: string, kind: 'llm' | 'image'): Promise<void> {
  const api = kind === 'image' ? (window as any).localImageApi : (window as any).localLlmApi
  if (!api) return
  const ok = await (window as any).showConfirm?.(
    kind === 'image' ? '停止图片模型' : '停止本地模型',
    `确定要停止 "${name}" 吗？内存将被释放，下次使用需要重新启动。`
  )
  if (!ok) return
  // 需要拿到完整路径
  const list = await api.listModels()
  const m = list.models.find((m: any) => m.name === name)
  if (!m) return
  await api.unloadModel(m.path)
  await refreshLocalModelStatus()
}

onMounted(() => {
  refreshLocalModelStatus()
  localModelRefreshTimer = setInterval(refreshLocalModelStatus, 3000)

  // —— 全局监听飞书卡片按钮点击 → 根据 nodeId 路由到对应节点 ——
  // @ts-ignore
  window.feishuApi?.onCardAction?.((payload) => {
    const nodeId = payload.value.nodeId
    if (!nodeId || typeof nodeId !== 'string') return
    const node = workspaceScene.getNode(nodeId)
    if (!node) return
    const action = payload.value.action
    if (!action || typeof action !== 'string') return

    if (node.type === 'human-review') {
      // 动态 import 避免顶层循环依赖
      import('../../main/nodePlugin/HumanReviewNode/node').then(({ HumanReviewNode }) => {
        if (!(node instanceof HumanReviewNode)) return
        if (action === 'approve') {
          node.approve()
        } else if (action === 'reject') {
          // 拒绝时从表单 form_value 里取理由（用户在卡片 input 里填的）
          const reason = (payload.formValue?.reject_reason as string) ?? ''
          node.reject(reason)
        }
      })
    } else if (node.type === 'human-picker') {
      import('../../main/nodePlugin/HumanPickerNode/node').then(({ HumanPickerNode }) => {
        if (!(node instanceof HumanPickerNode)) return
        if (action === 'pick') {
          // select_static 在 form_value 里回传选中项的 value（字符串形式的 index）
          const rawIndex = payload.formValue?.pick_index
          const index = typeof rawIndex === 'string' ? parseInt(rawIndex, 10) : Number(rawIndex)
          if (!Number.isNaN(index) && index >= 0) {
            node.selectItem(index)
          }
        }
      })
    }
  })
})

onUnmounted(() => {
  if (localModelRefreshTimer) {
    clearInterval(localModelRefreshTimer)
    localModelRefreshTimer = null
  }
})

// 认证状态：登录 / 注册 / 退出
const { isLoggedIn, user, openLogin, doLogout } = useAuth()

// 用户下拉菜单显隐（右上角头像点击展开）
const showUserMenu = ref(false)
let userMenuRef: HTMLElement | null = null
function setUserMenuRef(ref: unknown): void {
  // v-if 切换时 Vue 会先以 null 调用；组件挂载时传入组件实例
  if (ref === null || ref === undefined) {
    userMenuRef = null
    return
  }
  // template 里用 :ref="setUserMenuRef" 绑定到按钮容器
  userMenuRef = ref as HTMLElement
}

function toggleUserMenu(): void {
  showUserMenu.value = !showUserMenu.value
}

function closeUserMenu(): void {
  showUserMenu.value = false
}

async function handleLogout(): Promise<void> {
  closeUserMenu()
  await doLogout()
}

function handleLoginClick(): void {
  closeUserMenu()
  openLogin()
}

// —— 用户信息弹窗 ——
const showUserInfoDialog = ref(false)
const userInfoLoading = ref(false)
const userInfoError = ref<string | null>(null)
const userInfoResponse = ref<unknown>(null)

async function onViewUserInfo(): Promise<void> {
  closeUserMenu()
  showUserInfoDialog.value = true
  userInfoLoading.value = true
  userInfoError.value = null
  userInfoResponse.value = null
  try {
    const data = await fetchUserInfo()
    userInfoResponse.value = data
    console.log('[fetchUserInfo] success:', data)
  } catch (err) {
    const msg = err instanceof Error ? err.message : '请求失败'
    userInfoError.value = msg
    console.error('[fetchUserInfo] failed:', msg)
  } finally {
    userInfoLoading.value = false
  }
}

function closeUserInfoDialog(): void {
  showUserInfoDialog.value = false
}

// —— 协作工作流弹窗 ——
const showCollabDialog = ref(false)
const collabLoading = ref(false)
const collabError = ref<string | null>(null)
/** 弹窗当前激活的 tab：我的协作者 / 我授权出去 */
const collabTab = ref<'mine' | 'granted'>('mine')
const collaborators = ref<Collaborator[]>([])
const grantedList = ref<GrantedAccess[]>([])
const receivedRequests = ref<ReceivedAccessRequest[]>([])

async function onOpenCollabWorkflows(): Promise<void> {
  closeUserMenu()
  showCollabDialog.value = true
  collabLoading.value = true
  collabError.value = null
  collaborators.value = []
  grantedList.value = []
  receivedRequests.value = []
  try {
    // 并行拉取三个接口：我拥有的协作者 / 我授权出去的已授权记录 / 收到的申请
    const [collabData, resolveData, receivedData] = await Promise.all([
      fetchCollaborators().catch(() => null),
      fetchResolveList().catch(() => null),
      fetchMyBeReceived().catch(() => null)
    ])
    if (collabData) collaborators.value = collabData.res ?? []
    if (resolveData) grantedList.value = Array.isArray(resolveData) ? resolveData : []
    if (receivedData) receivedRequests.value = Array.isArray(receivedData) ? receivedData : []
    // 三个接口全败才报错
    if (!collabData && !resolveData && !receivedData) {
      collabError.value = '加载失败，请重试'
    }
  } catch (err) {
    collabError.value = err instanceof Error ? err.message : '请求失败'
  } finally {
    collabLoading.value = false
  }
}

function closeCollabDialog(): void {
  showCollabDialog.value = false
}

function switchCollabTab(tab: 'mine' | 'granted'): void {
  collabTab.value = tab
}

// —— 添加协作申请弹窗 ——
const showAddRequestDialog = ref(false)
const reqEmail = ref('')
const reqMessage = ref('')
const reqSending = ref(false)
const reqError = ref<string | null>(null)
const reqSuccess = ref(false)

function openAddRequestDialog(): void {
  reqEmail.value = ''
  reqMessage.value = ''
  reqError.value = null
  reqSuccess.value = false
  showAddRequestDialog.value = true
}

function closeAddRequestDialog(): void {
  showAddRequestDialog.value = false
}

async function onSubmitRequest(): Promise<void> {
  const email = reqEmail.value.trim()
  const message = reqMessage.value.trim()
  reqError.value = null

  if (!email) {
    reqError.value = '请输入对方邮箱'
    return
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
  if (!emailRegex.test(email)) {
    reqError.value = '邮箱格式不正确'
    return
  }
  if (!message) {
    reqError.value = '请输入申请理由'
    return
  }

  reqSending.value = true
  try {
    const res = await requestCollaboration(email, message)
    if (!res.ok) {
      reqError.value = res.error || '申请失败，请重试'
      return
    }
    reqSuccess.value = true
    // 成功后刷新协作者列表
    await refreshCollaborators()
  } catch (err) {
    reqError.value = err instanceof Error ? err.message : '网络请求失败'
  } finally {
    reqSending.value = false
  }
}

/** 重新拉取三个列表（申请成功 / 同意申请后调用） */
async function refreshCollaborators(): Promise<void> {
  collabLoading.value = true
  collabError.value = null
  try {
    const [collabData, resolveData, receivedData] = await Promise.all([
      fetchCollaborators().catch(() => null),
      fetchResolveList().catch(() => null),
      fetchMyBeReceived().catch(() => null)
    ])
    if (collabData) collaborators.value = collabData.res ?? []
    if (resolveData) grantedList.value = Array.isArray(resolveData) ? resolveData : []
    if (receivedData) receivedRequests.value = Array.isArray(receivedData) ? receivedData : []
    if (!collabData && !resolveData && !receivedData) {
      collabError.value = '刷新失败，请重试'
    }
  } catch (err) {
    collabError.value = err instanceof Error ? err.message : '请求失败'
  } finally {
    collabLoading.value = false
  }
}

// —— 我发起的申请弹窗 ——
const showMyReqDialog = ref(false)
const myReqLoading = ref(false)
const myReqError = ref<string | null>(null)
const myRequests = ref<MyAccessRequest[]>([])

async function openMyRequests(): Promise<void> {
  showMyReqDialog.value = true
  myReqLoading.value = true
  myReqError.value = null
  try {
    const data = await fetchMyRequests()
    myRequests.value = Array.isArray(data) ? data : []
  } catch (err) {
    myReqError.value = err instanceof Error ? err.message : '请求失败'
  } finally {
    myReqLoading.value = false
  }
}

function closeMyReqDialog(): void {
  showMyReqDialog.value = false
}

/** 撤销某条申请：先二次确认，再调接口，成功后刷新列表 */
async function onCancelRequest(req: MyAccessRequest): Promise<void> {
  const ok = await window.showConfirm('撤销申请', `确定要撤销向 ${req.targetEmail} 发起的协作申请吗？撤销后对方将无法看到此申请。`)
  if (!ok) return

  try {
    const res = await cancelAccessRequest(req.id)
    if (!res.ok) {
      alert(res.error || '撤销失败，请重试')
      return
    }
    // 乐观移除，然后刷新
    myRequests.value = myRequests.value.filter((r) => r.id !== req.id)
  } catch (err) {
    const msg = err instanceof Error ? err.message : '网络请求失败'
    alert(msg)
  }
}

/** 拒绝一条收到的申请：先二次确认，再调接口，成功后乐观移除 */
async function onRejectRequest(req: ReceivedAccessRequest): Promise<void> {
  const ok = await window.showConfirm('拒绝申请', `确定要拒绝 ${req.requester_user_email} 发来的协作申请吗？`)
  if (!ok) return

  try {
    const res = await rejectAccessRequest(req.id)
    if (!res.ok) {
      alert(res.error || '拒绝失败，请重试')
      return
    }
    // 乐观移除
    receivedRequests.value = receivedRequests.value.filter((r) => r.id !== req.id)
  } catch (err) {
    const msg = err instanceof Error ? err.message : '网络请求失败'
    alert(msg)
  }
}

/** 同意一条收到的申请：先二次确认，再调接口，成功后刷新列表（协作者列表也要更新） */
async function onResolveRequest(req: ReceivedAccessRequest): Promise<void> {
  const ok = await window.showConfirm('同意申请', `同意后 ${req.requester_user_email} 将可以调用你的工作流，确定同意吗？`)
  if (!ok) return

  try {
    const res = await resolveAccessRequest(req.id)
    if (!res.ok) {
      alert(res.error || '操作失败，请重试')
      return
    }
    // 乐观移除 + 刷新协作者列表
    receivedRequests.value = receivedRequests.value.filter((r) => r.id !== req.id)
    await refreshCollaborators()
  } catch (err) {
    const msg = err instanceof Error ? err.message : '网络请求失败'
    alert(msg)
  }
}

/** 格式化日期：兼容 ISO 字符串和 Unix 秒级时间戳（数字） */
function formatDate(value: string | number): string {
  if (!value && value !== 0) return ''
  let d: Date
  if (typeof value === 'number') {
    // 后端可能给的是秒级时间戳，需要乘 1000
    d = new Date(value * 1000)
  } else {
    d = new Date(value)
  }
  if (isNaN(d.getTime())) return String(value)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

// 新手引导：首次启动时自动弹出，完成或跳过后不再触发
const onboarding = useOnboarding()

// —— 节点列表：响应 Scene 结构变化 ——
// Scene 是普通类容器，Vue 追踪不到它的 Map 变化。通过 sceneTick 手动触发 computed 重算，
// 每次 addNode / removeNode 都会调用 scene.onChanged → tick++。
const sceneTick = ref(0)
let unsubscribeScene: (() => void) | undefined

function onSceneChanged(): void {
  sceneTick.value++
  syncBrowserList()
}

// —— 新手引导：Scene 变更订阅 ——
let unsubscribeOnboardingCheck: (() => void) | undefined

// —— 系统通知点击 → 节点居中 ——
let unsubscribeFocusNode: (() => void) | undefined

// —— 浏览器节点 DevTools 菜单监听 ——
let disposeBrowserDevToolsListener: (() => void) | undefined

/**
 * 把当前画布上所有 BrowserNode 推给主进程，
 * 让 View → 开发者工具子菜单动态生成每台浏览器的入口。
 *
 * 做了 300ms debounce：scene.onChanged 在节点增删、
 * bootstrap 重建整张画布时会被密集触发（addNode × N + connect × M），
 * 每次都同步 IPC + 主进程 rebuild 没必要，合并到一次就行。
 */
let browserListDebounce: ReturnType<typeof setTimeout> | undefined
function syncBrowserList(): void {
  clearTimeout(browserListDebounce)
  browserListDebounce = setTimeout(() => {
    const list = workspaceScene.allNodes
      .filter((n) => n.type === 'browser')
      .map((n) => ({
        id: n.id,
        // label 优先用节点当前显示的标题（浏览器当前 URL/title），没有就 fallback 到 id
        label: (n as unknown as { currentTitle?: string }).currentTitle || n.id.slice(0, 20)
      }))
    window.appMenuApi?.setBrowserList(list)
  }, 300)
}

/**
 * 主进程菜单 → 打开指定 BrowserNode 的 DevTools：
 * 通过 dispatch 一个 CustomEvent 让 BrowserNode 的 render.vue 自己响应。
 * 因为 webview DOM 元素只在 BrowserNode 组件内部持有，App 拿不到引用。
 */
function openBrowserDevToolsById(nodeId: string): void {
  window.dispatchEvent(new CustomEvent('app:open-browser-devtools', { detail: nodeId }))
}

/**
 * 主进程推来「点击通知，把节点滚到中心」事件：
 * 从 workspaceScene 找节点 → 用它的世界坐标 centerViewportOn。
 * 找不到（可能节点已被删）就静默忽略。
 */
function focusNodeById(payload: { nodeId: string }): void {
  const node = workspaceScene.getNode(payload.nodeId)
  if (!node) return
  const canvasEl = getCanvasContainer()
  if (!canvasEl) return
  const [nx, ny] = node.position
  const [bw, bh] = node.box
  // 把节点中心（position + box/2）滚到画布中心，而非左上角
  centerViewportOn(nx + bw / 2, ny + bh / 2, canvasEl.clientWidth, canvasEl.clientHeight)
}

/** 节点列表下拉点了一项：包装一下 emit 的 string → focusNodeById 需要的 payload */
function onFocusFromList(nodeId: string): void {
  focusNodeById({ nodeId })
}

/** 画布上是否已经有 FileInfoNode（用户从调色板加到画布） */
/**
 * 检查 Scene 中是否已有 FileNode → FileInfoNode 的连线。
 * 新手引导最终完成条件：任一条边的源端口属于 FileNode（或其子类），
 * 目标端口属于 FileInfoNode。
 */
function hasFileNodeToFileInfoEdge(): boolean {
  for (const edge of workspaceScene.allEdges) {
    const startOwner = edge.startPort.getOwner()
    const endOwner = edge.endPort.getOwner()
    if (startOwner instanceof FileNode && endOwner instanceof FileInfoNode) {
      return true
    }
  }
  return false
}

/**
 * Scene 结构变更时同步新手引导子状态：
 * - step===1（等加 FileInfo）且画布上出现 FileInfoNode → step=2（等连线）
 * - step===2（等连线）且存在 FileNode→FileInfoNode 边 → 完成
 */
function onSceneChangedForOnboarding(): void {
  if (!onboarding.active.value) return
  const s = onboarding.step.value
  if (s === 3 && hasFileNodeToFileInfoEdge()) {
    onboarding.complete()
  }
}

// 所有节点的响应式快照：每次 sceneTick +1 都会重读 workspaceScene.allNodes
// 顶层只渲染「未被收养」的节点——文件夹的子节点由文件夹 render.vue 嵌套渲染，
// 避免同一子节点在世界层和文件夹里各渲染一遍（Minimap/EdgeLayer 仍用 allNodes 全量）。
const nodes = computed(() => {
  sceneTick.value // 只做依赖登记，真正取值在下一行
  return workspaceScene.allNodes.filter((n) => !n.containerNode)
})

// —— 无限画布：平移 + 缩放 ——
const canvasEl = ref<HTMLElement | null>(null)

const worldStyle = computed(() => ({
  transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.scale})`
}))

const GRID_GAP = 24

/**
 * 细节最小显示缩放：世界层的所有交互细节（Edge 删除按钮、端口标签、还原按钮、
 * 节点 render.vue 内部的精细控件）都跟着一起缩小——缩到这个阈值以下时它们已经
 * 看不清也点不准，干脆全部隐藏，放大回来自然恢复。
 */
const DETAIL_MIN_SCALE = 0.4

/** 画布是否放大到足以显示细节，作为 prop 传给世界层所有节点/连线组件 */
const isDetailVisible = computed(() => viewport.scale >= DETAIL_MIN_SCALE)

const gridStyle = computed(() => ({
  backgroundSize: `${GRID_GAP * viewport.scale}px ${GRID_GAP * viewport.scale}px`,
  backgroundPosition: `${viewport.x}px ${viewport.y}px`
}))

// —— 跟随鼠标放置新节点 ——
// 调色板选类型 → 构造节点 → 加进 Scene → 节点位置跟随鼠标 → 用户点击画布空白处固定。

/** 当前正在跟随鼠标的新节点；null 表示没有放置中的节点 */
const trackingNode = ref<Node | null>(null)

/** 生成唯一节点 ID：类型 + 时间戳 + 随机后缀，避免和已有节点冲突 */
function generateNodeId(type: string): string {
  return `${type}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
}

/** 从调色板选了一个节点类型，构造并进入放置模式 */
function onSelectType(type: string): void {
  const manifest = getNodeManifest(type)
  if (!manifest) {
    console.warn('[palette] 未知节点类型：', type)
    return
  }

  // 取当前鼠标在画布容器里的屏幕坐标（没有 canvas 容器就不生成）
  const canvasRect = canvasEl.value?.getBoundingClientRect()
  if (!canvasRect) return

  // 如果已有节点在跟随，先固定它（防止多个节点同时跟随）
  if (trackingNode.value) {
    trackingNode.value = null
  }

  const node = new manifest.nodeClass(generateNodeId(type))
  // 初始位置 = 鼠标当前位置的世界坐标
  const sx = lastClientX - canvasRect.left
  const sy = lastClientY - canvasRect.top
  const [wx, wy] = screenToWorld(sx, sy)
  node.setPosition(wx, wy)

  workspaceScene.addNode(node)
  trackingNode.value = node

  // 新手引导 Step 2a：选了 File Info → 切到 step=2 提示"把节点放下"
  if (onboarding.active.value && onboarding.step.value === 1 && type === 'file-info') {
    onboarding.setStep(2)
  }

  // 放置模式下，画布光标提示可以点击固定
  document.body.style.cursor = 'crosshair'
}

/** 从调色板选了装饰元素 → 进入绘制模式 */
function onSelectDecor(type: 'rect'): void {
  if (type === 'rect') {
    enterDrawingMode('rect')
  }
}

/** 跟随模式下，鼠标移动实时更新节点位置 */
function onTrackingMove(e: PointerEvent): void {
  if (!trackingNode.value) return
  const canvasRect = canvasEl.value?.getBoundingClientRect()
  if (!canvasRect) return
  const sx = e.clientX - canvasRect.left
  const sy = e.clientY - canvasRect.top
  const [wx, wy] = screenToWorld(sx, sy)
  trackingNode.value.setPosition(wx, wy)
}

/** 结束跟随：节点留在当前位置，恢复默认光标 */
function stopTracking(): void {
  if (!trackingNode.value) return
  trackingNode.value = null
  document.body.style.cursor = ''

  // 新手引导 Step 2b：节点放下了 → 切到 step=3 提示"连线"
  if (onboarding.active.value && onboarding.step.value === 2) {
    onboarding.setStep(3)
  }
}

// —— 拖文件进来自动创建 FileNode ——

/** 从文件名里提取后缀（含点），无后缀返回空串 */
function extractExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.')
  return idx >= 0 ? fileName.slice(idx) : ''
}

/**
 * 画布 dragover：无条件 preventDefault + dropEffect = 'copy'，
 * 浏览器/Electron 才会允许 drop 事件触发。
 *
 * 注意：Electron 的 dragover 事件里 dataTransfer.files 通常是空的，
 *       文件列表只在 drop 时才填充，所以这里**不能**用 files.length 来判断——
 *       否则 preventDefault 永远不调用，Electron 会走默认导航逻辑。
 *
 *       用 dataTransfer.types 里是否包含 'Files' 来判断"是不是文件拖拽"。
 */
function onCanvasDragOver(e: DragEvent): void {
  // 路径匹配才精确过滤——Finder 拖进来和自拖自的 dropEffect 都应该正常显示，
  // 真正的分流在 onCanvasDrop 里做（那个时候才能拿到文件列表做路径对比）
  if (!e.dataTransfer) return
  const isFileDrag = Array.from(e.dataTransfer.types).includes('Files')
  if (isFileDrag) {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
  }
  const canvasRect = canvasEl.value?.getBoundingClientRect()
  if (!canvasRect) return
  const dropSX = e.clientX - canvasRect.left
  const dropSY = e.clientY - canvasRect.top
  const [worldX, worldY] = screenToWorld(dropSX, dropSY)
  // 命中测试：落点是否落在某个已有节点的内容区内，且该节点愿意劫持这个文件。
  // 劫持成功 → 不再新建节点，直接结束这个文件。
  let hijacked = false
  for (const node of workspaceScene.allNodes) {
    const [nodeWidth, nodeHeight] = node.box
    const [nodeX, nodeY] = node.worldPosition
    if (
      !hijacked &&
      nodeWidth > 0 &&
      nodeHeight > 0 &&
      worldX >= nodeX &&
      worldX <= nodeX + nodeWidth &&
      worldY >= nodeY &&
      worldY <= nodeY + nodeHeight
    ) {
      if (node.testIsInFileDropZone(worldX - nodeX, worldY - nodeY)) {
        hijacked = true
        break
      } else {
        node.setIsInFileDropZoneValue(false)
      }
    } else {
      node.setIsInFileDropZoneValue(false)
    }
  }
}

/**
 * 全局 dragover/drop 拦截：
 *
 * Electron 默认会在拖文件进窗口时尝试"打开文件"（导航到 file:// URL），
 * 哪怕画布的 dragover 已经 prevent 了，只要用户把文件拖到画布外的区域
 * （比如顶部 dragbar、窗口边缘白边），Electron 仍然会触发默认导航导致白屏。
 *
 * 所以在 document 级别统一 preventDefault，然后只让画布的 drop handler 处理业务。
 */
function onGlobalDragOver(e: DragEvent): void {
  if (!e.dataTransfer) return
  if (Array.from(e.dataTransfer.types).includes('Files')) {
    e.preventDefault()
  }
}

function onGlobalDrop(e: DragEvent): void {
  if (!e.dataTransfer) return
  if (Array.from(e.dataTransfer.types).includes('Files')) {
    // 只有落到画布上时画布自己的 drop handler 才会处理；
    // 这里只是兜底阻止 Electron 默认打开文件
    e.preventDefault()
    // 兜底：文件在画布外（如 dragbar）松手时画布 drop 不会触发，
    // 必须在这里统一清掉所有节点的拖拽悬停态，否则高亮会残留
    clearAllFileDropZones()
  }
}

/** 清掉所有节点的文件拖拽悬停态。drop 收尾统一调用，避免高亮残留 */
function clearAllFileDropZones(): void {
  for (const n of workspaceScene.allNodes) {
    n.setIsInFileDropZoneValue(false)
  }
}

/**
 * 画布 drop：根据拖入文件的后缀，自动构造对应的 FileNode 子类，
 * 把文件复制到画布目录，放置在 drop 位置的世界坐标，然后走跟随/固定流程。
 *
 * 内容填充交给 render.vue 的挂载兜底：它看到 node.fileName 已有值但 content 为空
 * 就会自动 readText + setContent——App.vue 不耦合 TxtFileNode 等子类细节。
 */
async function onCanvasDrop(e: DragEvent): Promise<void> {
  console.log('[drop] onCanvasDrop 触发')
  if (!e.dataTransfer) {
    console.warn('[drop] dataTransfer 为空')
    return
  }
  const files = e.dataTransfer.files
  console.log('[drop] files.length =', files?.length, 'types =', Array.from(e.dataTransfer.types))
  if (!files || files.length === 0) return

  // 已在 dragover 里放行，这里再 prevent 一次确保浏览器不做默认打开
  e.preventDefault()

  // 取画布内的落点屏幕坐标
  const canvasRect = canvasEl.value?.getBoundingClientRect()
  if (!canvasRect) return
  const dropSX = e.clientX - canvasRect.left
  const dropSY = e.clientY - canvasRect.top
  const [worldX, worldY] = screenToWorld(dropSX, dropSY)

  try {
    // 批量处理所有可承接的文件：每个文件独立走"自拖自过滤 → 后缀匹配 → 劫持测试 → 复制 → 新建节点"
    // 劫持命中后直接 return（语义上是"喂一个文件给已有节点"，不继续批量新建）
    let firstCreated = true
    for (let i = 0; i < files.length; i++) {
      const file = files[i]
      // 路径匹配：这一份是不是我们自己 startDrag 引发的意外 drop？
      // getPathForFile 是 Electron preload 特权 API，纯浏览器环境没有；
      // try 包一下以防万一，没拿到路径的文件就当外部文件处理（放行）
      let filePath = ''
      try {
        filePath = window.fileApi.getPathForFile(file)
      } catch { /* ignore */ }
      if (filePath && isSelfDragDrop(filePath)) {
        console.log(`[drop] 跳过自拖自文件（已在路径匹配中命中）：${file.name}`)
        continue
      }

      const ext = extractExtension(file.name)
      console.log(`[drop] 文件 ${i}: name="${file.name}" ext="${ext}" size=${file.size}`)
      const manifest = resolveByExtension(ext)
      console.log('manifest', manifest)
      if (!manifest) {
        console.warn(`[drop] 无对应节点承接的文件类型：${file.name} (${ext})`)
        continue
      }

      // 通过 preload 特权 API 反查真实磁盘路径（contextIsolation 下 File.path 拿不到）
      let sourcePath: string
      try {
        sourcePath = filePath || window.fileApi.getPathForFile(file)
      } catch (err) {
        console.warn(`[drop] 反查路径失败：`, err)
        continue
      }
      if (!sourcePath) {
        console.warn(`[drop] 无法获取文件 ${file.name} 的系统路径`)
        continue
      }

      // 如果已有节点在跟随，先固定它（只在第一个文件处理前清一次就够了，循环里重复清没副作用）
      if (firstCreated && trackingNode.value) {
        trackingNode.value = null
      }

      // 命中测试：落点是否落在某个已有节点的内容区内，且该节点愿意劫持这个文件。
      // 劫持成功 → 不再新建节点，清掉悬停态并结束整个 drop 流程。
      // （语义：劫持是"把拖进来的文件喂给已有节点"，喂一个就结束，不应该批量新建）
      for (const node of workspaceScene.allNodes) {
        const [nodeWidth, nodeHeight] = node.box
        const [nodeX, nodeY] = node.worldPosition
        const inside = nodeWidth > 0 && nodeHeight > 0 &&
          worldX >= nodeX && worldX <= nodeX + nodeWidth &&
          worldY >= nodeY && worldY <= nodeY + nodeHeight
        if (inside) {
          const accept = node.testIsInFileDropZone(worldX - nodeX, worldY - nodeY)
          if (accept) {
            node.onFileDrop(sourcePath)
            clearAllFileDropZones()
            clearSelfDragDrop()
            return
          }
        }
      }

      // —— 未被任何节点劫持：走「拖成新节点」逻辑，每个文件创建一个节点 ——
      // 先让主进程把文件复制到画布目录（copyFileSync + 重名去重）
      let copied: { fileName: string; size: number }
      try {
        copied = await window.fileApi.copyPath(sourcePath)
        console.log('[drop] 复制成功：', copied)
      } catch (err) {
        console.warn(`[drop] 文件 ${file.name} 复制失败：`, err)
        continue
      }

      // 第 i 个文件落点偏移 i * 40 像素，避免多文件完全重叠
      const NODE_OFFSET = 40
      const node = new manifest.nodeClass(generateNodeId(manifest.type))
      node.setPosition(worldX + i * NODE_OFFSET, worldY + i * NODE_OFFSET)
        // 用复制后的 fileName（可能加了 _1 后缀）写节点
        ; (node as FileNode).setFile(copied.fileName, copied.size)

      workspaceScene.addNode(node)
      console.log('[drop] 节点已加入 Scene：', node.id)

      // 新手引导：Step 1 完成（拖文件进画布），只在第一个文件成功创建时推进
      if (firstCreated && onboarding.active.value && onboarding.step.value === 0) {
        onboarding.nextStep()
      }
      firstCreated = false
    }
  } finally {
    // 无论有没有命中自拖自，处理完都清掉缓存。
    clearSelfDragDrop()
  }
}

// —— 节点右键菜单 ——

/** 菜单根元素 DOM 引用，用函数 ref 在模板里绑定 */
let menuRoot: HTMLElement | null = null
const setMenuRoot = (ref: unknown) => {
  // v-if 切换时 Vue 会先以 null 调用；组件挂载时传入组件实例
  if (ref === null || ref === undefined) {
    menuRoot = null
    return
  }
  // ContextMenu 通过 defineExpose 暴露 menuEl（Vue 3 会自动解包 Ref，直接拿到 HTMLElement）
  const exposed = ref as { menuEl?: HTMLElement | null }
  menuRoot = exposed.menuEl ?? null
}

/** 右键菜单状态 */
const contextMenu = ref<{
  visible: boolean
  x: number
  y: number
  nodeId: string | null
}>({ visible: false, x: 0, y: 0, nodeId: null })

/** 菜单指向的节点——如果节点被删除了，这里返回 undefined，模板 v-if 会自动把菜单撤掉 */
const targetNode = computed<Node | undefined>(() => {
  const id = contextMenu.value.nodeId
  return id ? workspaceScene.getNode(id) : undefined
})

/**
 * 把 Node 声明的菜单项描述符转成 ContextMenu 需要的 MenuItem。
 * 现在 NodeMenuItem.run 是必填，直接透传就行——
 * 所有操作的执行函数都由节点自己提供，App 不再维护 handlers Map。
 */
function buildMenuItems(node: Node): MenuItem[] {
  return node.contextMenuItems().map((desc: NodeMenuItem) => ({
    id: desc.id,
    label: desc.label,
    danger: desc.danger,
    action: desc.run
  }))
}

/**
 * document 级 capture 阶段监听 contextmenu：
 * - capture 阶段先于 target/bubble，能绕过 NodeShell.stopPropagation()
 * - 按 [data-node-id] 就近命中：NodeShell 外壳、以及容器内自绘的节点视图
 *   （如 ImgThumbCell 这种不进 NodeShell 的缩略图格子）都带这个属性，一并覆盖
 */
function onDocumentContextMenu(e: MouseEvent): void {
  const target = e.target as HTMLElement
  const shell = target.closest('[data-node-id]') as HTMLElement | null
  if (!shell) return
  const nodeId = shell.dataset.nodeId
  if (!nodeId) return
  // 跟随放置中的节点不触发
  if (trackingNode.value?.id === nodeId) return
  e.preventDefault()
  e.stopPropagation()
  contextMenu.value = { visible: true, x: e.clientX, y: e.clientY, nodeId }
}

/** 关闭右键菜单 */
function closeContextMenu(): void {
  contextMenu.value.visible = false
  contextMenu.value.nodeId = null
}

/**
 * document 级 mousedown 监听：点击菜单外部时关闭菜单。
 * 用 mousedown 而不是 click——click 会等 mouseup，而右键的 contextmenu 事件也会在 click 之前触发，
 * 用 mousedown 可以更早响应、避免竞态。
 */
function onDocumentMouseDown(e: MouseEvent): void {
  if (!contextMenu.value.visible) return
  // 菜单内部点击不关闭（菜单项自己处理关闭）
  const target = e.target as unknown as globalThis.Node | null
  if (target && menuRoot?.contains(target)) return
  closeContextMenu()
}

// —— 绘制装饰元素（矩形）——
let drawingActive = false

function onDrawPointerDown(e: PointerEvent): void {
  if (!drawingMode.value) return
  // 绘制模式只认画布空白处：避免和节点/装饰元素的点击冲突
  if (e.target !== canvasEl.value) return

  e.preventDefault()
  drawingActive = true
  const canvasRect = canvasEl.value?.getBoundingClientRect()
  if (!canvasRect) return
  const [wx, wy] = screenToWorld(e.clientX - canvasRect.left, e.clientY - canvasRect.top)
  drawingPreview.value = { startX: wx, startY: wy, endX: wx, endY: wy }
}

function onDrawPointerMove(e: PointerEvent): void {
  if (!drawingActive || !drawingPreview.value) return
  const canvasRect = canvasEl.value?.getBoundingClientRect()
  if (!canvasRect) return
  const [wx, wy] = screenToWorld(e.clientX - canvasRect.left, e.clientY - canvasRect.top)
  drawingPreview.value = { ...drawingPreview.value, endX: wx, endY: wy }
}

function onDrawPointerUp(_e: PointerEvent): void {
  if (!drawingActive || !drawingPreview.value) return
  drawingActive = false
  const p = drawingPreview.value
  const x = Math.min(p.startX, p.endX)
  const y = Math.min(p.startY, p.endY)
  const w = Math.abs(p.endX - p.startX)
  const h = Math.abs(p.endY - p.startY)
  // 太小就当作误触，不创建
  if (w >= 4 && h >= 4) {
    addRect({ x, y, width: w, height: h })
  }
  drawingPreview.value = null
  // 画完一个就退出绘制模式，避免连续画造成困惑
  exitDrawingMode()
}

// —— 键盘快捷键 ——
function onWindowKeyDown(e: KeyboardEvent): void {
  // Escape：退出绘制模式
  if (e.key === 'Escape') {
    if (drawingMode.value) {
      exitDrawingMode()
      e.preventDefault()
    } else if (selectedDecorIds.size > 0) {
      clearDecorSelection()
      e.preventDefault()
    }
    return
  }

  // Delete / Backspace：删除选中的装饰元素
  if ((e.key === 'Delete' || e.key === 'Backspace') && selectedDecorIds.size > 0) {
    // 不删除正在输入框里的文本
    const target = e.target as HTMLElement | null
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
      return
    }
    const ids = Array.from(selectedDecorIds)
    for (const id of ids) {
      removeDecor(id)
    }
    e.preventDefault()
    return
  }
}

// —— 拖拽空白处平移 ——
// 注意：平移的位移缓存必须独立于全局 lastClientX/Y——
// onWindowPointerMove（onMounted 注册）会先于 onPanMove 执行，
// 如果共用变量会把 lastClientX/Y 提前改掉，导致 dx/dy 永远算成 0。
let panning = false
let panLastClientX = 0
let panLastClientY = 0

function onCanvasPointerDown(e: PointerEvent): void {
  // 绘制模式：只认画布空白处（target === canvasEl）开始画矩形
  if (drawingMode.value) {
    onDrawPointerDown(e)
    return
  }

  // 放置模式：点击画布空白处 → 固定当前跟随节点
  if (trackingNode.value && e.target === canvasEl.value) {
    stopTracking()
    e.preventDefault()
    return
  }

  // 只认画布空白背景：点中节点或菜单时，交给子组件自己处理，别抢
  if (e.target !== canvasEl.value) return

  // 点击画布空白 → 关闭右键菜单
  // （放在 e.preventDefault() 之前，因为 preventDefault 会抑制后续 mousedown，
  //  document 级别的 onDocumentMouseDown 收不到这里的点击）
  if (contextMenu.value.visible) {
    closeContextMenu()
  }

  e.preventDefault()
  panning = true
  panLastClientX = e.clientX
  panLastClientY = e.clientY
  window.addEventListener('pointermove', onPanMove)
  window.addEventListener('pointerup', onPanEnd)
}

function onPanMove(e: PointerEvent): void {
  // 放置模式下：不启动平移，只更新跟随节点位置
  if (trackingNode.value) {
    onTrackingMove(e)
    return
  }
  if (!panning) return
  const dx = e.clientX - panLastClientX
  const dy = e.clientY - panLastClientY
  panLastClientX = e.clientX
  panLastClientY = e.clientY
  panViewport(dx, dy)
}

function onPanEnd(): void {
  panning = false
  window.removeEventListener('pointermove', onPanMove)
  window.removeEventListener('pointerup', onPanEnd)
}

// —— 节点投放结算：把节点 A 拖到节点 B 上（一次性工作）——
// 被拖节点 A 由 useNodePosition 在 startDrag 时记录（getDraggingNode），A 自身不感知投放语义；
// 松手时 App 用鼠标坐标命中目标 B，由 B 决定是否接受并执行 onNodeDrop 的一次性工作。
//
// onNodeDrop 返回 true 表示"本节点接管了"——App 不再把这当普通移动处理（包括跳过文件夹释放）。
// 返回 false 表示"我没接管"——按普通移动走后续逻辑。
function onGlobalPointerUp(e: PointerEvent): void {
  // 绘制模式下：完成矩形绘制
  if (drawingActive) {
    onDrawPointerUp(e)
    return
  }

  const dragged = getDraggingNode()
  const startPos = getDraggingNodeStartPos()
  if (!dragged) return
  const canvasRect = canvasEl.value?.getBoundingClientRect()
  const draggedNode = workspaceScene.getNode(dragged.id)
  if (!canvasRect || !draggedNode || !startPos) {
    clearDraggingNode()
    return
  }
  try {
    const [wx, wy] = screenToWorld(e.clientX - canvasRect.left, e.clientY - canvasRect.top)
    let acceptedByTarget = false
    for (const node of workspaceScene.allNodes) {
      if (node === draggedNode) continue
      const [bx, by] = node.worldPosition
      const { width: bw, height: bh } = effectiveNodeBox(node)
      if (bw <= 0 || bh <= 0) continue // 无边界（轴为 0）不参与命中
      if (wx >= bx && wx <= bx + bw && wy >= by && wy <= by + bh) {
        if (node.isPositionAcceptNodeDrop(draggedNode)) {
          acceptedByTarget = node.onNodeDrop(draggedNode, startPos)
          break // 一次投放只结算遍历序最靠前的第一个命中节点
        }
      }
    }

    // —— 拖出文件夹边界 → 释放回画布 ——
    // 被拖节点若归属于某文件夹，且松手世界坐标越出该文件夹框（外扩 12px 容错），
    // 就从文件夹里释放（原地放回画布，边保留）。未命中任何节点时同样释放——
    // 避免拖到空白处却被文件夹扣住。
    //
    // 但如果已经被某个目标节点"接管"（onNodeDrop 返回 true，比如 ImageCompressNode
    // 做完一次性工作后把人送回原位），就不动——目标节点自己管好了。
    const holder = draggedNode.containerNode
    if (holder && !acceptedByTarget) {
      const outside =
        wx < holder.worldPosition[0] - 12 || wx > holder.worldPosition[0] + holder.box[0] + 12 ||
        wy < holder.worldPosition[1] - 12 || wy > holder.worldPosition[1] + holder.box[1] + 12
      if (outside && (holder instanceof FolderNode || holder instanceof ContainerNode)) {
        // FolderNode.removeChild 签名为 FileNode——理论上它的 child 都是 FileNode，
        // 这里从自己 children 里的类型收窄：FolderNode 的 container 关系意味着 dragged 必然是 FileNode
        if (holder instanceof FolderNode) {
          holder.removeChild(draggedNode as unknown as FileNode)
        } else {
          holder.removeChild(draggedNode)
        }
      }
    }
  } finally {
    // 清双方视觉态：被拖节点的"即将被接走"变淡 + 所有目标的悬停高亮（一次清完不留残留）
    for (const n of workspaceScene.allNodes) n.clearNodeDropActive()
    draggedNode.clearNodeDropAccepted()
    clearDraggingNode()
  }
}

// —— 滚轮：普通滚轮平移，Ctrl/Cmd + 滚轮缩放 ——
function onWheel(e: WheelEvent): void {
  e.preventDefault()
  const rect = canvasEl.value?.getBoundingClientRect()
  if (!rect) return
  const px = e.clientX - rect.left
  const py = e.clientY - rect.top

  if (e.ctrlKey || e.metaKey) {
    zoomViewportAt(px, py, Math.exp(-e.deltaY * 0.002))
  } else {
    panViewport(-e.deltaX, -e.deltaY)
  }
}

// —— 全局鼠标坐标缓存：供调色板选中时取"当前鼠标位置"作为新节点初始落点 ——
let lastClientX = 0
let lastClientY = 0

// 全局 pointermove：持续更新坐标缓存 + 放置模式下让节点跟随 + 被拖节点悬停态扫描
function onWindowPointerMove(e: PointerEvent): void {
  lastClientX = e.clientX
  lastClientY = e.clientY

  // 绘制模式下：更新矩形预览，不做其他处理
  if (drawingActive) {
    onDrawPointerMove(e)
    return
  }

  onTrackingMove(e)

  // —— dragover 扫描：被拖节点悬停在某个接收目标上时，双方同步视觉态 ——
  // 目标侧调 testAcceptNodeDrop：内部调 isPositionAcceptNodeDrop 判定 + 写 isInNodeDropZoneValue 悬停高亮
  // 被拖节点侧：任何一个目标返回 true → 写 nodeDropAcceptedValue，让自己变淡提示"即将被收走"
  const canvasRect = canvasEl.value?.getBoundingClientRect()
  const dragged = getDraggingNode()
  if (!canvasRect || !dragged) return
  const draggedNode = workspaceScene.getNode(dragged.id)
  if (!draggedNode) return
  const [wx, wy] = screenToWorld(e.clientX - canvasRect.left, e.clientY - canvasRect.top)

  let anyAccepted = false
  for (const node of workspaceScene.allNodes) {
    if (node === draggedNode) continue
    const [bx, by] = node.worldPosition
    const { width: bw, height: bh } = effectiveNodeBox(node)
    if (bw <= 0 || bh <= 0) continue
    if (wx >= bx && wx <= bx + bw && wy >= by && wy <= by + bh) {
      if (node.testAcceptNodeDrop(draggedNode)) {
        anyAccepted = true
        // 不要 break——后续没命中的节点如果有上一次悬停残留，testAcceptNodeDrop 会写 false 清掉
      }
    } else {
      // 这次没命中：如果之前悬停过，testAcceptNodeDrop 内部的判定结果就是 false，帮它清掉
      node.testAcceptNodeDrop(draggedNode)
    }
  }
  draggedNode.setNodeDropAccepted(anyAccepted)
}

// —— 当前窗口绑定的画布 ID。主进程 createWindow 通过 URL query 传入，
// 渲染进程所有 DB / 文件操作都带上这个 id，保证多窗口间各自独立。
const boundCanvasId = window.getCurrentCanvasId()

// —— 启动模式：picker 模式是画布选择器窗口，只渲染 CanvasPicker 组件，跳过所有画布逻辑
const isPickerMode = window.getStartupMode() === 'picker'

// —— 画布选择器状态 ——
const currentCanvasName = ref('默认画布')
const showCanvasMenu = ref(false)
const canvasMenuRef = ref<HTMLElement | null>(null)
interface CanvasInfo {
  id: string
  name: string
  updatedAt: number
}
const canvasList = ref<CanvasInfo[]>([])

async function refreshCanvasList(): Promise<void> {
  try {
    const list = await window.canvasApi.list()
    canvasList.value = list
    const current = list.find((c) => c.id === boundCanvasId)
    if (current) currentCanvasName.value = current.name
  } catch (err) {
    console.warn('[canvas] 加载画布列表失败：', err)
  }
}

function toggleCanvasMenu(): void {
  showCanvasMenu.value = !showCanvasMenu.value
  if (showCanvasMenu.value) void refreshCanvasList()
}

async function handleCreateCanvas(): Promise<void> {
  const name = await window.showPrompt('新建画布', '', { placeholder: '画布名称' })
  if (!name || !name.trim()) return
  showCanvasMenu.value = false
  try {
    const result = await window.canvasApi.create(name.trim())
    await window.canvasApi.openNewWindow(result.id)
  } catch (err) {
    console.warn('[canvas] 新建画布失败：', err)
  }
}

async function openCanvas(id: string): Promise<void> {
  if (id === boundCanvasId) return // 已经在这个画布上
  try {
    await window.canvasApi.openNewWindow(id)
  } catch (err) {
    console.warn('[canvas] 打开画布失败：', err)
  }
  showCanvasMenu.value = false
}

/** 点击画布选择器外部时关闭下拉 */
function onCanvasMenuDocClick(e: MouseEvent): void {
  const target = e.target as unknown as HTMLElement
  // 画布选择器外部点击关闭
  if (canvasMenuRef.value && !canvasMenuRef.value.contains(target)) {
    showCanvasMenu.value = false
  }
  // 用户下拉菜单外部点击关闭
  if (showUserMenu.value && userMenuRef && !userMenuRef.contains(target)) {
    showUserMenu.value = false
  }
}

// 立即读一次当前画布名
void refreshCanvasList()

// 订阅画布列表变更：主进程在其他窗口 create/rename/delete 后 broadcast
// 收到后刷新本地 canvasList + 当前画布名
let unsubscribeCanvasChanged: (() => void) | undefined
onMounted(() => {
  unsubscribeCanvasChanged = window.canvasApi.onChanged(() => {
    void refreshCanvasList()
  })
})
onUnmounted(() => {
  unsubscribeCanvasChanged?.()
})


// —— 启动：从主进程 DB 读数据 → 重建 Scene → attachStorage 自动持久化后续变化 ——
// 这个函数在 App 初始化阶段同步执行，比 onMounted 更早——节点必须在渲染组件挂载前就绪，
// 否则 render.vue 里 workspaceScene.getNode(id) 会拿到 undefined。

let viewportPersistTimer: ReturnType<typeof setTimeout> | undefined

async function bootstrapScene(): Promise<void> {
  let data: Awaited<ReturnType<typeof window.canvasDeskDb.loadCanvas>> | undefined
  try {
    data = await window.canvasDeskDb.loadCanvas({ canvasId: boundCanvasId })
  } catch (err) {
    console.warn('[bootstrap] loadCanvas 失败，从空白画布开始：', err)
  }

  // —— 1. 节点先全部 addNode（端口就绪了才能连边）——
  for (const row of data?.nodes ?? []) {
    const manifest = getNodeManifest(row.type)
    if (!manifest) {
      console.warn(`[bootstrap] 未知节点类型跳过：${row.type} (id=${row.id})`)
      continue
    }
    const node = new manifest.nodeClass(row.id)
    node.setPosition(row.posX, row.posY)
    node.setMinimized(!!row.minimized)
    workspaceScene.addNode(node)
  }

  // —— 2. 节点内部状态（源头节点 initStateBySaveData 会 commit，连边下游能立刻收到）——
  for (const row of data?.nodes ?? []) {
    const node = workspaceScene.getNode(row.id)
    if (!node) continue
    let params: Record<string, unknown> = {}
    try {
      params = JSON.parse(row.paramsJson)
    } catch (err) {
      console.warn(`[bootstrap] 节点 ${row.id} params JSON 解析失败：`, err)
    }
    node.initStateBySaveData(params)
  }

  // —— 3. 恢复视口 + attachStorage ——
  // （边已重建，端口已就绪）此时按各文件夹/子容器 initStateBySaveData 暂存的 pendingChildIds 收养子节点
  for (const node of workspaceScene.allNodes) {
    if (node instanceof FolderNode) {
      node.adoptChildren(workspaceScene)
    } else if (node instanceof HarnessNode) {
      node.adoptAllChildren()
    } else if (node instanceof ContainerNode) {
      node.adoptAllChildren()
    }
  }

  // —— 4. 边最后建（端口必须先存在）——
  for (const row of data?.edges ?? []) {
    const startNode = workspaceScene.getNode(row.startNodeId)
    const endNode = workspaceScene.getNode(row.endNodeId)
    if (!startNode || !endNode) continue
    let startPort = startNode.outputPorts.find((p) => p.id === row.startPortId)
    if (!startPort) {
      startPort = startNode.callPorts.find((p) => p.id === row.startPortId)
    }
    let endPort = endNode.findInputLikePort(row.endPortId)
    if (!endPort) {
      endPort = endNode.findCallbackPort(row.endPortId)
    }
    if (!startPort || !endPort) continue
    workspaceScene.connect(startPort, endPort, row.id)
  }

  if (data?.viewport) {
    viewport.x = data.viewport.x
    viewport.y = data.viewport.y
    viewport.scale = data.viewport.scale
  }
  // 恢复装饰元素（矩形等）
  restoreDecors(data?.decors ?? [])

  // 重建完成后才 attachStorage——期间 addNode/connect 里的 storage?.xxx() 都是空转，
  // 不然会把刚从 DB 读出来的东西再写回去（重复且浪费 IO）
  workspaceScene.attachStorage(new IpcStorage(boundCanvasId))

  // —— 5. onReady：让各节点做启动后的异步收尾（如 FileNode 从磁盘补读内容）——
  // 放在 attachStorage 之后：onReady 里 setContent 触发的 notifyChanged 会被 debounce 存回 DB，
  // 下次启动就不用再读磁盘了。单个节点 onReady 失败不拖垮整张画布，吞掉并打印警告。
  for (const node of workspaceScene.allNodes) {
    try {
      await node.onReady()
    } catch (err) {
      console.warn(`[bootstrap] 节点 ${node.id} (${node.type}) onReady 失败：`, err)
    }
  }
}

// —— 视口持久化：debounce 500ms，拖拽/缩放停下来再写 DB ——
watch(
  () => [viewport.x, viewport.y, viewport.scale] as const,
  ([x, y, scale]) => {
    clearTimeout(viewportPersistTimer)
    viewportPersistTimer = setTimeout(() => {
      workspaceScene.saveViewport(x, y, scale)
    }, 500)
  }
)

// 立即启动 bootstrap（不在 onMounted 里——要早于子组件挂载）
// 完成后再启动新手引导：避免 bootstrap 恢复历史边时误触发连线完成检测
// 非 default 画布跳过引导——引导只在首次启动（default 画布）时跑一次
// picker 模式不加载任何画布数据，CanvasPicker 组件会自己处理
if (!isPickerMode) {
  void bootstrapScene().then(() => {
    if (boundCanvasId === 'default') {
      onboarding.start()
    }
    // bootstrap 里 addNode 会触发 onSceneChanged → syncBrowserList，
    // 但那时 BrowserNode 的 currentTitle 可能还没初始化好，这里重建完再推一次
    syncBrowserList()
  })
  // 系统应用菜单 → 打开指定浏览器节点 DevTools
  disposeBrowserDevToolsListener = window.appMenuApi?.onOpenBrowserDevTools(openBrowserDevToolsById)
}

onMounted(() => {
  if (!isPickerMode) {
    setCanvasContainer(canvasEl.value)
    canvasEl.value?.addEventListener('wheel', onWheel, { passive: false })
    // 全局监听 pointermove：
    // 1. 持续缓存鼠标位置（供下次 palette 选择时用）
    // 2. 放置模式下让节点跟随（不要求鼠标按下）
    window.addEventListener('pointermove', onWindowPointerMove)
    // 节点投放结算：常驻监听 pointerup（先于 useNodePosition 拖拽时临时注册的 handler 执行）
    window.addEventListener('pointerup', onGlobalPointerUp)
    // 全局 mousedown：点击菜单外部时关闭右键菜单
    document.addEventListener('mousedown', onDocumentMouseDown)
    // 全局 contextmenu：capture 阶段捕获所有层级的节点右键（含文件夹内嵌套节点）
    document.addEventListener('contextmenu', onDocumentContextMenu, true)
    // 全局拖拽兜底：文件拖到画布外区域（顶部 dragbar 等）时阻止 Electron 默认打开文件导致白屏
    // 画布上的业务逻辑仍由 stage__canvas 的 @dragover / @drop 处理
    document.addEventListener('dragover', onGlobalDragOver)
    document.addEventListener('drop', onGlobalDrop)
    // Escape 退出绘制模式；Delete/Backspace 删除选中的装饰元素
    window.addEventListener('keydown', onWindowKeyDown)
    unsubscribeScene = workspaceScene.onChanged(onSceneChanged)
    unsubscribeOnboardingCheck = workspaceScene.onChanged(onSceneChangedForOnboarding)
    // 系统通知点击 → 把触发通知的节点滚到画布中心
    unsubscribeFocusNode = window.notificationApi.onFocusNode(focusNodeById)
    // 画布下拉菜单的外部点击关闭
    document.addEventListener('mousedown', onCanvasMenuDocClick, true)
  }
})

onUnmounted(() => {
  canvasEl.value?.removeEventListener('wheel', onWheel)
  window.removeEventListener('pointermove', onWindowPointerMove)
  window.removeEventListener('pointerup', onGlobalPointerUp)
  window.removeEventListener('keydown', onWindowKeyDown)
  document.removeEventListener('mousedown', onDocumentMouseDown)
  document.removeEventListener('contextmenu', onDocumentContextMenu, true)
  document.removeEventListener('dragover', onGlobalDragOver)
  document.removeEventListener('drop', onGlobalDrop)
  document.removeEventListener('mousedown', onCanvasMenuDocClick, true)
  unsubscribeScene?.()
  unsubscribeOnboardingCheck?.()
  unsubscribeFocusNode?.()
  disposeBrowserDevToolsListener?.()
  document.body.style.cursor = ''
  clearTimeout(viewportPersistTimer)
})
</script>

<template>
  <!-- 画布选择器模式：多个画布时的欢迎窗口 -->
  <CanvasPicker v-if="isPickerMode" />

  <!-- 正常画布模式 -->
  <section v-else class="stage">
    <!-- 顶部拖动条：macOS 窗口标题栏已隐藏（titleBarStyle: 'hiddenInset'），
         左侧大部分区域可拖动窗口，右侧按钮区域故意不设 drag，保持可点击。 -->
    <header class="stage__dragbar">
      <div class="left">
        <!-- 画布选择器：显示当前画布名 + 下拉箭头。no-drag，嵌在中间 -->
        <div ref="canvasMenuRef" class="stage__canvas-selector">
          <button class="stage__canvas-btn" type="button" :class="{ 'stage__canvas-btn--open': showCanvasMenu }"
            @click.stop="toggleCanvasMenu">
            <span class="stage__canvas-btn-name">{{ currentCanvasName }}</span>
            <svg class="stage__canvas-btn-arrow" width="10" height="10" viewBox="0 0 10 10" fill="none">
              <path d="M2 3L5 6L8 3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"
                stroke-linejoin="round" />
            </svg>
          </button>
          <!-- 下拉菜单 -->
          <transition name="stage__canvas-fade">
            <ul v-if="showCanvasMenu" class="stage__canvas-menu">
              <!-- 新建画布：用全局 PromptDialog -->
              <li class="stage__canvas-item stage__canvas-item--new" @click="handleCreateCanvas">
                <span class="stage__canvas-item-icon">＋</span>
                <span>新建画布…</span>
              </li>
              <li v-if="canvasList.length > 0" class="stage__canvas-separator" />
              <li v-for="c in canvasList" :key="c.id" class="stage__canvas-item"
                :class="{ 'stage__canvas-item--current': c.id === boundCanvasId }" @click="openCanvas(c.id)">
                <span class="stage__canvas-item-icon">📋</span>
                <span class="stage__canvas-item-name">{{ c.name }}</span>
                <span v-if="c.id === boundCanvasId" class="stage__canvas-item-check">✓</span>
              </li>
            </ul>
          </transition>
        </div>
      </div>
      <!-- 右侧可拖动区（stretch 撑满） -->
      <span class="stage__dragbar-drag-area stage__dragbar-drag-area--right" />
      <div style="display: flex;align-items: center;">
        <!-- 已加载的本地模型（运行中） -->
        <template v-if="loadedLocalModels.length > 0">
          <div class="stage__local-models">
            <div class="stage__local-models-label">🖥 本地</div>
            <button
              v-for="m in loadedLocalModels"
              :key="`${m.kind}:${m.name}`"
              class="stage__local-model-chip"
              :class="{ 'stage__local-model-chip--image': m.kind === 'image' }"
              type="button"
              :disabled="m.kind === 'image' ? localImageBusy : false"
              :title="`${m.kind === 'image' ? '图片模型' : 'LLM'} · 点击停止：${m.name}`"
              @click="stopLocalModel(m.name, m.kind)"
            >
              {{ m.kind === 'image' ? '🖼 ' : '💬 ' }}{{ m.name }}
              {{ m.kind === 'image' && localImageBusy ? ' ⏳' : ' ✕' }}
            </button>
          </div>
        </template>
        <button class="stage__settings-btn" type="button" :title="t('app.settings')" @click="openSettings()">
          <GearIcon :size="14" />
          <span>{{ t('app.settings') }}</span>
        </button>
        <button class="stage__help-btn" type="button" :title="t('helpCenter.title')" @click="openHelpCenter">
          <HelpIcon :size="14" />
          <span>{{ t('app.help') }}</span>
        </button>
        <!-- 登录入口：未登录显示登录/注册按钮；已登录显示用户头像 + 下拉菜单 -->
        <template v-if="!isLoggedIn">
          <button class="stage__help-btn" type="button" title="登录" @click="handleLoginClick">
            <span>登录</span>
          </button>
        </template>
        <template v-else>
          <div class="stage__user-menu" :ref="setUserMenuRef">
            <button class="stage__user-btn" type="button" title="我的账号" @click.stop="toggleUserMenu">
              <span class="stage__user-avatar">{{ (user?.email ?? '?').charAt(0).toUpperCase() }}</span>
            </button>
            <transition name="stage__canvas-fade">
              <ul v-if="showUserMenu" class="stage__user-dropdown">
                <li class="stage__user-info" @click="onViewUserInfo">
                  <span class="stage__user-info-email">{{ user?.email }}</span>
                  <span class="stage__user-info-arrow">›</span>
                </li>
                <li class="stage__user-separator" />
                <li class="stage__user-item" @click="onOpenCollabWorkflows">协作工作流</li>
                <li class="stage__user-item" @click="handleLogout">退出登录</li>
              </ul>
            </transition>
          </div>
        </template>
      </div>
    </header>

    <!-- 节点用 position 绝对定位在世界层内，世界层整体 transform 承载平移 + 缩放 -->
    <div ref="canvasEl" class="stage__canvas" :style="gridStyle" @pointerdown="onCanvasPointerDown"
      @dragover="onCanvasDragOver" @drop="onCanvasDrop">
      <!-- 节点调色板：画布左上角的「＋」按钮，悬浮展开可选类型 -->
      <NodePalette @select-type="onSelectType" @select-decor="onSelectDecor" />
      <!-- 节点列表：画布右上角的列表按钮，下拉展示所有节点实例，点一下滚过去 -->
      <NodeList :nodes="nodes" @focus-node="onFocusFromList" />

      <!-- 连线失败的一次性提示（类型不匹配 / 端口已占用 / 自环）：浮在画布顶层，
           不占布局、不挡指针，引擎只给判定，文案在 connectionDrag 里翻译。 -->
      <p class="stage__notice" :class="{ 'stage__notice--on': !!canvasNotice.text }">
        {{ canvasNotice.text }}
      </p>

      <div class="stage__world" :style="worldStyle">
        <!-- 装饰元素层：最底层，矩形本体在连线之下 -->
        <DecorLayer />
        <!-- 连线层排在节点之前：线画在卡片下面，不会盖住节点内容 -->
        <EdgeLayer :is-detail-visible="isDetailVisible" />
        <!-- 每个节点 = 外壳（定位 + 端口，通用）+ 内容（render.vue，节点自定义）
             nodes 来自 Scene，新增节点加进 Scene 后会自动出现在这里 -->
        <template v-for="node in nodes" :key="node.id">
          <NodeWire :node="node" v-if="node.type === 'wire' || node.type === 'delay'"
            :render="manifestFor(node)?.render" :floating="trackingNode?.id === node.id"
            :is-detail-visible="isDetailVisible" />
          <NodeProxy v-else-if="['proxy', 'loop'].includes(node.type)" :node="node" :render="manifestFor(node)?.render"
            :floating="trackingNode?.id === node.id" :is-detail-visible="isDetailVisible" />
          <NodeShell v-else :node="node" :render="manifestFor(node)?.render" :floating="trackingNode?.id === node.id"
            :is-detail-visible="isDetailVisible" />
        </template>
      </div>

      <!-- 连线拖拽的预览线画在屏幕层（世界层之外）：不吃缩放，线宽恒定，且压在节点之上 -->
      <ConnectionPreview />

      <!-- 小地图浮层：全貌预览 + 缩放控件；拖动顶部条可挪动它 -->
      <Minimap v-if="showMinimap" />

      <!-- 内存监控浮层：每分钟采一次渲染进程 JS 堆，保留最近 60 分钟柱状图 -->
      <MemoryMonitor v-if="showMemoryMonitor" />

      <!-- 节点右键菜单：fixed 屏幕坐标，不受世界层平移缩放影响 -->
      <ContextMenu v-if="contextMenu.visible && targetNode" :ref="setMenuRoot" :x="contextMenu.x" :y="contextMenu.y"
        :items="buildMenuItems(targetNode)" @close="closeContextMenu" />
    </div>

    <!-- 全局帮助中心：列出所有注册了 help 的节点，点击左侧项动态加载帮助组件 -->
    <HelpCenter />

    <!-- 全局节点详情弹窗：三栏布局（INPUT | detailPanel | OUTPUT），节点自己的中间栏由 manifest.detailPanel 异步加载 -->
    <NodeDetailDialog />

    <!-- 全局设置弹窗：顶部栏「设置」按钮和系统应用菜单「设置…」共享它 -->
    <SettingsDialog />

    <!-- 首次启动新手引导：全屏覆盖层 + 步骤卡片，pointer-events: none 不阻断画布交互 -->
    <OnboardingGuide />
  </section>

  <!-- 全局 prompt / confirm / alert 替代组件：必须在 v-if/v-else 外面，picker 模式也要用 -->
  <PromptDialog />

  <!-- Harness ask_user 全局决策弹窗：独立于任何节点视图，HarnessNode 折叠成 mini 状态也能正常弹出 -->
  <AskDialog />

  <!-- 全局命令行弹窗工具：支持 imperative 调用 window.runCommand() 和 window.openCommandDialog() -->
  <CommandDialog />

  <!-- 登录 / 注册弹窗：独立 Teleport 到 body -->
  <AuthDialog />

  <!-- 全局 Monaco 编辑器：画布唯一实例，平时 v-show 隐藏，调用 globalMonaco.open() 唤醒 -->
  <MonacoHost />

  <!-- 用户信息弹窗：点下拉菜单「我的账号」时打开，测试 /user/info 接口 -->
  <Teleport to="body">
    <div v-if="showUserInfoDialog" class="user-info-mask" @click.self="closeUserInfoDialog">
      <div class="user-info-dialog">
        <div class="user-info-dialog__header">
          <span>我的账号</span>
          <button class="user-info-dialog__close" type="button" @click="closeUserInfoDialog">×</button>
        </div>
        <div class="user-info-dialog__body">
          <div v-if="userInfoLoading" class="user-info-loading">加载中…</div>
          <div v-else-if="userInfoError" class="user-info-error">❌ {{ userInfoError }}</div>
          <div v-else class="user-info-ok">
            <div class="user-info-ok-title">接口返回：</div>
            <pre class="user-info-pre">{{ JSON.stringify(userInfoResponse, null, 2) }}</pre>
          </div>
        </div>
      </div>
    </div>
  </Teleport>

  <!-- 协作工作流弹窗：点下拉菜单「协作工作流」时打开，列出已授权的协作者 -->
  <Teleport to="body">
    <div v-if="showCollabDialog" class="user-info-mask" @click.self="closeCollabDialog">
      <div class="user-info-dialog collab-dialog">
        <div class="user-info-dialog__header">
          <span>协作工作流</span>
          <div class="collab-dialog__header-actions">
            <button class="collab-myreq-btn" type="button" @click="openMyRequests">我的申请</button>
            <button class="collab-add-btn" type="button" @click="openAddRequestDialog">+ 添加协作工作流</button>
            <button class="user-info-dialog__close" type="button" @click="closeCollabDialog">×</button>
          </div>
        </div>
        <div class="user-info-dialog__body collab-dialog__body">
          <div v-if="collabLoading" class="user-info-loading">加载中…</div>
          <div v-else-if="collabError" class="user-info-error">❌ {{ collabError }}</div>
          <template v-else>
            <!-- Tab bar -->
            <div class="collab-tabs">
              <button class="collab-tabs__item" :class="{ 'collab-tabs__item--active': collabTab === 'mine' }"
                type="button" @click="switchCollabTab('mine')">
                我的协作者
                <span v-if="collaborators.length > 0" class="collab-tabs__badge">{{ collaborators.length }}</span>
              </button>
              <button class="collab-tabs__item" :class="{ 'collab-tabs__item--active': collabTab === 'granted' }"
                type="button" @click="switchCollabTab('granted')">
                我授权出去
                <span v-if="grantedList.length + receivedRequests.length > 0" class="collab-tabs__badge">{{
                  grantedList.length + receivedRequests.length }}</span>
                <span v-if="receivedRequests.length > 0" class="collab-tabs__dot" />
              </button>
            </div>

            <!-- Tab 1: 我的协作者 -->
            <div v-show="collabTab === 'mine'" class="collab-tab-panel">
              <template v-if="collaborators.length > 0">
                <ul class="collab-list">
                  <li v-for="c in collaborators" :key="c.id" class="collab-item">
                    <span class="collab-item__avatar">{{ c.grantor_user_email.charAt(0).toUpperCase() }}</span>
                    <div class="collab-item__info">
                      <div class="collab-item__name">{{ c.grantor_user_email }}</div>
                      <div class="collab-item__email">授权 ID: {{ c.id }}</div>
                    </div>
                    <div class="collab-item__meta">
                      <span class="collab-item__count">{{ c.scope_canvas_id ? '画布授权' : '全局授权' }}</span>
                      <span class="collab-item__time">授权于 {{ formatDate(c.created_at) }}</span>
                    </div>
                  </li>
                </ul>
              </template>
              <div v-else class="collab-empty">
                <div class="collab-empty__icon">🤝</div>
                <div class="collab-empty__title">还没有协作者</div>
                <div class="collab-empty__desc">添加其他用户为协作者后，你将可以调用他们的工作流</div>
              </div>
            </div>

            <!-- Tab 2: 我授权出去（已授权 + 收到的申请） -->
            <div v-show="collabTab === 'granted'" class="collab-tab-panel">
              <!-- 已授权列表 -->
              <section v-if="grantedList.length > 0" class="collab-section">
                <div class="collab-section__title">已授权（{{ grantedList.length }}）</div>
                <ul class="collab-list">
                  <li v-for="g in grantedList" :key="g.id" class="collab-item">
                    <span class="collab-item__avatar">{{ (g.grantee_user_email ?? '?').charAt(0).toUpperCase() }}</span>
                    <div class="collab-item__info">
                      <div class="collab-item__name">{{ g.grantee_user_email }}</div>
                      <div class="collab-item__email">授权 ID: {{ g.id }}</div>
                    </div>
                    <div class="collab-item__meta">
                      <span class="collab-item__count">{{ g.scope_canvas_id ? '画布授权' : '全局授权' }}</span>
                      <span class="collab-item__time">授权于 {{ formatDate(g.created_at) }}</span>
                    </div>
                  </li>
                </ul>
              </section>

              <!-- 收到的申请（待处理） -->
              <section v-if="receivedRequests.length > 0" class="collab-section">
                <div class="collab-section__title">待处理申请（{{ receivedRequests.length }}）</div>
                <ul class="collab-list">
                  <li v-for="r in receivedRequests" :key="r.id" class="collab-item">
                    <span class="collab-item__avatar collab-item__avatar--inbound">📨</span>
                    <div class="collab-item__info">
                      <div class="collab-item__name">{{ r.requester_user_email }}</div>
                      <div class="collab-item__email">申请 ID: {{ r.id }}</div>
                    </div>
                    <div class="collab-item__actions">
                      <span class="collab-item__count collab-item__count--pending">待处理</span>
                      <button class="collab-approve-btn" type="button" @click.stop="onResolveRequest(r)">同意</button>
                      <button class="collab-cancel-btn" type="button" @click.stop="onRejectRequest(r)">拒绝</button>
                    </div>
                  </li>
                </ul>
              </section>

              <!-- 都空 -->
              <div v-if="grantedList.length === 0 && receivedRequests.length === 0" class="collab-empty">
                <div class="collab-empty__icon">🔐</div>
                <div class="collab-empty__title">还没有授权给任何人</div>
                <div class="collab-empty__desc">通过「+ 添加协作工作流」可以向他人发送协作申请</div>
              </div>
            </div>
          </template>
        </div>
      </div>
    </div>
  </Teleport>

  <!-- 添加协作申请弹窗：点击「+ 添加协作工作流」时弹出 -->
  <Teleport to="body">
    <div v-if="showAddRequestDialog" class="user-info-mask collab-submask"
      @click.self="!reqSending && closeAddRequestDialog">
      <div class="user-info-dialog collab-request-dialog">
        <div class="user-info-dialog__header">
          <span>添加协作工作流</span>
          <button class="user-info-dialog__close" type="button" :disabled="reqSending"
            @click="closeAddRequestDialog">×</button>
        </div>
        <div class="user-info-dialog__body collab-request-dialog__body">
          <template v-if="reqSuccess">
            <div class="collab-request-success">
              <div class="collab-request-success__icon">✅</div>
              <div class="collab-request-success__title">申请已发送</div>
              <div class="collab-request-success__desc">对方将在 7 天内收到并处理你的申请</div>
            </div>
          </template>
          <template v-else>
            <div class="collab-request-form">
              <label class="collab-request-form__label" for="req-email">对方邮箱</label>
              <input id="req-email" v-model="reqEmail" class="collab-request-form__input" type="text"
                placeholder="例如 friend@example.com" :disabled="reqSending" />

              <label class="collab-request-form__label" for="req-message">申请理由</label>
              <textarea id="req-message" v-model="reqMessage" class="collab-request-form__textarea" rows="4"
                placeholder="简单说明你要协作的内容，方便对方快速决策…" :disabled="reqSending"></textarea>

              <div v-if="reqError" class="collab-request-form__error">❌ {{ reqError }}</div>

              <div class="collab-request-form__actions">
                <button class="collab-request-form__cancel" type="button" :disabled="reqSending"
                  @click="closeAddRequestDialog">取消</button>
                <button class="collab-request-form__submit" type="button" :disabled="reqSending"
                  @click="onSubmitRequest">
                  {{ reqSending ? '发送中…' : '发送申请' }}
                </button>
              </div>
            </div>
          </template>
        </div>
      </div>
    </div>
  </Teleport>

  <!-- 我发起的申请弹窗：点击「我的申请」时弹出 -->
  <Teleport to="body">
    <div v-if="showMyReqDialog" class="user-info-mask collab-submask" @click.self="closeMyReqDialog">
      <div class="user-info-dialog collab-myreq-dialog">
        <div class="user-info-dialog__header">
          <span>我发起的申请</span>
          <button class="user-info-dialog__close" type="button" @click="closeMyReqDialog">×</button>
        </div>
        <div class="user-info-dialog__body collab-myreq-dialog__body">
          <div v-if="myReqLoading" class="user-info-loading">加载中…</div>
          <div v-else-if="myReqError" class="user-info-error">❌ {{ myReqError }}</div>
          <div v-else-if="myRequests.length === 0" class="collab-empty">
            <div class="collab-empty__icon">📬</div>
            <div class="collab-empty__title">暂无申请记录</div>
            <div class="collab-empty__desc">你还没有向任何人发起过协作申请</div>
          </div>
          <ul v-else class="collab-list">
            <li v-for="r in myRequests" :key="r.id" class="collab-item">
              <span class="collab-item__avatar">{{ r.targetEmail.charAt(0).toUpperCase() }}</span>
              <div class="collab-item__info">
                <div class="collab-item__name">{{ r.targetEmail }}</div>
                <div class="collab-item__email">申请 ID: {{ r.id }}</div>
              </div>
              <div class="collab-item__actions">
                <span class="collab-item__count">待处理</span>
                <button class="collab-cancel-btn" type="button" @click.stop="onCancelRequest(r)">撤销</button>
              </div>
            </li>
          </ul>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped lang="less">
.stage {
  display: flex;
  flex-direction: column;
  height: 100vh;

  &__dragbar {
    height: 34px;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    padding: 0 12px;
    background: #e9edf3;
    user-select: none;
    cursor: default;

    // drag 属性只设在 drag-area 子元素上，按钮自然不继承
    .left {
      display: flex;
      padding-left: 66px;
    }
  }

  &__dragbar-drag-area {
    // 两个 drag-area stretch 撑满：左边从交通灯到画布选择器，右边从选择器到按钮
    // 这样画布选择器 + 右侧按钮周围的整块都能拖动窗口
    flex: 1;
    min-width: 0;
    height: 100%;
    // —— 仅这两块区域可拖动窗口 ——
    -webkit-app-region: drag;

    &--right {
      flex-grow: 1;
    }
  }

  &__help-btn,
  &__settings-btn {
    // dragbar 本身不带 drag，按钮自然不可拖动
    all: unset;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 9px;
    border-radius: 5px;
    color: @color-text-weak;
    font-size: 12px;
    font-weight: 500;
    transition: background 0.15s ease, color 0.15s ease;

    &:hover {
      background: rgba(0, 0, 0, 0.08);
      color: @color-primary;
    }

    // 绘制按钮的激活态
    &--active {
      background: @color-primary;
      color: #fff;

      &:hover {
        background: darken(@color-primary, 8%);
        color: #fff;
      }
    }
  }

  // —— 工具栏右侧：本地已加载的模型展示 ——
  &__local-models {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-right: 10px;
    padding-right: 10px;
    border-right: 1px solid rgba(0, 0, 0, 0.12);
  }

  &__local-models-label {
    font-size: 11px;
    color: @color-text-weak;
    font-weight: 500;
  }

  &__local-model-chip {
    all: unset;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    padding: 2px 8px;
    border-radius: 10px;
    font-size: 11px;
    font-weight: 500;
    color: #047857;
    background: #ecfdf5;
    border: 1px solid #a7f3d0;
    max-width: 180px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    transition: background 0.15s ease, border-color 0.15s ease;
    -webkit-app-region: no-drag;

    &:hover:not(:disabled) {
      background: #fef2f2;
      border-color: #fecaca;
      color: #b91c1c;
    }

    &:disabled {
      cursor: not-allowed;
      opacity: 0.6;
    }
  }

  // —— 用户菜单（已登录后的头像 + 下拉菜单） ——
  &__user-menu {
    position: relative;
    -webkit-app-region: no-drag;
    flex-shrink: 0;
    display: inline-block;
  }

  &__user-btn {
    all: unset;
    cursor: pointer;
    width: 22px;
    height: 22px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 50%;
    background: rgba(37, 99, 235, 0.12);
    transition: background 0.15s ease;

    &:hover {
      background: rgba(37, 99, 235, 0.2);
    }
  }

  &__user-avatar {
    font-size: 11px;
    font-weight: 600;
    color: #2563eb;
  }

  &__user-dropdown {
    position: absolute;
    top: calc(100% + 4px);
    right: 0;
    min-width: 180px;
    margin: 0;
    padding: 4px;
    list-style: none;
    background: #ffffff;
    border-radius: 8px;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.12), 0 1px 3px rgba(0, 0, 0, 0.08);
    z-index: 9999;
  }

  &__user-info {
    padding: 8px 10px 6px;
    font-size: 11px;
    cursor: pointer;
    border-radius: 5px;

    &:hover {
      background: rgba(0, 0, 0, 0.04);
    }
  }

  &__user-info-email {
    display: block;
    font-size: 12px;
    font-weight: 500;
    color: @color-text;
    word-break: break-all;
  }

  &__user-info-arrow {
    float: right;
    font-size: 14px;
    color: rgba(0, 0, 0, 0.35);
    line-height: 1;
  }

  &__user-separator {
    height: 1px;
    margin: 4px 8px;
    background: rgba(0, 0, 0, 0.08);
  }

  &__user-item {
    padding: 6px 10px;
    border-radius: 5px;
    font-size: 12px;
    color: @color-text;
    cursor: pointer;
    transition: background 0.1s ease;

    &:hover {
      background: rgba(0, 0, 0, 0.06);
    }
  }

  // —— 画布选择器 ——

  &__canvas-selector {
    position: relative;
    // 在 dragbar 内部但不可拖动——dragbar 本身无 drag，设 no-drag 以防万一
    -webkit-app-region: no-drag;
    flex-shrink: 0;
  }

  &__canvas-btn {
    all: unset;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 10px;
    border-radius: 6px;
    background: rgba(255, 255, 255, 0.55);
    color: @color-text;
    font-size: 12px;
    font-weight: 500;
    max-width: 220px;
    transition: background 0.15s ease, box-shadow 0.15s ease;

    &:hover {
      background: rgba(255, 255, 255, 0.85);
    }

    &--open {
      background: rgba(255, 255, 255, 0.95);
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
    }
  }

  &__canvas-btn-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    max-width: 180px;
  }

  &__canvas-btn-arrow {
    flex-shrink: 0;
    opacity: 0.55;
  }

  &__canvas-menu {
    position: absolute;
    top: calc(100% + 4px);
    min-width: 200px;
    max-height: 320px;
    overflow-y: auto;
    margin: 0;
    padding: 4px;
    list-style: none;
    background: #ffffff;
    border-radius: 8px;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.12), 0 1px 3px rgba(0, 0, 0, 0.08);
    z-index: 9999;
  }

  &__canvas-item {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 10px;
    border-radius: 5px;
    cursor: pointer;
    font-size: 12px;
    color: @color-text;
    transition: background 0.1s ease;

    &:hover {
      background: rgba(0, 0, 0, 0.06);
    }

    &--current {
      background: rgba(0, 0, 0, 0.04);
      color: @color-primary;
    }

    &--new {
      color: @color-primary;
      font-weight: 500;
    }

    // 内联新建输入框这一行
    &--input {
      padding: 6px;
      gap: 4px;
      cursor: default;
      background: rgba(0, 0, 0, 0.02);

      &:hover {
        background: rgba(0, 0, 0, 0.02);
      }
    }
  }

  &__canvas-input {
    flex: 1;
    min-width: 0;
    padding: 4px 6px;
    border: 1px solid rgba(0, 0, 0, 0.15);
    border-radius: 4px;
    font-size: 12px;
    color: @color-text;
    background: #fff;
    outline: none;
    transition: border-color 0.1s ease;

    &:focus {
      border-color: @color-primary;
    }
  }

  &__canvas-input-ok,
  &__canvas-input-cancel {
    all: unset;
    cursor: pointer;
    padding: 3px 7px;
    border-radius: 4px;
    font-size: 11px;
    font-weight: 500;
    flex-shrink: 0;
    transition: background 0.1s ease;
  }

  &__canvas-input-ok {
    background: @color-primary;
    color: #fff;

    &:hover {
      opacity: 0.88;
    }
  }

  &__canvas-input-cancel {
    color: @color-text-weak;

    &:hover {
      background: rgba(0, 0, 0, 0.08);
    }
  }

  &__canvas-item-icon {
    flex-shrink: 0;
    width: 14px;
    text-align: center;
    font-size: 12px;
  }

  &__canvas-item-name {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &__canvas-item-check {
    flex-shrink: 0;
    font-size: 11px;
    opacity: 0.7;
  }

  &__canvas-separator {
    height: 1px;
    margin: 4px 8px;
    background: rgba(0, 0, 0, 0.08);
  }

  &__canvas-fade-enter-active,
  &__canvas-fade-leave-active {
    transition: opacity 0.12s ease, transform 0.12s ease;
  }

  &__canvas-fade-enter-from,
  &__canvas-fade-leave-to {
    opacity: 0;
    transform: translateX(-50%) translateY(-4px);
  }

  &__notice {
    // 浮在画布顶部居中：不占布局，提示出现/消失都不会让画布跳
    position: absolute;
    top: 10px;
    left: 50%;
    z-index: 10;
    margin: 0;
    padding: 4px 12px;
    border-radius: @radius-md;
    background: rgba(255, 255, 255, 0.92);
    color: @color-danger;
    font-size: 13px;
    line-height: 1.4;
    white-space: nowrap;
    pointer-events: none;
    transform: translateX(-50%);
    opacity: 0;
    transition: opacity 0.15s ease;

    &--on {
      opacity: 1;
    }
  }

  &__canvas {
    position: relative;
    flex: 1;
    min-height: 320px;
    overflow: hidden;
    cursor: grab;
    touch-action: none; // 阻止触摸默认滚动/缩放，让 pointer 事件接管平移
    background-color: var(--theme-canvas-bg);
    background-image: radial-gradient(circle, var(--theme-canvas-dot) 1px, transparent 1px);
    background-repeat: repeat;

    &:active {
      cursor: grabbing;
    }
  }

  &__world {
    position: absolute;
    left: 0;
    top: 0;
    width: 0;
    height: 0;
    transform-origin: 0 0;
    will-change: transform;
  }
}

// —— 用户信息弹窗 ——
.user-info-mask {
  position: fixed;
  inset: 0;
  z-index: 2100;
  background: rgba(0, 0, 0, 0.35);
  display: flex;
  align-items: center;
  justify-content: center;
}

.user-info-dialog {
  width: 420px;
  background: #fff;
  border-radius: 12px;
  box-shadow: 0 16px 48px rgba(0, 0, 0, 0.2);
  overflow: hidden;

  &__header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 12px 16px;
    border-bottom: 1px solid #e5e7eb;
    font-size: 14px;
    font-weight: 600;
    color: #1a1a1a;
  }

  &__close {
    all: unset;
    cursor: pointer;
    width: 28px;
    height: 28px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: 6px;
    color: #9ca3af;
    font-size: 20px;
    line-height: 1;

    &:hover {
      background: #f3f4f6;
      color: #374151;
    }
  }

  &__body {
    padding: 16px;
    max-height: 400px;
    overflow-y: auto;
  }
}

.user-info-loading {
  font-size: 13px;
  color: #6b7280;
  text-align: center;
  padding: 20px 0;
}

.user-info-error {
  font-size: 13px;
  color: #dc2626;
  background: #fef2f2;
  border: 1px solid #fecaca;
  border-radius: 6px;
  padding: 10px 14px;
}

.user-info-ok-title {
  font-size: 12px;
  color: #6b7280;
  margin-bottom: 8px;
}

.user-info-pre {
  margin: 0;
  padding: 12px;
  font-size: 12px;
  font-family: Menlo, Monaco, Consolas, monospace;
  background: #f9fafb;
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  white-space: pre-wrap;
  word-break: break-all;
  color: #1a1a1a;
}

// —— 协作工作流弹窗 ——
.collab-dialog {
  width: 520px;

  &__body {
    padding: 0;
    max-height: 440px;
    overflow-y: auto;
  }
}

.collab-empty {
  padding: 48px 24px;
  text-align: center;

  &__icon {
    font-size: 40px;
    margin-bottom: 12px;
  }

  &__title {
    font-size: 14px;
    font-weight: 600;
    color: #1a1a1a;
    margin-bottom: 6px;
  }

  &__desc {
    font-size: 12px;
    color: #9ca3af;
  }
}

// —— Tab 切换 ——
.collab-tabs {
  display: flex;
  border-bottom: 1px solid #e5e7eb;
  padding: 0 8px;
}

.collab-tabs__item {
  all: unset;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 10px 14px;
  font-size: 13px;
  font-weight: 500;
  color: #6b7280;
  border-bottom: 2px solid transparent;
  margin-bottom: -1px;
  transition: color 0.15s ease, border-color 0.15s ease;
  position: relative;

  &:hover {
    color: #374151;
  }

  &--active {
    color: #4f46e5;
    border-bottom-color: #4f46e5;
  }
}

.collab-tabs__badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 9px;
  font-size: 11px;
  font-weight: 600;
  background: #e5e7eb;
  color: #4b5563;
}

.collab-tabs__item--active .collab-tabs__badge {
  background: #eef2ff;
  color: #4f46e5;
}

.collab-tabs__dot {
  position: absolute;
  top: 6px;
  right: 4px;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #ef4444;
  box-shadow: 0 0 0 2px #fff;
}

.collab-tab-panel {
  padding: 4px 0 8px;
}

.collab-section {
  margin-bottom: 4px;

  &__title {
    font-size: 11px;
    font-weight: 600;
    color: #9ca3af;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    padding: 12px 16px 2px;
  }
}

.collab-list {
  list-style: none;
  margin: 0;
  padding: 4px 0;
}

.collab-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 16px;
  transition: background 0.15s ease;

  &:hover {
    background: #f9fafb;
  }

  &__avatar {
    width: 36px;
    height: 36px;
    flex-shrink: 0;
    border-radius: 50%;
    background: #e0e7ff;
    color: #4f46e5;
    font-size: 14px;
    font-weight: 600;
    display: flex;
    align-items: center;
    justify-content: center;

    &--inbound {
      background: #fef3c7;
      font-size: 16px;
      color: #d97706;
    }
  }

  &__info {
    flex: 1;
    min-width: 0;
  }

  &__name {
    font-size: 13px;
    font-weight: 600;
    color: #1a1a1a;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &__email {
    font-size: 12px;
    color: #9ca3af;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &__meta {
    flex-shrink: 0;
    text-align: right;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  &__count {
    font-size: 12px;
    font-weight: 500;
    color: #4f46e5;

    &--pending {
      color: #d97706;
      background: #fef3c7;
      padding: 1px 8px;
      border-radius: 10px;
      font-size: 11px;
      font-weight: 500;
    }
  }

  &__time {
    font-size: 11px;
    color: #9ca3af;
  }
}

// —— 协作弹窗头部右侧按钮组 ——
.collab-dialog {
  &__header-actions {
    display: flex;
    align-items: center;
    gap: 4px;
  }
}

.collab-myreq-btn {
  all: unset;
  cursor: pointer;
  padding: 4px 10px;
  border-radius: 5px;
  font-size: 12px;
  font-weight: 500;
  color: #6b7280;
  background: #f3f4f6;
  transition: background 0.15s ease, color 0.15s ease;
  margin-right: 2px;

  &:hover {
    background: #e5e7eb;
    color: #374151;
  }
}

.collab-item__actions {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 8px;
}

.collab-approve-btn {
  all: unset;
  cursor: pointer;
  padding: 3px 10px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 500;
  color: #16a34a;
  background: #f0fdf4;
  border: 1px solid transparent;
  transition: background 0.15s ease, border-color 0.15s ease;

  &:hover {
    background: #dcfce7;
    border-color: #bbf7d0;
  }
}

.collab-cancel-btn {
  all: unset;
  cursor: pointer;
  padding: 3px 10px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 500;
  color: #dc2626;
  background: #fef2f2;
  border: 1px solid transparent;
  transition: background 0.15s ease, border-color 0.15s ease;

  &:hover {
    background: #fee2e2;
    border-color: #fecaca;
  }
}

.collab-add-btn {
  all: unset;
  cursor: pointer;
  padding: 4px 10px;
  border-radius: 5px;
  font-size: 12px;
  font-weight: 500;
  color: #4f46e5;
  background: #eef2ff;
  transition: background 0.15s ease;
  margin-right: 4px;

  &:hover {
    background: #e0e7ff;
  }
}

// —— 二次弹窗遮罩叠在主遮罩之上 ——
.collab-submask {
  z-index: 2200;
}

// —— 申请协作弹窗 ——
.collab-request-dialog {
  width: 440px;

  &__body {
    padding: 20px 20px 16px;
  }
}

.collab-request-form {
  display: flex;
  flex-direction: column;
  gap: 6px;

  &__label {
    font-size: 12px;
    font-weight: 500;
    color: #374151;
    margin-top: 4px;
  }

  &__input,
  &__textarea {
    width: 100%;
    box-sizing: border-box;
    border: 1px solid #d1d5db;
    border-radius: 6px;
    padding: 8px 10px;
    font-size: 13px;
    color: #1a1a1a;
    background: #fff;
    outline: none;
    transition: border-color 0.15s ease, box-shadow 0.15s ease;
    resize: vertical;

    &:focus {
      border-color: #4f46e5;
      box-shadow: 0 0 0 2px rgba(79, 70, 229, 0.15);
    }

    &:disabled {
      background: #f9fafb;
      color: #9ca3af;
      cursor: not-allowed;
    }
  }

  &__textarea {
    font-family: inherit;
  }

  &__error {
    font-size: 12px;
    color: #dc2626;
    background: #fef2f2;
    border: 1px solid #fecaca;
    border-radius: 6px;
    padding: 8px 10px;
    margin-top: 4px;
  }

  &__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 12px;
  }

  &__cancel {
    all: unset;
    cursor: pointer;
    padding: 6px 14px;
    border-radius: 6px;
    font-size: 13px;
    color: #6b7280;
    border: 1px solid #d1d5db;
    transition: background 0.15s ease, color 0.15s ease;

    &:hover:not(:disabled) {
      background: #f3f4f6;
      color: #374151;
    }

    &:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }
  }

  &__submit {
    all: unset;
    cursor: pointer;
    padding: 6px 16px;
    border-radius: 6px;
    font-size: 13px;
    font-weight: 500;
    color: #fff;
    background: #4f46e5;
    transition: background 0.15s ease;

    &:hover:not(:disabled) {
      background: #4338ca;
    }

    &:disabled {
      background: #a5b4fc;
      cursor: not-allowed;
    }
  }
}

// —— 申请成功提示 ——
.collab-request-success {
  text-align: center;
  padding: 24px 0;

  &__icon {
    font-size: 36px;
    margin-bottom: 12px;
  }

  &__title {
    font-size: 14px;
    font-weight: 600;
    color: #1a1a1a;
    margin-bottom: 4px;
  }

  &__desc {
    font-size: 12px;
    color: #6b7280;
  }
}
</style>
