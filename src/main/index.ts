import { app, shell, BrowserWindow, ipcMain, Menu, dialog, Notification } from 'electron'
import { join, basename, extname, parse } from 'node:path'
import { copyFileSync, existsSync, readFileSync, readdirSync, rmSync, mkdirSync, statSync, unlinkSync, watch, writeFileSync } from 'node:fs'
import { exec, execSync, spawn } from 'node:child_process'
import os from 'node:os'
import crypto from 'node:crypto'
import http from 'node:http'
import https from 'node:https'
import { URL } from 'node:url'
import AdmZip from 'adm-zip'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import * as cheerio from 'cheerio'
import * as iconv from 'iconv-lite'
import OSS from 'ali-oss'
import { startFeishu, stopFeishu, getFeishuStatus, disposeFeishu, sendFeishuMessage, uploadFeishuImage, sendFeishuFilePipeline, getFfmpegStatus, sendFeishuCardPipeline, updateFeishuMessagePipeline } from './feishu/FeishuManager'
import { startRecord as startBrowserRecord, stopRecord as stopBrowserRecord, isRecording as isBrowserRecording, checkFfmpeg as checkBrowserFfmpeg, appendAudioChunk as appendBrowserAudioChunk, markAudioDone as markBrowserAudioDone } from './BrowserRecorder'
import { openDatabase, closeDatabase, getDatabase, persist } from './db/database'
import { SqliteStorage } from './db/SqliteStorage'
import { ensureCanvasDir, getCanvasDir, getCanvasRootDir, migrateLegacyRootFiles, ensureNodeDir, removeNodeDir, saveFileToNodeDir, readFileFromNodeDir, deleteFileFromNodeDir } from './paths'
import type { MenuLabels } from '../preload'
import { registerLocalModelIpcHandlers, cleanupLocalModels } from './localModels/ipcHandlers'

/** canvasId 安全校验：只允许字母数字下划线、中划线、中文，防路径穿越和 SQL 注入 */
const SAFE_CANVAS_ID = /^[a-zA-Z0-9_\-\u4e00-\u9fa5]+$/

const NOW = () => Date.now()

/**
 * 应用显示名固定为产品名 Finder+。
 *
 * macOS 菜单里 role 类菜单项（About / Hide / Quit）的文案由 Electron 用 app.name
 * 拼出来，而 app.name 默认取 package.json 的 name（canvas-desk），所以不处理就会
 * 显示成「About canvas-desk」——顶部菜单标题是 bundle 名（由 patch-electron-app
 * 脚本改过），两处来源不同，才会出现标题是 Finder+、菜单项是 canvas-desk 的割裂。
 *
 * 注意：userData 目录默认跟着 app.name 走，直接改名会把数据库目录一起挪到
 * ~/Library/Application Support/Finder+，已有画布数据就读不到了；这里先把默认
 * 目录记下来再钉回去，做到显示名变了、数据位置不变。
 */
const userDataDir = app.getPath('userData')
app.setName('Finder+')
app.setPath('userData', userDataDir)

// 开启后渲染进程 performance.memory 会返回真实的 usedJSHeapSize / totalJSHeapSize
// 否则该接口所有字段都返回 0（Chrome 出于隐私默认禁用）
app.commandLine.appendSwitch('enable-precise-memory-info')

// —— Code 节点依赖目录（所有 CodeNode 共享） ——

/** Code 节点用户安装的 npm 包所在目录 */
const CODE_MODULES_DIR = join(userDataDir, 'code_modules')
/** 包名合法正则：@scope/name 或 name，name 部分允许字母数字下划线中划线 */
const PKG_NAME_RE = /^(?:@[a-zA-Z0-9_-]+\/)?[a-zA-Z0-9_-]+$/

/** 确保 code_modules 目录存在、且里面有个最小 package.json（npm init -y 的等价物） */
function ensureCodeModulesDir(): void {
  if (!existsSync(CODE_MODULES_DIR)) {
    mkdirSync(CODE_MODULES_DIR, { recursive: true })
  }
  const pkgJson = join(CODE_MODULES_DIR, 'package.json')
  if (!existsSync(pkgJson)) {
    writeFileSync(pkgJson, JSON.stringify({
      name: 'canvasdesk-code-modules',
      version: '1.0.0',
      description: 'User-installed npm packages for CanvasDesk Code nodes',
      private: true,
      dependencies: {}
    }, null, 2), 'utf-8')
  }
}

/** 跨平台找 npm 可执行文件 */
function resolveNpmBin(): string {
  return process.platform === 'win32' ? 'npm.cmd' : 'npm'
}

/** 读某个 node_modules/<pkg>/package.json 的 version 字段 */
function readPkgVersion(dir: string): string {
  try {
    const pkgPath = join(dir, 'package.json')
    const json = JSON.parse(readFileSync(pkgPath, 'utf-8'))
    return typeof json.version === 'string' ? json.version : 'unknown'
  } catch {
    return 'unknown'
  }
}

// —— IPC：Code 节点依赖管理 ——

ipcMain.handle('code:installPackage', async (_e, pkgName: string): Promise<
  { ok: true; stdout: string }
  | { ok: false; error: string; stderr?: string }
> => {
  const trimmed = pkgName.trim()
  if (!trimmed) return { ok: false, error: '包名不能为空' }
  if (!PKG_NAME_RE.test(trimmed)) return { ok: false, error: `包名格式不合法：${trimmed}` }

  ensureCodeModulesDir()

  return await new Promise((resolve) => {
    const child = spawn(resolveNpmBin(), ['install', trimmed, '--no-save', '--prefer-offline'], {
      cwd: CODE_MODULES_DIR,
      windowsHide: true,
      env: { ...process.env }
    })

    let stdout = ''
    let stderr = ''
    child.stdout?.on('data', (d: Buffer) => { stdout += d.toString() })
    child.stderr?.on('data', (d: Buffer) => { stderr += d.toString() })
    child.on('error', (err) => {
      resolve({ ok: false, error: `npm 启动失败：${err.message}` })
    })
    child.on('close', (code) => {
      if (code === 0) {
        resolve({ ok: true, stdout })
      } else {
        resolve({ ok: false, error: `npm install 退出码 ${code}`, stderr })
      }
    })
  })
})

ipcMain.handle('code:uninstallPackage', async (_e, pkgName: string): Promise<
  { ok: true; stdout: string }
  | { ok: false; error: string; stderr?: string }
> => {
  const trimmed = pkgName.trim()
  if (!trimmed) return { ok: false, error: '包名不能为空' }
  if (!PKG_NAME_RE.test(trimmed)) return { ok: false, error: `包名格式不合法：${trimmed}` }

  if (!existsSync(CODE_MODULES_DIR)) return { ok: true, stdout: '' }

  return await new Promise((resolve) => {
    const child = spawn(resolveNpmBin(), ['uninstall', trimmed, '--no-save'], {
      cwd: CODE_MODULES_DIR,
      windowsHide: true,
      env: { ...process.env }
    })

    let stdout = ''
    let stderr = ''
    child.stdout?.on('data', (d: Buffer) => { stdout += d.toString() })
    child.stderr?.on('data', (d: Buffer) => { stderr += d.toString() })
    child.on('error', (err) => {
      resolve({ ok: false, error: `npm 启动失败：${err.message}` })
    })
    child.on('close', (code) => {
      if (code === 0) {
        resolve({ ok: true, stdout })
      } else {
        resolve({ ok: false, error: `npm uninstall 退出码 ${code}`, stderr })
      }
    })
  })
})

ipcMain.handle('code:listPackages', (): Array<{ name: string; version: string }> => {
  const nodeModules = join(CODE_MODULES_DIR, 'node_modules')
  if (!existsSync(nodeModules)) return []

  const result: Array<{ name: string; version: string }> = []
  try {
    const entries = readdirSync(nodeModules)
    for (const entry of entries) {
      const full = join(nodeModules, entry)
      const stat = statSync(full)
      if (!stat.isDirectory()) continue

      if (entry.startsWith('@')) {
        const subEntries = readdirSync(full)
        for (const sub of subEntries) {
          const subFull = join(full, sub)
          if (statSync(subFull).isDirectory()) {
            result.push({ name: `${entry}/${sub}`, version: readPkgVersion(subFull) })
          }
        }
      } else {
        result.push({ name: entry, version: readPkgVersion(full) })
      }
    }
  } catch { /* 目录不存在或读不到 → 返回空 */ }

  return result.sort((a, b) => a.name.localeCompare(b.name))
})

ipcMain.handle('code:getModulesDir', (): string => CODE_MODULES_DIR)

// —— 硬件指纹（启动时一次性算好，跨进程生命周期不变）——

/**
 * 基于 CPU 型号 + 总内存 + 主板 UUID 拼出原始串，再 SHA-256 摘要。
 * macOS 下用 ioreg 取 IOPlatformUUID；其他平台 boardSerial 为空串，退化为 CPU + 内存 两因子指纹。
 * 所有字段都取自系统只读信息源，不含可配置项或用户输入，跨重启稳定。
 */
function getHardwareId(): string {
  let boardSerial = ''
  try {
    if (process.platform === 'darwin') {
      boardSerial = execSync(
        "ioreg -rd1 -c IOPlatformExpertDevice | awk -F'\"' '/IOPlatformUUID/{print $4}'",
        { stdio: ['ignore', 'pipe', 'ignore'] }
      ).toString().trim()
    }
  } catch { /* ioreg 失败就跳过 boardSerial，不阻断启动 */ }
  const raw = [
    os.cpus()[0]?.model ?? '',
    os.totalmem(),
    boardSerial
  ].join('|')
  return crypto.createHash('sha256').update(raw).digest('hex')
}

/** 模块级缓存：启动时只算一次，后续所有 IPC 直接返回 */
const HARDWARE_ID = getHardwareId()

// —— 人类可读设备名（启动时一次性拼好，给服务器展示用）——

/**
 * 跨平台取"电脑型号"字符串。
 * - macOS: 优先 system_profiler 拿友好名（如 "MacBook Pro (14-inch, 2023)"），
 *         退化为 IOPlatformProductIdentifier（如 "MacBookPro14,1"）
 * - Windows: PowerShell Get-CimInstance 拿 Manufacturer + Model
 * - Linux: 读 /sys/class/dmi/id/product_name + sys_vendor，或 os.type() 兜底
 */
function getMachineLabel(): string {
  const pl = process.platform
  if (pl === 'darwin') {
    // system_profiler 虽然慢（首次 ~300ms），但机器启动时一次可接受
    try {
      const out = execSync(
        'system_profiler SPHardwareDataType | awk -F": " \'/Model Name/{print $2; exit}\'',
        { stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000 }
      ).toString().trim()
      if (out) return out
    } catch { /* 超时或命令失败 → 继续退化 */ }
    // 退化：ioreg 拿 ProductIdentifier（如 MacBookPro14,1）
    try {
      const out = execSync(
        "ioreg -rd1 -c IOPlatformExpertDevice | awk -F'\"' '/IOPlatformProductIdentifier/{print $4}'",
        { stdio: ['ignore', 'pipe', 'ignore'] }
      ).toString().trim()
      if (out) return out
    } catch { /* 忽略 */ }
    return 'Apple'
  }
  if (pl === 'win32') {
    try {
      const out = execSync(
        "powershell -NoProfile -Command \"(Get-CimInstance Win32_ComputerSystem | Select-Object -First 1 Manufacturer,Model) | Format-List\"",
        { stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000, encoding: 'utf-8' }
      ).toString().trim()
      const mfr = (out.match(/Manufacturer\s*:\s*(.+)/i)?.[1] ?? '').trim()
      const model = (out.match(/Model\s*:\s*(.+)/i)?.[1] ?? '').trim()
      if (mfr && model) return `${mfr} ${model}`
      if (model) return model
    } catch { /* 忽略 */ }
    return os.hostname()
  }
  // Linux 及其他：读 sysfs DMI 或直接 hostname
  try {
    const vendor = readFileSync('/sys/class/dmi/id/sys_vendor', 'utf-8').trim()
    const prod = readFileSync('/sys/class/dmi/id/product_name', 'utf-8').trim()
    if (vendor && prod) return `${vendor} ${prod}`
    if (prod) return prod
  } catch { /* sysfs 不可读（容器等场景）→ 忽略 */ }
  return os.hostname()
}

/**
 * 人类可读设备名：机器型号 · OS 名 + 版本 · CPU 型号。
 * 例: "MacBook Pro (14-inch, 2023) · macOS 14.3.1 · Apple M3 Max"
 *      "LENOVO ThinkPad X1 Carbon · Windows 11 Pro · Intel Core i7-1260P"
 *
 * 纯展示用途，不做哈希/比对，字段缺失时优雅降级不会报错。
 */
function getDeviceName(): string {
  const machine = getMachineLabel()
  // OS 名 + 版本：macOS 用 sw_vers（拿 "macOS" + 版本），其他用 os.type() + os.release()
  let osLabel = ''
  if (process.platform === 'darwin') {
    try {
      const name = execSync('sw_vers -productName', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
      const ver = execSync('sw_vers -productVersion', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
      osLabel = [name, ver].filter(Boolean).join(' ')
    } catch {
      osLabel = `${os.type()} ${os.release()}`
    }
  } else if (process.platform === 'win32') {
    try {
      const out = execSync(
        "powershell -NoProfile -Command \"(Get-CimInstance Win32_OperatingSystem | Select-Object -First 1 Caption,Version) | Format-List\"",
        { stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000, encoding: 'utf-8' }
      ).toString().trim()
      const caption = (out.match(/Caption\s*:\s*(.+)/i)?.[1] ?? '').trim()
      if (caption) osLabel = caption
    } catch { /* 忽略 */ }
    if (!osLabel) osLabel = `Windows ${os.release()}`
  } else {
    osLabel = `${os.type()} ${os.release()}`
  }
  const cpu = os.cpus()[0]?.model ?? ''
  return [machine, osLabel, cpu].filter(Boolean).join(' · ')
}

/** 模块级缓存：启动时只算一次，后续所有 IPC 直接返回 */
const DEVICE_NAME = getDeviceName()

let storage: SqliteStorage | null = null
let canvasWatcher: ReturnType<typeof watch> | null = null

/** 导入进行中时置 true，阻止渲染进程的自动保存 IPC 写入已关闭的 DB */
let importInProgress = false

/** 从用户输入生成合法 canvasId：小写 + 连字符，长度限制 */
function slugify(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9\-]/g, '')
    .replace(/-+/g, '-')
    .slice(0, 64) || `canvas-${Date.now()}`
}

// canvasId → BrowserWindow 映射，保证同一画布只开一个窗口
const canvasWindows = new Map<string, BrowserWindow>()

/** 通知点击防重入锁：macOS 上多个 Notification 实例可能同时响应一次用户点击 */
let notificationClickInFlight = false

function createWindow(canvasId: string = 'default'): BrowserWindow {
  // 已开就 focus + show，不再新建
  const existing = canvasWindows.get(canvasId)
  if (existing && !existing.isDestroyed()) {
    if (existing.isMinimized()) existing.restore()
    existing.focus()
    existing.show()
    return existing
  }

  const mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 940,
    minHeight: 600,
    show: false,
    autoHideMenuBar: true,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    backgroundColor: '#f5f6f8',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      webviewTag: true,
      /** Electron renderer 是桌面 app，不是浏览器标签页——关掉 webSecurity 才能让
       *  token-plan.cn-beijing.maas.aliyuncs.com 等不支持 CORS 的提供商端点正常 fetch */
      webSecurity: false
    }
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow.show()
  })

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // 加载时把 canvasId 拼进 URL query。reload 不丢、dev/prod 都兼容
  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    const url = new URL(process.env['ELECTRON_RENDERER_URL'])
    url.searchParams.set('canvasId', canvasId)
    mainWindow.loadURL(url.toString())
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'), {
      query: { canvasId }
    })
  }

  // 注册到映射表，关闭时自动清理
  canvasWindows.set(canvasId, mainWindow)
  mainWindow.on('closed', () => {
    if (canvasWindows.get(canvasId) === mainWindow) canvasWindows.delete(canvasId)
  })

  return mainWindow
}

/** 查 canvases 表行数。主进程启动时用，决定是直接开窗还是弹选择器 */
function getCanvasCount(): number {
  const db = getDatabase()
  const rows = db.exec('SELECT COUNT(*) FROM canvases')
  return rows.length ? Number(rows[0].values[0][0]) : 0
}

/** 创建画布选择器窗口（小尺寸、居中），通过 URL query 传 mode=picker 让 renderer 进入选择模式 */
function createPickerWindow(): BrowserWindow {
  const picker = new BrowserWindow({
    width: 480,
    height: 440,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    show: false,
    autoHideMenuBar: true,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    backgroundColor: '#f5f6f8',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      webviewTag: true,
      webSecurity: false
    }
  })

  picker.center()

  picker.on('ready-to-show', () => {
    picker.show()
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    const url = new URL(process.env['ELECTRON_RENDERER_URL'])
    url.searchParams.set('mode', 'picker')
    picker.loadURL(url.toString())
  } else {
    picker.loadFile(join(__dirname, '../renderer/index.html'), {
      query: { mode: 'picker' }
    })
  }

  return picker
}

/** 根据画布数量决定是直接打开还是弹选择器 */
function createAppropriateWindow(): void {
  const count = getCanvasCount()
  if (count <= 1) {
    createWindow()
  } else {
    createPickerWindow()
  }
}

/**
 * 启动画布目录文件监听。
 * 监听整个画布根目录（文稿/CanvasDesk/我的画布）及所有子目录（每个画布一个子目录），
 * 任何文件变化（修改/新增/删除）都会 debounce 300ms 后通过
 * webContents.send('file:changed', { canvasId, fileName }) 推送给 renderer。
 *
 * fs.watch 在不同平台有差异：
 * - macOS 默认只给 change 事件（目录级），文件名要从 filename 参数拿
 * - recursive: true 在 macOS 上需要 Node 14+
 * - 某些编辑器原子保存（写临时文件 + rename）会连续触发多次，debounce 搞定
 *
 * watch 回调拿到的 fileName 是相对根目录的路径（如 'default/a.txt'、'my-flow/b.txt'），
 * debouncePushChange 会拆成 canvasId + fileName 再推送。
 */
function startCanvasWatcher(): void {
  if (canvasWatcher) return
  const root = getCanvasRootDir()
  canvasWatcher = watch(root, { encoding: 'utf-8', recursive: true }, (_event, relPath) => {
    if (!relPath) return
    // 子目录里的临时文件（.swp、~开头等）跳过，不推给 renderer
    const { base } = parse(relPath)
    if (base.startsWith('.') || base.startsWith('~') || base.endsWith('.swp') || base.endsWith('.tmp')) return
    debouncePushChange(relPath)
  })
  console.log('[main] 画布目录文件监听已启动：', root)
}

/** 防止短时间内对同一个文件重复推送（编辑器保存连发事件） */
const pendingPushes = new Map<string, NodeJS.Timeout>()
function debouncePushChange(relPath: string): void {
  const existing = pendingPushes.get(relPath)
  if (existing) clearTimeout(existing)
  const timer = setTimeout(() => {
    pendingPushes.delete(relPath)
    // 拆分相对路径：第一段是 canvasId，后面的是实际文件名
    //  'default/a.txt'  → { canvasId: 'default', fileName: 'a.txt' }
    //  'my-flow/sub/b.txt' → { canvasId: 'my-flow', fileName: 'sub/b.txt' }
    const parts = relPath.split('/')
    const canvasId = parts[0]
    const fileName = parts.slice(1).join('/')
    // 推送给所有窗口（目前只有一个，但多窗口扩展时自然生效）
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send('file:changed', { canvasId, fileName })
    }
  }, 300)
  pendingPushes.set(relPath, timer)
}

function stopCanvasWatcher(): void {
  if (canvasWatcher) {
    canvasWatcher.close()
    canvasWatcher = null
    pendingPushes.forEach(t => clearTimeout(t))
    pendingPushes.clear()
    console.log('[main] 画布目录文件监听已停止')
  }
}

/**
 * 通知渲染进程打开全局设置弹窗。
 * 菜单点击发生在主进程，真正的弹窗由渲染进程的 useGlobalSettings（单例）控制，
 * 所以这里只负责 send 一个事件，渲染进程的 SettingsDialog 监听后打开。
 */
function openSettings(): void {
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
  win?.webContents.send('app-menu:open-settings')
}

/**
 * 强制打开**主画布渲染进程**的 DevTools。
 *
 * 为什么不用 role: 'toggleDevTools'：
 *   Electron 的 role 走 focusedWebContents.toggleDevTools()，
 *   当 <webview> 浏览器组件处于焦点或刚被点击过，DevTools 会被路由到 webview 上，
 *   用户想开画布 DevTools 反而被浏览器组件抢走。
 *   这里显式指定 BrowserWindow 的 webContents，保证永远是画布。
 */
function openMainDevTools(): void {
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
  win?.webContents.toggleDevTools()
}

/**
 * 打开指定浏览器节点的 DevTools。
 * 主进程拿不到渲染进程里 <webview> 的 webContents，
 * 所以通过 IPC 把 nodeId 推回渲染进程，让 BrowserNode 自己调 webview.openDevTools()。
 */
function openBrowserDevTools(nodeId: string): void {
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
  win?.webContents.send('app-menu:open-browser-devtools', nodeId)
}

/** 主进程缓存的浏览器节点列表（来自渲染进程推送，用于动态生成 DevTools 子菜单） */
let browserNodeList: Array<{ id: string; label: string }> = []

/**
 * 应用菜单里需要跟随界面语言的文案。
 *
 * 默认给英文兜底（渲染进程还没推过来、或者推送失败时用），渲染进程就绪后会把
 * 当前语言的版本通过 'app-menu:set-labels' 推过来并触发菜单重建。
 * 之所以不在主进程直接读词条：语言存在渲染进程的 localStorage 里，主进程拿不到。
 */
let menuLabels: MenuLabels = {
  settings: 'Settings',
  file: 'File',
  view: 'View',
  viewReload: 'Reload Canvas',
  viewToggleDevTools: 'Toggle Developer Tools'
}

/**
 * 构建系统应用菜单。
 *
 * macOS 的菜单栏固定显示在屏幕顶部（autoHideMenuBar 对它无效），
 * 这里把标准的 app 菜单补全，并在其中加入「设置」入口（快捷键 Cmd+,，macOS 惯例），
 * 点击后通过 openSettings() 打开和顶部工具栏按钮同一个弹窗。
 * 其他平台沿用标准菜单结构，同样带「设置」项。
 *
 * 注意：role 类菜单项（about / quit / editMenu / windowMenu…）的文案由系统按 OS 语言
 * 自动本地化，这里只负责自定义 label 的翻译。
 */
function buildApplicationMenu(): void {
  const isMac = process.platform === 'darwin'

  const settingsItem: Electron.MenuItemConstructorOptions = {
    // 尾部的「…」是 macOS 菜单惯例：表示点击后会先弹对话框，而不是立刻执行完
    label: `${menuLabels.settings}…`,
    accelerator: 'CmdOrCtrl+,',
    click: openSettings
  }

  /**
   * View 菜单：手写替换 role: 'viewMenu'。
   * - 把 Reload / Force Reload 换成「刷新画布」——前者是 webContents.reload()，
   *   会连带刷新所有 <webview> 浏览器组件，对用户反而是副作用；
   * - Zoom In/Out/Reset 删掉——画布缩放是自定义 viewport scale，不是 web zoom；
   * - 全屏归 Window 菜单管（macOS windowMenu 默认就有 Zoom/Full Screen），
   *   这里不再重复，避免一份操作出现在两个子菜单里；
   * - 开发者工具做成子菜单（仅开发环境）：「画布」强制指向主 webContents，
   *   再动态列出当前画布上所有 BrowserNode，点击对应节点打开它的 webview DevTools。
   */
  const devtoolsSubmenu: Electron.MenuItemConstructorOptions[] = [
    {
      // 画布 DevTools：强制指定 mainWindow.webContents，不被 webview 抢走
      label: 'Canvas / Main',
      click: openMainDevTools
    },
    ...(browserNodeList.length
      ? [{ type: 'separator' as const }, ...browserNodeList.map((n) => ({
        label: `🌐 ${n.label}`,
        click: () => openBrowserDevTools(n.id)
      }))]
      : [])
  ]

  const viewSubmenu: Electron.MenuItemConstructorOptions[] = [
    {
      label: menuLabels.viewReload,
      accelerator: 'CmdOrCtrl+R',
      click: () => {
        const w = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
        w?.webContents.reload()
      }
    },
    ...(is.dev
      ? [
        { type: 'separator' as const },
        { label: menuLabels.viewToggleDevTools, submenu: devtoolsSubmenu }
      ]
      : [])
  ]

  const template: Electron.MenuItemConstructorOptions[] = isMac
    ? [
      {
        label: app.name,
        submenu: [
          { role: 'about' },
          { type: 'separator' },
          settingsItem,
          { type: 'separator' },
          { role: 'services' },
          { type: 'separator' },
          { role: 'hide' },
          { role: 'hideOthers' },
          { role: 'unhide' },
          { type: 'separator' },
          { role: 'quit' }
        ]
      },
      { role: 'editMenu' },
      { label: menuLabels.view, submenu: viewSubmenu },
      { role: 'windowMenu' }
    ]
    : [
      {
        label: menuLabels.file,
        submenu: [settingsItem, { type: 'separator' }, { role: 'quit' }]
      },
      { role: 'editMenu' },
      { label: menuLabels.view, submenu: viewSubmenu },
      { role: 'windowMenu' }
    ]

  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function registerIpcHandlers(): void {
  // —— 系统信息：硬件指纹 + 人类可读设备名（启动时已预计算，直接返回缓存值）——
  ipcMain.handle('system:getHardwareId', (): string => HARDWARE_ID)
  ipcMain.handle('system:getDeviceName', (): string => DEVICE_NAME)

  // 渲染进程推来当前语言的菜单文案 → 重建应用菜单
  ipcMain.on('app-menu:set-labels', (_e, labels: MenuLabels) => {
    menuLabels = labels
    buildApplicationMenu()
  })

  /**
   * 渲染进程推来当前画布上所有 BrowserNode 的列表（id + label），
   * 用于在 View → 开发者工具子菜单里动态生成每台浏览器的 DevTools 入口。
   * 每次 Scene 结构变化（节点增删）都会推一次，主进程收到后重建菜单。
   */
  ipcMain.on(
    'app-menu:update-browser-list',
    (_e, list: Array<{ id: string; label: string }>) => {
      browserNodeList = Array.isArray(list) ? list : []
      buildApplicationMenu()
    }
  )

  // —— 画布管理 IPC：CRUD + 开新窗口 ——

  /** 画布 CRUD 成功后广播事件，通知所有窗口刷新 canvasList */
  function broadcastCanvasChanged(): void {
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send('canvas:changed')
    }
  }

  /** 列出所有画布：从 canvases 表读，按 updated_at 倒序。
   *  保证 default 一定存在（用户可能清空过 canvases 表但数据还在） */
  ipcMain.handle('canvas:list', () => {
    const db = getDatabase()
    // 保证 default 行存在——首次启动或用户误删时兜底
    db.run(
      `INSERT OR IGNORE INTO canvases (id, name, viewport_x, viewport_y, viewport_scale, updated_at)
       VALUES ('default', '默认画布', 0, 0, 1, ?)`,
      [NOW()]
    )
    persist()
    const rows = db.exec('SELECT id, name, updated_at FROM canvases ORDER BY updated_at DESC')
    const result = (!rows.length) ? [] : rows[0].values.map((row) => ({
      id: String(row[0]),
      name: String(row[1]),
      updatedAt: Number(row[2])
    }))
    return result
  })

  /**
   * 新建画布：INSERT canvases 表 + mkdir 子目录。
   * 返回 { id, name }。name 冲突时自动加后缀。
   */
  ipcMain.handle('canvas:create', (_e, args: { name?: string }): { id: string; name: string } => {
    const db = getDatabase()
    const rawName = args.name?.trim() || '未命名'
    let name = rawName
    let id = slugify(rawName)

    // canvasId 冲突处理：加 -2, -3 后缀
    let counter = 2
    while (db.exec('SELECT 1 FROM canvases WHERE id = ?', [id]).length > 0) {
      id = `${slugify(rawName)}-${counter}`
      name = `${rawName} (${counter})`
      counter++
    }

    if (!SAFE_CANVAS_ID.test(id)) {
      throw new Error(`画布名称不合法：${rawName}`)
    }

    const now = NOW()
    db.run(
      `INSERT INTO canvases (id, name, viewport_x, viewport_y, viewport_scale, updated_at)
       VALUES (?, ?, 0, 0, 1, ?)`,
      [id, name, now]
    )
    ensureCanvasDir(id)
    persist()
    broadcastCanvasChanged()
    return { id, name }
  })

  /** 重命名画布 */
  ipcMain.handle('canvas:rename', (_e, args: { id: string; name: string }): { ok: true } | { ok: false; error: string } => {
    if (!SAFE_CANVAS_ID.test(args.id)) return { ok: false, error: '画布 ID 不合法' }
    const db = getDatabase()
    db.run('UPDATE canvases SET name = ?, updated_at = ? WHERE id = ?', [args.name, NOW(), args.id])
    persist()
    broadcastCanvasChanged()
    return { ok: true }
  })

  /**
   * 删除画布：删 nodes + edges（ON DELETE CASCADE）+ canvases 行 + 子目录文件。
   * 不能删 'default'——至少保留一张画布。
   */
  ipcMain.handle('canvas:delete', (_e, args: { id: string }): { ok: true } | { ok: false; error: string } => {
    if (args.id === 'default') return { ok: false, error: '默认画布不能删除' }
    if (!SAFE_CANVAS_ID.test(args.id)) return { ok: false, error: '画布 ID 不合法' }
    const db = getDatabase()
    db.run('DELETE FROM canvases WHERE id = ?', [args.id])
    persist()
    // 删子目录文件
    try {
      const dir = getCanvasDir(args.id)
      if (existsSync(dir)) rmSync(dir, { recursive: true, force: true })
    } catch (err) {
      console.warn('[canvas:delete] 删除文件目录失败：', args.id, err)
    }
    // 如果有窗口绑定这个画布，关掉它
    for (const win of BrowserWindow.getAllWindows()) {
      try {
        const url = win.webContents.getURL()
        if (url.includes(`canvasId=${args.id}`)) win.close()
      } catch { /* 忽略关闭失败 */ }
    }
    broadcastCanvasChanged()
    return { ok: true }
  })

  /** 打开指定画布到新窗口 */
  ipcMain.handle('canvas:openNewWindow', (_e, args: { id: string }): { ok: true } | { ok: false; error: string } => {
    if (!SAFE_CANVAS_ID.test(args.id)) return { ok: false, error: '画布 ID 不合法' }
    // 确认画布存在
    const db = getDatabase()
    const rows = db.exec('SELECT 1 FROM canvases WHERE id = ?', [args.id])
    if (!rows.length) return { ok: false, error: `画布不存在：${args.id}` }
    createWindow(args.id)
    return { ok: true }
  })

  /** 在 Finder/Explorer 里打开某画布的文件目录 */
  ipcMain.handle('canvas:openFolder', (_e, args: { id: string }): { ok: false; error: string } | { ok: true } => {
    if (!SAFE_CANVAS_ID.test(args.id)) return { ok: false, error: '画布 ID 不合法' }
    const dir = getCanvasDir(args.id)
    if (!existsSync(dir)) {
      ensureCanvasDir(args.id) // 目录不存在就建一个再打开
    }
    shell.showItemInFolder(dir)
    return { ok: true }
  })

  /** 批量查画布详情：节点数、边数、文件数。给设置页【我的画布】列表展示用 */
  ipcMain.handle('canvas:details', (_e, args: { ids: string[] }): Record<string, { nodeCount: number; edgeCount: number; fileCount: number }> => {
    const db = getDatabase()
    const result: Record<string, { nodeCount: number; edgeCount: number; fileCount: number }> = {}
    for (const id of args.ids) {
      if (!SAFE_CANVAS_ID.test(id)) continue
      const nodeQ = db.exec('SELECT COUNT(*) FROM nodes WHERE canvas_id = ?', [id])
      const edgeQ = db.exec('SELECT COUNT(*) FROM edges WHERE canvas_id = ?', [id])
      const nodeCount = nodeQ.length ? Number(nodeQ[0].values[0][0]) : 0
      const edgeCount = edgeQ.length ? Number(edgeQ[0].values[0][0]) : 0
      let fileCount = 0
      try {
        const dir = getCanvasDir(id)
        if (existsSync(dir)) {
          const entries = readdirSync(dir)
          fileCount = entries.filter((name) => {
            try { return statSync(join(dir, name)).isFile() } catch { return false }
          }).length
        }
      } catch { /* 目录读不到就当 0 */ }
      result[id] = { nodeCount, edgeCount, fileCount }
    }
    return result
  })

  // —— 持久化写操作：由渲染进程 Scene 里的 IpcStorage 通过 preload 调用 ——
  ipcMain.handle('db:saveNode', (_e, args: {
    id: string
    type: string
    posX: number
    posY: number
    minimized: number
    paramsJson: string
    canvasId?: string
  }) => {
    if (importInProgress) return false
    const canvasId = args.canvasId ?? 'default'
    const db = getDatabase()
    const now = Date.now()
    db.run(
      `INSERT INTO nodes (id, canvas_id, type, pos_x, pos_y, minimized, params, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         pos_x = excluded.pos_x,
         pos_y = excluded.pos_y,
         minimized = excluded.minimized,
         params = excluded.params,
         updated_at = excluded.updated_at`,
      [args.id, canvasId, args.type, args.posX, args.posY, args.minimized, args.paramsJson, now, now]
    )
    persist()
    return true
  })

  ipcMain.handle('db:deleteNode', (_e, args: { nodeId: string; canvasId?: string }) => {
    if (importInProgress) return false
    const nodeId = args.nodeId
    const db = getDatabase()
    db.run('DELETE FROM nodes WHERE id = ?', [nodeId])
    persist()
    return true
  })

  ipcMain.handle('db:saveEdge', (_e, args: {
    id: string
    startNodeId: string
    startPortId: string
    endNodeId: string
    endPortId: string
    canvasId?: string
  }) => {
    if (importInProgress) return false
    const canvasId = args.canvasId ?? 'default'
    const db = getDatabase()
    db.run(
      `INSERT INTO edges (id, canvas_id, start_node_id, start_port_id, end_node_id, end_port_id)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         start_node_id = excluded.start_node_id,
         start_port_id = excluded.start_port_id,
         end_node_id = excluded.end_node_id,
         end_port_id = excluded.end_port_id`,
      [args.id, canvasId, args.startNodeId, args.startPortId, args.endNodeId, args.endPortId]
    )
    persist()
    return true
  })

  ipcMain.handle('db:deleteEdge', (_e, args: { edgeId: string; canvasId?: string }) => {
    if (importInProgress) return false
    const db = getDatabase()
    db.run('DELETE FROM edges WHERE id = ?', [args.edgeId])
    persist()
    return true
  })

  ipcMain.handle('db:saveViewport', (_e, args: { x: number; y: number; scale: number; canvasId?: string }) => {
    if (importInProgress) return false
    const canvasId = args.canvasId ?? 'default'
    const db = getDatabase()
    const now = Date.now()
    db.run(
      `INSERT INTO canvases (id, name, viewport_x, viewport_y, viewport_scale, updated_at)
       VALUES (?, '未命名', ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         viewport_x = excluded.viewport_x,
         viewport_y = excluded.viewport_y,
         viewport_scale = excluded.viewport_scale,
         updated_at = excluded.updated_at`,
      [canvasId, args.x, args.y, args.scale, now]
    )
    persist()
    return true
  })

  ipcMain.handle('db:clearCanvas', (_e, args: { canvasId?: string } = {}) => {
    if (importInProgress) return false
    const canvasId = args.canvasId ?? 'default'
    const db = getDatabase()
    db.run('DELETE FROM edges WHERE canvas_id = ?', [canvasId])
    db.run('DELETE FROM nodes WHERE canvas_id = ?', [canvasId])
    persist()
    return true
  })

  /**
   * 读取 img-compressor-wasm 的 wasm 二进制，返回 base64（给质量调整节点用）。
   *
   * 生产环境 renderer 由 loadFile 以 file:// 加载，包内胶水代码的
   * fetch(new URL('...wasm', import.meta.url)) 会被 Chromium 拒绝；
   * 这里由主进程直接读文件（Electron 的 fs 可读 asar 内路径）交给 renderer 手动 init。
   */
  ipcMain.handle('wasm:readImageCompressor', (): string => {
    const wasmPath = join(
      app.getAppPath(),
      'node_modules/img-compressor-wasm/rust-wasm/pkg/image_compressor_bg.wasm'
    )
    return readFileSync(wasmPath).toString('base64')
  })

  // —— 读取：渲染进程启动时调一次，重建 Scene ——
  ipcMain.handle('db:loadCanvas', (_e, args: { canvasId?: string } = {}) => {
    if (!storage) throw new Error('[db] storage 尚未初始化')
    return {
      nodes: storage.loadNodes(args.canvasId),
      edges: storage.loadEdges(args.canvasId),
      viewport: storage.loadViewport(args.canvasId),
      decors: storage.loadDecors(args.canvasId)
    }
  })

  ipcMain.handle('db:saveDecor', (_e, args: { decor: {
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
  }; canvasId?: string }) => {
    if (importInProgress) return false
    if (!storage) throw new Error('[db] storage 尚未初始化')
    // 外部 args.canvasId 优先，decor.canvasId 次之，最后 storage 默认
    storage.saveDecor({ ...args.decor, canvasId: args.canvasId ?? args.decor.canvasId })
    return true
  })

  ipcMain.handle('db:deleteDecor', (_e, args: { id: string; canvasId?: string }) => {
    if (importInProgress) return false
    if (!storage) throw new Error('[db] storage 尚未初始化')
    storage.deleteDecor(args.id)
    return true
  })

  // —— 文件操作：给文件节点用 ——

  // 读画布目录下的文本文件内容（给 TxtFileNode 用）
  ipcMain.handle('file:readText', (_e, args: { fileName: string; canvasId?: string }): string => {
    const targetPath = join(getCanvasDir(args.canvasId), args.fileName)
    return readFileSync(targetPath, 'utf-8')
  })

  // 读画布目录下的任意文件，返回 base64 编码（给通用文件节点用）
  ipcMain.handle('file:readBinary', (_e, args: { fileName: string; canvasId?: string }): string => {
    const targetPath = join(getCanvasDir(args.canvasId), args.fileName)
    return readFileSync(targetPath, 'base64')
  })

  /** 按绝对路径读二进制文件并返回 base64（不拼画布目录，给录像/临时文件用） */
  ipcMain.handle('file:readBinaryAbsolute', (_e, absPath: string): string => {
    return readFileSync(absPath, 'base64')
  })

  /**
   * 把一个**已经在磁盘上存在**的文件（比如拖拽进来的，源路径由 Electron File.path 提供）
   * 复制到画布目录。
   * 返回复制后的文件名（已处理重名冲突）和大小。
   */
  ipcMain.handle('file:copyPath', (_e, args: {
    sourcePath: string
    canvasId?: string
  }): { fileName: string; size: number } => {
    const canvasDir = getCanvasDir(args.canvasId)
    ensureCanvasDir(args.canvasId)
    const targetName = resolveNonCollidingName(canvasDir, basename(args.sourcePath))
    const targetPath = join(canvasDir, targetName)
    copyFileSync(args.sourcePath, targetPath)
    const stat = readFileSync(targetPath)
    return { fileName: targetName, size: stat.length }
  })

  /**
   * 把内存 buffer（base64）写入画布目录。
   * 给 ImagePreviewNode 等"从端口拿到 File 对象（内存中）、需要落盘"的场景用——
   * 不是所有 File 都有现成的磁盘路径可 copy，直接写 buffer 更直接。
   *
   * 内部走 resolveNonCollidingName 处理重名，返回实际写入的文件名和大小。
   */
  ipcMain.handle('file:writeBuffer', (_e, args: {
    fileName: string
    base64: string
    overwrite?: boolean
    canvasId?: string
  }): { fileName: string; size: number } => {
    const canvasDir = getCanvasDir(args.canvasId)
    ensureCanvasDir(args.canvasId)
    const targetName = args.overwrite
      ? args.fileName
      : resolveNonCollidingName(canvasDir, args.fileName)
    const targetPath = join(canvasDir, targetName)
    const buffer = Buffer.from(args.base64, 'base64')
    writeFileSync(targetPath, buffer)
    return { fileName: targetName, size: buffer.length }
  })

  // 删除画布目录下的文件。用于文件节点清空、重新选择时清理旧副本
  ipcMain.handle('file:delete', (_e, args: { fileName: string; canvasId?: string }): void => {
    const targetPath = join(getCanvasDir(args.canvasId), args.fileName)
    try {
      unlinkSync(targetPath)
    } catch (err: unknown) {
      // 文件不存在或已被外部删除时静默忽略，其他情况打 warn
      if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') {
        console.warn('[file:delete] 删除失败：', args.fileName, err)
      }
    }
  })

  /**
   * 启动系统级文件拖拽：渲染进程检测到用户把文件节点拖出窗口边界时调这个，
   * 主进程用 `webContents.startDrag` 让 OS 接管拖拽（拖到桌面/文件夹就是移动/复制）。
   *
   * 支持单文件（fileNames 长度 = 1）和多文件（批量拖出，如 ImgFolderNode 整体拖出）。
   *
   * 返回实际 startDrag 用到的所有 fullPath——renderer 需要这个数组来区分
   * "自己 startDrag 引发的意外 drop"和"Finder 等外部拖进来的文件"：App.vue 的 onCanvasDrop
   * 会遍历 dataTransfer.files 对比这些 fullPath，命中则跳过，避免创建重复节点。
   */
  ipcMain.handle('file:startDrag', async (_e, args: { fileNames: string[]; canvasId?: string }): Promise<string[] | null> => {
    const canvasDir = getCanvasDir(args.canvasId)
    const fullPaths = args.fileNames
      .map((n) => join(canvasDir, n))
      .filter((p) => existsSync(p))
    if (fullPaths.length === 0) {
      console.warn('[file:startDrag] 所有文件均不存在：', args.fileNames)
      return null
    }
    try {
      // 取第一个文件的图标作为 OS 拖拽预览
      const icon = await app.getFileIcon(fullPaths[0])
      if (fullPaths.length === 1) {
        _e.sender.startDrag({ file: fullPaths[0], icon })
      } else {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Electron 运行时支持 files 数组，但 TS 类型未声明
        _e.sender.startDrag({ files: fullPaths, icon } as any)
      }
      return fullPaths
    } catch (err) {
      console.warn('[file:startDrag] 启动拖拽失败：', err)
      return null
    }
  })

  /** 检查画布目录下文件是否还存在（外部拖拽结束后判断节点要不要删） */
  ipcMain.handle('file:exists', (_e, args: { fileName: string; canvasId?: string }): boolean => {
    return existsSync(join(getCanvasDir(args.canvasId), args.fileName))
  })

  /**
   * 把画布目录下的文件名解析成磁盘绝对路径。
   * 给文件节点的「路径」输出端口用——渲染进程拿不到真实磁盘路径
   * （Electron 在 contextIsolation 下会剥离 File.path），只能回主进程拼。
   */
  ipcMain.handle('file:getFullPath', (_e, args: { fileName: string; canvasId?: string }): string => {
    return join(getCanvasDir(args.canvasId), args.fileName)
  })

  /**
   * 用系统默认应用打开画布目录下的文件。
   * 双击文件节点图标时调用——用户想在 Finder 关联的 App 里编辑/预览文件。
   *
   * 返回 { ok } 表示成功；{ ok: false, error } 带失败原因。
   * shell.openPath 在目标文件不存在或关联应用被卸载时会返回非空错误信息。
   */
  ipcMain.handle('file:openInSystem', async (_e, args: { fileName: string; canvasId?: string }): Promise<{ ok: boolean; error?: string }> => {
    const fullPath = join(getCanvasDir(args.canvasId), args.fileName)
    if (!existsSync(fullPath)) {
      return { ok: false, error: '文件不存在' }
    }
    try {
      const err = await shell.openPath(fullPath)
      if (err) {
        return { ok: false, error: err }
      }
      return { ok: true }
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  /**
   * 在 Finder / Explorer 中定位并高亮指定文件。
   * 右键文件节点「在 Finder 中查看」菜单项调用。
   * shell.showItemInFolder 在目标文件不存在时会静默失败，这里手动校验一下再返回错误。
   */
  ipcMain.handle('file:showItemInFolder', (_e, args: { fileName: string; canvasId?: string }): { ok: boolean; error?: string } => {
    const fullPath = join(getCanvasDir(args.canvasId), args.fileName)
    if (!existsSync(fullPath)) {
      return { ok: false, error: '文件不存在' }
    }
    try {
      shell.showItemInFolder(fullPath)
      return { ok: true }
    } catch (err) {
      return { ok: false, error: String(err) }
    }
  })

  /**
   * 把 HTML 文本写到应用临时目录，返回 file:// 绝对路径。
   * 给 HtmlFileDetailPanel 用：iframe srcdoc 会继承 renderer 进程的 CSP，
   * 用户 HTML 里加载本地相对路径资源（CSS / JS / img）会被 style-src / script-src 等指令拦截。
   * 换成 src="file://..." 后 iframe 有独立 origin，不继承 renderer CSP。
   *
   * 临时文件以 nodeId 命名，每次覆盖写，节点删除或应用退出时留着不会影响功能。
   *
   * 返回 URL 拼 `?_=<timestamp>` 防止浏览器 / Vue 缓存：
   * applyContent 成功后覆盖同一个文件，但如果 URL 完全不变，Vue 不会触发 iframe src 更新，
   * 浏览器也不会重新加载磁盘文件。拼一个时间戳就能强制刷新。
   */
  ipcMain.handle('html:writePreview', (_e, args: { nodeId: string; htmlContent: string }): string => {
    const previewDir = join(app.getPath('temp'), 'canvasdesk-preview')
    mkdirSync(previewDir, { recursive: true })
    const safeName = args.nodeId.replace(/[^\w\-]/g, '_')
    const targetPath = join(previewDir, `${safeName}.html`)
    writeFileSync(targetPath, args.htmlContent, 'utf-8')
    // file:// URL 需要把反斜杠转正斜杠；拼时间戳防止浏览器缓存
    return 'file://' + targetPath.replace(/\\/g, '/') + `?_=${Date.now()}`
  })

  /**
   * 执行一条 shell 命令，回传 stdout / stderr / 退出码（给命令行节点用）。
   *
   * 用 exec（走系统默认 shell）而非 spawn：命令是用户自己写的整串（含管道、重定向），
   * 交给 shell 解析更符合「命令行」直觉。工作目录定在用户主目录。
   * 超时 / 输出上限兜底，避免失控命令把主进程拖垮。
   * 命令退出码非 0 时 exec 会回调 error，其 code 即退出码；spawn 级失败（如被信号杀掉）code 不是数字，统一按 1 处理。
   */
  ipcMain.handle('command:run', async (_e, command: string): Promise<{
    stdout: string
    stderr: string
    code: number
  }> => {
    return await new Promise((resolve) => {
      exec(
        command,
        { cwd: app.getPath('home'), timeout: 600_000, maxBuffer: 1024 * 1024, windowsHide: true },
        (err, stdout, stderr) => {
          let code = 0
          let errOut = stderr ?? ''
          if (err) {
            const rawCode = (err as NodeJS.ErrnoException & { code?: number | string }).code
            code = typeof rawCode === 'number' ? rawCode : 1
            // spawn 级失败（命令不存在等）stderr 可能为空，用 error.message 兜底
            if (!errOut && err.message) errOut = err.message
          }
          resolve({ stdout: stdout ?? '', stderr: errOut, code })
        }
      )
    })
  })

  // 正在运行的流式命令子进程表：key = listenerId，主进程 killStream 时用
  const streamingChildren = new Map<string, ReturnType<typeof spawn>>()

  /**
   * 流式执行 shell 命令（给全局命令行弹窗用）。
   *
   * 用 spawn 而非 exec：spawn 边产生输出边推送 chunk 到渲染进程，用户能实时看到命令行输出，
   * 而不是等命令跑完才一次性展示。
   *
   * 协议：
   * - 先 invoke 发起，拿到 listenerId
   * - 主进程通过 event.sender.send('command:chunk', { listenerId, type: 'stdout'|'stderr'|'exit', data?, code? }) 推事件
   * - 渲染进程监听 'command:chunk'，按 listenerId 路由到对应弹窗实例
   *
   * 工作目录定在用户主目录。超时 600s，防止失控命令无限挂着。
   */
  ipcMain.handle('command:runStream', async (event, command: string): Promise<{
    listenerId: string
  }> => {
    const listenerId = `cmd-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

    // @ts-ignore — shell: true 的 spawn 类型在当前 tsconfig 下推断冲突，直接按 child_process 运行时行为写
    const child = spawn(command, [], {
      cwd: app.getPath('home'),
      shell: true,
      windowsHide: true,
      timeout: 600_000
    })

    streamingChildren.set(listenerId, child)

    child.stdout?.on('data', (buf: Buffer) => {
      event.sender.send('command:chunk', { listenerId, type: 'stdout', data: buf.toString() })
    })

    child.stderr?.on('data', (buf: Buffer) => {
      event.sender.send('command:chunk', { listenerId, type: 'stderr', data: buf.toString() })
    })

    child.on('close', (code: number | null) => {
      event.sender.send('command:chunk', { listenerId, type: 'exit', code: code ?? 0 })
      streamingChildren.delete(listenerId)
    })

    child.on('error', (err) => {
      event.sender.send('command:chunk', { listenerId, type: 'stderr', data: err.message })
      event.sender.send('command:chunk', { listenerId, type: 'exit', code: 1 })
      streamingChildren.delete(listenerId)
    })

    return { listenerId }
  })

  /** 主动终止正在运行的流式命令（弹窗点「停止」时调用） */
  ipcMain.handle('command:killStream', async (_e, listenerId: string): Promise<void> => {
    const proc = streamingChildren.get(listenerId)
    if (proc && !proc.killed) {
      proc.kill()
    }
  })

  // —— 表节点：动态建表 + 行 CRUD ——

  /** 合法列名正则：字母/下划线开头，后跟字母/数字/下划线 */
  const COLUMN_NAME_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/

  /** 第一期支持的三种列类型 → SQLite 类型映射 */
  const COLUMN_TYPE_MAP: Record<string, string> = {
    number: 'REAL',
    string: 'TEXT',
    boolean: 'INTEGER'
  }

  /** 把节点 id 清洗成合法的 SQLite 表名 */
  function sanitizeTableName(nodeId: string): string {
    // 把非字母数字下划线的字符替换成下划线
    const safe = nodeId.replace(/[^a-zA-Z0-9_]/g, '_')
    return `tbl_${safe}`
  }

  /** 校验列名只含字母数字下划线（SQL 列名安全） */
  function sanitizeColumnName(name: string): string {
    return name.replace(/[^a-zA-Z0-9_]/g, '_')
  }

  /** 校验列定义，返回 { ok, error?, columns } */
  function validateColumns(cols: Array<{ name: string; type: string }>): { ok: true; columns: Array<{ name: string; sqlType: string }> }
    | { ok: false; error: string } {
    if (!Array.isArray(cols)) return { ok: false, error: 'columns 必须是数组' }
    if (cols.length === 0) return { ok: false, error: '至少需要一个自定义列' }

    const seen = new Set<string>()
    const validated: Array<{ name: string; sqlType: string }> = []

    for (const c of cols) {
      if (typeof c.name !== 'string' || !COLUMN_NAME_RE.test(c.name)) {
        return { ok: false, error: `列名 "${c.name}" 不合法：只能以字母或下划线开头，后跟字母/数字/下划线` }
      }
      if (seen.has(c.name)) {
        return { ok: false, error: `列名 "${c.name}" 重复` }
      }
      seen.add(c.name)

      const sqlType = COLUMN_TYPE_MAP[c.type]
      if (!sqlType) {
        return { ok: false, error: `不支持的列类型 "${c.type}"，只支持 number / string / boolean` }
      }
      validated.push({ name: c.name, sqlType })
    }

    return { ok: true, columns: validated }
  }

  /**
   * 确保物理表存在（CREATE TABLE IF NOT EXISTS）。
   * 同时确保该表节点的文件目录存在（canvasDir/tables/nodeId/），
   * 给后续图片等文件型字段使用。
   * 新建节点和从备份恢复都会走这个——IF NOT EXISTS 天然幂等。
   */
  ipcMain.handle('table:ensure', (_e, args: {
    nodeId: string
    canvasId: string
    columns: Array<{ name: string; type: string }>
  }): { ok: true; tableName: string } | { ok: false; error: string } => {
    if (importInProgress) return { ok: false, error: '导入中，暂不操作' }
    if (!SAFE_CANVAS_ID.test(args.canvasId)) return { ok: false, error: '画布 ID 不合法' }

    const tableName = sanitizeTableName(args.nodeId)
    const v = validateColumns(args.columns)
    if (!v.ok) return { ok: false, error: v.error }

    // 确保节点文件目录存在（幂等）
    ensureNodeDir(args.canvasId, args.nodeId)

    const colDefs = v.columns.map((c) => `  ${c.name} ${c.sqlType}`).join(',\n')
    const sql = `CREATE TABLE IF NOT EXISTS ${tableName} (\n  id INTEGER PRIMARY KEY AUTOINCREMENT,\n${colDefs}\n)`

    try {
      const db = getDatabase()
      db.run(sql)
      persist()
      return { ok: true, tableName }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  /**
   * 删除物理表（节点被删时调用）。
   * 同时删除该表节点的文件目录（canvasDir/tables/nodeId/），
   * 包括所有图片等文件型字段保存的文件。
   */
  ipcMain.handle('table:drop', (_e, args: {
    nodeId: string
    canvasId: string
  }): { ok: true } | { ok: false; error: string } => {
    if (importInProgress) return { ok: false, error: '导入中，暂不操作' }
    if (!SAFE_CANVAS_ID.test(args.canvasId)) return { ok: false, error: '画布 ID 不合法' }

    const tableName = sanitizeTableName(args.nodeId)
    try {
      const db = getDatabase()
      db.run(`DROP TABLE IF EXISTS ${tableName}`)
      persist()

      // 删除节点文件目录（递归、幂等——目录不存在也不报错）
      try {
        removeNodeDir(args.canvasId, args.nodeId)
      } catch (err) {
        console.warn('[table:drop] 删除文件目录失败，不阻塞删表：', args.nodeId, err)
      }

      return { ok: true }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  /** 分页查询：返回 rows + total。pageSize 默认 50 */
  ipcMain.handle('table:queryPage', (_e, args: {
    nodeId: string
    columns: Array<{ name: string; type: string }>
    page: number
    pageSize?: number
    /** 搜索条件：多个条件 AND 组合。值走参数化绑定防注入 */
    where?: Array<{ column: string; op: '=' | 'LIKE'; value: unknown }>
    /** 排序：列名必须在 columns 白名单里，order 限定 'ASC' | 'DESC' */
    sort?: { column: string; order: 'ASC' | 'DESC' } | null
  }): { ok: true; rows: Array<Record<string, unknown>>; total: number } | { ok: false; error: string } => {
    const tableName = sanitizeTableName(args.nodeId)
    const v = validateColumns(args.columns)
    if (!v.ok) return { ok: false, error: v.error }

    const page = Math.max(1, args.page ?? 1)
    const pageSize = Math.min(200, Math.max(1, args.pageSize ?? 50))
    const offset = (page - 1) * pageSize

    // —— 构造 WHERE 子句（参数化，防 SQL 注入）——
    const whereClauses: string[] = []
    const whereParams: unknown[] = []
    if (args.where && args.where.length > 0) {
      for (const cond of args.where) {
        // 列名必须在 columns 白名单里，op 也在限定集合里
        const colDef = args.columns.find((c) => c.name === cond.column)
        if (!colDef) continue
        const op = cond.op === 'LIKE' ? 'LIKE' : '='
        whereClauses.push(`${sanitizeColumnName(cond.column)} ${op} ?`)
        // LIKE 需要前后加 %
        whereParams.push(op === 'LIKE' ? `%${String(cond.value ?? '')}%` : cond.value)
      }
    }
    const whereSQL = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : ''

    // —— 排序（列名白名单校验 + sanitize，order 限定枚举）——
    let orderSQL = 'ORDER BY id'
    if (args.sort && typeof args.sort === 'object') {
      const sortColDef = args.columns.find((c) => c.name === args.sort!.column)
      if (sortColDef && (args.sort.order === 'ASC' || args.sort.order === 'DESC')) {
        orderSQL = `ORDER BY ${sanitizeColumnName(args.sort.column)} ${args.sort.order}, id`
      }
    }

    try {
      const db = getDatabase()

      // 总数
      const totalSql = `SELECT COUNT(*) as cnt FROM ${tableName} ${whereSQL}`
      const totalRows = db.exec(totalSql, whereParams)
      const total = totalRows.length > 0 && totalRows[0].values.length > 0
        ? Number(totalRows[0].values[0][0])
        : 0

      // 分页数据
      const colNames = ['id', ...v.columns.map((c) => c.name)]
      const sql = `SELECT ${colNames.join(', ')} FROM ${tableName} ${whereSQL} ${orderSQL} LIMIT ${pageSize} OFFSET ${offset}`
      const result = db.exec(sql, whereParams)

      const rows: Array<Record<string, unknown>> = []
      if (result.length > 0 && result[0].values.length > 0) {
        for (const row of result[0].values) {
          const obj: Record<string, unknown> = {}
          colNames.forEach((name, i) => {
            let val: unknown = row[i]
            // boolean 列：SQLite 存 INTEGER (0/1)，转成 true/false
            const colDef = v.columns.find((c) => c.name === name)
            if (colDef && colDef.sqlType === 'INTEGER' && name !== 'id') {
              val = val === 1
            }
            obj[name] = val
          })
          rows.push(obj)
        }
      }

      return { ok: true, rows, total }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  /**
   * 执行原始 SQL（仅允许 DML：SELECT / INSERT / UPDATE / DELETE）。
   * SQL 中的 `{table}` 占位符会被替换成该节点的物理表名。
   * 禁止 DDL（DROP/ALTER/CREATE），避免破坏物理表与 columns 元数据的一致性。
   *
   * 返回值：
   *   - SELECT → rows 数组（查询结果）
   *   - INSERT  → lastInsertRowid（新行 id）
   *   - UPDATE/DELETE → changes（受影响行数）
   */
  ipcMain.handle('table:executeRawSql', (_e, args: {
    nodeId: string
    sql: string
  }): {
    ok: true
    rows: Array<Record<string, unknown>>
    changes: number
    lastInsertRowid: number | null
  } | { ok: false; error: string } => {
    if (importInProgress) return { ok: false, error: '导入中，暂不操作' }

    const sql = args.sql?.trim()
    if (!sql) return { ok: false, error: 'SQL 不能为空' }

    const trimmed = sql.replace(/^[\s;]*|[\s;]*$/g, '')

    // —— DML-only 守卫：只允许 SELECT / INSERT / UPDATE / DELETE ——
    const dmlOnly = /^(SELECT|INSERT|UPDATE|DELETE)\b/i.test(trimmed)
    if (!dmlOnly) {
      return { ok: false, error: '只允许 SELECT/INSERT/UPDATE/DELETE，禁止 DDL 语句' }
    }

    // —— 替换 {table} 占位符 ——
    const tableName = sanitizeTableName(args.nodeId)
    const finalSql = trimmed.replace(/\{table\}/g, tableName)

    try {
      const db = getDatabase()
      const result = db.exec(finalSql)

      // —— 收集 SELECT 返回的 rows ——
      const rows: Array<Record<string, unknown>> = []
      if (result.length > 0 && result[0].values.length > 0) {
        const cols = result[0].columns
        for (const row of result[0].values) {
          const obj: Record<string, unknown> = {}
          cols.forEach((name: string, i: number) => {
            obj[name] = row[i]
          })
          rows.push(obj)
        }
      }

      // —— 收集 INSERT/UPDATE/DELETE 的副作用信息 ——
      let changes = 0
      let lastInsertRowid: number | null = null

      // sql.js 没有直接的 getRowsModified()，用 SELECT changes() 取
      try {
        const ch = db.exec('SELECT changes()')
        if (ch.length > 0 && ch[0].values.length > 0) {
          changes = Number(ch[0].values[0][0]) || 0
        }
      } catch { /* 忽略 */ }

      // 取 INSERT 的新 id — 非 INSERT 时 last_insert_rowid() 返回上一次的值，
      // 但前端会根据语句类型判断，不匹配时忽略即可
      try {
        const lastId = db.exec('SELECT last_insert_rowid()')
        if (lastId.length > 0 && lastId[0].values.length > 0) {
          const v = Number(lastId[0].values[0][0])
          if (v > 0) lastInsertRowid = v
        }
      } catch { /* 忽略 */ }

      persist()

      return { ok: true, rows, changes, lastInsertRowid }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  /**
   * 把一段 base64 文件数据存进节点目录（平铺，不按列名分子目录）。
   * renderer 侧负责把 File/Blob 读成 base64 字符串传进来（跨 IPC 稳定）。
   * 返回相对路径 relPath —— 存入 SQLite TEXT 列的就是它。
   */
  ipcMain.handle('table:saveFile', (_e, args: {
    canvasId: string
    nodeId: string
    fileName: string
    dataBase64: string
  }): { ok: true; relPath: string; size: number; ext: string } | { ok: false; error: string } => {
    if (!SAFE_CANVAS_ID.test(args.canvasId)) return { ok: false, error: '画布 ID 不合法' }

    try {
      const buf = Buffer.from(args.dataBase64, 'base64')
      const saved = saveFileToNodeDir(args.canvasId, args.nodeId, args.fileName, buf)
      return { ok: true, relPath: saved.relPath, size: saved.size, ext: saved.ext }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  /**
   * 读节点目录下的文件，返回原始 bytes（ArrayBuffer）+ mime。
   * renderer 侧用 URL.createObjectURL(new Blob([buffer], { type: mime })) 生成 blob URL。
   * 选 blob URL 而不是 data URL：CSP 的 media-src 常禁 data: 但允许 blob:，且 blob 无 base64 33% 膨胀。
   */
  ipcMain.handle('table:readFileAsDataUrl', (_e, args: {
    canvasId: string
    nodeId: string
    relPath: string
  }): { ok: true; buffer: ArrayBuffer; fileName: string; mime: string; size: number } | { ok: false; error: string } => {
    if (!SAFE_CANVAS_ID.test(args.canvasId)) return { ok: false, error: '画布 ID 不合法' }

    const res = readFileFromNodeDir(args.canvasId, args.nodeId, args.relPath)
    if (!res.ok) return res

    // Electron IPC 支持直接传 Buffer → renderer 收到的是 ArrayBuffer
    return {
      ok: true,
      buffer: res.data.buffer.slice(res.data.byteOffset, res.data.byteOffset + res.data.byteLength) as ArrayBuffer,
      fileName: res.fileName,
      mime: res.mime,
      size: res.size
    }
  })

  /** 删除节点目录下的一个文件（不删列子目录）。幂等：文件不存在也返回 ok: true */
  ipcMain.handle('table:deleteFile', (_e, args: {
    canvasId: string
    nodeId: string
    relPath: string
  }): { ok: true } | { ok: false; error: string } => {
    if (!SAFE_CANVAS_ID.test(args.canvasId)) return { ok: false, error: '画布 ID 不合法' }
    return deleteFileFromNodeDir(args.canvasId, args.nodeId, args.relPath)
  })

  /** 插入一行。values 是 { colName: value }，会按 columns 定义过滤 + 类型转换 */
  ipcMain.handle('table:insertRow', (_e, args: {
    nodeId: string
    columns: Array<{ name: string; type: string }>
    values: Record<string, unknown>
  }): { ok: true; newId: number } | { ok: false; error: string } => {
    if (importInProgress) return { ok: false, error: '导入中，暂不操作' }

    const tableName = sanitizeTableName(args.nodeId)
    const v = validateColumns(args.columns)
    if (!v.ok) return { ok: false, error: v.error }

    try {
      const db = getDatabase()

      const cols: string[] = []
      const placeholders: string[] = []
      const params: unknown[] = []

      for (const c of v.columns) {
        cols.push(c.name)
        placeholders.push('?')
        let raw = args.values?.[c.name]

        // 类型转换
        if (c.sqlType === 'INTEGER') {
          // boolean
          raw = raw ? 1 : 0
        } else if (c.sqlType === 'REAL') {
          // number — 转数字，NaN 兜底 0
          const n = Number(raw)
          raw = Number.isFinite(n) ? n : 0
        } else if (c.sqlType === 'TEXT') {
          // string — 强制转字符串，null/undefined 转空串
          raw = raw == null ? '' : String(raw)
        }

        params.push(raw)
      }

      const sql = `INSERT INTO ${tableName} (${cols.join(', ')}) VALUES (${placeholders.join(', ')})`
      db.run(sql, params)

      // 取最后插入的 id — sql.js 没有 lastInsertRowid，用 SELECT last_insert_rowid()
      const idResult = db.exec('SELECT last_insert_rowid() as id')
      const newId = idResult.length > 0 && idResult[0].values.length > 0
        ? Number(idResult[0].values[0][0])
        : 0

      persist()

      return { ok: true, newId }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  /** 更新一行。rowId 指定 id，values 是要更新的字段 */
  ipcMain.handle('table:updateRow', (_e, args: {
    nodeId: string
    columns: Array<{ name: string; type: string }>
    rowId: number
    values: Record<string, unknown>
  }): { ok: true } | { ok: false; error: string } => {
    if (importInProgress) return { ok: false, error: '导入中，暂不操作' }

    const tableName = sanitizeTableName(args.nodeId)
    const v = validateColumns(args.columns)
    if (!v.ok) return { ok: false, error: v.error }

    try {
      const db = getDatabase()
      const setClauses: string[] = []
      const params: unknown[] = []

      for (const c of v.columns) {
        if (!(c.name in args.values)) continue
        setClauses.push(`${c.name} = ?`)
        let raw = args.values[c.name]

        if (c.sqlType === 'INTEGER') {
          raw = raw ? 1 : 0
        } else if (c.sqlType === 'REAL') {
          const n = Number(raw)
          raw = Number.isFinite(n) ? n : 0
        } else if (c.sqlType === 'TEXT') {
          raw = raw == null ? '' : String(raw)
        }

        params.push(raw)
      }

      if (setClauses.length === 0) {
        return { ok: false, error: '没有可更新的字段' }
      }

      params.push(args.rowId)
      const sql = `UPDATE ${tableName} SET ${setClauses.join(', ')} WHERE id = ?`
      db.run(sql, params)
      persist()
      return { ok: true }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  /** 删除一行 */
  ipcMain.handle('table:deleteRow', (_e, args: {
    nodeId: string
    rowId: number
  }): { ok: true } | { ok: false; error: string } => {
    if (importInProgress) return { ok: false, error: '导入中，暂不操作' }

    const tableName = sanitizeTableName(args.nodeId)
    try {
      const db = getDatabase()
      db.run(`DELETE FROM ${tableName} WHERE id = ?`, [args.rowId])
      persist()
      return { ok: true }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  /** 给物理表加一列（ALTER TABLE ADD COLUMN）。用于用户在 UI 里新增列 */
  ipcMain.handle('table:addColumn', (_e, args: {
    nodeId: string
    column: { name: string; type: string }
  }): { ok: true } | { ok: false; error: string } => {
    if (importInProgress) return { ok: false, error: '导入中，暂不操作' }

    const tableName = sanitizeTableName(args.nodeId)
    const col = args.column

    // 校验列名和类型（复用已有的校验逻辑）
    if (!COLUMN_NAME_RE.test(col.name)) {
      return { ok: false, error: `列名 "${col.name}" 不合法` }
    }
    const sqlType = COLUMN_TYPE_MAP[col.type]
    if (!sqlType) {
      return { ok: false, error: `不支持的列类型 "${col.type}"` }
    }

    // DEFAULT 值 — SQLite ALTER TABLE ADD COLUMN 要求新列有默认值
    const defaults: Record<string, string> = { REAL: '0', TEXT: "''", INTEGER: '0' }
    const defaultVal = defaults[sqlType] ?? "''"

    try {
      const db = getDatabase()
      const sql = `ALTER TABLE ${tableName} ADD COLUMN ${col.name} ${sqlType} DEFAULT ${defaultVal}`
      db.run(sql)
      persist()
      return { ok: true }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  /** 从物理表删一列（ALTER TABLE DROP COLUMN）。SQLite 3.35.0+ 支持 */
  ipcMain.handle('table:removeColumn', (_e, args: {
    nodeId: string
    columnName: string
  }): { ok: true } | { ok: false; error: string } => {
    if (importInProgress) return { ok: false, error: '导入中，暂不操作' }

    const tableName = sanitizeTableName(args.nodeId)

    if (!COLUMN_NAME_RE.test(args.columnName)) {
      return { ok: false, error: `列名 "${args.columnName}" 不合法` }
    }

    try {
      const db = getDatabase()
      db.run(`ALTER TABLE ${tableName} DROP COLUMN ${args.columnName}`)
      persist()
      return { ok: true }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) }
    }
  })

  // code:run handler 已移除——代码节点的执行现在在 preload 侧完成，
  // preload 是 Node 环境 + 与 renderer 共享进程内存，new Function 可用且 File 对象无需 IPC 序列化。

  /**
   * 发送 HTTP / HTTPS 请求（给 HTTP 节点用）。
   *
   * 用 Node 原生 http / https，不走渲染进程 fetch，这样：
   * - 没有 CORS 限制（主进程不受同源策略约束）
   * - 自签证书、内网服务都能正常访问（rejectUnauthorized 默认 true，
   *   用户真要访问自签证书可以在 headers 里带一个标记……先不做，保持默认安全）
   * - 统一的超时兜底（默认 15s，最大 60s）
   *
   * 不跟随重定向（301/302 等）——让用户自己看到 3xx 状态码后决定怎么处理，
   * 避免自动跳转导致的静默失败。
   *
   * 返回值分两类：网络层/DNS/连接/超时等错误 → { ok: false, error }；
   * 拿到响应了（哪怕是 4xx/5xx）都算成功，status / statusText / headers / body 原样回传。
   */
  ipcMain.handle('http:request', async (e, args: {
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
      /** 响应是图片类型时额外返回：body 的 base64 编码 + 真实 Content-Type + 推荐扩展名 */
      bodyBase64?: string
      contentType?: string
      ext?: string
    }
    | { ok: false; error: string }
  > => {
    const { url, method, headers, body, timeout } = args
    const ms = Math.min(600_000, Math.max(1000, timeout ?? 15_000))

    const forward = (...lines: string[]): void => {
      const text = lines.filter(Boolean).join('\n')
      try { e.sender.send('main:log', text) } catch { /* noop */ }
    }

    let parsed: URL
    try {
      parsed = new URL(url)
    } catch {
      forward(`[http] ✗ INVALID URL  ${url}`)
      return { ok: false, error: `URL 格式错误：${url}` }
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      forward(`[http] ✗ INVALID PROTOCOL  ${parsed.protocol}  url=${url}`)
      return { ok: false, error: `只支持 http: 或 https: 协议，当前是 ${parsed.protocol}` }
    }

    // —— headers 处理 ——
    // 只跳过 hop-by-hop / 自动管理的头（避免 Node 自己设置时冲突）。
    // 非 ASCII / CRLF 等非法字符**不清洗**——让 Node 直接抛 ERR_INVALID_CHAR，
    // 把具体哪个 header 坏了的错误传回 renderer，UI 显示红警告，用户自己决定要不要先 encode。
    const HOP_BY_HOP = new Set([
      'connection', 'host', 'content-length', 'accept-encoding',
      'keep-alive', 'proxy-authorization', 'te', 'trailer',
      'transfer-encoding', 'upgrade'
    ])
    const filteredHeaders: Record<string, string> = {}
    const skipNotes: string[] = []
    if (headers) {
      for (const [rawKey, rawVal] of Object.entries(headers)) {
        const key = String(rawKey)
        if (HOP_BY_HOP.has(key.toLowerCase())) {
          skipNotes.push(`跳过自动管理头 "${key}"`)
          continue
        }
        filteredHeaders[key] = String(rawVal)
      }
    }

    if (skipNotes.length) {
      forward(`[http]   ℹ ${skipNotes.join('；')}`)
    }

    const lib = parsed.protocol === 'https:' ? https : http
    const verb = (method ?? 'GET').toUpperCase()

    // body 统一转成 Buffer（string 按 utf-8 编码，ArrayBuffer 直接 wrap）
    let bodyData: Buffer | undefined
    if (verb !== 'GET' && verb !== 'HEAD' && body !== undefined) {
      bodyData = typeof body === 'string' ? Buffer.from(body, 'utf-8') : Buffer.from(body)
    }

    const t0 = Date.now()

    const reqHeadersStr = Object.keys(filteredHeaders).length > 0
      ? JSON.stringify(filteredHeaders)
      : '(none)'
    const reqBodyPreview = bodyData
      ? (bodyData.length > 500 ? `<binary ${bodyData.length}B>` : truncate(bodyData.toString('utf-8'), 500))
      : '(none)'

    // multipart body 特殊诊断：打印前 200 字节的 ASCII + hex，方便确认 boundary 格式
    let multipartDebug = ''
    if (bodyData && filteredHeaders['Content-Type']?.toLowerCase().includes('multipart')) {
      const headBytes = bodyData.slice(0, Math.min(200, bodyData.length))
      const asciiPreview = headBytes.toString('utf-8').replace(/[^\x20-\x7E\r\n]/g, '.')
      const hexPreview = headBytes.toString('hex').match(/.{1,2}/g)!.join(' ')
      multipartDebug = `\n[http]   multipart head ASCII: ${asciiPreview}\n[http]   multipart head HEX:   ${hexPreview}`
    }

    forward(
      `[http] → ${verb} ${url}  timeout=${ms}ms`,
      `[http]   req headers: ${reqHeadersStr}`,
      bodyData ? `[http]   req body (${bodyData.length}B): ${reqBodyPreview}` : '',
      multipartDebug
    )

    return await new Promise((resolve) => {
      const req = lib.request(
        {
          method: verb,
          hostname: parsed.hostname,
          port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
          path: parsed.pathname + parsed.search,
          headers: {
            ...(bodyData !== undefined
              ? { 'Content-Length': Buffer.byteLength(bodyData) }
              : {}),
            ...filteredHeaders
          },
          timeout: ms
        },
        (res) => {
          const chunks: Buffer[] = []
          res.on('data', (chunk) => chunks.push(chunk))
          res.on('end', () => {
            const buf = Buffer.concat(chunks)
            // Node 的 res.headers 值可能是 string | string[]，拍平成逗号分隔
            const flatHeaders: Record<string, string> = {}
            for (const [k, v] of Object.entries(res.headers)) {
              if (v === undefined) continue
              flatHeaders[k] = Array.isArray(v) ? v.join(', ') : String(v)
            }
            const dt = Date.now() - t0
            const bodyLen = buf.length
            const contentType = flatHeaders['content-type'] ?? ''
            const ctLower = contentType.toLowerCase()
            // 媒体类型响应（image/audio）额外返回 base64；文本一律 utf-8 保留向后兼容
            const mediaKind = (() => {
              if (ctLower.startsWith('image/')) {
                return 'image'
              } else if (ctLower.startsWith('audio/')) {
                return 'audio'
              } else {
                return null
              }
            })();
            const isMedia = mediaKind !== null

            // —— 日志预览：媒体类型不 dump 二进制，文本截断 ——
            const resBodyStr = buf.toString('utf-8')
            const resHeadersStr = JSON.stringify(flatHeaders)
            let resBodyPreview: string
            if (bodyLen === 0) resBodyPreview = '(empty)'
            else if (isMedia) resBodyPreview = `<${mediaKind} ${bodyLen}B>`
            else resBodyPreview = truncate(resBodyStr, 500)
            const metaTag = isMedia ? ` (${mediaKind})` : ''
            forward(
              `[http] ← ${res.statusCode} ${res.statusMessage ?? ''}  ${dt}ms  body=${bodyLen}B${metaTag}`,
              `[http]   res headers: ${resHeadersStr}`,
              bodyLen > 0 ? `[http]   res body (${bodyLen}B): ${resBodyPreview}` : ''
            )
            const result: {
              ok: true
              status: number
              statusText: string
              headers: Record<string, string>
              body: string
              bodyBase64?: string
              contentType?: string
              ext?: string
            } = {
              ok: true,
              status: res.statusCode ?? 0,
              statusText: res.statusMessage ?? '',
              headers: flatHeaders,
              body: resBodyStr
            }
            if (isMedia) {
              result.bodyBase64 = buf.toString('base64')
              result.contentType = ctLower.split(';')[0] ?? ctLower
              if (mediaKind === 'audio') {
                result.ext = audioExtFromContentType(result.contentType);
              } else if (mediaKind === 'image') {
                result.ext = imageExtFromContentType(result.contentType)
              }
            }
            resolve(result)
          })
        }
      )

      req.on('timeout', () => {
        req.destroy(new Error(`请求超时（${ms}ms）`))
      })

      req.on('error', (err) => {
        const dt = Date.now() - t0
        forward(`[http] ✗ ERROR  ${err.message}  after ${dt}ms`)
        resolve({ ok: false, error: err.message })
      })

      if (bodyData !== undefined) req.write(bodyData)
      req.end()
    })
  })
}

/**
 * 爬虫抓取 + cheerio 解析。
 *
 * 主进程用 Node http/https 发请求（复用 http:request 的网络逻辑），
 * 拿到 HTML body 后用 cheerio.load 解析，按 CSS 选择器提取内容。
 * 返回匹配元素数组（可能为空），以及可选的原始 HTML。
 *
 * extractMode 三种：
 * - text       → $(el).text().trim()
 * - html       → $(el).html() ?? ''
 * - attr       → $(el).attr(attrName) ?? ''
 */
ipcMain.handle('crawler:scrape', async (e, args: {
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
> => {
  const { url, headers, cookie, timeout, selector, extractMode, attrName, includeRawHtml, userAgent } = args
  const ms = Math.min(600_000, Math.max(1000, timeout ?? 15_000))

  const forward = (...lines: string[]): void => {
    const text = lines.filter(Boolean).join('\n')
    try { e.sender.send('main:log', text) } catch { /* noop */ }
  }

  // —— 参数校验 ——
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    forward(`[crawler] ✗ INVALID URL  ${url}`)
    return { ok: false, error: `URL 格式错误：${url}` }
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    forward(`[crawler] ✗ INVALID PROTOCOL  ${parsed.protocol}`)
    return { ok: false, error: `只支持 http: 或 https: 协议，当前是 ${parsed.protocol}` }
  }
  const sel = selector.trim()
  // selector 允许为空——空时跳过 cheerio 解析，整个 body 当作一条结果输出
  if (extractMode === 'attr' && !attrName?.trim()) {
    return { ok: false, error: '提取属性模式下 attrName 不能为空' }
  }

  // —— headers 过滤（复用 http:request 的 hop-by-hop 过滤） ——
  const HOP_BY_HOP = new Set([
    'connection', 'host', 'content-length', 'accept-encoding',
    'keep-alive', 'proxy-authorization', 'te', 'trailer',
    'transfer-encoding', 'upgrade'
  ])
  const filteredHeaders: Record<string, string> = {}
  if (headers) {
    for (const [rawKey, rawVal] of Object.entries(headers)) {
      const key = String(rawKey)
      if (HOP_BY_HOP.has(key.toLowerCase())) continue
      filteredHeaders[key] = String(rawVal)
    }
  }
  // 爬虫默认加一个 Accept 和 User-Agent，避免被反爬
  if (!filteredHeaders['Accept']) filteredHeaders['Accept'] = 'text/html,application/xhtml+xml'
  if (!filteredHeaders['User-Agent']) {
    filteredHeaders['User-Agent'] = userAgent && userAgent.trim().length > 0
      ? userAgent.trim()
      : 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
  }
  // 单独提取的 Cookie：用户没在 headers JSON 里手动写 Cookie 时，用 cookie 参数注入
  const trimmedCookie = cookie?.trim()
  if (trimmedCookie && !filteredHeaders['Cookie']) {
    filteredHeaders['Cookie'] = trimmedCookie
  }

  forward(`[crawler] → GET ${url}  selector="${sel}"  mode=${extractMode}  timeout=${ms}ms`)

  // —— 发请求（带自动跟随 3xx 重定向，最多 5 次）——
  const t0 = Date.now()

  const fetchOnce = (fetchUrl: URL, redirectCount: number): Promise<
    { ok: true; status: number; body: string }
    | { ok: false; error: string }
  > => new Promise((resolve) => {
    const lib = fetchUrl.protocol === 'https:' ? https : http
    const req = lib.request(
      {
        method: 'GET',
        hostname: fetchUrl.hostname,
        port: fetchUrl.port || (fetchUrl.protocol === 'https:' ? 443 : 80),
        path: fetchUrl.pathname + fetchUrl.search,
        headers: filteredHeaders,
        timeout: ms
      },
      (res) => {
        // 3xx 重定向自动跟随
        if (res.statusCode && [301, 302, 303, 307, 308].includes(res.statusCode)) {
          const location = res.headers['location']
          if (!location) {
            resolve({ ok: false, error: `重定向 ${res.statusCode} 但缺少 Location 头` })
            return
          }
          if (redirectCount >= 5) {
            resolve({ ok: false, error: `重定向超过 5 次，疑似循环` })
            return
          }
          let nextUrl: URL
          try {
            nextUrl = new URL(location, fetchUrl)
          } catch {
            resolve({ ok: false, error: `重定向 URL 格式错误：${location}` })
            return
          }
          forward(`[crawler] ← ${res.statusCode} → ${nextUrl}`)
          // 清空 body 流再重发
          res.resume()
          void fetchOnce(nextUrl, redirectCount + 1).then(resolve)
          return
        }

        const chunks: Buffer[] = []
        res.on('data', (chunk) => chunks.push(chunk))
        res.on('end', () => {
          const buf = Buffer.concat(chunks)
          const dt = Date.now() - t0
          // 根据 Content-Type 的 charset 选择编码（default utf-8，兼容 GBK 等中文站）
          const contentType = (res.headers['content-type'] ?? '') as string
          const charsetMatch = contentType.match(/charset=([^\s;]+)/i)
          const charset = charsetMatch ? charsetMatch[1]!.toLowerCase() : 'utf-8'
          let bodyStr: string
          if (iconv.encodingExists(charset)) {
            try {
              bodyStr = iconv.decode(buf, charset)
            } catch {
              bodyStr = buf.toString('utf-8')
            }
          } else {
            bodyStr = buf.toString('utf-8')
          }
          forward(`[crawler] ← ${res.statusCode ?? 0}  ${dt}ms  body=${buf.length}B  charset=${charset}  hops=${redirectCount}`)
          resolve({ ok: true, status: res.statusCode ?? 0, body: bodyStr })
        })
      }
    )
    req.on('timeout', () => req.destroy(new Error(`请求超时（${ms}ms）`)))
    req.on('error', (err) => {
      const dt = Date.now() - t0
      forward(`[crawler] ✗ ERROR  ${err.message}  after ${dt}ms`)
      resolve({ ok: false, error: err.message })
    })
    req.end()
  })

  const fetchResult = await fetchOnce(parsed, 0)

  if (!fetchResult.ok) {
    return { ok: false, error: fetchResult.error }
  }

  // —— 空 selector：跳过 cheerio，整个 body 当作一条 html 结果 ——
  if (!sel) {
    const results: unknown[] = [fetchResult.body]
    forward(`[crawler] ✓ empty selector → full body as 1 result  dt=${Date.now() - t0}ms`)
    return {
      ok: true,
      status: fetchResult.status,
      count: 1,
      results,
      rawHtml: includeRawHtml ? fetchResult.body : undefined
    }
  }

  // —— cheerio 解析 ——
  let $: cheerio.CheerioAPI
  try {
    $ = cheerio.load(fetchResult.body)
  } catch (err) {
    return { ok: false, error: `HTML 解析失败：${err instanceof Error ? err.message : String(err)}` }
  }

  let matches: cheerio.Cheerio<any>
  try {
    matches = $(sel)
  } catch (err) {
    return { ok: false, error: `CSS 选择器语法错误：${err instanceof Error ? err.message : String(err)}` }
  }

  const results: unknown[] = []
  const attrKey = attrName?.trim() ?? ''
  matches.each((_, el) => {
    let val: unknown
    switch (extractMode) {
      case 'text':
        val = $(el).text().trim()
        break
      case 'html': {
        const inner = $(el).html()
        val = inner ?? ''
        break
      }
      case 'attr':
        val = $(el).attr(attrKey) ?? ''
        break
    }
    results.push(val)
  })

  forward(`[crawler] ✓ matched ${results.length} elements  dt=${Date.now() - t0}ms`)

  return {
    ok: true,
    status: fetchResult.status,
    count: results.length,
    results,
    rawHtml: includeRawHtml ? fetchResult.body : undefined
  }
})

/** 目标目录下已存在同名文件时，返回加数字后缀的不冲突文件名 */
function resolveNonCollidingName(dir: string, fileName: string): string {
  if (!existsSync(join(dir, fileName))) return fileName
  const ext = extname(fileName)
  const stem = fileName.slice(0, fileName.length - ext.length)
  let i = 1
  while (true) {
    const candidate = `${stem}_${i}${ext}`
    if (!existsSync(join(dir, candidate))) return candidate
    i++
  }
}

/**
 * 字符串截断工具：超过 max 字符时截掉尾部加 "…(+N chars)"。
 * 只给日志用——header/body 可能几百 KB，原样打出来终端受不了。
 */
function truncate(str: string, max: number): string {
  if (str.length <= max) return str
  return `${str.slice(0, max)}…(+${str.length - max} chars)`
}

/** 从 Content-Type 推断图片扩展名（不带点），识别不到时默认 png */
function imageExtFromContentType(contentType: string): string {
  switch (contentType.toLowerCase()) {
    case 'image/jpeg':
    case 'image/jpg': return 'jpg'
    case 'image/png': return 'png'
    case 'image/webp': return 'webp'
    case 'image/gif': return 'gif'
    case 'image/bmp': return 'bmp'
    case 'image/svg+xml': return 'svg'
    case 'image/avif': return 'avif'
    case 'image/tiff':
    case 'image/tif': return 'tiff'
    default: return 'png'
  }
}

/** 从 Content-Type 推断音频扩展名（不带点），识别不到时默认 wav */
function audioExtFromContentType(contentType: string): string {
  switch (contentType.toLowerCase()) {
    case 'audio/mpeg':
    case 'audio/mp3': return 'mp3'
    case 'audio/wav':
    case 'audio/x-wav': return 'wav'
    case 'audio/ogg':
    case 'audio/vorbis': return 'ogg'
    case 'audio/webm': return 'webm'
    case 'audio/flac': return 'flac'
    case 'audio/aac':
    case 'audio/mp4': return 'm4a'
    case 'audio/opus': return 'opus'
    default: return 'wav'
  }
}

// —— 阿里云 OSS 上传 ——

/** 阿里云 OSS 上传 IPC handler。
 *
 * 把 base64 文件内容 + bucket 配置交给主进程，用 ali-oss SDK put 到目标 key，
 * 返回可访问 URL（默认 result.url；若 signUrl=true 则走 signatureUrl 生成带签名的长期链接）。
 *
 * 不走渲染进程直传——ali-oss 是 Node.js SDK，渲染进程没有 node:http。
 * 也不走 preload——preload 设计目标是桥接而非执行重逻辑，且凭证安全边界不变。
 */
ipcMain.handle('oss:upload', async (_e, args: {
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
> => {
  const {
    accessKeyId, accessKeySecret, region, bucket, endpoint,
    objectKey, base64Data, contentType,
    signUrl, signExpires
  } = args

  // —— 参数校验 ——
  if (!accessKeyId?.trim()) return { ok: false, error: 'AccessKeyId 不能为空' }
  if (!accessKeySecret?.trim()) return { ok: false, error: 'AccessKeySecret 不能为空' }
  if (!region?.trim()) return { ok: false, error: 'Region 不能为空（如 oss-cn-hangzhou）' }
  if (!bucket?.trim()) return { ok: false, error: 'Bucket 不能为空' }
  if (!objectKey?.trim()) return { ok: false, error: '对象 Key 不能为空（如 uploads/photo.jpg）' }
  if (!base64Data) return { ok: false, error: '文件内容为空' }

  // base64 解码（去掉可能的 data:xxx;base64, 前缀）
  const pureB64 = base64Data.replace(/^data:[^;]+;base64,/, '')
  let buffer: Buffer
  try {
    buffer = Buffer.from(pureB64, 'base64')
  } catch (err) {
    return { ok: false, error: `base64 解码失败：${err instanceof Error ? err.message : String(err)}` }
  }

  // —— 构造 OSS 客户端 ——
  // ali-oss 默认 endpoint 协议是 http，这里强制走 https（阿里云官方也推荐 https）
  let effectiveEndpoint: string
  if (endpoint?.trim()) {
    // 用户自定义 endpoint：缺协议头时补 https://
    const raw = endpoint.trim()
    effectiveEndpoint = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
  } else {
    // 默认 endpoint：https://{region}.aliyuncs.com
    effectiveEndpoint = `https://${region.trim()}.aliyuncs.com`
  }

  try {
    const client = new OSS({
      region: region.trim(),
      accessKeyId: accessKeyId.trim(),
      accessKeySecret: accessKeySecret.trim(),
      bucket: bucket.trim(),
      endpoint: effectiveEndpoint
    })

    // —— 上传 ——
    const putOptions: Record<string, unknown> = {}
    if (contentType?.trim()) {
      putOptions.headers = { 'Content-Type': contentType.trim() }
    }

    const result = await client.put(objectKey.trim(), buffer, putOptions)
    // result: { name, url, res: { status, headers }, data }

    // —— 生成返回 URL ——
    let url: string
    if (signUrl) {
      const expires = Math.max(60, signExpires ?? 31536000) // 默认 1 年
      url = client.signatureUrl(objectKey.trim(), { expires })
    } else {
      url = result.url
    }

    // 兜底：把 http:// 换成 https://（防止 result.url 里有 http 残留）
    url = url.replace(/^http:\/\//, 'https://')

    return { ok: true, url, objectKey: result.name, etag: result.res.headers.etag }
  } catch (err) {
    // ali-oss 抛的是 Error，message 里通常有 OSS 返回的具体错误码（如 AccessDenied / SignatureDoesNotMatch）
    const msg = err instanceof Error ? err.message : String(err)
    return { ok: false, error: `OSS 上传失败：${msg}` }
  }
})

// —— 阿里云 OSS 文件存在性检查 ——

/** 阿里云 OSS head 检查 IPC handler。
 *
 * 用 ali-oss SDK 的 client.head(objectKey) 判断对象是否存在。
 * HTTP 404 → exists=false；其他 4xx/5xx → ok:false 返回错误；
 * 成功返回 exists=true + 文件元信息（size / lastModified / etag / contentType）。
 */
ipcMain.handle('oss:head', async (_e, args: {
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
> => {
  const { accessKeyId, accessKeySecret, region, bucket, endpoint, objectKey } = args

  // —— 参数校验 ——
  if (!accessKeyId?.trim()) return { ok: false, error: 'AccessKeyId 不能为空' }
  if (!accessKeySecret?.trim()) return { ok: false, error: 'AccessKeySecret 不能为空' }
  if (!region?.trim()) return { ok: false, error: 'Region 不能为空（如 oss-cn-hangzhou）' }
  if (!bucket?.trim()) return { ok: false, error: 'Bucket 不能为空' }
  if (!objectKey?.trim()) return { ok: false, error: '对象 Key 不能为空' }

  // —— 构造 endpoint（和 upload handler 保持一致的策略）——
  let effectiveEndpoint: string
  if (endpoint?.trim()) {
    const raw = endpoint.trim()
    effectiveEndpoint = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
  } else {
    effectiveEndpoint = `https://${region.trim()}.aliyuncs.com`
  }

  try {
    const client = new OSS({
      region: region.trim(),
      accessKeyId: accessKeyId.trim(),
      accessKeySecret: accessKeySecret.trim(),
      bucket: bucket.trim(),
      endpoint: effectiveEndpoint
    })

    const result = await client.head(objectKey.trim())
    // result.res.status === 200
    const headers = result.res.headers ?? {}
    return {
      ok: true,
      exists: true,
      size: headers['content-length'] ? Number(headers['content-length']) : undefined,
      lastModified: headers['last-modified'],
      etag: headers['etag']?.replace(/^"|"$/g, ''),
      contentType: headers['content-type']
    }
  } catch (err: unknown) {
    // 404 → 文件不存在（ali-oss 在 404 时也会抛错）
    const msg = err instanceof Error ? err.message : String(err)
    const status = (err as { status?: number })?.status ?? (err as { code?: string })?.code
    if (status === 404 || /NoSuchKey|404/.test(msg)) {
      return { ok: true, exists: false }
    }
    return { ok: false, error: `OSS head 失败：${msg}` }
  }
})

// —— 阿里云 OSS 下载 ——

/** 阿里云 OSS 下载 IPC handler。
 *
 * 用 ali-oss SDK 的 client.get(objectKey) 把对象内容读出来，Buffer 转 base64
 * 返回给渲染进程。渲染进程拿到 base64 + contentType + objectKey 后可以
 * 构造 Blob → File → FileValue，给下游文件类节点使用。
 *
 * 不走渲染进程直下——ali-oss 是 Node.js SDK，渲染进程没有 node:http。
 */
ipcMain.handle('oss:get', async (_e, args: {
  accessKeyId: string
  accessKeySecret: string
  region: string
  bucket: string
  endpoint?: string
  objectKey: string
}): Promise<
  { ok: true; base64: string; contentType?: string; etag?: string; objectKey: string }
  | { ok: false; error: string }
> => {
  const { accessKeyId, accessKeySecret, region, bucket, endpoint, objectKey } = args

  // —— 参数校验 ——
  if (!accessKeyId?.trim()) return { ok: false, error: 'AccessKeyId 不能为空' }
  if (!accessKeySecret?.trim()) return { ok: false, error: 'AccessKeySecret 不能为空' }
  if (!region?.trim()) return { ok: false, error: 'Region 不能为空（如 oss-cn-hangzhou）' }
  if (!bucket?.trim()) return { ok: false, error: 'Bucket 不能为空' }
  if (!objectKey?.trim()) return { ok: false, error: '对象 Key 不能为空' }

  // —— 构造 endpoint（和 upload handler 保持一致的策略）——
  let effectiveEndpoint: string
  if (endpoint?.trim()) {
    const raw = endpoint.trim()
    effectiveEndpoint = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`
  } else {
    effectiveEndpoint = `https://${region.trim()}.aliyuncs.com`
  }

  try {
    const client = new OSS({
      region: region.trim(),
      accessKeyId: accessKeyId.trim(),
      accessKeySecret: accessKeySecret.trim(),
      bucket: bucket.trim(),
      endpoint: effectiveEndpoint
    })

    const key = objectKey.trim()
    const result = await client.get(key)
    // result: { content: Buffer, res: { status, headers }, meta }

    const buffer: Buffer = result.content
    const headers = result.res?.headers ?? {}

    return {
      ok: true,
      base64: buffer.toString('base64'),
      contentType: headers['content-type'],
      etag: headers['etag']?.replace(/^"|"$/g, ''),
      objectKey: key
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    const status = (err as { status?: number })?.status ?? (err as { code?: string })?.code
    if (status === 404 || /NoSuchKey|404/.test(msg)) {
      return { ok: false, error: '对象不存在（404）' }
    }
    return { ok: false, error: `OSS 下载失败：${msg}` }
  }
})

// —— 数据导出 / 导入 ——

/** 导出 zip 内的目录结构常量 */
const EXPORT_DB_NAME = 'canvasdesk.db'
const EXPORT_FILES_DIR = 'files'
const EXPORT_CONFIG_NAME = 'config.json'
const EXPORT_META_NAME = 'meta.json'

/**
 * 把整个画布 + DB + 文件目录打包成 zip。
 *
 * 导出包结构：
 *   canvasdesk.db          —— 数据库文件（完整节点/边/视口）
 *   files/                 —— 画布目录下的所有文件（原样复制）
 *   config.json            —— 渲染进程 localStorage 配置（已剥离 API Key）
 *   meta.json              —— 版本号 + 导出时间戳
 *
 * 调用时机：用户在 SettingsDialog 点「导出」，渲染进程先弹 save dialog 选路径、
 * 再把剥离后的 configJson 连同 savePath 一起传过来。主进程负责文件层面的打包。
 */
ipcMain.handle('app:exportData', (_e, args: {
  savePath: string
  configJson: string
}): { ok: true } | { ok: false; error: string } => {
  try {
    // 1. 确保 DB 最新状态落盘
    persist()

    // 2. 收集路径
    const userDataDir = app.getPath('userData')
    const dbFilePath = join(userDataDir, 'canvasdesk.db')
    const canvasDir = getCanvasDir()

    // 3. 构建 zip
    const zip = new AdmZip()

    // 3a. DB 文件（必须存在）
    if (!existsSync(dbFilePath)) {
      return { ok: false, error: '数据库文件不存在，无法导出' }
    }
    zip.addLocalFile(dbFilePath, '', EXPORT_DB_NAME)

    // 3b. 画布目录（可能为空——用户还没放任何文件节点）
    if (existsSync(canvasDir)) {
      zip.addLocalFolder(canvasDir, EXPORT_FILES_DIR)
    }

    // 3c. config.json（渲染进程已剥离 API Key）
    zip.addFile(EXPORT_CONFIG_NAME, Buffer.from(args.configJson, 'utf-8'))

    // 3d. meta.json
    const meta = {
      appVersion: app.getVersion(),
      exportedAt: new Date().toISOString(),
      schemaVersion: 1
    }
    zip.addFile(EXPORT_META_NAME, Buffer.from(JSON.stringify(meta, null, 2), 'utf-8'))

    // 4. 写磁盘
    zip.writeZip(args.savePath)
    return { ok: true }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
})

/**
 * 从 zip 导入数据，覆盖 DB + 文件目录，并返回 config.json 给渲染进程写入 localStorage。
 *
 * 关键顺序（不能乱）：
 *   1. 解压 zip → 校验 meta.json schemaVersion → 校验必要文件
 *   2. 备份当前 DB + 画布目录到临时 backupDir（安全网）
 *   3. 停 watcher → close DB
 *   4. 覆盖 DB → 覆盖画布目录 → reopen DB → 重启 watcher
 *   5. 任何步骤失败 → 从 backupDir 恢复旧数据
 *   6. 成功 → 返回 configJson 给渲染进程 + 通知渲染进程 reload
 */
ipcMain.handle('app:importData', async (_e, args: {
  zipPath: string
}): Promise<{ ok: true; configJson: string } | { ok: false; error: string }> => {
  const tmpDir = join(app.getPath('temp'), `canvasdesk-import-${Date.now()}`)
  let backupDir: string | null = null
  importInProgress = true
  try {
    // —— 阶段一：解压 + 校验 ——
    if (!existsSync(args.zipPath)) {
      return { ok: false, error: '导出文件不存在' }
    }
    const zip = new AdmZip(args.zipPath)
    mkdirSync(tmpDir, { recursive: true })
    zip.extractAllTo(tmpDir, true)

    // 校验必要文件
    const extractedDb = join(tmpDir, EXPORT_DB_NAME)
    const extractedConfig = join(tmpDir, EXPORT_CONFIG_NAME)
    if (!existsSync(extractedDb)) {
      rmSync(tmpDir, { recursive: true, force: true })
      return { ok: false, error: '导出文件损坏：缺少 canvasdesk.db' }
    }
    if (!existsSync(extractedConfig)) {
      rmSync(tmpDir, { recursive: true, force: true })
      return { ok: false, error: '导出文件损坏：缺少 config.json' }
    }

    // schemaVersion 校验已废弃（无线上历史版本，备份文件一律兼容导入）

    // —— 阶段二：备份旧数据 ——
    const userDataDir = app.getPath('userData')
    const dbFilePath = join(userDataDir, 'canvasdesk.db')
    const canvasDir = getCanvasDir()

    backupDir = join(app.getPath('temp'), `canvasdesk-backup-${Date.now()}`)
    mkdirSync(backupDir, { recursive: true })
    if (existsSync(dbFilePath)) {
      copyFileSync(dbFilePath, join(backupDir, 'canvasdesk.db'))
    }
    if (existsSync(canvasDir)) {
      const canvasBackup = join(backupDir, 'canvas')
      mkdirSync(canvasBackup, { recursive: true })
      copyDirRecursive(canvasDir, canvasBackup)
    }

    // —— 阶段三：停 watcher + close DB ——
    stopCanvasWatcher()
    closeDatabase()

    // —— 阶段四：覆盖 + 重新打开 ——
    try {
      // 覆盖 DB
      copyFileSync(extractedDb, dbFilePath)

      // 覆盖画布目录
      if (existsSync(canvasDir)) {
        rmSync(canvasDir, { recursive: true, force: true })
      }
      ensureCanvasDir()
      const extractedFilesDir = join(tmpDir, EXPORT_FILES_DIR)
      if (existsSync(extractedFilesDir)) {
        copyDirRecursive(extractedFilesDir, canvasDir)
      }

      // 重新 open DB（await 确保完成）
      const db = await openDatabase()
      storage = new SqliteStorage(db)

      // 重启 watcher
      startCanvasWatcher()
    } catch (innerErr) {
      // 阶段四任何步骤失败 → 恢复旧数据
      console.error('[import] restore failed, rolling back:', innerErr)
      try {
        // 先确保 DB 已 close
        closeDatabase()
        if (backupDir) {
          // 恢复 DB
          const backupDb = join(backupDir, 'canvasdesk.db')
          if (existsSync(backupDb)) {
            copyFileSync(backupDb, dbFilePath)
          }
          // 恢复画布目录
          const backupCanvas = join(backupDir, 'canvas')
          if (existsSync(backupCanvas)) {
            if (existsSync(canvasDir)) {
              rmSync(canvasDir, { recursive: true, force: true })
            }
            copyDirRecursive(backupCanvas, canvasDir)
          }
        }
        // 重新打开 DB
        const db = await openDatabase()
        storage = new SqliteStorage(db)
        startCanvasWatcher()
      } catch (rollbackErr) {
        console.error('[import] rollback also failed:', rollbackErr)
      }
      rmSync(tmpDir, { recursive: true, force: true })
      if (backupDir) rmSync(backupDir, { recursive: true, force: true })
      return {
        ok: false,
        error: `导入失败：${innerErr instanceof Error ? innerErr.message : String(innerErr)}（旧数据已恢复）`
      }
    }

    // —— 阶段五：清理临时文件 + 返回 ——
    // 注意：必须在 rmSync(tmpDir) 之前读取 extractedConfig，否则 tmpDir 被删后 ENOENT
    const configJson = readFileSync(extractedConfig, 'utf-8')
    rmSync(tmpDir, { recursive: true, force: true })
    if (backupDir) rmSync(backupDir, { recursive: true, force: true })

    return { ok: true, configJson }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  } finally {
    importInProgress = false
  }
})

/** 递归复制目录（用 Node fs，保持平台兼容） */
function copyDirRecursive(src: string, dest: string): void {
  const entries = readdirSync(src, { withFileTypes: true })
  for (const entry of entries) {
    const srcPath = join(src, entry.name)
    const destPath = join(dest, entry.name)
    if (entry.isDirectory()) {
      mkdirSync(destPath, { recursive: true })
      copyDirRecursive(srcPath, destPath)
    } else {
      copyFileSync(srcPath, destPath)
    }
  }
}

// —— Dialog 代理（contextIsolation 下渲染进程拿不到 dialog 模块） ——

/** 渲染进程请求弹出 Save File dialog，返回用户选的路径（取消则返回 null） */
ipcMain.handle('dialog:showSave', async (_e, args: {
  title?: string
  defaultPath?: string
  filters?: Array<{ name: string; extensions: string[] }>
}): Promise<string | null> => {
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
  const result = await dialog.showSaveDialog(win!, {
    title: args.title ?? '导出数据',
    defaultPath: args.defaultPath,
    filters: args.filters
  })
  return result.canceled ? null : result.filePath
})

/** 渲染进程请求弹出 Open File dialog（选 zip），返回用户选的路径（取消则返回 null） */
ipcMain.handle('dialog:showOpen', async (_e, args: {
  title?: string
  filters?: Array<{ name: string; extensions: string[] }>
}): Promise<string | null> => {
  const win = BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows()[0]
  const result = await dialog.showOpenDialog(win!, {
    title: args.title ?? '导入数据',
    properties: ['openFile'],
    filters: args.filters
  })
  if (result.canceled || result.filePaths.length === 0) return null
  return result.filePaths[0]
})

// —— 系统通知代理 ——
// 渲染进程（如 HumanReviewNode 入队时）通过 preload 调此 handler，
// 由主进程用 Electron Notification 模块发 macOS / Windows 系统级通知。
// 不走 renderer 的 Web Notification API：保持和项目其他 IPC 代理风格一致，
// 未来可在此集中控制「前台窗口不打扰」、「多个待审核项合并成一条」等策略。
ipcMain.handle('notification:show', (_e, args: {
  title: string
  body: string
  /** 可选：点击通知时 focus 这个画布窗口并把该节点居中 */
  canvasId?: string
  /** 可选：和 canvasId 配合，通知点击时 renderer 把该节点滚到画布中心 */
  nodeId?: string
}): { ok: true } | { ok: false; error: string } => {
  try {
    const title = String(args.title ?? '')
    const body = String(args.body ?? '')
    if (!title) return { ok: false, error: 'title 不能为空' }

    // 前台窗口 focused 时不弹——用户正在看界面，系统通知反而打扰
    const focused = BrowserWindow.getFocusedWindow()
    if (focused && !focused.isMinimized()) {
      return { ok: true }
    }

    if (!Notification.isSupported()) {
      return { ok: false, error: '当前平台不支持系统通知' }
    }

    const n = new Notification({ title, body, silent: false })

    const targetCanvasId = args.canvasId
    const targetNodeId = args.nodeId

    // 点击通知 → focus 对应画布窗口 + 推事件让 renderer 把节点滚到中心
    n.on('click', () => {
      // 防重入：macOS 上同一个 app 可能有多个 Notification 实例同时响应一次点击，
      // 这里加锁确保只有第一个 handler 真正执行逻辑，后续的直接跳过。
      if (notificationClickInFlight) {
        console.warn('[Notification] click handler skipped — another handler already in flight')
        return
      }
      notificationClickInFlight = true
      console.log(`[Notification] click fired: canvasId=${targetCanvasId}, nodeId=${targetNodeId}, windows=${BrowserWindow.getAllWindows().length}, canvasWindows=${canvasWindows.size}`)

      try {
        // macOS 上系统通知点击有时会把焦点给到错误的 Electron 实例（多个 dev 跑的 Electron 项目
        // 共享通知分发通道的经典坑）。用 steal: true 强制把焦点夺回到自己身上。
        app.focus({ steal: true })

        if (targetCanvasId) {
          const win = canvasWindows.get(targetCanvasId)
          if (win && !win.isDestroyed()) {
            if (win.isMinimized()) win.restore()
            win.show()
            win.focus()
            // 告诉 renderer 把这个节点滚到中心
            if (targetNodeId) {
              win.webContents.send('app:focusNode', { nodeId: targetNodeId })
            }
          } else {
            // 窗口还没开（多画布场景），开一个
            console.log(`[Notification] target win not found, creating new window for canvasId=${targetCanvasId}`)
            createWindow(targetCanvasId)
            // 新开窗口会重建 Scene，on('ready-to-show') 时 renderer 还没准备好，
            // 延迟一下再推，让窗口先 load + 完成初始渲染
            setTimeout(() => {
              const w = canvasWindows.get(targetCanvasId)
              if (w && !w.isDestroyed() && targetNodeId) {
                w.webContents.send('app:focusNode', { nodeId: targetNodeId })
              }
            }, 1500)
          }
        }
      } finally {
        // 异步部分（setTimeout）不解锁——锁到主同步逻辑完成即可，后续的 setTimeout 不会再触发新的 click
        // 解锁在 tick 末尾，让同一事件循环内可能触发的重复 click 都被拦住
        setTimeout(() => { notificationClickInFlight = false }, 2000)
      }
    })

    n.show()
    return { ok: true }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  }
})

// —— 飞书长连接（给 FeishuReceiveNode 用）——
ipcMain.handle('feishu:start', async (_e, args: { appId: string; appSecret: string }) => {
  return startFeishu(args.appId, args.appSecret)
})
ipcMain.handle('feishu:stop', () => {
  stopFeishu()
})
ipcMain.handle('feishu:status', () => {
  return getFeishuStatus()
})
// —— 飞书上传图片（给 FeishuSendNode 发送图片消息用）——
ipcMain.handle('feishu:uploadImage', async (_e, args: {
  appId: string
  appSecret: string
  fileName: string
  buffer: ArrayBuffer
}) => {
  return uploadFeishuImage(args)
})

// —— 查询 ffmpeg 编码器可用性（renderer 发送前弹窗确认用）——
ipcMain.handle('feishu:getFfmpegStatus', () => {
  return getFfmpegStatus()
})

// —— 飞书文件类消息一站式发送（内部自动 ffmpeg 转码 + 上传 + 发送）——
ipcMain.handle('feishu:sendFile', async (_e, args: {
  appId: string
  appSecret: string
  receiveId: string
  receiveIdType: 'chat_id' | 'open_id' | 'user_id' | 'union_id' | 'email'
  kind: 'file' | 'audio' | 'media'
  fileName: string
  buffer: ArrayBuffer
  durationMs?: number
}) => {
  return sendFeishuFilePipeline(args)
})

// —— 飞书发送卡片消息（MultiModalValue → interactive）——
ipcMain.handle('feishu:sendCard', async (_e, args: {
  appId: string
  appSecret: string
  receiveId: string
  receiveIdType: 'chat_id' | 'open_id' | 'user_id' | 'union_id' | 'email'
  parts: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; fileName: string; buffer: ArrayBuffer }
  >
}) => {
  return sendFeishuCardPipeline(args)
})

// —— 飞书发送消息（给 FeishuSendNode / HumanReviewNode 用）——
ipcMain.handle('feishu:send', async (_e, args: {
  appId: string
  appSecret: string
  receiveId: string
  receiveIdType: 'chat_id' | 'open_id' | 'user_id' | 'union_id' | 'email'
  msgType: 'text' | 'image' | 'file' | 'audio' | 'media' | 'interactive'
  text?: string
  imageKey?: string
  fileKey?: string
  cardJson?: string
}) => {
  return sendFeishuMessage(args)
})

// —— 飞书更新已发送消息（卡片按钮点击后把按钮卡替换成已处理状态卡）——
ipcMain.handle('feishu:update', async (_e, args: {
  appId: string
  appSecret: string
  messageId: string
  msgType?: 'text' | 'interactive' | 'image' | 'file' | 'audio' | 'media'
  content: string
}) => {
  return updateFeishuMessagePipeline(args)
})

// —— BrowserNode 视频录制 ——

ipcMain.handle('browser:checkFfmpeg', () => {
  const info = checkBrowserFfmpeg()
  // eslint-disable-next-line no-console
  console.log('[IPC browser:checkFfmpeg] →', info)
  return info
})

ipcMain.handle('browser:startRecord', (event, args: { wcId: number; width: number; height: number; fps?: number; includeAudio?: boolean }) => {
  // eslint-disable-next-line no-console
  console.log('[IPC browser:startRecord] →', args)
  const r = startBrowserRecord(args, event.sender)
  // eslint-disable-next-line no-console
  console.log('[IPC browser:startRecord] ←', r)
  return r
})

ipcMain.handle('browser:stopRecord', async (_e, wcId: number) => {
  // eslint-disable-next-line no-console
  console.log('[IPC browser:stopRecord] → wcId=', wcId)
  const r = await stopBrowserRecord(wcId)
  // eslint-disable-next-line no-console
  console.log('[IPC browser:stopRecord] ←', JSON.stringify(r).slice(0, 300))
  return r
})

ipcMain.handle('browser:audioChunk', (_e, wcId: number, base64: string) => {
  appendBrowserAudioChunk(wcId, base64)
})

ipcMain.handle('browser:markAudioDone', (_e, wcId: number) => {
  markBrowserAudioDone(wcId)
})

ipcMain.handle('browser:isRecording', (_e, wcId: number) => {
  const r = isBrowserRecording(wcId)
  // eslint-disable-next-line no-console
  console.log('[IPC browser:isRecording] wcId=', wcId, '→', r)
  return r
})

app.whenReady().then(async () => {
  electronApp.setAppUserModelId('com.canvasdesk.app')

  // 画布文件目录：文稿/CanvasDesk/我的画布/{canvasId}/
  // 先做旧版根目录文件迁移（v1 → v2），再确保 default 子目录存在
  migrateLegacyRootFiles()
  ensureCanvasDir('default')

  // 数据库：启动时打开（读磁盘 / 新建 + 建表）
  const db = await openDatabase()
  storage = new SqliteStorage(db)

  registerIpcHandlers()
  registerLocalModelIpcHandlers()

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  createAppropriateWindow()
  startCanvasWatcher()
  // 构建系统应用菜单（含「设置」入口，macOS 显示在屏幕顶部菜单栏）
  // 此时用的是英文兜底文案，渲染进程就绪后会推来当前语言的文案并触发重建
  buildApplicationMenu()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createAppropriateWindow()
  })
})

app.on('window-all-closed', () => {
  stopCanvasWatcher()
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('before-quit', () => {
  stopCanvasWatcher()
  disposeFeishu()
  cleanupLocalModels()
  closeDatabase()
})
