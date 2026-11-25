import { contextBridge, ipcRenderer, webUtils } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'
import { join } from 'node:path'
import { format } from 'node:util'

// AsyncFunction 在 Electron preload 环境下没有挂成全局标识符，
// 用 (async () => {}).constructor 间接拿到它（所有 async 函数共享同一个构造器）
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const AsyncFunction: new (...args: string[]) => (...fnArgs: unknown[]) => unknown = (async () => {}).constructor as any

// —— 模块加载时，先把用户 code_modules 目录 push 到 require 搜索路径 ——
// 这样 preload 进程里的所有 require（包括注入到 AsyncFunction 的那个）
// 都会先查项目 node_modules，再查用户装的 code_modules
ipcRenderer.invoke('code:getModulesDir').then((modulesDir: string) => {
  const nodeModules = join(modulesDir, 'node_modules')
  if (!module.paths.includes(nodeModules)) {
    module.paths.push(nodeModules)
  }
}).catch(() => {
  // 主进程 IPC 还没 ready 就先跳过——Code 节点真正执行时如果路径还没 push，
  // 用户 require 不到包会报 MODULE_NOT_FOUND，但不会影响项目自己的依赖
})

const api = {
  ping: (): Promise<string> => ipcRenderer.invoke('ping')
}

/**
 * 画布持久化 API：渲染进程通过它和主进程 SQLite 交互。
 * 底层实现（SqliteStorage）在主进程，这里只是薄壳代理。
 *
 * 写操作全部走 invoke（异步等主进程返回）；主进程 SqliteStorage 每次写完都 persist() 落盘。
 * loadCanvas 是启动时渲染进程读 DB 重建 Scene 用的。
 */
const canvasDeskDb = {
  saveNode: (args: {
    id: string
    type: string
    posX: number
    posY: number
    minimized: number
    paramsJson: string
    canvasId?: string
  }): Promise<boolean> => ipcRenderer.invoke('db:saveNode', args),

  deleteNode: (args: { nodeId: string; canvasId?: string }): Promise<boolean> =>
    ipcRenderer.invoke('db:deleteNode', args),

  saveEdge: (args: {
    id: string
    startNodeId: string
    startPortId: string
    endNodeId: string
    endPortId: string
    canvasId?: string
  }): Promise<boolean> => ipcRenderer.invoke('db:saveEdge', args),

  deleteEdge: (args: { edgeId: string; canvasId?: string }): Promise<boolean> =>
    ipcRenderer.invoke('db:deleteEdge', args),

  saveViewport: (args: { x: number; y: number; scale: number; canvasId?: string }): Promise<boolean> =>
    ipcRenderer.invoke('db:saveViewport', args),

  /** 批量清空画布：一次调用清 nodes + edges 表，省 IPC 次数 */
  clearCanvas: (args?: { canvasId?: string }): Promise<boolean> =>
    ipcRenderer.invoke('db:clearCanvas', args ?? {}),

  loadCanvas: (args?: { canvasId?: string }): Promise<{
    nodes: Array<{ id: string; type: string; posX: number; posY: number; minimized: boolean; paramsJson: string }>
    edges: Array<{
      id: string
      startNodeId: string
      startPortId: string
      endNodeId: string
      endPortId: string
    }>
    viewport: { x: number; y: number; scale: number }
    decors: Array<{
      id: string
      type: string
      x: number
      y: number
      width: number
      height: number
      fill: string
      stroke: string
      strokeWidth: number
      radius: number
      title: string
      titleColor: string
    }>
  }> => ipcRenderer.invoke('db:loadCanvas', args ?? {}),

  /** 单个装饰元素 upsert */
  saveDecor: (args: { decor: {
    id: string
    canvasId?: string
    type: string
    x: number
    y: number
    width: number
    height: number
    fill: string
    stroke: string
    strokeWidth: number
    radius: number
    title: string
    titleColor: string
  }; canvasId?: string }): Promise<boolean> => ipcRenderer.invoke('db:saveDecor', args),

  /** 单个装饰元素删除 */
  deleteDecor: (args: { id: string; canvasId?: string }): Promise<boolean> =>
    ipcRenderer.invoke('db:deleteDecor', args)
}

/**
 * 命令行节点 API：把 shell 命令交给主进程执行并回收输出。
 *
 * run — 普通模式：等命令跑完一次性返回 stdout/stderr/code（给 CommandNode 用）。
 * runStream / killStream — 流式模式：边执行边推 chunk 到渲染进程，支持中途 kill（给全局命令行弹窗用）。
 */
const commandApi = {
  run: (command: string): Promise<{ stdout: string; stderr: string; code: number }> =>
    ipcRenderer.invoke('command:run', command),

  /**
   * 流式执行命令。
   * 返回 { listenerId }，之后主进程会推 'command:chunk' 事件：
   *   { listenerId, type: 'stdout'|'stderr'|'exit', data?, code? }
   * 渲染进程按 listenerId 路由到对应弹窗实例。
   */
  runStream: (command: string): Promise<{ listenerId: string }> =>
    ipcRenderer.invoke('command:runStream', command),

  /** 主动终止正在运行的流式命令 */
  killStream: (listenerId: string): Promise<void> =>
    ipcRenderer.invoke('command:killStream', listenerId)
}

/**
 * 代码节点 API：把用户写的 JS 函数体在 preload 侧执行。
 *
 * 核心设计：preload 和 renderer 共享进程内存，所以 callOutputPort 每次触发时
 * 直接调用 renderer 传进来的 onOutput 回调，让端口即时 commit。
 * 不等待函数（或其返回的 Promise）完成才收集——这样无论是同步调用、
 * Promise.then 里的调用、还是 setTimeout / setInterval 里的延迟调用，
 * 都能被 renderer 正常接收到。
 *
 * 为什么 preload 而不是主进程：
 * - preload 是 Node 环境，new Function 不受 renderer CSP 限制
 * - preload 和 renderer 共享进程内存，File 对象直接引用传递，无需 IPC 序列化
 * - 用户代码可以同时用 Node API（process、Buffer 等）和 Web API（fetch、File 等）
 *
 * 注入机制：
 * - args 参数以 { [portName]: value } 形式传入，构造函数时 key 作为参数名注入，
 *   body 里可以直接用端口名作为变量
 * - 额外注入 callOutputPort(name, value) 回调，每触发一次 → 立刻 onOutput 一次
 * - 返回值是即时状态（{ ok: true/false, error? }），不再返回 outputs 数组
 */
const codeApi = {
  run: (
    body: string,
    args: Record<string, unknown> | undefined,
    /** 每次 callOutputPort 触发时，即时回调 renderer 侧 commit 端口；值类型校验由 renderer 侧 coerce 负责 */
    onOutput: (name: string, value: unknown) => void,
    /** async 函数 reject 时回调（同步 throw 走返回值，不走这个） */
    onError?: (error: string) => void,
    /** async 函数 resolve 时回调——通知 renderer "函数体跑完了"，用于收口状态 */
    onComplete?: () => void,
    /** 用户代码里每次 console.log/info/warn/error/debug 触发时回调（level + 已格式化文本） */
    onLog?: (level: string, text: string) => void
  ): { ok: true } | { ok: false; error: string } => {
    type SyncRunResult = { ok: true } | { ok: false; error: string }

    try {
      const names = args ? Object.keys(args) : []
      const values = args ? Object.values(args) : []

      // callOutputPort：透传给 renderer 的 onOutput，类型校验由 renderer 侧 coerce 按端口 kind 处理
      const callOutputPort = (name: string, value: unknown): void => {
        onOutput(name, value)
      }

      // 注入原生 require——用户代码里可以直接 require('lodash-es') 等
      // 会先查项目 node_modules，再查用户 userData/code_modules/node_modules
      const req = require

      // 注入自定义 console：把用户代码里的 console.log/info/warn/error/debug 转发给 onLog，
      // 让 renderer 侧"控制台"面板实时显示执行过程中的输出。
      // Object.create(console) 让未覆盖的方法（table/time/dir 等）仍走原生 console，不会因缺失而报错。
      const injectedConsole = (() => {
        const emit = (level: string) => (...msgs: unknown[]): void => {
          try {
            onLog?.(level, format(...msgs))
          } catch {
            // 格式化失败（如循环引用对象）时静默跳过，不影响用户代码执行
          }
        }
        const c = Object.create(console) as Console
        c.log = emit('log')
        c.info = emit('info')
        c.warn = emit('warn')
        c.error = emit('error')
        c.debug = emit('debug')
        return c
      })()

      // 注入参数列表：末尾追加 callOutputPort / require / console。
      // console 只在用户没有用 "console" 作输入端口变量名时才注入，
      // 避免 "use strict" 下参数名重复导致 SyntaxError。
      const extraNames: string[] = ['callOutputPort', 'require']
      const extraValues: unknown[] = [callOutputPort, req]
      if (!names.includes('console')) {
        extraNames.push('console')
        extraValues.push(injectedConsole)
      }

      // 用 AsyncFunction 构造函数体，这样用户代码里可以直接写 await，
      // 而不需要自己用 async function 包裹——AsyncFunction 本身就是 async 的
      // 构造失败（语法错误包括 await 放非 async 上下文、async 写非 AsyncFunction 里都会被 catch）
      // eslint-disable-next-line no-new-func
      const fn = new AsyncFunction(...names, ...extraNames, `"use strict";\n${body}`) as (...args: unknown[]) => unknown
      const result = fn(...values, ...extraValues)

      // 函数本身执行时抛同步错误 → 被下面外层 catch 捕获
      // 返回 Promise：fire-and-forget，但 reject 要通知 renderer；resolve 也要通知让 renderer 收口状态
      if (result instanceof Promise) {
        result
          .then(() => {
            onComplete?.()
          })
          .catch((err) => {
            const msg = err instanceof Error ? err.message : String(err)
            onError?.(msg)
          })
      } else {
        // 理论上 AsyncFunction 永远返回 Promise，这条分支只是防御性兜底
        onComplete?.()
      }

      return { ok: true }
    } catch (err) {
      // new Function 构造失败（语法错误等），或函数体内同步 throw
      const r: SyncRunResult = {
        ok: false,
        error: err instanceof Error ? err.message : String(err)
      }
      return r
    }
  },

  /** 安装一个 npm 包到 code_modules（主进程 spawn npm install） */
  installPackage: (pkgName: string): Promise<
    { ok: true; stdout: string }
    | { ok: false; error: string; stderr?: string }
  > => ipcRenderer.invoke('code:installPackage', pkgName),

  /** 从 code_modules 卸载一个包 */
  uninstallPackage: (pkgName: string): Promise<
    { ok: true; stdout: string }
    | { ok: false; error: string; stderr?: string }
  > => ipcRenderer.invoke('code:uninstallPackage', pkgName),

  /** 列出 code_modules 里已装的包 */
  listPackages: (): Promise<Array<{ name: string; version: string }>> =>
    ipcRenderer.invoke('code:listPackages')
}

/**
 * HTTP 节点 API：把请求参数交给主进程（Node http/https）执行并回收响应。
 * 不走渲染进程 fetch——主进程没有 CORS，也便于统一控制超时。
 *
 * 返回值分两类：
 * - 网络层错误（DNS / 连接 / 超时 / URL 格式） → { ok: false, error }
 * - 拿到响应了（不管 2xx / 4xx / 5xx） → { ok: true, status, statusText, headers, body }
 */
const httpApi = {
  request: (args: {
    url: string
    method?: string
    headers?: Record<string, string>
    body?: string | ArrayBuffer
    timeout?: number
  }): Promise<
    {
      ok: true
      status: number
      statusText: string
      headers: Record<string, string>
      body: string
      bodyBase64?: string
      contentType?: string
      ext?: string
    }
    | { ok: false; error: string }
  > => ipcRenderer.invoke('http:request', args)
}

/**
 * 爬虫 API：交给主进程发 HTTP 请求 + cheerio 解析。
 * 渲染进程只负责传参和接结果，主进程绕开 CORS、内置 UA/Accept 头。
 */
const crawlerApi = {
  scrape: (args: {
    url: string
    headers?: Record<string, string>
    cookie?: string
    timeout?: number
    selector: string
    extractMode: 'text' | 'html' | 'attr'
    attrName?: string
    includeRawHtml?: boolean
    userAgent?: string
  }): Promise<
    { ok: true; status: number; count: number; results: unknown[]; rawHtml?: string }
    | { ok: false; error: string }
  > => ipcRenderer.invoke('crawler:scrape', args)
}

/**
 * 阿里云 OSS API：把上传参数交给主进程（ali-oss 是 Node.js SDK，渲染进程没有 node:http）。
 * 主进程完成 put 后返回可访问 URL。
 */
const ossApi = {
  upload: (args: {
    accessKeyId: string
    accessKeySecret: string
    region: string
    bucket: string
    endpoint?: string
    objectKey: string
    base64Data: string
    contentType?: string
    signUrl?: boolean
    signExpires?: number
  }): Promise<
    { ok: true; url: string; objectKey: string; etag?: string }
    | { ok: false; error: string }
  > => ipcRenderer.invoke('oss:upload', args),
  head: (args: {
    accessKeyId: string
    accessKeySecret: string
    region: string
    bucket: string
    endpoint?: string
    objectKey: string
  }): Promise<
    { ok: true; exists: false }
    | { ok: true; exists: true; size?: number; lastModified?: string; etag?: string; contentType?: string }
    | { ok: false; error: string }
  > => ipcRenderer.invoke('oss:head', args),
  get: (args: {
    accessKeyId: string
    accessKeySecret: string
    region: string
    bucket: string
    endpoint?: string
    objectKey: string
  }): Promise<
    { ok: true; base64: string; contentType?: string; etag?: string; objectKey: string }
    | { ok: false; error: string }
  > => ipcRenderer.invoke('oss:get', args)
}

/**
 * WASM 资源 API：给渲染进程读取 img-compressor-wasm 的 wasm 二进制。
 *
 * 生产环境 renderer 以 file:// 加载时，包内胶水代码的 fetch 会被 Chromium 拒绝，
 * 渲染进程据此拿到字节后手动 init（返回 base64，由渲染进程解码）。
 */
const wasmApi = {
  readCompressor: (): Promise<string> => ipcRenderer.invoke('wasm:readImageCompressor')
}

/**
 * 系统信息 API：硬件指纹等渲染进程拿不到的系统级数据。
 */
const systemApi = {
  /**
   * 返回启动时主进程预计算好的硬件指纹（SHA-256 hex）。
   * 同一台机器跨重启稳定，用于设备绑定 / 防滥用场景。
   */
  getHardwareId: (): Promise<string> => ipcRenderer.invoke('system:getHardwareId'),

  /**
   * 返回人类可读的设备描述字符串。
   * 格式: "机器型号 · OS 名 + 版本 · CPU 型号"
   * 用于服务器展示 / 设备列表，纯展示用途不做比对。
   */
  getDeviceName: (): Promise<string> => ipcRenderer.invoke('system:getDeviceName')
}

// —— 当前窗口绑定的 canvasId（启动时 URL query 里已拼好）——
// fileApi / canvasDeskDb 所有方法的 canvasId 参数可选，
// 渲染进程（节点内部、drop handler 等）经常忘了传，这里自动兜底成当前窗口绑定的画布。
// 这样上层代码 32 处 fileApi 调用全不用改，每窗口自然走自己的目录。
function fillCanvasId(canvasId: string | undefined): string {
  return canvasId ?? getCurrentCanvasId()
}

const fileApi = {
  /**
   * 从拖拽事件的 File 对象反查文件系统绝对路径。
   *
   * Electron 在 contextIsolation 下会剥离 File 对象的非标准 `.path` 属性，
   * 渲染进程直接拿不到——所以这里用 preload 特权 API webUtils.getPathForFile，
   * 它接受 File 对象（File 可以安全穿过 contextBridge，内部是原生引用），
   * 返回真实磁盘路径，然后再走主进程 copyPath IPC 复制到画布目录。
   * 注意：这个方法不涉及画布，不需要 canvasId。
   */
  getPathForFile: (file: File): string => webUtils.getPathForFile(file),

  /**
   * 把磁盘上已有的文件直接复制到画布目录（不弹窗）。
   * 配合 getPathForFile 用：renderer 拿 File → 调 getPathForFile 拿绝对路径 → 调本方法复制。
   * canvasId 可选，默认当前窗口绑定的画布。
   */
  copyPath: (sourcePath: string, canvasId?: string): Promise<{ fileName: string; size: number }> =>
    ipcRenderer.invoke('file:copyPath', { sourcePath, canvasId: fillCanvasId(canvasId) }),

  /**
   * 把内存 buffer（base64）写入画布目录。
   * 给 ImagePreviewNode 等场景用：端口拿到内存中的 File 对象，需要落盘后才能 startDrag 或生成文件节点。
   * canvasId 可选，默认当前窗口绑定的画布。
   */
  writeBuffer: (fileName: string, base64: string, overwrite?: boolean, canvasId?: string): Promise<{ fileName: string; size: number }> =>
    ipcRenderer.invoke('file:writeBuffer', { fileName, base64, overwrite, canvasId: fillCanvasId(canvasId) }),

  /** 读取画布目录下指定文件的文本内容（给文本类文件节点用） */
  readText: (fileName: string, canvasId?: string): Promise<string> =>
    ipcRenderer.invoke('file:readText', { fileName, canvasId: fillCanvasId(canvasId) }),

  /** 读取画布目录下指定文件的二进制内容，返回 base64 字符串（给通用文件节点用） */
  readBinary: (fileName: string, canvasId?: string): Promise<string> =>
    ipcRenderer.invoke('file:readBinary', { fileName, canvasId: fillCanvasId(canvasId) }),

  /** 读取**任意绝对路径**文件的二进制内容，返回 base64 字符串（录像临时文件等非画布目录文件用） */
  readBinaryAbsolute: (absPath: string): Promise<string> =>
    ipcRenderer.invoke('file:readBinaryAbsolute', absPath),

  /** 删除画布目录下指定文件（文件节点清空或重新选择时清理旧副本） */
  delete: (fileName: string, canvasId?: string): Promise<void> =>
    ipcRenderer.invoke('file:delete', { fileName, canvasId: fillCanvasId(canvasId) }),

  /**
   * 启动 OS 级文件拖拽（拖出画布到桌面/系统文件夹）。
   * 支持单文件（传 string）和多文件（传 string[]），主进程用 webContents.startDrag 的
   * file / files 两种模式分别处理。
   *
   * 返回主进程实际 startDrag 用的所有 fullPath（或 null）——renderer 用它区分
   * "自己 startDrag 引发的意外 drop"和"Finder 等外部拖进来的文件"。
   */
  startDrag: (fileNames: string | string[], canvasId?: string): Promise<string[] | null> => {
    const names = Array.isArray(fileNames) ? fileNames : [fileNames]
    return ipcRenderer.invoke('file:startDrag', { fileNames: names, canvasId: fillCanvasId(canvasId) })
  },

  /** 检查画布目录下文件是否还存在（外部拖拽结束后判断节点要不要删） */
  exists: (fileName: string, canvasId?: string): Promise<boolean> =>
    ipcRenderer.invoke('file:exists', { fileName, canvasId: fillCanvasId(canvasId) }),

  /** 把画布目录下的文件名解析成磁盘绝对路径（文件节点的「路径」输出端口用） */
  getFullPath: (fileName: string, canvasId?: string): Promise<string> =>
    ipcRenderer.invoke('file:getFullPath', { fileName, canvasId: fillCanvasId(canvasId) }),

  /**
   * 用系统默认应用打开画布目录下的文件。
   * shell.openPath 的返回值（成功空串 / 失败错误信息）被主进程包装成 { ok, error } 返回。
   */
  openInSystem: (fileName: string, canvasId?: string): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke('file:openInSystem', { fileName, canvasId: fillCanvasId(canvasId) }),

  /** 在 Finder / Explorer 中定位并高亮指定文件 */
  showItemInFolder: (fileName: string, canvasId?: string): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke('file:showItemInFolder', { fileName, canvasId: fillCanvasId(canvasId) }),

  /**
   * 把 HTML 文本写到应用临时目录，返回 file:// 绝对路径。
   * 给 HtmlFileDetailPanel 用：iframe srcdoc 会继承 renderer 进程 CSP，
   * 换成 src="file://..." 后 iframe 有独立 origin，不再被 CSP 拦截本地资源加载。
   */
  writePreviewHtml: (nodeId: string, htmlContent: string): Promise<string> =>
    ipcRenderer.invoke('html:writePreview', { nodeId, htmlContent }),

  /**
   * 监听画布目录下文件变化。
   * 主进程 fs.watch 监听到变化后 debounce 300ms 推送 { canvasId, fileName }。
   * fileName 是相对于**该画布子目录**的纯文件名（如 'notes.txt'），
   * canvasId 告诉你这个变化属于哪个画布——渲染进程只匹配自己画布的节点。
   *
   * 返回取消订阅函数。
   */
  onChanged: (callback: (payload: { canvasId: string; fileName: string }) => void): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, payload: { canvasId: string; fileName: string }) => callback(payload)
    ipcRenderer.on('file:changed', handler)
    return () => ipcRenderer.removeListener('file:changed', handler)
  }
}

/**
 * 应用菜单里需要跟随界面语言的文案。
 *
 * 词条都在渲染进程（vue-i18n），而语言又存在渲染进程的 localStorage 里，
 * 主进程两样都拿不到，所以菜单文案由渲染进程翻译好之后推给主进程。
 */
export interface MenuLabels {
  /** 「设置」菜单项的文案（省略号由主进程按平台惯例拼接） */
  settings: string
  /** 非 macOS 平台文件菜单的标题 */
  file: string
  /** View 菜单标题 */
  view: string
  /** View → Reload Canvas 子项 */
  viewReload: string
  /** View → Toggle DevTools 子项 */
  viewToggleDevTools: string
}

/**
 * 应用菜单 API：接收主进程「系统应用菜单项被点击」的推送，以及把菜单文案推给主进程。
 * 例如 macOS 顶部菜单栏的「设置…」→ 主进程 send → 这里回调 → 渲染进程打开设置弹窗。
 * 反向：渲染进程把当前语言的菜单文案推给主进程，主进程据此重建菜单。
 */
const appMenuApi = {
  /**
   * 监听「设置」菜单项被点击。
   * 返回取消订阅函数。
   */
  onOpenSettings: (callback: () => void): (() => void) => {
    const handler = (): void => callback()
    ipcRenderer.on('app-menu:open-settings', handler)
    return () => ipcRenderer.removeListener('app-menu:open-settings', handler)
  },

  /**
   * 监听主进程推来的「打开指定浏览器节点 DevTools」事件。
   * 参数是 BrowserNode 的 id（主进程菜单子项点击时带过来的）。
   */
  onOpenBrowserDevTools: (callback: (nodeId: string) => void): (() => void) => {
    const handler = (_e: unknown, nodeId: string): void => callback(nodeId)
    ipcRenderer.on('app-menu:open-browser-devtools', handler)
    return () => ipcRenderer.removeListener('app-menu:open-browser-devtools', handler)
  },

  /** 把当前画布上 BrowserNode 的列表推给主进程（Scene 每次结构变化时调用） */
  setBrowserList: (list: Array<{ id: string; label: string }>): void => {
    ipcRenderer.send('app-menu:update-browser-list', list)
  },

  /** 把当前语言的菜单文案推给主进程（启动时和每次切语言都会推） */
  setLabels: (labels: MenuLabels): void => {
    ipcRenderer.send('app-menu:set-labels', labels)
  }
}

/**
 * Dialog 代理：contextIsolation 下渲染进程拿不到 Electron dialog 模块，
 * 由主进程代理弹系统文件对话框。
 */
const dialogApi = {
  /**
   * 弹出保存文件对话框，让用户选 zip 导出路径。
   * 返回用户选的绝对路径；取消则返回 null。
   */
  showSave: (args?: {
    title?: string
    defaultPath?: string
    filters?: Array<{ name: string; extensions: string[] }>
  }): Promise<string | null> =>
    ipcRenderer.invoke('dialog:showSave', args ?? {}),

  /**
   * 弹出打开文件对话框，让用户选 zip 导入文件。
   * 返回用户选的绝对路径；取消则返回 null。
   */
  showOpen: (args?: {
    title?: string
    filters?: Array<{ name: string; extensions: string[] }>
  }): Promise<string | null> =>
    ipcRenderer.invoke('dialog:showOpen', args ?? {})
}

/**
 * 数据导出/导入 API：渲染进程负责收集 localStorage 配置、剥离 API Key，
 * 主进程负责文件层面的 zip/unzip。
 */
const transferApi = {
  /**
   * 导出：把 DB + 画布文件目录 + 配置打包成 zip。
   * 渲染进程需先通过 dialogApi.showSave 拿到保存路径，并传入已剥离 API Key 的 configJson。
   */
  exportData: (savePath: string, configJson: string): Promise<{ ok: true } | { ok: false; error: string }> =>
    ipcRenderer.invoke('app:exportData', { savePath, configJson }),

  /**
   * 导入：从 zip 恢复 DB + 文件目录，并返回 zip 内的 config.json 给渲染进程。
   * 调用成功后渲染进程应写入 localStorage 并提示用户重启应用。
   */
  importData: (zipPath: string): Promise<{ ok: true; configJson: string } | { ok: false; error: string }> =>
    ipcRenderer.invoke('app:importData', { zipPath })
}

/**
 * 系统通知 API：由主进程用 Electron Notification 模块发 macOS / Windows 系统级通知。
 * 前台窗口 focused 时主进程自动跳过（避免打扰）。
 *
 * 可选 meta：canvasId + nodeId —— 点击通知时主进程会 focus 该画布窗口，
 * 并推送 'app:focusNode' 事件让 renderer 把该节点滚到画布中央。
 */
const notificationApi = {
  /** 发一条系统通知。title 必填，body 可选。meta 可省略。 */
  show: (
    title: string,
    body = '',
    meta?: { canvasId?: string; nodeId?: string }
  ): Promise<{ ok: true } | { ok: false; error: string }> =>
    ipcRenderer.invoke('notification:show', { title, body, ...(meta ?? {}) }),

  /**
   * 监听「点击系统通知，把节点滚到中心」事件。
   * 主进程在用户点击通知后推送给对应 canvasId 的窗口。
   * 返回取消订阅函数。
   */
  onFocusNode: (callback: (payload: { nodeId: string }) => void): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, payload: { nodeId: string }) => callback(payload)
    ipcRenderer.on('app:focusNode', handler)
    return () => ipcRenderer.removeListener('app:focusNode', handler)
  }
}

/**
 * 本地 LLM API：把模型加载/对话/下载交给主进程（node-llama-cpp 原生 binding）。
 */
const localLlmApi = {
  /** 推荐模型目录（给 UI 展示） */
  getRecommendedModels: (): Promise<Array<{
    id: string
    label: string
    sizeGb: number
    ramGb: number
    fileName: string
  }>> => ipcRenderer.invoke('local:recommendedModels'),

  /** 列出本地已下载模型 + 当前状态 */
  listModels: (): Promise<{
    loaded: string[]      // 多模型：已加载的模型文件名数组
    busy: boolean
    models: Array<{ name: string; path: string; size: number; sizeHuman: string }>
    /** 正在下载的模型及其当前进度（用于 UI 恢复状态） */
    activeDownloads: Array<{ id: string; progress: { received: number; total: number | null; percent: number; speed: number } }>
  }> => ipcRenderer.invoke('local:listModels'),

  /** 加载一个模型到内存 */
  loadModel: (modelPath: string): Promise<{ ok: true; modelName: string } | { ok: false; error: string }> =>
    ipcRenderer.invoke('local:loadModel', modelPath),

  /** 卸载模型。modelPath 可选：不传则卸载全部 */
  unloadModel: (modelPath?: string): Promise<{ ok: true }> =>
    ipcRenderer.invoke('local:unloadModel', modelPath),

  /** 单轮对话（多模型：必须指定 modelPath） */
  chat: (args: { modelPath: string; system?: string; prompt: string }): Promise<{ ok: true; content: string } | { ok: false; error: string }> =>
    ipcRenderer.invoke('local:chat', args),

  /** 中止指定模型当前正在进行的推理（给"停止"按钮用） */
  cancelChat: (modelPath: string): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke('local:cancelChat', modelPath),

  /** 下载一个推荐模型（带进度推送）。args.source 可选：'hf-mirror'（默认）或 'hf-official' */
  downloadModel: (catalogId: string, source?: string): Promise<{ ok: true; path?: string; size?: number; skipped?: boolean; modelName?: string } | { ok: false; error: string }> =>
    ipcRenderer.invoke('local:downloadModel', { catalogId, source }),

  /** 取消下载 */
  cancelDownload: (catalogId: string): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke('local:cancelDownload', catalogId),

  /** 删除本地模型文件 */
  deleteModel: (modelName: string): Promise<{ ok: true } | { ok: false; error: string }> =>
    ipcRenderer.invoke('local:deleteModel', modelName),

  /**
   * 监听下载进度。
   * 返回取消订阅函数。
   */
  onDownloadProgress: (
    callback: (payload: { modelId: string; received: number; total: number | null; percent: number; speed: number }) => void
  ): (() => void) => {
    const handler = (
      _e: Electron.IpcRendererEvent,
      payload: { modelId: string; received: number; total: number | null; percent: number; speed: number }
    ) => callback(payload)
    ipcRenderer.on('local:downloadProgress', handler)
    return () => ipcRenderer.removeListener('local:downloadProgress', handler)
  }
}

/**
 * 本地图片模型 API：文生图模型的下载 / 加载 / 生成。
 *
 * 和 localLlmApi 对称——同样是模型推荐目录、下载、加载、卸载、生成、取消、删除。
 */
const localImageApi = {
  /** 推荐图片模型目录 */
  getRecommendedModels: (): Promise<Array<{
    id: string
    label: string
    sizeGb: number
    ramGb: number
    description: string
    fileName: string
  }>> => ipcRenderer.invoke('local:image:recommendedModels'),

  /** 列出本地已下载图片模型 + 当前状态 */
  listModels: (): Promise<{
    loaded: string[]
    busy: boolean
    models: Array<{ name: string; path: string; size: number; sizeHuman: string }>
    /** 正在下载的模型及其当前进度（与 LLM 共用同一个下载队列） */
    activeDownloads: Array<{ id: string; progress: { received: number; total: number | null; percent: number; speed: number } }>
  }> => ipcRenderer.invoke('local:image:listModels'),

  /** 加载一个图片模型到内存 */
  loadModel: (modelPath: string): Promise<{ ok: true; modelName: string; versionName: string } | { ok: false; error: string }> =>
    ipcRenderer.invoke('local:image:loadModel', modelPath),

  /** 卸载图片模型。modelPath 可选：不传则卸载全部 */
  unloadModel: (modelPath?: string): Promise<{ ok: true }> =>
    ipcRenderer.invoke('local:image:unloadModel', modelPath),

  /**
   * 文生图。返回 base64（PNG 编码）+ 尺寸。
   * 如果返回 AbortError 说明用户主动取消。
   */
  generate: (args: {
    modelPath: string
    prompt: string
    width?: number
    height?: number
    steps?: number
    cfg?: number
    negativePrompt?: string
    seed?: number
  }): Promise<{ ok: true; width: number; height: number; base64: string } | { ok: false; error: string }> =>
    ipcRenderer.invoke('local:image:generate', args),

  /** 中止当前图片生成 */
  cancelGenerate: (modelPath: string): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke('local:image:cancelGenerate', modelPath),

  /** 下载一个推荐图片模型 */
  downloadModel: (catalogId: string, source?: string): Promise<{ ok: true; path?: string; size?: number; skipped?: boolean; modelName?: string } | { ok: false; error: string }> =>
    ipcRenderer.invoke('local:image:downloadModel', { catalogId, source }),

  /** 取消图片模型下载 */
  cancelDownload: (catalogId: string): Promise<{ ok: boolean }> =>
    ipcRenderer.invoke('local:image:cancelDownload', catalogId),

  /** 删除本地图片模型文件 */
  deleteModel: (modelName: string): Promise<{ ok: true } | { ok: false; error: string }> =>
    ipcRenderer.invoke('local:image:deleteModel', modelName),

  /** 监听下载进度 */
  onDownloadProgress: (
    callback: (payload: { modelId: string; received: number; total: number | null; percent: number; speed: number }) => void
  ): (() => void) => {
    const handler = (
      _e: Electron.IpcRendererEvent,
      payload: { modelId: string; received: number; total: number | null; percent: number; speed: number }
    ) => callback(payload)
    ipcRenderer.on('local:image:downloadProgress', handler)
    return () => ipcRenderer.removeListener('local:image:downloadProgress', handler)
  },

  /** 监听生成进度（每 step 触发一次） */
  onGenerateProgress: (
    callback: (payload: { step: number; steps: number }) => void
  ): (() => void) => {
    const handler = (_e: Electron.IpcRendererEvent, payload: { step: number; steps: number }) => callback(payload)
    ipcRenderer.on('local:image:progress', handler)
    return () => ipcRenderer.removeListener('local:image:progress', handler)
  }
}

/**
 * 表节点 API：动态建表 + 行级 CRUD。
 *
 * 所有操作都透传到主进程 sql.js 实例。主进程负责：
 * - 表名/列名校验（防 SQL 注入）
 * - 类型映射（number→REAL, string→TEXT, boolean→INTEGER）
 * - persist() 落盘
 */
const tableApi = {
  /** 确保物理表存在（CREATE TABLE IF NOT EXISTS）。新建节点和恢复都会调 */
  ensure: (args: {
    nodeId: string
    canvasId: string
    columns: Array<{ name: string; type: string }>
  }): Promise<{ ok: true; tableName: string } | { ok: false; error: string }> =>
    ipcRenderer.invoke('table:ensure', args),

  /** 删除物理表（节点被删时调用） */
  drop: (args: {
    nodeId: string
    canvasId: string
  }): Promise<{ ok: true } | { ok: false; error: string }> =>
    ipcRenderer.invoke('table:drop', args),

  /** 分页查询。返回 rows + total。pageSize 默认 50。where 多条件 AND 组合，值走参数化绑定；sort 排序白名单校验 */
  queryPage: (args: {
    nodeId: string
    columns: Array<{ name: string; type: string }>
    page: number
    pageSize?: number
    where?: Array<{ column: string; op: '=' | 'LIKE'; value: unknown }>
    sort?: { column: string; order: 'ASC' | 'DESC' } | null
  }): Promise<{ ok: true; rows: Array<Record<string, unknown>>; total: number } | { ok: false; error: string }> =>
    ipcRenderer.invoke('table:queryPage', args),

  /** 插入一行。values 是 { colName: value } */
  insertRow: (args: {
    nodeId: string
    columns: Array<{ name: string; type: string }>
    values: Record<string, unknown>
  }): Promise<{ ok: true; newId: number } | { ok: false; error: string }> =>
    ipcRenderer.invoke('table:insertRow', args),

  /**
   * 把一段 base64 文件数据存进节点目录（平铺）。
   * canvasId 不传时自动取当前窗口绑定的画布。
   */
  saveFile: (args: {
    canvasId?: string
    nodeId: string
    fileName: string
    dataBase64: string
  }): Promise<{ ok: true; relPath: string; size: number; ext: string } | { ok: false; error: string }> =>
    ipcRenderer.invoke('table:saveFile', { ...args, canvasId: fillCanvasId(args.canvasId) }),

  /** 读节点目录下的文件，返回 base64 data URL（<img :src="dataUrl"> 直接能用） */
  readFileAsDataUrl: (args: {
    canvasId?: string
    nodeId: string
    relPath: string
  }): Promise<{ ok: true; dataUrl: string; fileName: string; mime: string; size: number } | { ok: false; error: string }> =>
    ipcRenderer.invoke('table:readFileAsDataUrl', { ...args, canvasId: fillCanvasId(args.canvasId) }),

  /** 删除节点目录下的一个文件（幂等） */
  deleteFile: (args: {
    canvasId?: string
    nodeId: string
    relPath: string
  }): Promise<{ ok: true } | { ok: false; error: string }> =>
    ipcRenderer.invoke('table:deleteFile', { ...args, canvasId: fillCanvasId(args.canvasId) }),

  /** 更新一行。rowId 指定 id */
  updateRow: (args: {
    nodeId: string
    columns: Array<{ name: string; type: string }>
    rowId: number
    values: Record<string, unknown>
  }): Promise<{ ok: true } | { ok: false; error: string }> =>
    ipcRenderer.invoke('table:updateRow', args),

  /** 删除一行 */
  deleteRow: (args: {
    nodeId: string
    rowId: number
  }): Promise<{ ok: true } | { ok: false; error: string }> =>
    ipcRenderer.invoke('table:deleteRow', args),

  /** 给物理表加一列（ALTER TABLE ADD COLUMN） */
  addColumn: (args: {
    nodeId: string
    column: { name: string; type: string }
  }): Promise<{ ok: true } | { ok: false; error: string }> =>
    ipcRenderer.invoke('table:addColumn', args),

  /** 从物理表删一列（ALTER TABLE DROP COLUMN） */
  removeColumn: (args: {
    nodeId: string
    columnName: string
  }): Promise<{ ok: true } | { ok: false; error: string }> =>
    ipcRenderer.invoke('table:removeColumn', args),

  /**
   * 执行原始 SQL 查询（只允许 SELECT），返回 rows 数组。
   * SQL 中可用 `{table}` 占位符引用本节点的物理表名。
   */
  executeRawSql: (args: {
    nodeId: string
    sql: string
  }): Promise<{ ok: true; rows: Array<Record<string, unknown>> } | { ok: false; error: string }> =>
    ipcRenderer.invoke('table:executeRawSql', args)
}

/**
 * 飞书长连接 API：把 start/stop/status 交给主进程（WSClient 是 Node.js SDK，renderer 没有 node:http）。
 * 主进程收到消息后通过 'feishu:message' 事件主动推给 renderer。
 */
const feishuApi = {
  /** 按 botId 从 localStorage 反查飞书应用凭证（与 SettingsDialog 里的全局机器人列表同源） */
  resolveBotCredentials: (botId: string | undefined | null): { appId: string; appSecret: string } | null => {
    if (!botId) return null
    try {
      const raw = localStorage.getItem('canvasdesk.feishu.bots')
      if (!raw) return null
      const list = JSON.parse(raw) as any[]
      const bot = list.find((b) => b && typeof b.id === 'string' && b.id === botId)
      if (!bot) return null
      const appId = typeof bot.appId === 'string' ? bot.appId.trim() : ''
      const appSecret = typeof bot.appSecret === 'string' ? bot.appSecret.trim() : ''
      if (!appId || !appSecret) return null
      return { appId, appSecret }
    } catch {
      return null
    }
  },

  /**
   * 按 personId 从 localStorage 反查飞书联系人（与 SettingsDialog 里的全局飞书联系人列表同源）。
   * 返回完整 person 对象（含 id / name / receiveId / receiveIdType / enabled / createdAt）。
   * 注意：FeishuPerson 不再绑定 botId——botId 由消费方节点自己选（跨应用统一的 ID 无需绑管道）。
   */
  resolvePerson: (personId: string | undefined | null): {
    id: string
    name: string
    receiveId: string
    receiveIdType: 'chat_id' | 'union_id' | 'user_id' | 'email'
    enabled: boolean
    createdAt: number
  } | null => {
    if (!personId) return null
    try {
      const raw = localStorage.getItem('canvasdesk.feishu.persons')
      if (!raw) return null
      const list = JSON.parse(raw) as any[]
      const person = list.find((p) => p && typeof p.id === 'string' && p.id === personId)
      if (!person) return null
      const receiveId = typeof person.receiveId === 'string' ? person.receiveId.trim() : ''
      const receiveIdType = person.receiveIdType
      const VALID_TYPES = ['chat_id', 'union_id', 'user_id', 'email'] as const
      if (!receiveId || !VALID_TYPES.includes(receiveIdType)) return null
      return {
        id: person.id,
        name: typeof person.name === 'string' ? person.name : '',
        receiveId,
        receiveIdType: receiveIdType as typeof VALID_TYPES[number],
        enabled: person.enabled !== false,
        createdAt: typeof person.createdAt === 'number' ? person.createdAt : 0
      }
    } catch {
      return null
    }
  },

  /** 启动 WS 长连接。同一时刻只允许一组 App 凭证在连；换凭证时会先关旧的 */
  start: (args: { appId: string; appSecret: string }): Promise<{ ok: true } | { ok: false; error: string }> =>
    ipcRenderer.invoke('feishu:start', args),

  /** 关闭连接 */
  stop: (): Promise<void> => ipcRenderer.invoke('feishu:stop'),

  /** 查询当前状态：idle / connecting / connected / error */
  getStatus: (): Promise<{ state: 'idle' | 'connecting' | 'connected' | 'error'; error?: string }> =>
    ipcRenderer.invoke('feishu:status'),

  /**
   * 发送飞书消息（REST API，和 WS 长连接独立）。
   * 支持 text 纯文本 / image 图片 / file 文件 / audio 语音 / media 视频 五种消息类型。
   * file/audio/media 类型也可以改用 sendFile 一站式（主进程内部自动 ffmpeg + 上传 + 发送）。
   * 接收方类型：chat_id=群 / open_id=用户 / user_id=员工ID / union_id=union_id / email=邮箱
   */
  send: (args: {
    appId: string
    appSecret: string
    receiveId: string
    receiveIdType: 'chat_id' | 'open_id' | 'user_id' | 'union_id' | 'email'
    msgType: 'text' | 'image' | 'file' | 'audio' | 'media' | 'interactive'
    text?: string
    imageKey?: string
    fileKey?: string
    /** interactive 类型时必填——飞书卡片 JSON 字符串 */
    cardJson?: string
  }): Promise<{ ok: true; messageId?: string } | { ok: false; error: string }> =>
    ipcRenderer.invoke('feishu:send', args),

  /**
   * 发送文件/音频/视频消息的一站式入口。
   * 主进程内部自动处理 ffmpeg 转码（audio→opus, media→mp4）→ 上传 → 发送 → 清理临时文件。
   * 音频/视频如果没有 ffmpeg 会返回明确的安装提示错误。
   */
  sendFile: (args: {
    appId: string
    appSecret: string
    receiveId: string
    receiveIdType: 'chat_id' | 'open_id' | 'user_id' | 'union_id' | 'email'
    kind: 'file' | 'audio' | 'media'
    fileName: string
    buffer: ArrayBuffer
    durationMs?: number
  }): Promise<{ ok: true; messageId?: string } | { ok: false; error: string }> =>
    ipcRenderer.invoke('feishu:sendFile', args),

  /**
   * 发送飞书交互卡片（interactive）。
   * 主进程内部自动 upload 所有图片 part → 拼卡片 JSON → 发送。
   * parts 结构：text part 传 text 字符串，image part 传 fileName + ArrayBuffer。
   */
  sendCard: (args: {
    appId: string
    appSecret: string
    receiveId: string
    receiveIdType: 'chat_id' | 'open_id' | 'user_id' | 'union_id' | 'email'
    parts: Array<
      | { type: 'text'; text: string }
      | { type: 'image'; fileName: string; buffer: ArrayBuffer }
    >
  }): Promise<{ ok: true; messageId?: string } | { ok: false; error: string }> =>
    ipcRenderer.invoke('feishu:sendCard', args),

  /**
   * 上传图片到飞书，返回 image_key。发送图片消息前必须先调这个。
   * buffer 是 renderer 读 DOM File 得到的 ArrayBuffer。
   */
  uploadImage: (args: {
    appId: string
    appSecret: string
    fileName: string
    buffer: ArrayBuffer
  }): Promise<{ ok: true; imageKey: string } | { ok: false; error: string }> =>
    ipcRenderer.invoke('feishu:uploadImage', args),

  /**
   * 查询本机 ffmpeg 编码器可用性（给音频/视频发送前弹窗确认用）。
   * hasAudio = libopus, hasVideo = libx264。
   */
  getFfmpegStatus: (): Promise<{
    hasAny: boolean
    hasAudio: boolean
    hasVideo: boolean
    installHint: string
  }> => ipcRenderer.invoke('feishu:getFfmpegStatus'),

  /**
   * 更新已发送的消息内容（PATCH /im/v1/messages/{message_id}）。
   * 典型用途：卡片按钮点击后，把带按钮的审核卡替换成已处理状态卡。
   */
  update: (args: {
    appId: string
    appSecret: string
    messageId: string
    msgType?: 'text' | 'interactive' | 'image' | 'file' | 'audio' | 'media'
    content: string
  }): Promise<{ ok: true } | { ok: false; error: string }> =>
    ipcRenderer.invoke('feishu:update', args),

  /**
   * 监听飞书新消息（主进程 WS 长连接推过来的）。
   * 返回取消订阅函数。
   */
  onMessage: (
    callback: (payload: {
      messageId: string
      chatId: string
      chatType: 'p2p' | 'group'
      senderId: string
      senderIdType: 'open_id' | 'user_id' | 'union_id' | 'email'
      senderName: string
      text: string
      handledAt: number
      // —— 完整 sender_id 四字段（飞书事件里同时有这四个，供验证码匹配时选跨应用的 union_id ——
      senderOpenId?: string
      senderUnionId?: string
      senderUserId?: string
      senderEmail?: string
    }) => void
  ): (() => void) => {
    const handler = (
      _e: Electron.IpcRendererEvent,
      payload: {
        messageId: string
        chatId: string
        chatType: 'p2p' | 'group'
        senderId: string
        senderIdType: 'open_id' | 'user_id' | 'union_id' | 'email'
        senderName: string
        text: string
        handledAt: number
        senderOpenId?: string
        senderUnionId?: string
        senderUserId?: string
        senderEmail?: string
      }
    ) => callback(payload)
    ipcRenderer.on('feishu:message', handler)
    return () => ipcRenderer.removeListener('feishu:message', handler)
  },

  /**
   * 监听飞书卡片按钮点击事件（主进程 WS 长连接推过来的 card.action.trigger）。
   * 返回取消订阅函数。
   */
  onCardAction: (
    callback: (payload: {
      openMessageId: string
      chatId: string
      value: Record<string, unknown>
      /** 表单容器内用户提交的数据（form submit 按钮点击时才有） */
      formValue?: Record<string, unknown>
      operatorOpenId?: string
      operatorUserId?: string
      operatorUnionId?: string
      operatorEmail?: string
      eventId?: string
      handledAt: number
    }) => void
  ): (() => void) => {
    const handler = (
      _e: Electron.IpcRendererEvent,
      payload: {
        openMessageId: string
        chatId: string
        value: Record<string, unknown>
        formValue?: Record<string, unknown>
        operatorOpenId?: string
        operatorUserId?: string
        operatorUnionId?: string
        operatorEmail?: string
        eventId?: string
        handledAt: number
      }
    ) => callback(payload)
    ipcRenderer.on('feishu:cardAction', handler)
    return () => ipcRenderer.removeListener('feishu:cardAction', handler)
  }
}

/**
 * BrowserNode 视频录制 API：把 webview 的 webContents id 交给主进程。
 * 主进程用 beginFrameSubscription 捕获 GPU 帧，pipe 给 ffmpeg 实时编码成 mp4。
 */
const browserApi = {
  /** 查本机 ffmpeg + libx264 编码器是否就绪 */
  checkFfmpeg: (): Promise<{ available: boolean; hasLibx264: boolean; installHint: string }> =>
    ipcRenderer.invoke('browser:checkFfmpeg'),

  /** 开始录制指定 webview。返回 { ok: true, recordId, audioSourceId } 或 { ok: false, error }。
   *  audioSourceId 存在时 renderer 应该开始 MediaRecorder 抓 webview 音频。 */
  startRecord: (args: { wcId: number; width: number; height: number; fps?: number; includeAudio?: boolean }): Promise<
    { ok: true; recordId: number; audioSourceId?: string }
    | { ok: false; error: string }
  > => ipcRenderer.invoke('browser:startRecord', args),

  /** 停止录制并等 ffmpeg 写完文件。返回输出 mp4 的绝对路径 + 文件大小 + 时长 */
  stopRecord: (wcId: number): Promise<
    { ok: true; outputPath: string; fileSize: number; durationMs: number; base64: string }
    | { ok: false; error: string }
  > => ipcRenderer.invoke('browser:stopRecord', wcId),

  /** renderer MediaRecorder 每产一个 chunk 发给主进程（base64） */
  audioChunk: (wcId: number, base64: string): Promise<void> =>
    ipcRenderer.invoke('browser:audioChunk', wcId, base64),

  /** renderer MediaRecorder 停止后通知主进程 close webm fd */
  markAudioDone: (wcId: number): Promise<void> =>
    ipcRenderer.invoke('browser:markAudioDone', wcId),

  /** 查指定 webview 是否在录制中 */
  isRecording: (wcId: number): Promise<boolean> =>
    ipcRenderer.invoke('browser:isRecording', wcId)
}

/** 画布管理 API：画布列表 / 新建 / 重命名 / 删除 / 开新窗口。
 * 每窗口绑定一个 canvasId（通过 URL query 传入），多画布通过多窗口并行。
 */
const canvasApi = {
  /** 列出所有画布（保证 default 一定存在） */
  list: (): Promise<Array<{ id: string; name: string; updatedAt: number }>> =>
    ipcRenderer.invoke('canvas:list'),

  /** 新建画布，返回 { id, name } */
  create: (name?: string): Promise<{ id: string; name: string }> =>
    ipcRenderer.invoke('canvas:create', { name }),

  /** 重命名画布 */
  rename: (id: string, name: string): Promise<{ ok: true } | { ok: false; error: string }> =>
    ipcRenderer.invoke('canvas:rename', { id, name }),

  /** 删除画布（不能删 default） */
  delete: (id: string): Promise<{ ok: true } | { ok: false; error: string }> =>
    ipcRenderer.invoke('canvas:delete', { id }),

  /** 把指定画布开到新窗口 */
  openNewWindow: (id: string): Promise<{ ok: true } | { ok: false; error: string }> =>
    ipcRenderer.invoke('canvas:openNewWindow', { id }),

  /** 在 Finder/Explorer 里打开指定画布的文件目录 */
  openFolder: (id: string): Promise<{ ok: true } | { ok: false; error: string }> =>
    ipcRenderer.invoke('canvas:openFolder', { id }),

  /** 批量查画布详情（节点数、边数、文件数）。ids 为空数组时返回空对象 */
  details: (ids: string[]): Promise<Record<string, { nodeCount: number; edgeCount: number; fileCount: number }>> =>
    ipcRenderer.invoke('canvas:details', { ids }),

  /**
   * 订阅画布列表变更。
   * 主进程在 create / rename / delete 成功后 broadcast 到所有窗口。
   * 渲染进程收到后重新调 canvasApi.list() 刷新本地状态。
   * 返回取消订阅函数。
   */
  onChanged: (callback: () => void): (() => void) => {
    const handler = (): void => callback()
    ipcRenderer.on('canvas:changed', handler)
    return () => ipcRenderer.removeListener('canvas:changed', handler)
  }
}

/**
 * 画布 ID getter：从 URL query 里取 canvasId。
 * 主进程 createWindow 时通过 loadFile({ query }) 或 URL searchParams 设置。
 * 渲染进程每窗口绑定一个 canvasId，所有 DB / 文件操作都带上它。
 */
const getCurrentCanvasId = (): string => {
  const params = new URLSearchParams(window.location.search)
  return params.get('canvasId') || 'default'
}

/**
 * 启动模式：从 URL query 里取 mode。
 * - 'picker'  → 画布选择器窗口（多个画布时弹欢迎窗口）
 * - undefined → 正常画布窗口
 */
const getStartupMode = (): string | null => {
  const params = new URLSearchParams(window.location.search)
  return params.get('mode')
}

export type GetStartupMode = typeof getStartupMode

if (process.contextIsolated) {
  try {
    // 主进程推送的日志 → 转发到渲染进程 Console
    // 这样 Chrome DevTools Console 和终端两边都能看到 HTTP 请求的 debug 日志
    ipcRenderer.on('main:log', (_e: Electron.IpcRendererEvent, text: string) => {
      // 用 console.info 打，避免被 Chrome Console 的 warning/error 过滤掉
      // 加一个前缀方便区分哪些是主进程推来的
      // eslint-disable-next-line no-console
      console.info(text)
    })

    contextBridge.exposeInMainWorld('electron', electronAPI)
    contextBridge.exposeInMainWorld('api', api)
    contextBridge.exposeInMainWorld('canvasDeskDb', canvasDeskDb)
    contextBridge.exposeInMainWorld('fileApi', fileApi)
    contextBridge.exposeInMainWorld('commandApi', commandApi)
    contextBridge.exposeInMainWorld('codeApi', codeApi)
    contextBridge.exposeInMainWorld('httpApi', httpApi)
    contextBridge.exposeInMainWorld('crawlerApi', crawlerApi)
    contextBridge.exposeInMainWorld('ossApi', ossApi)
    contextBridge.exposeInMainWorld('wasmApi', wasmApi)
    contextBridge.exposeInMainWorld('systemApi', systemApi)
    contextBridge.exposeInMainWorld('appMenuApi', appMenuApi)
    contextBridge.exposeInMainWorld('dialogApi', dialogApi)
    contextBridge.exposeInMainWorld('transferApi', transferApi)
    contextBridge.exposeInMainWorld('notificationApi', notificationApi)
    contextBridge.exposeInMainWorld('feishuApi', feishuApi)
    contextBridge.exposeInMainWorld('tableApi', tableApi)
    contextBridge.exposeInMainWorld('browserApi', browserApi)
    contextBridge.exposeInMainWorld('canvasApi', canvasApi)
    contextBridge.exposeInMainWorld('localLlmApi', localLlmApi)
    contextBridge.exposeInMainWorld('localImageApi', localImageApi)
    contextBridge.exposeInMainWorld('getCurrentCanvasId', getCurrentCanvasId)
    contextBridge.exposeInMainWorld('getStartupMode', getStartupMode)
  } catch (error) {
    console.error(error)
  }
} else {
  window.electron = electronAPI
  window.api = api
  window.canvasDeskDb = canvasDeskDb
  window.fileApi = fileApi
  window.commandApi = commandApi
  window.codeApi = codeApi
  window.httpApi = httpApi
  window.crawlerApi = crawlerApi
  window.ossApi = ossApi
  window.wasmApi = wasmApi
  window.systemApi = systemApi
  window.appMenuApi = appMenuApi
  window.dialogApi = dialogApi
  window.transferApi = transferApi
  window.notificationApi = notificationApi
  window.feishuApi = feishuApi
  window.tableApi = tableApi
  window.browserApi = browserApi
  window.canvasApi = canvasApi
  window.localLlmApi = localLlmApi
  window.localImageApi = localImageApi
  window.getCurrentCanvasId = getCurrentCanvasId
  window.getStartupMode = getStartupMode
}

export type ExposedApi = typeof api
export type CanvasDeskDbApi = typeof canvasDeskDb
export type FileApi = typeof fileApi
export type CommandApi = typeof commandApi
export type CodeApi = typeof codeApi
export type HttpApi = typeof httpApi
export type CrawlerApi = typeof crawlerApi
export type OssApi = typeof ossApi
export type WasmApi = typeof wasmApi
export type SystemApi = typeof systemApi
export type AppMenuApi = typeof appMenuApi
export type DialogApi = typeof dialogApi
export type TransferApi = typeof transferApi
export type NotificationApi = typeof notificationApi
export type FeishuApi = typeof feishuApi
export type TableApi = typeof tableApi
export type BrowserApi = typeof browserApi
export type CanvasApi = typeof canvasApi
export type LocalLlmApi = typeof localLlmApi
export type LocalImageApi = typeof localImageApi
export type GetCurrentCanvasId = typeof getCurrentCanvasId
