# 画布右上角节点列表下拉实现计划

## Repository Research

**现有架构**
- 画布容器 `stage__canvas`（App.vue L1583）内部已有 NodePalette（左上角）、Minimap、ContextMenu 等浮层，均为绝对定位的屏幕层元素，不受世界层 transform 影响。
- 节点数据源：`workspaceScene.allNodes`，通过 `sceneTick` ref 触发 Vue computed 重算。App.vue 已有一个 `nodes` computed（L567）过滤掉了被 `containerNode` 收养的子节点。
- 视口定位已有现成函数：`centerViewportOn(wx, wy, width, height)`（canvas/viewport.ts L107），App.vue 里的 `focusNodeById`（L523）已展示了如何使用它把一个节点滚到中心：`centerViewportOn(nx + bw/2, ny + bh/2, canvasEl.clientWidth, canvasEl.clientHeight)`。
- 节点标题：优先用 `node.displayNameValue`，否则回退到 manifest.title（多语言）再回退到 type 字符串。NodePalette 的 manifest 展示用的是 `resolveNodeTitle(manifest, language.value)`。
- NodePalette 的交互模式：mouseenter 展开下拉，mouseleave 延迟收起；下拉面板有过渡动画、搜索框、分类分组。新组件可以复用类似的风格，但节点列表数量通常不会很多（画布上 20~30 个节点封顶），所以简化为：按钮点击展开、外部点击收起；按 type 分组或平铺展示都行。

**定位**
- 画布容器右上角，与左上角 NodePalette 对称。`position: absolute; top: 12px; right: 12px; z-index: 20;`。
- 左侧有 Minimap 在右下，右上这个按钮不会和已有元素冲突。

**节点跳转**
- 直接复用 App.vue 里已有的 `centerViewportOn` 模式。emit `focus-node` 事件给 App.vue，App.vue 调用 `centerViewportOn`。
- 目前"跳转"就是把画布中心平移到节点中心。后续如果要加短暂高亮效果，可在 App.vue 里做（加一个 `focusedNodeId` ref + NodeShell 上的高亮 border/ring），但本轮先不做，只做定位。

## Files and Modules

- **新建** `src/renderer/src/components/NodeList.vue`
  - 接收 `nodes: Node[]` prop、`language: string` prop
  - emit `focus-node(nodeId: string)` 事件
  - 绝对定位在右上角的一个按钮 + 下拉面板
  - 下拉里列出所有节点，每项显示 manifest 图标 + manifest 名称 + 节点 displayName（若有），hover 或快捷按钮触发定位
  - 可选：按 type 分组、或直接平铺；每项显示节点 id/序号方便用户辨认
  - 下拉面板复用 NodePalette 的过渡动画和样式风格

- **修改** `src/renderer/src/App.vue`
  - 在 NodePalette 旁边（或之后）加 `<NodeList :nodes="nodes" language="..." @focus-node="focusNodeById" />`
  - `focusNodeById` 函数已经存在（L523），可以直接复用作事件 handler，或者封装一下（因为已经接收 `{ nodeId }` payload，emit 时注意参数对齐）
  - 需要 import NodeList 组件
  - 传给 NodeList 的 `nodes` 直接用 App.vue 里已有的 `nodes` computed（过滤了 containerNode 子节点，和画布渲染一致）

- **可选** 追加 i18n key 到 15 个 locales 文件
  - 新组件的按钮 title、空状态文案、下拉 header 等需要的翻译
  - 最小化方案：本轮先用硬编码中/英文，后续补 i18n；或者仿照 palette 键加一个 `nodeList` 分组

## Implementation Steps

1. 在 App.vue 中确认 `focusNodeById` 可以直接作为事件 handler——当前签名 `(payload: { nodeId: string })`，而 emit 传的是 `nodeId: string`，需要在 App.vue 里加一个简单的包装函数，或者改 emit 签名。
2. 创建 NodeList.vue 组件，基本结构：trigger 按钮 + transition 包裹的下拉面板。
3. 实现下拉打开/关闭逻辑：点击按钮 toggle + 全局 mousedown 监听关闭（和 NodePalette 的 `onDocumentPointerDown` 模式一致，但不需要 mouseenter/mouseleave 展开——用户更习惯按钮点击展开节点列表）。
4. 下拉里渲染节点列表：每项 = manifest icon + manifest label（resolveNodeTitle）+ 节点 displayName（若有）+ 一个定位图标按钮（可选，也可以整行点击定位）。
5. emit `focus-node` 事件，App.vue 接到后调 `centerViewportOn`。
6. 在 App.vue 画布容器右上角放这个组件。
7. 给 NodeList 补基础样式：trigger 按钮复用 NodePalette 的 `.palette__trigger` 风格（34×34，圆角 8，边框 hover 变蓝），下拉面板复用 `.palette__menu` 的阴影/圆角。

## Dependencies and Considerations

- **节点顺序**：用户添加节点的时间顺序通常能反映其思考流程，但当前 `workspaceScene.allNodes` 是否保序？需要确认。如果不保序，可以在 NodeList 里按 `node.position[1], node.position[0]` 排序（从左上到右下的位置顺序），这对用户找节点更直观。
- **容器节点（FolderNode）**：App.vue 的 `nodes` computed 已经 filter 掉了 `containerNode === true` 的子节点。FolderNode 本身是顶级节点会出现，但里面的子节点不出现——这和画布渲染一致，是对的。
- **节点太多**：一张画布可能几十上百个节点，下拉需要 max-height + 内部滚动。参考 NodePalette 的 `max-height: 80vh; overflow-y: auto`。
- **最小化节点**：minimized 的节点在列表里和正常节点一样显示即可，因为列表显示的是 manifest 图标而非节点卡片本身。

## Validation

- 添加/删除节点时列表实时更新（依赖 `nodes` computed + `sceneTick`）
- 点击列表项 → 画布平滑平移到节点中心
- 列表为空（0 节点）时显示空状态文案
- 点击按钮 toggle 下拉；点击外部区域收起
- 按钮位置和 NodePalette 对称，不被 Minimap/ContextMenu 遮挡

## Risks

- **Focus 动画**：当前 `centerViewportOn` 是直接赋值平移偏移，没有过渡。如果需要平滑滚动到节点，可以在 viewport.ts 里加一个动画版本（用 requestAnimationFrame 插值），但本轮先做跳变，用户体验已经够用了。如果用户反馈"跳得太突兀"，后续再补。
- **节点识别**：同一类型有多个节点（比如画布上 5 个 TextInputNode），列表里显示的名字容易重复。解决方式：优先显示 `node.displayName`（用户可以给节点起自定义名），没有的话显示 manifest label + id 短后缀（如 "文本输入 #3"）。本轮先实现：`displayName` 非空用它，否则用 manifest title（可能重复）。
