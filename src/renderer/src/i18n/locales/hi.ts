import type { Language } from '../types'

/** Hindi messages */
const hi: Language = {
  app: {
    settings: 'सेटिंग्स',
    help: 'सहायता',
    fileMenu: 'फ़ाइल'
  },
  settingsDialog: {
    title: 'सेटिंग्स',
    close: 'बंद करें (Esc)',
    language: 'भाषा',
    languageHint: 'इंटरफ़ेस की भाषा चुनें। बदलाव स्वतः सहेजे जाते हैं।',
    transferTitle: 'डेटा स्थानांतरण',
    transferHint: 'अपने वर्तमान कैनवास और सभी फ़ाइलों को ज़िप के रूप में निर्यात करें, या किसी नए कंप्यूटर पर बैकअप से आयात करें।',
    export: 'निर्यात करें…',
    import: 'आयात करें…',
    exportSuccess: 'निर्यात सफलतापूर्वक पूरा हुआ।',
    importSuccess: 'आयात सफलतापूर्वक पूरा हुआ। अपना कैनवास पुनः लोड करने के लिए ऐप को पुनरारंभ करें।',
    exportKeyHint: 'सुरक्षा कारणों से API कुंजियाँ निर्यात में शामिल नहीं हैं। आपको नए कंप्यूटर पर उन्हें फिर से दर्ज करना होगा।',
    importConfirmTitle: 'आयात सभी डेटा को प्रतिस्थापित कर देगा',
    importConfirmBody: 'आयात आपके वर्तमान कैनवास, फ़ाइलों और सेटिंग्स को बैकअप से अधिलेखित कर देगा। यह पूर्ववत नहीं किया जा सकता। जारी रखें?',
    onboardingSection: 'ऑनबोर्डिंग ट्यूटोरियल',
    onboardingHint: 'Finder+ का त्वरित आरंभ फिर से देखें: एक फ़ाइल खींचें और नोड्स कनेक्ट करें।',
    onboardingRestart: 'ट्यूटोरियल फिर से दिखाएँ',
    clearSection: 'कैनवास',
    clearHint: 'कैनवास से सभी नोड्स और किनारों को हटाता है। कैनवास निर्देशिका में फ़ाइलें हटाई नहीं जाएँगी।',
    clearButton: 'कैनवास खाली करें',
    clearConfirmTitle: 'कैनवास खाली करें?',
    clearConfirmBody: 'यह कैनवास से सभी नोड्स और किनारों को हटा देगा और पूर्ववत नहीं किया जा सकता। कैनवास निर्देशिका में फ़ाइलें हटाई नहीं जाएँगी। जारी रखें?',
    clearSuccess: 'कैनवास खाली कर दिया गया।',
    clearAlreadyEmpty: 'कैनवास पहले से ही खाली है',

    groupGeneral: 'सामान्य',
    groupLLM: 'LLM सेटिंग्स',
    groupImage: 'छवि निर्माण',
    groupNodes: 'नोड पैलेट',

    groupCanvases: "मेरे कैनवास",

    groupAppearance: 'Appearance',
    groupCloudAI: "क्लाउड AI प्रदाता",
    groupLocalLLM: "लोकल AI मॉडल",
    appearanceTitle: 'Canvas Appearance Theme',
    appearanceHint: 'Customize the canvas background, grid dots, edge lines and node border colors. Changes take effect immediately and are saved automatically.',
    themeCanvasBg: 'Canvas background',
    themeCanvasDot: 'Grid dot color',
    themeEdgeLine: 'Edge line color',
    themeNodeBorder: 'Node border color',
    themeReset: 'Reset to defaults',

    llmTitle: 'LLM API कुंजी',
    llmHint: 'यहां प्रत्येक प्रदाता की API कुंजियाँ कॉन्फ़िगर करें। प्रत्येक LLM नोड स्वतंत्र रूप से चुन सकता है कि कौन सा प्रदाता और मॉडल उपयोग करना है।',
    imageTitle: 'छवि निर्माण API कुंजी',
    imageHint: 'यहां प्रत्येक छवि निर्माण प्रदाता की API कुंजियाँ कॉन्फ़िगर करें। प्रत्येक छवि नोड स्वतंत्र रूप से चुन सकता है कि कौन सा प्रदाता और मॉडल उपयोग करना है।',
    save: 'सहेजें',
    clear: 'मिटाएं',
    saved: 'सहेजा गया',
    showKey: 'कुंजी दिखाएं',
    hideKey: 'कुंजी छुपाएं',
    canvasesTitle: "मेरे कैनवास",
    canvasesHint: "सभी कैनवास और उनकी बुनियादी जानकारी यहां सूचीबद्ध हैं। \"खोलें\" पर क्लिक करके कैनवास को नई विंडो में खोलें; कई विंडो एक साथ चल सकती हैं।",
    canvasesLoading: "लोड हो रहा है…",
    canvasesEmpty: "अभी कोई कैनवास नहीं है। ऊपर के कैनवास चयनकर्ता का उपयोग करके एक बनाएं।",
    canvasBadgeDefault: "डिफ़ॉल्ट",
    canvasBadgeCurrent: "वर्तमान",
    canvasNodeStat: "नोड",
    canvasEdgeStat: "किनारे",
    canvasFileStat: "फ़ाइलें",
    canvasLastModified: "अंतिम संशोधित",
    canvasBtnOpen: "खोलें",
    canvasBtnOpenFolder: "फ़ोल्डर खोलें",
    canvasBtnRename: "नाम बदलें",
    canvasBtnDelete: "हटाएं",
    canvasRenamePrompt: "कैनवास का नाम बदलें:",
    canvasRenameFailed: "नाम बदलने में विफल",
    canvasOnlyOneTitle: "यह अकेला कैनवास है",
    canvasOnlyOneBody: "अंतिम कैनवास को हटाया नहीं जा सकता। इसके बजाय सभी सामग्री साफ़ करें?\n\nकैनवास: {name}",
    canvasDeleteConfirmTitle: "कैनवास हटाएं?",
    canvasDeleteConfirmBody: "कैनवास के नोड, किनारे और फ़ाइलें सभी हटा दी जाएंगी और पुनर्प्राप्त नहीं की जा सकेंगी।\n\nकैनवास: {name}",
    canvasDeleteFailed: "हटाने में विफल",
    nodesTitle: "नोड पैलेट",
    nodesHint: "अनचेक किए गए नोड प्रकार पैलेट से छिप जाएंगे। कैनवास पर मौजूद नोड प्रभावित नहीं होंगे।",
    nodesHiddenCount: "{count} नोड प्रकार वर्तमान में छिपे हुए हैं।",
    nodesShowAll: "सभी दिखाएं",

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
    title: 'सहायता केंद्र',
    close: 'बंद करें (Esc)',
    loading: 'लोड हो रहा है…',
    empty: 'कोई सहायता दस्तावेज़ उपलब्ध नहीं है',
    pickNode: 'बाईं ओर एक नोड चुनें',
    groupNodes: 'नोड प्रकार',
    about: 'Finder+ के बारे में'
  },
  helpDialog: {
    title: 'निर्देश',
    close: 'बंद करें (Esc)'
  },
  nodeHeader: {
    dragHint: 'Drag node',
    helpTitle: 'Help'
  },
  minimap: {
    dragToMove: 'मिनीमैप ले जाने के लिए खींचें',
    expand: 'मिनीमैप फैलाएँ',
    collapse: 'मिनीमैप संकुचित करें',
    zoomIn: 'ज़ूम इन',
    zoomOut: 'ज़ूम आउट',
    reset: 'रीसेट'
  },
  palette: {
    addNode: 'नोड जोड़ें',
    searchPlaceholder: 'नोड खोजें…',
    noResult: 'कोई मेल खाता नोड नहीं',
    nodeHelp: 'नोड दस्तावेज़ देखें',
    paletteSettings: 'पैलेट सेटिंग्स…',
    more: 'और अधिक घटक…',
    less: 'केवल सामान्य दिखाएं',
  },
  connection: {
    selfLoop: 'एक ही नोड के पोर्ट आपस में जोड़े नहीं जा सकते',
    failed: 'कनेक्शन विफल: {reason}',
    alreadyBound: 'ये दोनों पोर्ट पहले से जुड़े हुए हैं',
    kindNotAllowed: 'प्रकार बेमेल: यह इनपुट पोर्ट इस प्रकार को स्वीकार नहीं करता',
    singlePortOccupied: 'यह इनपुट पोर्ट केवल एक कनेक्शन स्वीकार करता है। पहले मौजूदा कनेक्शन डिस्कनेक्ट करें'
  },
  valueKind: {
    bool: 'बूलियन',
    number: 'संख्या',
    string: 'स्ट्रिंग',
    json: 'JSON',
    'bool-collection': 'Boolean Collection',
    'number-collection': 'Number Collection',
    'string-collection': 'String Collection',
    'json-collection': 'JSON Collection',
    file: 'फ़ाइल',
    'txt-file': 'टेक्स्ट फ़ाइल',
    'img-file': 'छवि फ़ाइल',
    'pdf-file': 'PDF फ़ाइल',
    'audio-file': 'सौप फ़ाइल',
    'video-file': 'Video File',
    'html-file': 'HTML फ़ाइल',
    'json-file': 'JSON फ़ाइल',
    'multimodal': 'Multimodal',
    'img-file-collection': 'छवि संग्रह',
    'mix-file-collection': 'मिक संग्रह',
    'txt-file-collection': 'Text File Collection',
    'html-file-collection': 'HTML File Collection',
    'json-file-collection': 'JSON File Collection',
    'pdf-file-collection': 'PDF File Collection',
    'video-file-collection': 'Video File Collection',
    'audio-file-collection': 'सौप फ़ाइल संग्रह'
  },
  intro: {
    whatIs: {
      title: 'यह क्या है?',
      body: 'Finder+ एक {arch} डेस्कटॉप ऐप है जो Electron + Vue 3 से बनाया गया है। विभिन्न प्रकार के नोड्स को कैनवास पर खींचकर और उन्हें आपस में जोड़कर एक डेटा-फ़्लो पाइपलाइन बनाएँ — डेटा अपस्ट्रीम नोड्स से किनारों के साथ डाउनस्ट्रीम नोड्स तक बहता है, और प्रत्येक नोड अपनी स्थिति पर मानों को रूपांतरित, जाँच या उत्पन्न करता है।',
      arch: 'नोड-आधारित / बोर्ड-आधारित'
    },
    concepts: {
      title: 'मुख्य अवधारणाएँ',
      node: {
        name: 'नोड',
        desc: 'कैनवास पर एक कार्यात्मक इकाई। प्रत्येक नोड का अपना प्रकार होता है (जैसे {c1}, {c2}, {c3}), बाईं ओर इनपुट पोर्ट और दाईं ओर आउटपुट पोर्ट। नोड सीधे कैनवास पर कार्य नहीं करते — वे केवल इस बात पर ध्यान देते हैं कि कौन-से मान प्राप्त होते हैं और कौन-से मान उत्पन्न होते हैं।'
      },
      port: {
        name: 'पोर्ट',
        desc: 'नोड के दोनों ओर छोटे बिंदु। {input} (बाएँ) अपस्ट्रीम से मान प्राप्त करते हैं, {output} (दाएँ) मानों को डाउनस्ट्रीम भेजते हैं। प्रत्येक पोर्ट पर एक प्रकार बाधा होती है ({c1}, {c2}, {c3} आदि), और कनेक्ट करते समय प्रकार की वास्तविक समय में जाँच होती है।',
        input: 'इनपुट पोर्ट',
        output: 'आउटपुट पोर्ट'
      },
      edge: {
        name: 'किनारा',
        desc: 'एक आउटपुट पोर्ट को एक इनपुट पोर्ट से जोड़ने वाली रेखा। मान किनारों के साथ बाएँ से दाएँ बहते हैं। कनेक्शन बनाने के लिए एक आउटपुट पोर्ट के बिंदु से दूसरे नोड के इनपुट पोर्ट के बिंदु तक खींचें।'
      },
      scene: {
        name: 'दृश्य',
        desc: 'कैनवास पर सभी नोड्स और किनारों का कंटेनर। यह नोड्स को जोड़ने और हटाने, किनारों को बाँधने और खोलने, तथा रीफ़्रेश के लिए परिवर्तनों को UI परत तक प्रसारित करने का कार्य संभालता है।'
      }
    },
    quickStart: {
      title: 'त्वरित शुरुआत',
      step1: 'नोड पैलेट खोलने के लिए ऊपर बाईं ओर {plus} पर क्लिक करें, फिर कैनवास पर एक नोड खींचें',
      step2: 'फ़ाइल छोड़ने पर उसका प्रकार स्वतः पहचाना जाता है और संबंधित File नोड बन जाता है',
      step3: 'कनेक्शन बनाने के लिए एक नोड के आउटपुट पोर्ट (दायाँ बिंदु) से दूसरे नोड के इनपुट पोर्ट (बायाँ बिंदु) तक खींचें',
      step4: 'पैरामीटर कॉन्फ़िगर करने के लिए किसी नोड पर डबल-क्लिक करें, या उस पर गियर आइकन पर क्लिक करें',
      step5: 'यदि किसी नोड के लिए {help} कॉन्फ़िगर किया गया है, तो उस नोड के विस्तृत उपयोग को देखने के लिए प्रश्नवाचक चिह्न आइकन पर क्लिक करें'
    },
    nodeTypes: {
      title: 'नोड प्रकारों का अवलोकन',
      category: 'श्रेणी',
      common: 'सामान्य नोड',
      sep: ', ',
      input: 'इनपुट',
      process: 'प्रक्रिया',
      output: 'आउटपुट / प्रदर्शन',
      container: 'कंटेनर',
      footer: 'बाईं ओर की "नोड सहायता" सूची उन नोड्स को दिखाती है जिनके लिए वर्तमान में सहायता दस्तावेज़ पंजीकृत हैं। विस्तृत उपयोग देखने के लिए किसी एक पर क्लिक करें।'
    },
    gallery: {
      title: 'देखें यह क्या कर सकता है',
      caption: '{imageGen}, {llm}, {code} और अन्य नोड्स को जोड़कर पूर्ण स्वचालित वर्कफ़्लो बनाएँ। नीचे एक «चित्रपुस्तक जनरेटर» पाइपलाइन है — यह टेक्स्ट को अनुच्छेदों में बाँटता है, हर एक के लिए एक चित्र बनाता है, और पेजों को स्वचालित रूप से इकट्ठा करता है, सब कुछ कैनवास पर नोड्स खींचकर और जोड़कर।'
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
  }

,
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
      time: 'समय',
      date: 'दिनांक',
      image: 'प्रिप्प्तिक',
      audio: 'प्रिप्प्तिक',
      file: 'प्रिप्प्तिक फाइल'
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

export default hi
