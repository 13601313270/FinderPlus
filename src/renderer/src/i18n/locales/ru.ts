import type { Language } from '../types'

/** Russian messages */
const ru: Language = {
  app: {
    settings: 'Настройки',
    help: 'Справка',
    fileMenu: 'Файл'
  },
  settingsDialog: {
    title: 'Настройки',
    close: 'Закрыть (Esc)',
    language: 'Язык',
    languageHint: 'Выберите язык интерфейса. Изменения сохраняются автоматически.',
    transferTitle: 'Миграция данных',
    transferHint: 'Экспортируйте текущий холст и все файлы в виде zip-архива или импортируйте из резервной копии на новом компьютере.',
    export: 'Экспорт…',
    import: 'Импорт…',
    exportSuccess: 'Экспорт успешно завершён.',
    importSuccess: 'Импорт успешно завершён. Пожалуйста, перезапустите приложение, чтобы перезагрузить холст.',
    exportKeyHint: 'Ключи API не включаются в экспорт по соображениям безопасности. Вам придётся ввести их заново на новом компьютере.',
    importConfirmTitle: 'Импорт заменит все данные',
    importConfirmBody: 'Импорт перезапишет ваш текущий холст, файлы и настройки резервной копией. Это действие нельзя отменить. Продолжить?',
    onboardingSection: 'Обучающее руководство',
    onboardingHint: 'Посмотрите быстрое начало работы с Finder+ ещё раз: перетащите файл и соедините узлы.',
    onboardingRestart: 'Показать руководство снова',
    clearSection: 'Холст',
    clearHint: 'Удаляет все узлы и рёбра с холста. Файлы в каталоге холста удалены НЕ будут.',
    clearButton: 'Очистить холст',
    clearConfirmTitle: 'Очистить холст?',
    clearConfirmBody: 'Это удалит все узлы и рёбра с холста и нельзя будет отменить. Файлы в каталоге холста удалены НЕ будут. Продолжить?',
    clearSuccess: 'Холст очищен.',
    clearAlreadyEmpty: 'Холст уже пуст',

    groupGeneral: 'Общие',
    groupLLM: 'Настройки LLM',
    groupImage: 'Генерация изображений',
    groupNodes: 'Палитра узлов',

    groupCanvases: "Мои холсты",

    groupAppearance: 'Appearance',
    groupCloudAI: "Облачные провайдеры ИИ",
    groupLocalLLM: "Локальные ИИ-модели",
    appearanceTitle: 'Canvas Appearance Theme',
    appearanceHint: 'Customize the canvas background, grid dots, edge lines and node border colors. Changes take effect immediately and are saved automatically.',
    themeCanvasBg: 'Canvas background',
    themeCanvasDot: 'Grid dot color',
    themeEdgeLine: 'Edge line color',
    themeNodeBorder: 'Node border color',
    themeReset: 'Reset to defaults',

    llmTitle: 'API-ключ LLM',
    llmHint: 'Настройте API-ключи каждого провайдера здесь. Каждый узел LLM может независимо выбирать, какого провайдера и какую модель использовать.',
    imageTitle: 'API-ключ генерации изображений',
    imageHint: 'Настройте API-ключи каждого провайдера генерации изображений здесь. Каждый узел изображений может независимо выбирать, какого провайдера и какую модель использовать.',
    save: 'Сохранить',
    clear: 'Очистить',
    saved: 'Сохранено',
    showKey: 'Показать ключ',
    hideKey: 'Скрыть ключ',
    canvasesTitle: "Мои холсты",
    canvasesHint: "Все холсты и их основная информация перечислены здесь. Нажмите «Открыть», чтобы открыть холст в новом окне; несколько окон могут работать параллельно.",
    canvasesLoading: "Загрузка…",
    canvasesEmpty: "Пока нет холстов. Используйте селектор холстов вверху, чтобы создать новый.",
    canvasBadgeDefault: "По умолчанию",
    canvasBadgeCurrent: "Текущий",
    canvasNodeStat: "узлов",
    canvasEdgeStat: "рёбер",
    canvasFileStat: "файлов",
    canvasLastModified: "Последнее изменение",
    canvasBtnOpen: "Открыть",
    canvasBtnOpenFolder: "Открыть папку",
    canvasBtnRename: "Переименовать",
    canvasBtnDelete: "Удалить",
    canvasRenamePrompt: "Переименовать холст:",
    canvasRenameFailed: "Ошибка переименования",
    canvasOnlyOneTitle: "Это единственный холст",
    canvasOnlyOneBody: "Последний холст нельзя удалить. Очистить вместо этого всё содержимое?\n\nХолст: {name}",
    canvasDeleteConfirmTitle: "Удалить холст?",
    canvasDeleteConfirmBody: "Узлы, рёбра и файлы холста будут удалены без возможности восстановления.\n\nХолст: {name}",
    canvasDeleteFailed: "Ошибка удаления",
    nodesTitle: "Палитра узлов",
    nodesHint: "Неотмеченные типы узлов будут скрыты из палитры. Существующие узлы на холсте не затрагиваются.",
    nodesHiddenCount: "Скрыто {count} тип(ов) узлов.",
    nodesShowAll: "Показать все",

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
    title: 'Центр справки',
    close: 'Закрыть (Esc)',
    loading: 'Загрузка…',
    empty: 'Нет доступных справочных документов',
    pickNode: 'Выберите узел слева',
    groupNodes: 'Обзор типов узлов',
    about: 'О Finder+'
  },
  helpDialog: {
    title: 'Инструкция',
    close: 'Закрыть (Esc)'
  },
  nodeHeader: {
    dragHint: 'Drag node',
    helpTitle: 'Help'
  },
  minimap: {
    dragToMove: 'Перетащите, чтобы переместить миникарту',
    expand: 'Развернуть миникарту',
    collapse: 'Свернуть миникарту',
    zoomIn: 'Увеличить',
    zoomOut: 'Уменьшить',
    reset: 'Сбросить'
  },
  palette: {
    addNode: 'Добавить узел',
    searchPlaceholder: 'Поиск узлов…',
    noResult: 'Нет подходящих узлов',
    nodeHelp: 'Открыть справку по узлу',
    paletteSettings: 'Настройки палитры…',
    more: 'Еще компоненты…',
    less: 'Показывать только обычные',
  },
  connection: {
    selfLoop: 'Порты одного узла нельзя соединить между собой',
    failed: 'Не удалось подключиться: {reason}',
    alreadyBound: 'Эти два порта уже соединены',
    kindNotAllowed: 'Несовпадение типов: этот входной порт не принимает данный тип',
    singlePortOccupied: 'Этот входной порт принимает только одно соединение. Сначала отключите существующее'
  },
  valueKind: {
    bool: 'Логический',
    number: 'Число',
    string: 'Строка',
    json: 'JSON',
    'bool-collection': 'Boolean Collection',
    'number-collection': 'Number Collection',
    'string-collection': 'String Collection',
    'json-collection': 'JSON Collection',
    file: 'Файл',
    'txt-file': 'Текстовый файл',
    'img-file': 'Файл изображения',
    'pdf-file': 'PDF-файл',
    'audio-file': 'Аудиофайл',
    'video-file': 'Video File',
    'html-file': 'HTML-файл',
    'json-file': 'JSON-файл',
    'multimodal': 'Multimodal',
    'img-file-collection': 'Коллекция изображений',
    'mix-file-collection': 'Коллекция mixes',
    'txt-file-collection': 'Text File Collection',
    'html-file-collection': 'HTML File Collection',
    'json-file-collection': 'JSON File Collection',
    'pdf-file-collection': 'PDF File Collection',
    'video-file-collection': 'Video File Collection',
    'audio-file-collection': 'Коллекция аудиофайлов'
  },
  intro: {
    whatIs: {
      title: 'Что это?',
      body: 'Finder+ — это {arch} десктопное приложение на Electron + Vue 3. Вы можете перетаскивать на холст узлы разных типов и соединять их линиями, образуя конвейер потока данных: данные идут от узлов-источников по рёбрам к узлам-приёмникам, а каждый узел выполняет преобразование, проверку или вывод на своей позиции.',
      arch: 'узловое / доскообразное'
    },
    concepts: {
      title: 'Основные понятия',
      node: {
        name: 'Узел (Node)',
        desc: 'Функциональная единица на холсте. У каждого узла есть свой тип (например, {c1}, {c2}, {c3}), слева — входные порты, справа — выходные. Узлы не управляют холстом напрямую, а лишь отвечают за то, какие значения получают и какие выдают.'
      },
      port: {
        name: 'Порт (Port)',
        desc: 'Небольшие точки по обе стороны узла. {input} (слева) принимают значения от источника, {output} (справа) передают значения дальше. У каждого порта есть ограничение по типу ({c1}, {c2}, {c3} и т. д.), и при соединении тип проверяется в реальном времени.',
        input: 'Входные порты',
        output: 'Выходные порты'
      },
      edge: {
        name: 'Ребро (Edge)',
        desc: 'Линия, соединяющая выходной порт с входным. Значения текут по рёбрам слева направо. Перетащите точку выходного порта к точке входного порта другого узла, чтобы создать соединение.'
      },
      scene: {
        name: 'Сцена (Scene)',
        desc: 'Контейнер для всех узлов и рёбер на холсте. Он отвечает за добавление и удаление узлов, привязку и отвязку рёбер, а также за передачу изменений в слой UI для обновления.'
      }
    },
    quickStart: {
      title: 'Быстрый старт',
      step1: 'Нажмите {plus} в левом верхнем углу, чтобы открыть палитру узлов, и перетащите узел на холст',
      step2: 'При перетаскивании файла его тип определяется автоматически и создаётся соответствующий узел File',
      step3: 'Перетащите от выходного порта узла (правая точка) к входному порту другого узла (левая точка), чтобы провести соединение',
      step4: 'Дважды щёлкните по узлу или нажмите значок шестерёнки на узле, чтобы настроить его параметры',
      step5: 'Если у узла настроена {help}, нажмите значок вопроса, чтобы посмотреть подробное описание работы этого узла'
    },
    nodeTypes: {
      title: 'Обзор типов узлов',
      category: 'Категория',
      common: 'Обычные узлы',
      sep: ', ',
      input: 'Вход',
      process: 'Обработка',
      output: 'Вывод / Отображение',
      container: 'Контейнер',
      footer: 'В списке «Справка по узлам» слева перечислены узлы, для которых зарегистрированы справочные документы. Нажмите на любой, чтобы посмотреть подробное описание.'
    },
    gallery: {
      title: 'Посмотрите, что он умеет',
      caption: 'Соедините узлы {imageGen}, {llm}, {code} и другие, чтобы построить полные автоматизированные рабочие процессы. Ниже — конвейер «генератора книжек с картинками» — он разделяет текст на абзацы, создаёт иллюстрацию для каждого и автоматически собирает страницы, всё перетаскиванием и соединением узлов на холсте.'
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
      time: 'Дата',
      date: 'Дата',
      image: 'Фото',
      audio: 'Аудио файл',
      file: 'Файл'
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

export default ru