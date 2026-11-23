import type { Language } from '../types'

/**
 * 简体中文词条。
 *
 * 结构由 ../types 的 Language 契约强制约束（中文自己也不例外）：
 * 少 key / 多 key / 拼错 key 都会在 typecheck 阶段报错。
 */
const zh: Language = {
  app: {
    settings: '设置',
    help: '帮助',
    fileMenu: '文件'
  },
  menu: {
    view: '视图',
    viewReload: '刷新画布',
    viewToggleDevTools: '切换开发者工具'
  },
  settingsDialog: {
    title: '设置',
    close: '关闭（Esc）',
    language: '语言',
    languageHint: '选择界面语言，修改后自动保存。',
    transferTitle: '数据迁移',
    transferHint: '把当前画板连同所有文件打包导出，或在新电脑上从备份恢复。',
    export: '导出…',
    import: '导入…',
    exportSuccess: '导出成功。',
    importSuccess: '导入成功，请重启应用以加载画板。',
    exportKeyHint: '出于安全考虑，API Key 不会被导出。新电脑上需要重新填写。',
    importConfirmTitle: '导入会覆盖现有数据',
    importConfirmBody: '导入将用备份覆盖当前画板、文件和设置，且无法撤销。确定继续？',
    onboardingSection: '新手引导',
    onboardingHint: '再看一遍 Finder+ 的基本操作流程：拖入文件、连接节点。',
    onboardingRestart: '重新观看新手引导',
    clearSection: '画布操作',
    clearHint: '一键清空画布上所有节点和连线。画布目录下的文件不会被删除。',
    clearButton: '清空画布',
    clearConfirmTitle: '确定清空画布？',
    clearConfirmBody: '这将移除画布上的所有节点和连线，且无法撤销。画布目录下的文件不会被删除。继续？',
    clearSuccess: '画布已清空。',
    clearAlreadyEmpty: '画布已经是空的了',

    // 侧边栏分类
    groupGeneral: '通用',
    groupAppearance: '外观',
    groupCloudAI: "云端 AI 服务商",
    groupLocalLLM: "本地 AI 模型",
    groupLLM: '大语言模型设置',
    groupImage: '生图模型',

    groupNodes: '节点调色板',

    groupCanvases: "我的画布",

    // 外观主题设置
    appearanceTitle: '画布外观主题',
    appearanceHint: '自定义画布背景、连线和节点边框的颜色。修改后即时生效并自动保存。',
    themeCanvasBg: '画布背景色',
    themeCanvasDot: '背景点点色',
    themeEdgeLine: '连线颜色',
    themeNodeBorder: '节点边框颜色',
    themeReset: '恢复默认配色',

    // LLM / 文生图 section 标题与提示（原硬编码）
    llmTitle: '大语言模型 API Key',
    llmHint: '在此配置各服务商的 API Key。每个 LLM 节点可独立选择使用哪个服务商和模型。',
    imageTitle: '文生图 API Key',
    imageHint: '在此配置图像生成服务商的 API Key。每个文生图节点可独立选择使用哪个服务商和模型。',

    // 按钮（原硬编码）
    save: '保存',
    clear: '清除',
    saved: '已保存',
    showKey: '显示密钥',
    hideKey: '隐藏密钥',
    canvasesTitle: "我的画布",
    canvasesHint: "这里列出了所有画布及其基本信息。点击「打开」会在新窗口中打开该画布，多个窗口可以并行操作。",
    canvasesLoading: "加载中…",
    canvasesEmpty: "还没有画布。使用顶部画布选择器的「新建画布…」来创建。",
    canvasBadgeDefault: "默认",
    canvasBadgeCurrent: "当前画布",
    canvasNodeStat: "节点",
    canvasEdgeStat: "连线",
    canvasFileStat: "文件",
    canvasLastModified: "最后修改",
    canvasBtnOpen: "打开",
    canvasBtnOpenFolder: "打开文件夹",
    canvasBtnRename: "重命名",
    canvasBtnDelete: "删除",
    canvasRenamePrompt: "重命名画布：",
    canvasRenameFailed: "重命名失败",
    canvasOnlyOneTitle: "只剩这一个画布了",
    canvasOnlyOneBody: "不能删除最后一个画布，改为清空所有内容？\n\n画布：{name}",
    canvasDeleteConfirmTitle: "确定要删除画布吗？",
    canvasDeleteConfirmBody: "画布中的节点、连线和文件都会被删除，且无法恢复。\n\n画布：{name}",
    canvasDeleteFailed: "删除失败",

    // 节点调色板设置
    nodesTitle: '节点调色板',
    nodesHint: '取消勾选的节点类型不会在调色板中展示。画布上已有的该类型节点不受影响。',
    nodesHiddenCount: '当前隐藏了 {count} 种节点。',
    nodesShowAll: '全部显示',

    // 浏览器身份
    groupBrowser: '浏览器身份',
    browserTitle: '浏览器身份管理',
    browserHint: '每个身份是一套独立的浏览器会话（Cookie、登录态等）。多个浏览器节点可以共享同一个身份，也可以各自独立。',
    browserAddBtn: '新建身份',
    browserAddPrompt: '请输入身份名称：',
    browserRenamePrompt: '重命名身份：',
    browserEmpty: '还没有浏览器身份。点击「新建身份」创建一个。',
    browserUsage: '被 {count} 个浏览器节点使用',
    browserRenameBtn: '重命名',
    browserDeleteBtn: '删除',
    browserDeleteConfirmTitle: '确定删除身份？',
    browserDeleteConfirmBody: '删除后，这个身份的所有浏览器数据（Cookie、登录态等）也会被一并清除，且无法恢复。确定要删除「{name}」吗？',
    browserDeleteConfirmBodyWithNodes: '删除后，「{name}」的所有浏览器数据（Cookie、登录态等）也会被清除。\n\n当前有 {count} 个浏览器节点正在使用这个身份，删除后它们会自动切换为独立模式。\n\n确定继续？',
  },
  helpCenter: {
    title: '帮助中心',
    close: '关闭（Esc）',
    loading: '加载中…',
    empty: '暂无可查看的帮助文档',
    pickNode: '请从左侧选择一个节点',
    groupNodes: '节点类型介绍',
    about: '关于 Finder+'
  },
  helpDialog: {
    title: '使用说明',
    close: '关闭（Esc）'
  },
  nodeHeader: {
    dragHint: '拖动节点',
    helpTitle: '使用说明'
  },
  minimap: {
    dragToMove: '拖动以移动小地图',
    expand: '展开小地图',
    collapse: '折叠小地图',
    zoomIn: '放大',
    zoomOut: '缩小',
    reset: '复位'
  },
  palette: {
    addNode: '添加节点',
    searchPlaceholder: '搜索节点…',
    noResult: '没有匹配的节点',
    nodeHelp: '查看该节点的使用说明',
    paletteSettings: '调色板设置…',
    more: '更多组件…',
    less: '收起常用组件'
  },
  connection: {
    selfLoop: '同一个节点的端口之间不能连线',
    failed: '连接失败：{reason}',
    alreadyBound: '这两个端口已经连上了',
    kindNotAllowed: '类型不匹配：这个输入端口不接受该类型',
    singlePortOccupied: '这个输入端口只接一条线，先断开原来那条'
  },
  valueKind: {
    'bool': '布尔',
    'number': '数字',
    'string': '字符串',
    'json': 'JSON',
    'bool-collection': '布尔集合',
    'number-collection': '数字集合',
    'string-collection': '字符串集合',
    'json-collection': 'JSON集合',
    'file': '文件',
    'txt-file': '文本文件',
    'html-file': 'HTML文件',
    'json-file': 'JSON文件',
    'img-file': '图片文件',
    'pdf-file': 'PDF文件',
    'audio-file': '音频文件',
    'video-file': '视频文件',
    'txt-file-collection': '文本文件集合',
    'html-file-collection': 'HTML文件集合',
    'json-file-collection': 'JSON文件集合',
    'pdf-file-collection': 'PDF文件集合',
    'video-file-collection': '视频文件集合',
    'img-file-collection': '图片文件集合',
    'mix-file-collection': '混合文件集合',
    'audio-file-collection': '音频文件集合',
    'multimodal': 'Multimodal'
  },
  intro: {
    whatIs: {
      title: '这是什么？',
      body: 'Finder+ 是一个 {arch} 桌面应用，基于 Electron + Vue 3 构建。你可以在画布上拖入不同类型的节点，用连线把它们串起来，形成一条数据流管道——数据从上游节点沿边流向下游节点，每个节点在自己的位置做变换、检查或产出。',
      arch: '节点式 / 画板式'
    },
    concepts: {
      title: '核心概念',
      node: {
        name: '节点（Node）',
        desc: '画布上的一个功能单元。每个节点有自己的类型（如 {c1}、{c2}、{c3}），左侧有输入端口、右侧有输出端口。节点不直接操作画布，只管「接收什么值、产出什么值」。'
      },
      port: {
        name: '端口（Port）',
        desc: '节点两侧的小圆点。{input}（左侧）从上游接收值，{output}（右侧）向下游推送值。每个端口有类型约束（{c1}、{c2}、{c3} 等），连线时会实时校验类型是否匹配。',
        input: '输入端口',
        output: '输出端口'
      },
      edge: {
        name: '边（Edge）',
        desc: '连接输出端口到输入端口的一条线。值沿边从左向右流动。拖拽输出端口圆点到另一个节点的输入端口圆点即可创建连接。'
      },
      scene: {
        name: '场景（Scene）',
        desc: '画布上所有节点和边的容器。负责节点增删、边的绑定/解绑，以及把变更广播给 UI 层刷新。'
      }
    },
    quickStart: {
      title: '快速上手',
      step1: '点左上角 {plus} 打开节点调色板，选一个节点拖到画布上',
      step2: '拖入文件会自动识别类型并生成对应的 File 节点',
      step3: '从某个节点的输出端口（右侧圆点）拖拽连线到另一个节点的输入端口（左侧圆点）',
      step4: '双击节点或点节点上的齿轮图标配置参数',
      step5: '有节点配置好 {help} 的话，点问号图标查看该节点的详细用法'
    },
    nodeTypes: {
      title: '节点类型概览',
      category: '分类',
      common: '常见节点',
      /** 表格里并列代码标识符的分隔符（中文顿号，英文等用逗号） */
      sep: '、',
      input: '输入',
      process: '处理',
      output: '输出 / 展示',
      container: '容器',
      footer: '左侧「节点帮助」列表里列出了当前已注册帮助文档的节点，点击可查看详细用法。'
    },
    gallery: {
      title: '看看它能做什么',
      caption: '把 {imageGen}（文生图）、{llm}（大语言模型）、{code}（代码）等节点串起来，可以搭出完整的自动化工作流。下图是一个"生成绘本"的流水线——文本分段、逐段配图、自动合成页面，全在画布上拖拽连线完成。'
    }
  },
  fileDragGuide: {
    title: '文件类节点',
    whatIs: {
      title: '什么是文件类节点？',
      body: '文件类节点是 Finder+ 中一类特殊节点，包括 {txt}、{img}、{any} 以及容器节点 {folder}、{imgfolder}。它们以真实文件为载体，把磁盘上的文件引入画布，再通过端口把内容送给下游节点处理。'
    },
    palette: {
      title: '为什么调色板里找不到它们？',
      body: '文件类节点不在左上角 {plus} 调色板中列出——因为它们的创建方式和普通节点不同：普通节点是"空壳"，需要用户手动填数据；而文件类节点直接绑定真实文件，通过"拖拽文件进画布"一步完成创建和数据导入。'
    },
    howTo: {
      title: '如何创建',
      step1: '打开系统文件管理器（macOS Finder 或 Windows 资源管理器）',
      step2: '选中一个文件（或文件夹），按住鼠标左键拖入 Finder+ 的画布区域',
      step3: '松开鼠标，Finder+ 会根据文件类型自动识别并创建对应节点，节点会落在你松手的位置',
      noteTitle: '提示',
      noteBody: '支持一次拖入多个文件，Finder+ 会依次为每个文件创建一个独立节点。如果拖入的是文件夹，会自动创建 folder 或 img-folder 容器节点。'
    },
    mapping: {
      title: '文件类型映射表',
      category: '类别',
      fileType: '文件后缀',
      nodeType: '生成的节点类型',
      txt: '.txt（纯文本文件）',
      img: '.jpg / .jpeg / .png / .gif / .webp / .bmp',
      any: '其他所有文件类型',
      folder: '普通文件夹',
      imgfolder: '图片文件夹（含图片的文件夹）',
      footer: '映射优先级从上到下：具体类型（txt、图片）先匹配，匹配不到的归入 any-file 通用节点。'
    },
    intoFolder: {
      title: '拖入文件夹容器',
      body: '如果画布上已经有 {folder} 或 img-folder 容器节点，把文件拖入它的内容区域而不是空白画布——文件不会新建独立节点，而是会被文件夹"收养"为子节点，自动按后缀生成对应的文件节点类型。'
    }
  },
  onboarding: {
    title: '欢迎使用 Finder+',
    step1: {
      title: '第一步：拖入一个文件',
      hint: '打开 Finder（访达），选中任意文件，按住鼠标左键拖到画布上松开。Finder+ 会根据后缀自动生成对应的文件节点。',
      canvasLabel: '把文件拖到这里'
    },
    step2a: {
      title: '第二步：选择文件信息',
      hint: '点左上角 ＋ 打开调色板，选择高亮的「文件信息」节点。',
      paletteLabel: '打开调色板，选择文件信息'
    },
    step2b: {
      title: '第三步：放置节点',
      hint: '把鼠标移到画布空白处，点击一下——File Info 节点就固定在这里了。',
      placeLabel: '在画布上点一下，把节点放下'
    },
    step3: {
      title: '第四步：连接两个节点',
      hint: '从文件节点右侧的圆点（输出端口）按住鼠标左键，拖一条线到 File Info 节点左侧的圆点（输入端口），松开即可完成连接。',
      connectLabel: '从文件节点右侧圆点拖线到 File Info 左侧圆点'
    },
    skip: '跳过引导',
    celebration: {
      title: '引导完成！',
      desc: '通过组合不同节点、连接它们，你可以构建各种各样的自动化工作流。尽情探索吧！',
      start: '开始使用'
    }
  },
  table: {
    columnSettings: '列设置',
    sqlPort: 'SQL端口',
    sqlPortTitle: '管理 SQL 查询端口',
    sqlPortDialogTitle: 'SQL 端口管理',
    sqlPortSectionTitle: '已添加的查询端口',
    sqlPortEmpty: '暂无 SQL 查询端口',
    sqlPortAdd: '添加 SQL 端口',
    sqlPortConfirmDelete: '确定删除查询端口 {idx}？',
    addRow: '＋ 新增',
    search: '搜索',
    reset: '重置',
    headerOperations: '操作',
    emptyHint: '暂无数据，点右上角「＋ 新增」添加第一行',
    loading: '加载中…',
    totalRows: '共 {total} 条',
    rowId: 'ID',
    edit: '修改',
    delete: '删除',
    submitFailed: '操作失败',
    deleteFailed: '删除失败',
    confirmDeleteRow: '确定删除第 {id} 行吗？',
    confirmDeleteColumn: '确定删除列 "{name}" 吗？该列所有数据将被永久删除。',
    businessType: {
      text: '文本',
      textarea: '长字符串',
      number: '数字',
      boolean: '布尔',
      color: '颜色',
      time: '时间',
      date: '日期',
      image: '图片',
      audio: '音频',
      file: '文件'
    },
    dialogTitleAdd: '新增',
    dialogTitleEdit: '修改',
    dialogCancel: '取消',
    dialogConfirm: '确定',
    colSectionTitle: '当前列',
    colEmpty: '暂无自定义列',
    colHeaderName: '名称',
    colHeaderType: '类型',
    colHeaderTitle: '标题',
    colHeaderDefault: '默认值',
    colHeaderList: '列表',
    colHeaderSearch: '搜索',
    colHeaderCanUpdate: '可改',
    colHeaderCanSort: '排序',
    colHeaderOperations: '操作',
    titlePlaceholder: '可选',
    colVisible: '表格可见',
    colHidden: '表格隐藏',
    searchVisible: '搜索栏可见',
    searchHidden: '搜索栏隐藏',
    canEditEnabled: '修改弹窗可编辑',
    canEditDisabled: '修改弹窗禁用',
    sortEnabled: '表头可点击排序',
    sortDisabled: '表头不可排序',
    addColumnTrigger: '添加新列',
    close: '关闭',
    noCustomColumns: '(无自定义列)',
    addColTitle: '添加新列',
    addColNameLabel: '列名（SQL 物理名）',
    addColNamePlaceholder: '如 email',
    addColTitleLabel: '显示标题',
    addColTitlePlaceholder: '可选，留空用列名',
    addColBusinessTypeLabel: '业务类型',
    addColDefaultLabel: '默认值',
    addColShowInListLabel: '展示在列表',
    addColShowInListTitle: '表格是否显示该列',
    addColShowInSearchLabel: '支持搜索',
    addColShowInSearchTitle: '搜索栏是否显示该列',
    addColCanUpdateLabel: '可修改',
    addColCanUpdateTitle: '修改弹窗是否可编辑',
    addColCanSortLabel: '可排序',
    addColCanSortTitle: '表头是否可点击排序',
    addColCancel: '取消',
    addColConfirm: '添加',
    errorEmptyName: '请输入列名',
    errorInvalidName: '列名只能以字母/下划线开头，后跟字母/数字/下划线',
    errorDuplicateName: '列名 "{name}" 已存在',
    refreshTooltip: '刷新数据（重置搜索 + 重新加载）',
    resizeTooltip: '拖拽调整大小',
    nodeFallback: '表',
    detailPageSizeLabel: '每页记录数',
    detailApply: '应用'
  }
}

export default zh