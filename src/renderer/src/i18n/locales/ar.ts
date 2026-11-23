import type { Language } from '../types'

/** Arabic messages */
const ar: Language = {
  app: {
    settings: 'الإعدادات',
    help: 'المساعدة',
    fileMenu: 'ملف'
  },
  settingsDialog: {
    title: 'الإعدادات',
    close: 'إغلاق (Esc)',
    language: 'اللغة',
    languageHint: 'اختر لغة الواجهة، وسيتم حفظ التغييرات تلقائيًا.',
    transferTitle: 'ترحيل البيانات',
    transferHint: 'صدّر لوحتك الحالية وجميع الملفات كملف zip، أو استعد من نسخة احتياطية على جهاز جديد.',
    export: 'صدّر…',
    import: 'استورد…',
    exportSuccess: 'تم التصدير بنجاح.',
    importSuccess: 'تم الاستيراد بنجاح. يرجى إعادة تشغيل التطبيق لتحميل لوحتك.',
    exportKeyHint: 'لا يتم تضمين مفاتيح API في التصدير لأسباب أمنية. ستحتاج إلى إدخالها مرة أخرى على الجهاز الجديد.',
    importConfirmTitle: 'الاستيراد سيستبدل جميع البيانات',
    importConfirmBody: 'سيؤدي الاستيراد إلى الكتابة فوق لوحتك الحالية وملفاتك وإعداداتك بنسخة احتياطية. لا يمكن التراجع عن هذا. هل تريد المتابعة؟',
    onboardingSection: 'برنامج تعليمي',
    onboardingHint: 'شاهد البدء السريع لـ Finder+ مرة أخرى: اسحب ملفًا وقم بتوصيل العقد.',
    onboardingRestart: 'شاهد البرنامج التعليمي مرة أخرى',
    clearSection: 'اللوحة',
    clearHint: 'إزالة جميع العقد والحواف من اللوحة. لن يتم حذف الملفات الموجودة في دليل اللوحة.',
    clearButton: 'مسح اللوحة',
    clearConfirmTitle: 'هل تريد مسح اللوحة؟',
    clearConfirmBody: 'سيؤدي هذا إلى إزالة جميع العقد والحواف من اللوحة ولا يمكن التراجع عنه. لن يتم حذف الملفات الموجودة في دليل اللوحة. هل تريد المتابعة؟',
    clearSuccess: 'تم مسح اللوحة.',
    clearAlreadyEmpty: 'اللوحة فارغة بالفعل',

    groupGeneral: 'عام',
    groupLLM: 'إعدادات نماذج اللغة الكبيرة',
    groupImage: 'توليد الصور',
    groupNodes: 'لوحة العقد',
    groupCanvases: "لوحاتي",

    /** 外观主题设置 */
    groupAppearance: 'Appearance',
    groupCloudAI: "مزودو الذكاء الاصطناعي السحابي",
    groupLocalLLM: "نماذج الذكاء الاصطناعي المحلية",
    appearanceTitle: 'Canvas Appearance Theme',
    appearanceHint: 'Customize the canvas background, grid dots, edge lines and node border colors. Changes take effect immediately and are saved automatically.',
    themeCanvasBg: 'Canvas background',
    themeCanvasDot: 'Grid dot color',
    themeEdgeLine: 'Edge line color',
    themeNodeBorder: 'Node border color',
    themeReset: 'Reset to defaults',

    llmTitle: 'مفتاح API لنموذج اللغة',
    llmHint: 'قم بتكوين مفاتيح API لكل مزود هنا. يمكن لكل عقدة نموذج لغة اختيار المزود والنموذج بشكل مستقل.',
    imageTitle: 'مفتاح API لتوليد الصور',
    imageHint: 'قم بتكوين مفاتيح API لكل مزود لتوليد الصور. يمكن لكل عقدة توليد صور اختيار المزود والنموذج بشكل مستقل.',
    save: 'حفظ',
    clear: 'مسح',
    saved: 'تم الحفظ',
    showKey: 'إظهار المفتاح',
    hideKey: 'إخفاء المفتاح',
    canvasesTitle: "لوحاتي",
    canvasesHint: "يتم سرد جميع اللوحات ومعلوماتها الأساسية هنا. انقر على \"فتح\" لفتح لوحة في نافذة جديدة؛ يمكن تشغيل نوافذ متعددة في وقت واحد.",
    canvasesLoading: "جارٍ التحميل…",
    canvasesEmpty: "لا توجد لوحات بعد. استخدم محدد اللوحة في الأعلى لإنشاء واحدة.",
    canvasBadgeDefault: "افتراضي",
    canvasBadgeCurrent: "الحالي",
    canvasNodeStat: "عقدة",
    canvasEdgeStat: "حافة",
    canvasFileStat: "ملف",
    canvasLastModified: "آخر تعديل",
    canvasBtnOpen: "فتح",
    canvasBtnOpenFolder: "فتح المجلد",
    canvasBtnRename: "إعادة تسمية",
    canvasBtnDelete: "حذف",
    canvasRenamePrompt: "إعادة تسمية اللوحة:",
    canvasRenameFailed: "فشل إعادة التسمية",
    canvasOnlyOneTitle: "هذا هو اللوحة الوحيدة",
    canvasOnlyOneBody: "لا يمكن حذف آخر لوحة. هل تريد مسح كل المحتوى بدلاً من ذلك؟\n\nاللوحة: {name}",
    canvasDeleteConfirmTitle: "حذف اللوحة؟",
    canvasDeleteConfirmBody: "سيتم حذف العقد والحواف والملفات في اللوحة ولا يمكن استردادها.\n\nاللوحة: {name}",
    canvasDeleteFailed: "فشل الحذف",
    nodesTitle: "لوحة العقد",
    nodesHint: "العقد غير المحدد لن يظهر في اللوحة. العقد الموجودة بالفعل على لوحة العمل لن تتأثر.",
    nodesHiddenCount: "{count} نوع عقد مخفي حاليًا.",
    nodesShowAll: "إظهار الكل",

    // Browser identities (fallback)
    groupBrowser: 'Browser Identities',
    browserTitle: 'Browser Identity Management',
    browserHint: 'Each identity is a separate browser session (cookies, login state, etc.). Multiple browser nodes can share the same identity, or each use its own.',
    browserAddBtn: 'New Identity',
    browserAddPrompt: 'Enter a name for this identity:',
    browserRenamePrompt: 'Rename identity:',
    browserEmpty: 'No browser identities yet. Click "New Identity" to create one.',
    browserUsage: 'Used by {count} browser node(s)',
    browserRenameBtn: 'Rename',
    browserDeleteBtn: 'Delete',
    browserDeleteConfirmTitle: 'Delete Identity?',
    browserDeleteConfirmBody: 'This will also remove all browser data (cookies, login state, etc.) for "{name}" and cannot be undone. Are you sure?',
    browserDeleteConfirmBodyWithNodes: 'This will also remove all browser data (cookies, login state, etc.) for "{name}". There are currently {count} browser node(s) using this identity. They will automatically switch to independent mode after deletion. Continue?',
  },
  helpCenter: {
    title: 'مركز المساعدة',
    close: 'إغلاق (Esc)',
    loading: 'جارٍ التحميل…',
    empty: 'لا توجد مستندات مساعدة متاحة',
    pickNode: 'الرجاء اختيار عقدة من اليسار',
    groupNodes: 'التعريف بأنواع العقد',
    about: 'حول Finder+'
  },
  helpDialog: {
    title: 'دليل الاستخدام',
    close: 'إغلاق (Esc)'
  },
  nodeHeader: {
    dragHint: 'Drag node',
    helpTitle: 'Help'
  },
  minimap: {
    dragToMove: 'اسحب لتحريك الخريطة المصغّرة',
    expand: 'توسيع الخريطة المصغّرة',
    collapse: 'طي الخريطة المصغّرة',
    zoomIn: 'تكبير',
    zoomOut: 'تصغير',
    reset: 'إعادة التهيئة'
  },
  palette: {
    addNode: 'إضافة عقدة',
    searchPlaceholder: 'ابحث عن العقد…',
    noResult: 'لا توجد عقد مطابقة',
    nodeHelp: 'عرض وثائق العقدة',
    paletteSettings: 'إعدادات اللوحة…',
    more: 'المزيد من المكونات…',
    less: 'عرض الشائعة فقط',
  },
  connection: {
    selfLoop: 'لا يمكن ربط المنافذ ضمن العقدة نفسها',
    failed: 'فشل الاتصال: {reason}',
    alreadyBound: 'هذان المنفذان متصلان بالفعل',
    kindNotAllowed: 'عدم توافق النوع: منفذ الإدخال هذا لا يقبل هذا النوع',
    singlePortOccupied: 'منفذ الإدخال هذا يقبل اتصالًا واحدًا فقط، افصل الاتصال الحالي أولًا'
  },
  valueKind: {
    bool: 'منطقي',
    number: 'رقم',
    string: 'نص',
    json: 'JSON',
    'bool-collection': 'Boolean Collection',
    'number-collection': 'Number Collection',
    'string-collection': 'String Collection',
    'json-collection': 'JSON Collection',
    file: 'ملف',
    'txt-file': 'ملف نصي',
    'img-file': 'ملف صورة',
    'pdf-file': 'PDF ملف',
    'audio-file': 'ملف صوت',
    'video-file': 'Video File',
    'html-file': 'ملف HTML',
    'json-file': 'ملف JSON',
    'multimodal': 'Multimodal',
    'img-file-collection': 'مجموعة الصور',
    'mix-file-collection': 'مجموعة ملفات مختلطة',
    'txt-file-collection': 'Text File Collection',
    'html-file-collection': 'HTML File Collection',
    'json-file-collection': 'JSON File Collection',
    'pdf-file-collection': 'PDF File Collection',
    'video-file-collection': 'Video File Collection',
    'audio-file-collection': 'مجموعة ملفات صوتية',
  },
  intro: {
    whatIs: {
      title: 'ما هذا؟',
      body: 'Finder+ تطبيق سطح مكتب {arch} مبني باستخدام Electron + Vue 3. يمكنك سحب أنواع مختلفة من العقد إلى اللوحة وربطها بخطوط لتشكيل مسار لتدفق البيانات، تتدفق البيانات من العقد المصدر عبر الحواف إلى العقد الهدف، وتقوم كل عقدة بالتحويل أو الفحص أو الإنتاج في موضعها.',
      arch: 'قائم على العقد / اللوحات'
    },
    concepts: {
      title: 'المفاهيم الأساسية',
      node: {
        name: 'العقدة (Node)',
        desc: 'وحدة وظيفية على اللوحة. لكل عقدة نوع خاص بها (مثل {c1} و{c2} و{c3})، مع منافذ إدخال على اليسار ومنافذ إخراج على اليمين. لا تتعامل العقد مع اللوحة مباشرة، بل تهتم فقط بما تستقبله من قيم وما تنتجه منها.'
      },
      port: {
        name: 'المنفذ (Port)',
        desc: 'النقاط الصغيرة على جانبي العقدة. {input} (على اليسار) تستقبل القيم من المنبع، و{output} (على اليمين) تدفع القيم نحو المصب. لكل منفذ قيد نوع ({c1} و{c2} و{c3} وغيرها)، ويتم التحقق من تطابق النوع لحظيًا عند الربط.',
        input: 'منافذ الإدخال',
        output: 'منافذ الإخراج'
      },
      edge: {
        name: 'الحافة (Edge)',
        desc: 'خط يربط منفذ إخراج بمنفذ إدخال. تتدفق القيم على طول الحواف من اليسار إلى اليمين. اسحب من نقطة منفذ الإخراج إلى نقطة منفذ الإدخال في عقدة أخرى لإنشاء اتصال.'
      },
      scene: {
        name: 'المشهد (Scene)',
        desc: 'الحاوية لجميع العقد والحواف على اللوحة. تتولى إضافة العقد وحذفها، وربط الحواف وفكّها، وبث التغييرات إلى طبقة الواجهة لتحديثها.'
      }
    },
    quickStart: {
      title: 'البدء السريع',
      step1: 'انقر على {plus} في أعلى اليسار لفتح لوحة العقد، ثم اسحب عقدة إلى اللوحة',
      step2: 'عند إسقاط ملف يتم التعرف على نوعه تلقائيًا وإنشاء عقدة File المناسبة',
      step3: 'اسحب من منفذ الإخراج لأحد العقد (النقطة اليمنى) إلى منفذ الإدخال لعقدة أخرى (النقطة اليسرى) لرسم الاتصال',
      step4: 'انقر نقرًا مزدوجًا على عقدة أو انقر على أيقونة الترس عليها لضبط معاملاتها',
      step5: 'إذا كانت العقدة تحتوي على {help} مُهيَّأة، فانقر على أيقونة علامة الاستفهام لعرض الاستخدام التفصيلي لتلك العقدة'
    },
    nodeTypes: {
      title: 'نظرة عامة على أنواع العقد',
      category: 'الفئة',
      common: 'العقد الشائعة',
      sep: '، ',
      input: 'الإدخال',
      process: 'المعالجة',
      output: 'الإخراج / العرض',
      container: 'الحاوية',
      footer: 'تسرد قائمة «مساعدة العقد» على اليسار العقد التي تحتوي حاليًا على مستندات مساعدة مسجّلة. انقر على أحدها لعرض استخدامه التفصيلي.'
    },
    gallery: {
      title: 'انظر ماذا يمكنه أن يفعل',
      caption: 'قم بتوصيل عقد {imageGen} و{llm} و{code} وغيرها لبناء مسارات عمل مؤتمتة كاملة. أدناه مسار «مولّد كتب الصور» — يقسم النص إلى فقرات، ويولّد رسمًا لكل فقرة، ويجمع الصفحات تلقائيًا، كل ذلك بسحب العقد وربطها على اللوحة.'
    }
  },
  fileDragGuide: {
    title: 'File nodes',
    whatIs: {
      title: 'What are file nodes?',
      body: 'File nodes are a special category of nodes in Finder+, including {txt}, {img}, {any}, and the container nodes {folder}, {imgfolder}. They are backed by real files — bring a file from disk onto the canvas, then pipe its contents through output ports to downstream nodes.'
    },
    palette: {
      title: 'Why aren\'t they in the palette?',
      body: 'File nodes are not listed in the {plus} palette in the top-left corner — because they are created differently from regular nodes. Regular nodes are "empty shells" that you fill with data manually; file nodes are bound directly to real files, so "drag file onto canvas" creates the node and imports the data in one step.'
    },
    howTo: {
      title: 'How to create them',
      step1: 'Open your system file manager (Finder on macOS, File Explorer on Windows)',
      step2: 'Select a file (or folder), then drag it into the Finder+ canvas while holding the left mouse button',
      step3: 'Release the mouse button — Finder+ automatically detects the file type and creates the matching node at the drop location',
      noteTitle: 'Tip',
      noteBody: 'You can drag multiple files at once; Finder+ creates an independent node for each one. If you drag a folder, a folder or img-folder container node is created automatically.'
    },
    mapping: {
      title: 'File type mapping',
      category: 'Category',
      fileType: 'File extension',
      nodeType: 'Created node type',
      txt: '.txt (plain text)',
      img: '.jpg / .jpeg / .png / .gif / .webp / .bmp',
      any: 'All other file types',
      folder: 'Regular folder',
      imgfolder: 'Image folder (folder containing images)',
      footer: 'Matching priority is top to bottom — specific types (txt, images) are matched first, anything else falls through to the any-file generic node.'
    },
    intoFolder: {
      title: 'Dropping into a folder container',
      body: 'If a {folder} or img-folder container node already exists on the canvas, drop the file inside its content area instead of the blank canvas. The file will not create a new top-level node — it will be "adopted" by the folder as a child node, with the correct file-node type determined automatically by its extension.'
    }
  },
  onboarding: {
    title: 'Welcome to Finder+',
    step1: {
      title: 'Step 1: Drag in a file',
      hint: 'Open Finder, pick any file, and drag it onto the canvas. Finder+ will automatically create a file node matching its type.',
      canvasLabel: 'Drop your file here'
    },
    step2a: {
      title: 'Step 2: Add a File Info node',
      hint: 'Click ＋ in the top-left to open the palette, then pick the highlighted File Info tile.',
      paletteLabel: 'Open the palette and search File Info'
    },
    step2b: {
      title: 'Step 3: Place the node',
      hint: 'Move the mouse to an empty spot on the canvas and click — File Info will snap into place.',
      placeLabel: 'Click anywhere on the canvas to place it'
    },
    step3: {
      title: 'Step 4: Connect the nodes',
      hint: 'Press and hold on the dot on the right side of the file node (output port), drag a line to the dot on the left side of File Info (input port), and release.',
      connectLabel: 'Drag from the right dot of the file node to the left dot of File Info'
    },
    skip: 'Skip tutorial',
    celebration: {
      title: 'Tutorial complete!',
      desc: 'By combining different nodes and connecting them, you can build all kinds of automated workflows. Happy exploring!',
      start: 'Start exploring'
    }
  },
  table: {
    columnSettings: 'Column settings',
    sqlPort: 'SQL ports',
    sqlPortTitle: 'Manage SQL query ports',
    sqlPortDialogTitle: 'SQL Port Management',
    sqlPortSectionTitle: 'Added query ports',
    sqlPortEmpty: 'No SQL query ports yet',
    sqlPortAdd: 'Add SQL port',
    sqlPortConfirmDelete: 'Delete query port {idx}?',
    addRow: '+ Add',
    search: 'Search',
    reset: 'Reset',
    headerOperations: 'Actions',
    emptyHint: 'No data yet — click "+ Add" at the top right to create the first row',
    loading: 'Loading…',
    totalRows: '{total} rows total',
    rowId: 'ID',
    edit: 'Edit',
    delete: 'Delete',
    submitFailed: 'Operation failed',
    deleteFailed: 'Delete failed',
    confirmDeleteRow: 'Delete row {id}?',
    confirmDeleteColumn: 'Delete column "{name}"? All data in this column will be permanently removed.',
    businessType: {
      text: 'Text',
      textarea: 'Long text',
      number: 'Number',
      boolean: 'Boolean',
      color: 'Color',
      time: 'وقت',
      date: 'تاريخ',
      image: 'صورة',
      audio: 'صوت',
      file: 'ملف',
    },
    dialogTitleAdd: 'Add',
    dialogTitleEdit: 'Edit',
    dialogCancel: 'Cancel',
    dialogConfirm: 'OK',
    colSectionTitle: 'Current columns',
    colEmpty: 'No custom columns',
    colHeaderName: 'Name',
    colHeaderType: 'Type',
    colHeaderTitle: 'Title',
    colHeaderDefault: 'Default',
    colHeaderList: 'List',
    colHeaderSearch: 'Search',
    colHeaderCanUpdate: 'Editable',
    colHeaderCanSort: 'Sortable',
    colHeaderOperations: 'Actions',
    titlePlaceholder: 'Optional',
    colVisible: 'Visible in table',
    colHidden: 'Hidden in table',
    searchVisible: 'Visible in search',
    searchHidden: 'Hidden in search',
    canEditEnabled: 'Editable in edit dialog',
    canEditDisabled: 'Disabled in edit dialog',
    sortEnabled: 'Clickable sort',
    sortDisabled: 'Not sortable',
    addColumnTrigger: 'Add column',
    close: 'Close',
    noCustomColumns: '(no custom columns)',
    addColTitle: 'Add column',
    addColNameLabel: 'Column name (SQL)',
    addColNamePlaceholder: 'e.g. email',
    addColTitleLabel: 'Display title',
    addColTitlePlaceholder: 'Optional, defaults to column name',
    addColBusinessTypeLabel: 'Business type',
    addColDefaultLabel: 'Default value',
    addColShowInListLabel: 'Show in list',
    addColShowInListTitle: 'Show this column in the table',
    addColShowInSearchLabel: 'Enable search',
    addColShowInSearchTitle: 'Show this column in the search bar',
    addColCanUpdateLabel: 'Editable',
    addColCanUpdateTitle: 'Allow editing in the edit dialog',
    addColCanSortLabel: 'Sortable',
    addColCanSortTitle: 'Allow clicking header to sort',
    addColCancel: 'Cancel',
    addColConfirm: 'Add',
    errorEmptyName: 'Please enter a column name',
    errorInvalidName: 'Column name must start with a letter or underscore, followed by letters, digits or underscores',
    errorDuplicateName: 'Column "{name}" already exists',
    refreshTooltip: 'Refresh data',
    resizeTooltip: 'Drag to resize',
    nodeFallback: 'Table',
    detailPageSizeLabel: 'Rows per page',
    detailApply: 'Apply'
  }
}

export default ar