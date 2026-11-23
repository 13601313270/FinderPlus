import type { Language } from '../types'

/** Turkish messages */
const tr: Language = {
  app: {
    settings: 'Ayarlar',
    help: 'Yardım',
    fileMenu: 'Dosya'
  },
  settingsDialog: {
    title: 'Ayarlar',
    close: 'Kapat (Esc)',
    language: 'Dil',
    languageHint: 'Arayüz dilini seçin. Değişiklikler otomatik olarak kaydedilir.',
    transferTitle: 'Veri taşıma',
    transferHint: 'Mevcut tuvalinizi ve tüm dosyalarınızı zip olarak dışa aktarın veya yeni bir bilgisayarda yedekten içe aktarın.',
    export: 'Dışa aktar…',
    import: 'İçe aktar…',
    exportSuccess: 'Dışa aktarma başarıyla tamamlandı.',
    importSuccess: 'İçe aktarma başarıyla tamamlandı. Tuvalinizi yeniden yüklemek için lütfen uygulamayı yeniden başlatın.',
    exportKeyHint: 'API anahtarları güvenlik nedeniyle dışa aktarmaya dahil edilmez. Yeni bilgisayarda tekrar girmeniz gerekecek.',
    importConfirmTitle: 'İçe aktarma tüm verileri değiştirecek',
    importConfirmBody: 'İçe aktarma, mevcut tuvalinizi, dosyalarınızı ve ayarlarınızı yedekle üzerine yazacaktır. Bu işlem geri alınamaz. Devam edilsin mi?',
    onboardingSection: 'Eğitim öğreticisi',
    onboardingHint: 'Finder+ hızlı başlangıcını tekrar izleyin: bir dosya sürükleyin ve düğümleri bağlayın.',
    onboardingRestart: 'Öğreticiyi tekrar göster',
    clearSection: 'Tuval',
    clearHint: 'Tüm düğümleri ve kenarları tuvalden kaldırır. Tuval dizinindeki dosyalar silinmeyecek.',
    clearButton: 'Tuvalin içini temizle',
    clearConfirmTitle: 'Tuvalin içi temizlensin mi?',
    clearConfirmBody: 'Bu işlem tüm düğümleri ve kenarları tuvalden kaldıracak ve geri alınamaz. Tuval dizinindeki dosyalar silinmeyecek. Devam edilsin mi?',
    clearSuccess: 'Tuvalin içi temizlendi.',
    clearAlreadyEmpty: 'Tuval zaten boş',

    groupGeneral: 'Genel',
    groupLLM: 'LLM Ayarları',
    groupImage: 'Görüntü Oluşturma',
    groupNodes: 'Düğüm Paleti',
    groupCanvases: "Benim tuvalim",

    groupAppearance: 'Appearance',
    groupCloudAI: "Bulut AI Sağlayıcıları",
    groupLocalLLM: "Yerel AI Modelleri",
    appearanceTitle: 'Canvas Appearance Theme',
    appearanceHint: 'Customize the canvas background, grid dots, edge lines and node border colors. Changes take effect immediately and are saved automatically.',
    themeCanvasBg: 'Canvas background',
    themeCanvasDot: 'Grid dot color',
    themeEdgeLine: 'Edge line color',
    themeNodeBorder: 'Node border color',
    themeReset: 'Reset to defaults',

    llmTitle: 'LLM API Anahtarı',
    llmHint: 'Her sağlayıcının API anahtarlarını burada yapılandırın. Her LLM düğümü hangi sağlayıcıyı ve modeli kullanacağını bağımsız olarak seçebilir.',
    imageTitle: 'Görüntü Oluşturma API Anahtarı',
    imageHint: 'Her görüntü oluşturma sağlayıcısının API anahtarlarını burada yapılandırın. Her görüntü düğümü hangi sağlayıcıyı ve modeli kullanacağını bağımsız olarak seçebilir.',
    save: 'Kaydet',
    clear: 'Temizle',
    saved: 'Kaydedildi',
    showKey: 'Anahtarı göster',
    hideKey: 'Anahtarı gizle',
    canvasesTitle: "Benim tuvalim",
    canvasesHint: "Tüm tuvaller ve temel bilgileri burada listelenir. Bir tuvali yeni pencerede açmak için \"Aç\" seçeneğine tıklayın; birden fazla pencere paralel olarak çalışabilir.",
    canvasesLoading: "Yükleniyor…",
    canvasesEmpty: "Henüz tuval yok. Bir tane oluşturmak için üstteki tuval seçicisini kullanın.",
    canvasBadgeDefault: "Varsayılan",
    canvasBadgeCurrent: "Mevcut",
    canvasNodeStat: "düğüm",
    canvasEdgeStat: "kenar",
    canvasFileStat: "dosya",
    canvasLastModified: "Son değiştirme",
    canvasBtnOpen: "Aç",
    canvasBtnOpenFolder: "Klasörü aç",
    canvasBtnRename: "Yeniden adlandır",
    canvasBtnDelete: "Sil",
    canvasRenamePrompt: "Tuvali yeniden adlandır:",
    canvasRenameFailed: "Yeniden adlandırma başarısız",
    canvasOnlyOneTitle: "Bu tek tuval",
    canvasOnlyOneBody: "Son tuval silinemez. Bunun yerine tüm içeriği boşaltayım mı?\n\nTuval: {name}",
    canvasDeleteConfirmTitle: "Tuval silinsin mi?",
    canvasDeleteConfirmBody: "Tuvaldeki düğümler, kenarlar ve dosyalar tamamen silinecek ve kurtarılamayacak.\n\nTuval: {name}",
    canvasDeleteFailed: "Silme başarısız",
    nodesTitle: "Düğüm Paleti",
    nodesHint: "İşaretlenmemiş düğüm türleri paletten gizlenecektir. Kanvastaki mevcut düğümler etkilenmez.",
    nodesHiddenCount: "Şu anda {count} düğüm türü gizli.",
    nodesShowAll: "Tümünü Göster",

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
    title: 'Yardım Merkezi',
    close: 'Kapat (Esc)',
    loading: 'Yükleniyor…',
    empty: 'Kullanılabilir yardım belgesi yok',
    pickNode: 'Soldan bir düğüm seçin',
    groupNodes: 'Düğüm türleri',
    about: 'Finder+ Hakkında'
  },
  helpDialog: {
    title: 'Talimatlar',
    close: 'Kapat (Esc)'
  },
  nodeHeader: {
    dragHint: 'Drag node',
    helpTitle: 'Help'
  },
  minimap: {
    dragToMove: 'Mini haritayı taşımak için sürükleyin',
    expand: 'Mini haritayı genişlet',
    collapse: 'Mini haritayı daralt',
    zoomIn: 'Yakınlaştır',
    zoomOut: 'Uzaklaştır',
    reset: 'Sıfırla'
  },
  palette: {
    addNode: 'Düğüm ekle',
    searchPlaceholder: 'Düğüm ara…',
    noResult: 'Eşleşen düğüm yok',
    nodeHelp: 'Düğüm belgelerini görüntüle',
    paletteSettings: 'Palet ayarları…',
    more: 'Daha fazla bileşen…',
    less: 'Sadece yaygın olanları göster',
  },
  connection: {
    selfLoop: 'Aynı düğümdeki bağlantı noktaları birbirine bağlanamaz',
    failed: 'Bağlantı başarısız: {reason}',
    alreadyBound: 'Bu iki bağlantı noktası zaten bağlı',
    kindNotAllowed: 'Tür uyuşmazlığı: bu giriş bağlantı noktası bu türü kabul etmiyor',
    singlePortOccupied: 'Bu giriş bağlantı noktası yalnızca bir bağlantı kabul eder. Önce mevcut bağlantıyı kesin'
  },
  valueKind: {
    bool: 'Boole',
    number: 'Sayı',
    string: 'Dize',
    json: 'JSON',
    'bool-collection': 'Boolean Collection',
    'number-collection': 'Number Collection',
    'string-collection': 'String Collection',
    'json-collection': 'JSON Collection',
    file: 'Dosya',
    'txt-file': 'Metin Dosyası',
    'img-file': 'Görsel Dosyası',
    'pdf-file': 'PDF Dosyası',
    'audio-file': 'Ses Dosyası',
    'video-file': 'Video File',
    'html-file': 'HTML Dosyası',
    'json-file': 'JSON dosyası',
    'multimodal': 'Multimodal',
    'img-file-collection': 'Görsel Koleksiyonu',
    'mix-file-collection': 'Koleksiyonu',
    'txt-file-collection': 'Text File Collection',
    'html-file-collection': 'HTML File Collection',
    'json-file-collection': 'JSON File Collection',
    'pdf-file-collection': 'PDF File Collection',
    'video-file-collection': 'Video File Collection',
    'audio-file-collection': 'Ses Koleksiyonu'
  },
  intro: {
    whatIs: {
      title: 'Bu nedir?',
      body: 'Finder+ Electron + Vue 3 ile oluşturulmuş {arch} bir masaüstü uygulamasıdır. Farklı düğüm türlerini tuvale sürükleyip birbirine bağlayarak bir veri akışı hattı oluşturun — veriler yukarı akış düğümlerinden kenarlar boyunca aşağı akış düğümlerine akar ve her düğüm kendi konumunda değerleri dönüştürür, denetler veya üretir.',
      arch: 'düğüm tabanlı / pano tabanlı'
    },
    concepts: {
      title: 'Temel kavramlar',
      node: {
        name: 'Düğüm',
        desc: 'Tuval üzerindeki işlevsel bir birim. Her düğümün kendi türü vardır (örneğin {c1}, {c2}, {c3}), solda giriş bağlantı noktaları ve sağda çıkış bağlantı noktaları bulunur. Düğümler doğrudan tuval üzerinde işlem yapmaz — yalnızca hangi değerleri aldıkları ve hangi değerleri ürettikleriyle ilgilenirler.'
      },
      port: {
        name: 'Bağlantı noktası',
        desc: 'Bir düğümün iki yanındaki küçük noktalar. {input} (sol) yukarı akıştan değer alır, {output} (sağ) değerleri aşağı akışa gönderir. Her bağlantı noktasının bir tür kısıtlaması vardır ({c1}, {c2}, {c3} vb.) ve bağlarken tür gerçek zamanlı olarak denetlenir.',
        input: 'Giriş bağlantı noktaları',
        output: 'Çıkış bağlantı noktaları'
      },
      edge: {
        name: 'Kenar',
        desc: 'Bir çıkış bağlantı noktasını bir giriş bağlantı noktasına bağlayan çizgi. Değerler kenarlar boyunca soldan sağa akar. Bağlantı oluşturmak için bir çıkış bağlantı noktasının noktasından başka bir düğümün giriş bağlantı noktasının noktasına sürükleyin.'
      },
      scene: {
        name: 'Sahne',
        desc: 'Tuvaldeki tüm düğümler ve kenarlar için kapsayıcı. Düğüm ekleme ve kaldırma, kenarları bağlama ve çözme işlemlerini yürütür ve değişiklikleri yenileme için UI katmanına yayınlar.'
      }
    },
    quickStart: {
      title: 'Hızlı başlangıç',
      step1: 'Düğüm paletini açmak için sol üstteki {plus} simgesine tıklayın, ardından bir düğümü tuvale sürükleyin',
      step2: 'Bir dosya bırakmak türünü otomatik olarak algılar ve ilgili File düğümünü oluşturur',
      step3: 'Bağlantı çizmek için bir düğümün çıkış bağlantı noktasından (sağ nokta) başka bir düğümün giriş bağlantı noktasına (sol nokta) sürükleyin',
      step4: 'Parametrelerini yapılandırmak için bir düğüme çift tıklayın veya üzerindeki dişli simgesine tıklayın',
      step5: 'Bir düğüm için {help} yapılandırılmışsa, o düğümün ayrıntılı kullanımını görmek için soru işareti simgesine tıklayın'
    },
    nodeTypes: {
      title: 'Düğüm türlerine genel bakış',
      category: 'Kategori',
      common: 'Yaygın düğümler',
      sep: ', ',
      input: 'Giriş',
      process: 'İşlem',
      output: 'Çıkış / Görünüm',
      container: 'Kapsayıcı',
      footer: 'Soldaki "Düğüm yardımı" listesi, şu anda yardım belgesi kayıtlı olan düğümleri gösterir. Ayrıntılı kullanımı görmek için birine tıklayın.'
    },
    gallery: {
      title: 'Ne yapabildiğini görün',
      caption: "Tam otomatik iş akışları oluşturmak için {imageGen}, {llm}, {code} ve diğer düğümleri birbirine bağlayın. Aşağıda bir «resimli kitap üretici» pipeline'ı var — metni paragraflara böler, her biri için bir illüstrasyon oluşturur ve sayfaları otomatik olarak birleştirir, hepsi tuval üzerinde düğümleri sürükleyip bağlayarak."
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
      time: 'Tarih',
      date: 'Tarih',
      image: 'Text',
      audio: 'Text',
      file: 'Text',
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

export default tr
