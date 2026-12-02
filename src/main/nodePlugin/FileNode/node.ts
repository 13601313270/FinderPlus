import { StringValue } from '../../engine/data/StringValue'
import { FileValue } from '../../engine/data/FileValue'
import { bytesToBase64 } from '../../engine/data/base64'
import { OutputPort } from '../../engine/port/OutputPort'
import { InputPort } from '../../engine/port/InputPort'
import { Node } from '../../engine/node/Node'
import type { LocalizedText } from '../../../shared/language'

/** 所有 FileNode 子类共用的「文件输出」端口 15 语言标签 */
export const FILE_PORT_LABEL: LocalizedText = {
  zh: '文件',
  en: 'File',
  ja: 'ファイル',
  ko: '파일',
  es: 'Archivo',
  ar: 'ملف',
  fr: 'Fichier',
  pt: 'Ficheiro',
  ru: 'Файл',
  hi: 'फ़ाइल',
  id: 'Berkas',
  de: 'Datei',
  vi: 'Tệp',
  tr: 'Dosya',
  it: 'File'
}

/** FileNode 文件输入端口的默认 label（"写入数据" 语义：往节点里替换/写入新文件） */
const FILE_IN_WRITE_LABEL: LocalizedText = {
  zh: '写入数据',
  en: 'Write Data',
  ja: 'データを書き込む',
  ko: '데이터 쓰기',
  es: 'Escribir datos',
  ar: 'كتابة البيانات',
  fr: 'Écrire des données',
  pt: 'Gravar dados',
  ru: 'Запись данных',
  hi: 'डेटा लिखें',
  id: 'Tulis Data',
  de: 'Daten schreiben',
  vi: 'Ghi dữ liệu',
  tr: 'Veri yaz',
  it: 'Scrivi dati'
}

/**
 * 文件节点抽象基类：管理"已选中的文件"这一层共同状态。
 *
 * 子类需要自己声明：
 * - type（节点类型标识，如 'txt-file'）
 * - static acceptsExtension(ext): boolean —— 判断本节点类是否承接给定后缀。
 *   后缀已经过 resolveByExtension 归一化（小写、以点开头，如 '.txt'），
 *   子类直接按自己的规则返回 true/false 即可。
 * - 输出端口形状（不同文件类型输出不同 Value：txt 输出 StringValue，
 *   图片输出 FileValue 等）。基类统一提供 pathOutput（文件绝对路径，string），
 *   所有文件节点共用；其余业务端口由子类自己声明，并在构造时
 *   `this.addOutput(this.pathOutput)` 把路径端口挂上（挂在末尾，端口顺序更自然）
 * - 子类自己的值 commit 逻辑（放 render.vue 或子类自身的业务方法里，
 *   基类不依赖任何 preload API，保持对渲染端透明）
 * - 文件数据输入端口：accepts 用子类自己的文件 Value 类型声明一个 InputPort
 *   （如 TxtFileNode 用 TxtFileValue），再在构造时 `this.bindFileInput(port)` 注册。
 *   基类据此统一处理"收到文件 → 删旧副本 → 新文件落盘 → 重读内容"的替换流程
 * - reloadFileContent()：文件被替换后重读内容并 commit 业务端口；
 *   基类空实现，需要重读的子类 override
 *
 * 文件选择动作在 render.vue 里完成（渲染端有 window.fileApi preload），
 * 选好后调基类的 setFile 把文件名写回节点，基类负责持久化 fileName、
 * 并触发 notifyChanged。子类的业务层（如读文件内容、commit 输出端口）
 * 由 render.vue 在 setFile 之后串联调用。
 */
export abstract class FileNode extends Node {
  /** 判断是否承接给定后缀。子类 override 实现自己的匹配逻辑；默认 false 不接任何 */
  static acceptsExtension(_ext: string): boolean {
    return false
  }

  /** 当前已选文件名（相对于画布目录）；空串表示未选 */
  protected fileNameValue = ''

  /** 文件字节大小；未选时为 0 */
  protected fileSizeValue = 0

  /**
   * 本节点产出的 FileValue 子类。由子类构造函数通过 super(id, XxxFileValue) 传入，
   * 构造后作为实例属性对外暴露。基类据此创建 fileOutput 端口，子类不再重复声明。
   */
  readonly fileValueClass: typeof FileValue

  /**
   * 文件数据输出端口。基类统一创建（端口 id 'file'、标签 FILE_PORT_LABEL、valueClass 来自 fileValueClass），
   * 子类只需在 super() 里传对文件类型即可，不再重复声明端口本身。
   */
  readonly fileOutput: OutputPort<FileValue>

  /** 文件路径输出：画布目录下的绝对路径（string），所有文件节点共用 */
  readonly pathOutput = new OutputPort('path', StringValue, {
    zh: '路径',
    en: 'Path',
    ja: 'パス',
    ko: '경로',
    es: 'Ruta',
    ar: 'مسار',
    fr: 'Chemin',
    pt: 'Caminho',
    ru: 'Путь',
    hi: 'पथ',
    id: 'Jalur',
    de: 'Pfad',
    vi: 'Đường dẫn',
    tr: 'Yol',
    it: 'Percorso'
  })

  /** 文件数据输入端口：只接受本节点 fileValueClass 类型的文件，收到即替换本节点文件 */
  readonly fileInput: InputPort

  /** 文件被输入端口替换的次数。同名文件替换时 fileName 不变，UI 靠它感知内容已换 */
  protected fileRevisionValue = 0

  /** 文件变化监听的取消订阅函数。由 onReady 注册，beforeDestroy 注销 */
  private fileChangeUnsubscribe?: () => void

  constructor(id: string, fileValueClass: typeof FileValue) {
    super(id)
    this.fileValueClass = fileValueClass
    this.fileOutput = new OutputPort('file', fileValueClass, FILE_PORT_LABEL)
    this.addOutput(this.fileOutput)
    this.addOutput(this.pathOutput)
    this.fileInput = new InputPort('file-in', {
      accepts: [fileValueClass],
      label: FILE_IN_WRITE_LABEL
    })
    this.addInput(this.fileInput)
  }

  /**
   * 文件节点共用的右键菜单项：追加「在 Finder 中查看」。
   * 只有已选中文件时才出现，插到「删除节点」之前。
   */
  override contextMenuItems() {
    const items = super.contextMenuItems()
    if (this.hasFile) {
      // @ts-ignore — 见 commitPath 的说明：运行时 window.fileApi 一定存在
      const openFolderItem = {
        id: 'showInFolder',
        label: '在 Finder 中查看',
        run: async () => {
          if (!this.fileNameValue) return
          // @ts-ignore — 见 commitPath 的说明：运行时 window.fileApi 一定存在
          const result = await window.fileApi.showItemInFolder(this.fileNameValue)
          if (!result.ok) {
            console.warn('[FileNode] 打开文件所在目录失败：', this.fileNameValue, result.error)
          }
        }
      }
      // 手动重新读取文件内容（兜底：外部编辑器改了文件但 fs.watch 没触发时用）
      const reloadItem = {
        id: 'reloadFile',
        label: '重新读取文件',
        run: async () => {
          await this.reloadFileContent()
          this.completeRun()
        }
      }
      // 插到 delete（danger=true）之前，避免危险操作堆在中间
      const deleteIdx = items.findIndex((it: { danger?: boolean }) => it.danger)
      if (deleteIdx >= 0) {
        items.splice(deleteIdx, 0, openFolderItem, reloadItem)
      } else {
        items.push(openFolderItem, reloadItem)
      }
    }
    return items
  }

  get fileName(): string {
    return this.fileNameValue
  }

  get fileRevision(): number {
    return this.fileRevisionValue
  }

  get fileSize(): number {
    return this.fileSizeValue
  }

  /** 是否已选中文件（fileName 非空才算选中）。用于判断是否启用"拖出外部"能力 */
  get hasFile(): boolean {
    return this.fileNameValue.length > 0
  }

  /** 写入已选文件状态。render.vue 调完 IPC 后用这个回写节点 */
  setFile(fileName: string, fileSize: number): void {
    if (fileName === this.fileNameValue) return
    this.fileNameValue = fileName
    this.fileSizeValue = fileSize
    void this.commitPath()
    // 主动补读文件内容并 commit 业务输出端口。replaceFile 里显式调了，
    // setFile 也必须调——否则新拖入/新选的文件，输出端口要等 render.vue 的 watch 才能补上，
    // minimized 态 render.vue 不渲染就永远补不上。
    // reloadFileContent 完成后再 notifyChanged，确保渲染层收到变更时数据已就绪
    void this.reloadFileContent().then(() => { this.notifyChanged() })
  }

  /**
   * 把文件绝对路径 commit 到 pathOutput。
   * 文件名的相对路径要经主进程拼成绝对路径（渲染端拿不到真实磁盘路径），
   * 所以是异步的；等待期间文件名若又被改（重新选文件），过期结果直接丢弃。
   */
  async commitPath(): Promise<void> {
    const fileName = this.fileNameValue
    if (!fileName) {
      this.pathOutput.commit(new StringValue(''))
      return
    }
    try {
      // @ts-ignore — 同 beforeDestroy：tsconfig.node.json 编译本文件时不带 preload 的 Window 扩展，
      // 但运行时本文件只在 renderer 里执行，window.fileApi 一定存在
      const fullPath = await window.fileApi.getFullPath(fileName)
      if (fileName !== this.fileNameValue) return
      this.pathOutput.commit(new StringValue(fullPath))
    } catch (err) {
      console.warn('[FileNode] 解析文件路径失败：', fileName, err)
    }
  }

  /**
   * 拖入文件落点命中本节点时被调用。基类默认不劫持；
   * 子类（如文件内容接收节点）想接管拖入文件时 override 为接收逻辑即可。
   * @param fileName 拖入文件的文件名（相对于画布目录）
   * @param size 文件字节大小
   * @returns 是否成功接收文件（true 会触发 setFile 写回节点）
   */
  isPositionAcceptFileDrop(_relativeX: number, _relativeY: number): boolean {
    return false
  }

  /** 拖入文件 drop 提交。基类不劫持任何文件；子类想接管时 override 为接收逻辑即可。 */
  onFileDrop(_sourcePath: string): void {
    // 默认不处理
  }

  inputPortReceiveValue(ports: InputPort[]): void {
    if (!ports.includes(this.fileInput)) return
    const [value] = this.fileInput.value
    if (value instanceof FileValue && !value.isNull) {
      void this.replaceFile(value.file!)
      this.completeRun()
    }
  }

  /**
   * 用新文件替换本节点当前文件：先删掉画布目录里的旧副本，再把新 File 落盘并挂上。
   * 落盘后交给 reloadFileContent 重读内容并 commit 业务端口。
   */
  private async replaceFile(file: File): Promise<void> {
    try {
      const previousName = this.fileNameValue
      if (previousName) {
        try {
          // @ts-ignore — 见 commitPath 的说明：只在 renderer 里执行，window.fileApi 一定存在
          await window.fileApi.delete(previousName)
        } catch (err) {
          // 旧副本可能已被用户手动删了，不影响替换
          console.warn('[FileNode] 删除旧文件失败：', previousName, err)
        }
      }

      const base64 = bytesToBase64(new Uint8Array(await file.arrayBuffer()))
      // @ts-ignore
      const { fileName, size } = await window.fileApi.writeBuffer(file.name, base64)

      // 直接写字段而不走 setFile：新旧文件同名时 setFile 会提前 return，状态刷不出来
      this.fileNameValue = fileName
      this.fileSizeValue = size
      this.fileRevisionValue += 1
      void this.commitPath()

      await this.reloadFileContent()
      this.notifyChanged()
    } catch (err) {
      console.warn('[FileNode] 替换文件失败：', file.name, err)
    }
  }

  /**
   * 新文件已落到磁盘后，子类重读内容并 commit 自己的业务端口。
   * 基类默认什么都不做，需要重读内容的子类（txt / 图片 / 通用文件）override。
   */
  // async reloadFileContent(): Promise<void> { }
  async reloadFileContent(): Promise<void> {
    if (!this.fileName) return
    try {
      const base64 = await window.fileApi.readBinary(this.fileName)
      this.setContent(base64)
      setTimeout(() => {
        if (this.containerNode) {
          this.containerNode.onChildReady(this)
        }
      }, 0)
    } catch (err) {
      console.warn('[TxtFileNode] 读取替换后的文件失败：', this.fileName, err)
    }
  }

  abstract setContent(base64: string): void;

  /**
   * 画布启动就绪时：注册文件系统变化监听。
   * 外部编辑器改了磁盘文件 → 自动 bump revision + 调 reloadFileContent 让子类 commit 端口。
   * 所有 FileNode 子类共用，子类 override onReady 时先调 super.onReady()。
   */
  override onReady(): void {
    if (!this.fileNameValue) return
    // @ts-ignore — 只在 renderer 里执行，window.fileApi / getCurrentCanvasId 一定存在
    const myCanvasId = window.getCurrentCanvasId()
    // @ts-ignore
    this.fileChangeUnsubscribe = window.fileApi.onChanged(async ({ canvasId, fileName }) => {
      // 跨画布变化不关心
      if (canvasId !== myCanvasId) return
      // 不是我的文件（fileName 可能在 replaceFile 里被换了）
      if (fileName !== this.fileNameValue) return
      this.fileRevisionValue += 1
      await this.reloadFileContent()
      this.notifyChanged()
    })
  }

  getSaveDataByState(): Record<string, unknown> {
    return { ...super.getSaveDataByState(), fileName: this.fileNameValue, fileSize: this.fileSizeValue }
  }

  initStateBySaveData(state: Record<string, unknown>): void {
    super.initStateBySaveData(state)
    const name = typeof state.fileName === 'string' ? state.fileName : ''
    if (!name) return
    // 只恢复文件名和大小；内容由子类 onReady / reloadFileContent 从磁盘补读
    this.fileNameValue = name
    const size = typeof state.fileSize === 'number' ? state.fileSize : 0
    this.fileSizeValue = size
    // 恢复后补一次路径 commit：边重建时 EdgeBinder 会把端口当前值补给下游
    void this.commitPath()
  }

  /**
   * 删除节点前：先注销文件变化监听，再删磁盘上的文件副本。
   * 空文件不调 IPC，省一次开销。
   */
  override async beforeDestroy(): Promise<void> {
    // 先注销文件变化监听——文件可能被删了，别让回调再触发 reload
    this.fileChangeUnsubscribe?.()
    this.fileChangeUnsubscribe = undefined
    if (this.fileNameValue) {
      try {
        // @ts-ignore — tsconfig.node.json 编译本文件时不把 preload 的 Window 扩展带进来，
        // 但运行时本文件只在 renderer 里执行，window.fileApi 一定存在
        await window.fileApi.delete(this.fileNameValue)
      } catch (err) {
        // 文件可能已被用户手动删了，静默忽略——节点本身还是要删的
        console.warn('[FileNode] 删除文件失败：', this.fileNameValue, err)
      }
    }
  }

  /**
   * 复制节点时：同时复制磁盘上的文件副本，避免两个节点指向同一个文件。
   * 复制走 getFullPath → copyPath（主进程内部 resolveNonCollidingName 处理重名），
   * 最后把新的 fileName / fileSize 替换进 state 供 initStateBySaveData 恢复。
   * 文件复制失败时降级为返回原 state（新节点仍指向原文件，避免中断复制流程）。
   */
  override async modifyStateDataBeforeCopy(state: Record<string, unknown>): Promise<Record<string, unknown>> {
    if (!this.fileNameValue) return state
    try {
      // @ts-ignore — renderer 里 window.fileApi 一定存在，见 commitPath 注释
      const fullPath = await window.fileApi.getFullPath(this.fileNameValue)
      // @ts-ignore
      const { fileName, size } = await window.fileApi.copyPath(fullPath)
      return { ...state, fileName, fileSize: size }
    } catch (err) {
      console.warn('[FileNode] 复制节点时文件复制失败，降级为共用原文件：', this.fileNameValue, err)
      return state
    }
  }
}
