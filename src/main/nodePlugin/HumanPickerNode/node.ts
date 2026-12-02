import { NumberValue } from '../../engine/data/NumberValue'
import { StringValue } from '../../engine/data/StringValue'
import { BoolValue } from '../../engine/data/BoolValue'
import { JsonValue } from '../../engine/data/JsonValue'
import { FileValue } from '../../engine/data/FileValue'
import { ImgFileValue } from '../../engine/data/ImgFileValue'
import { TxtFileValue } from '../../engine/data/TxtFileValue'
import { HtmlFileValue } from '../../engine/data/HtmlFileValue'
import { JsonFileValue } from '../../engine/data/JsonFileValue'
import { PdfFileValue } from '../../engine/data/PdfFileValue'
import { VideoFileValue } from '../../engine/data/VideoFileValue'
import { AudioFileValue } from '../../engine/data/AudioFileValue'
import { CollectionValue } from '../../engine/data/CollectionValue'
import { NumberCollectionValue } from '../../engine/data/NumberCollectionValue'
import { StringCollectionValue } from '../../engine/data/StringCollectionValue'
import { BoolCollectionValue } from '../../engine/data/BoolCollectionValue'
import { JsonCollectionValue } from '../../engine/data/JsonCollectionValue'
import { ImgFileCollectionValue } from '../../engine/data/ImgFileCollectionValue'
import { TxtFileCollectionValue } from '../../engine/data/TxtFileCollectionValue'
import { HtmlFileCollectionValue } from '../../engine/data/HtmlFileCollectionValue'
import { JsonFileCollectionValue } from '../../engine/data/JsonFileCollectionValue'
import { PdfFileCollectionValue } from '../../engine/data/PdfFileCollectionValue'
import { VideoFileCollectionValue } from '../../engine/data/VideoFileCollectionValue'
import { AudioFileCollectionValue } from '../../engine/data/AudioFileCollectionValue'
import { MixFileCollectionValue } from '../../engine/data/mixFileCollectionValue'
import { InputPort } from '../../engine/port/InputPort'
import { OutputPort } from '../../engine/port/OutputPort'
import { Node } from '../../engine/node/Node'
import type { Value } from '../../engine/data/Value'

const NODE_HEIGHT = 220

/** 飞书推送超时再次提醒的间隔（毫秒）：5 分钟 */
const REMINDER_DELAY = 5 * 60 * 1000

// —— CollectionKind 枚举（与 LoopNode 共用同一套） ——

/** HumanPickerNode DetailPanel 可配置的 CollectionValue 类型 */
export type CollectionKind =
  | 'numbercollection' | 'stringcollection' | 'boolcollection' | 'jsoncollection'
  | 'filecollection'
  | 'imgfilecollection' | 'txtfilecollection' | 'htmlfilecollection'
  | 'jsonfilecollection' | 'pdffilecollection'
  | 'videocollection' | 'audiocollection'

/** 所有合法 CollectionKind，持久化校验用 */
export const ALL_COLLECTION_KINDS: readonly CollectionKind[] = [
  'numbercollection', 'stringcollection', 'boolcollection', 'jsoncollection',
  'filecollection',
  'imgfilecollection', 'txtfilecollection', 'htmlfilecollection',
  'jsonfilecollection', 'pdffilecollection',
  'videocollection', 'audiocollection',
] as const

/** 默认类型 */
export const DEFAULT_KIND: CollectionKind = 'stringcollection'

/** UI 显示标签（DetailPanel 用） */
export const COLLECTION_KIND_LABELS: Record<CollectionKind, string> = {
  numbercollection: 'number collection',
  stringcollection: 'string collection',
  boolcollection: 'bool collection',
  jsoncollection: 'json collection',
  filecollection: 'file collection',
  imgfilecollection: 'img file collection',
  txtfilecollection: 'txt file collection',
  htmlfilecollection: 'html file collection',
  jsonfilecollection: 'json file collection',
  pdffilecollection: 'pdf file collection',
  videocollection: 'video collection',
  audiocollection: 'audio collection',
}

/** CollectionKind → CollectionValue 构造器（输入端口 accepts 用） */
const KIND_TO_COLLECTION_CLASS: Record<
  CollectionKind,
  { readonly VALUE_NAME: string; prototype: CollectionValue<Value>; new (...args: any[]): CollectionValue<Value> }
> = {
  numbercollection: NumberCollectionValue,
  stringcollection: StringCollectionValue,
  boolcollection: BoolCollectionValue,
  jsoncollection: JsonCollectionValue,
  filecollection: MixFileCollectionValue,
  imgfilecollection: ImgFileCollectionValue,
  txtfilecollection: TxtFileCollectionValue,
  htmlfilecollection: HtmlFileCollectionValue,
  jsonfilecollection: JsonFileCollectionValue,
  pdffilecollection: PdfFileCollectionValue,
  videocollection: VideoFileCollectionValue,
  audiocollection: AudioFileCollectionValue,
}

/** CollectionKind → 对应的子 Value 子类（输出端口 valueClass 用） */
const KIND_TO_ITEM_CLASS: Record<
  CollectionKind,
  { readonly VALUE_NAME: string; prototype: Value; new (...args: any[]): Value }
> = {
  numbercollection: NumberValue,
  stringcollection: StringValue,
  boolcollection: BoolValue,
  jsoncollection: JsonValue,
  filecollection: FileValue,
  imgfilecollection: ImgFileValue,
  txtfilecollection: TxtFileValue,
  htmlfilecollection: HtmlFileValue,
  jsonfilecollection: JsonFileValue,
  pdffilecollection: PdfFileValue,
  videocollection: VideoFileValue,
  audiocollection: AudioFileValue,
}

/**
 * 人工选择节点：DetailPanel 里选一种 CollectionValue 类型，
 * 上游推这种集合 → 一条条排队让用户挑元素 → 把选中的元素本身透传到输出端口。
 *
 * 与 HumanReviewNode 同构（FIFO queue / current），差别只在：
 * - 入队项是 CollectionValue，用户挑集合里一个元素透传
 * - CollectionKind 由 DetailPanel 配置（非运行时从上游动态推导）
 *   → 输入端口 accepts 自动收紧到该 CollectionValue 子类
 *   → 输出端口 valueClass 自动收紧到对应子 Value 子类
 *
 * DetailPanel 切 kind → rebuildAllDynamicPorts() → 旧连线断开（破坏性）+ 队列清空
 * （队列里原有集合类型跟新 kind 不匹配，留着没用）。
 */
export class HumanPickerNode extends Node {
  static readonly TYPE = 'human-picker'
  readonly type = HumanPickerNode.TYPE

  // —— 动态端口（随 kind 重建） ——

  /** 输入端口 */
  private _input!: InputPort
  get input(): InputPort { return this._input }

  /** 输出端口 */
  private _selectionOutput!: OutputPort<Value>
  get selectionOutput(): OutputPort<Value> { return this._selectionOutput }

  // —— 配置（DetailPanel 里改） ——

  /** CollectionValue 类型 */
  private _kind: CollectionKind = DEFAULT_KIND
  get kind(): CollectionKind { return this._kind }

  // —— 运行时状态 ——

  /** FIFO 待处理集合队列（不含 current） */
  private readonly queue: CollectionValue<Value>[] = []

  /** 当前正在挑选的集合；undefined 表示队列为空 */
  private current: CollectionValue<Value> | undefined

  // —— 飞书推送配置 ——

  /** 是否启用飞书推送 */
  private feishuEnabled = false

  /** 全局飞书联系人 id（引用 SettingsDialog 里的飞书联系人列表） */
  private feishuPersonId = ''

  /** 全局机器人 id（联系人不再绑 botId，节点自己选发送管道） */
  private feishuBotId = ''

  /** 最后一张飞书选择卡片的状态（发完后存，selectItem 后用来更新卡片为已处理状态） */
  private _feishuCardState: { messageId: string; appId: string; appSecret: string; originalTitle: string } | undefined

  /** 5 分钟超时再提醒的定时器；undefined 表示没有待触发的提醒 */
  private reminderTimer: ReturnType<typeof setTimeout> | undefined

  constructor(id: string) {
    super(id)
    // 一次性建好端口（跟 LoopNode 同构）
    this.rebuildAllDynamicPorts()
    this.setBox(220, NODE_HEIGHT)
  }

  isPositionAcceptFileDrop(_relativeX: number, _relativeY: number): boolean {
    return false
  }

  onFileDrop(_sourcePath: string): void {
    // 本节点不接收文件拖入
  }

  // —— 渲染层读的状态 ——

  /** 当前集合里的候选元素列表（只读）；无 current 返回空数组 */
  get candidates(): readonly Value[] {
    return this.current?.items ?? []
  }

  /** 队列中还有多少个集合（不含 current） */
  get pendingCount(): number {
    return this.queue.length
  }

  /** 是否有 current */
  get hasCurrent(): boolean {
    return this.current !== undefined
  }

  /** 当前集合的 displayLabel */
  get currentLabel(): string {
    return this.current?.displayLabel ?? ''
  }

  /** 输出端口当前元素类型的 VALUE_NAME（DetailPanel 提示用） */
  get displayItemKind(): string {
    return KIND_TO_ITEM_CLASS[this._kind].VALUE_NAME
  }

  // —— 配置修改（破坏性：重建端口 + 断边 + 清队列） ——

  /** DetailPanel 调：切 CollectionKind → 重建端口 → 清空队列（旧类型不匹配） */
  setKind(kind: CollectionKind): void {
    if (!ALL_COLLECTION_KINDS.includes(kind)) return
    if (kind === this._kind) return
    this._kind = kind
    this.queue.length = 0
    this.current = undefined
    this.clearReminder()
    this.rebuildAllDynamicPorts()
    this.notifyChanged()
    // 端口重建后可能没有边了 → completeRun 让节点稳定
    this.completeRun()
  }

  // —— 飞书推送配置 getter/setter ——

  getFeishuEnabled(): boolean { return this.feishuEnabled }
  setFeishuEnabled(v: boolean): void { this.feishuEnabled = v; this.notifyChanged() }

  getFeishuPersonId(): string { return this.feishuPersonId }
  setFeishuPersonId(v: string): void { this.feishuPersonId = v.trim(); this.notifyChanged() }

  getFeishuBotId(): string { return this.feishuBotId }
  setFeishuBotId(v: string): void { this.feishuBotId = v.trim(); this.notifyChanged() }

  /** 移除旧端口 → 按当前 kind 建新的 */
  private rebuildAllDynamicPorts(): void {
    if (this._input) this.removeInput(this._input)
    if (this._selectionOutput) this.removeOutput(this._selectionOutput)

    // 建输入端口：accepts 收紧到 kind 对应的 CollectionValue 子类
    const InCollectionClass = KIND_TO_COLLECTION_CLASS[this._kind]
    this._input = new InputPort('input', {
      accepts: [InCollectionClass],
      label: { zh: '集合输入', en: 'Collection Input' },
    })
    this.addInput(this._input)

    // 建输出端口：valueClass = kind 对应的子 Value 子类
    const OutItemClass = KIND_TO_ITEM_CLASS[this._kind]
    this._selectionOutput = new OutputPort('selection', OutItemClass, {
      zh: '选中项',
      en: 'Selection',
    })
    this.addOutput(this._selectionOutput)
  }

  // —— 输入通知 & 队列 ——

  inputPortReceiveValue(_ports: InputPort[]): void {
    const values = this.input.value
    const hasEdges = this.input.incomingEdgeCount > 0

    if (!hasEdges) {
      // 上游完全断开 → 停止接收新项，但保留已有队列（队列里的集合是用户要处理的）
      // 端口在 setKind 时已固定，不需要在断开时重建
      if (this.current === undefined) {
        this.notifyChanged()
        this.completeRun()
      } else {
        this.notifyChanged()
        // 保持 dirty：有 current 等用户选
      }
      return
    }

    if (values.length === 0) {
      // 有连线但还没值 → stable（端口已固定，不需要对齐）
      this.notifyChanged()
      this.completeRun()
      return
    }

    // 入队
    const value = values[0]
    // 类型守卫：端口 accepts 已收紧到 kind 对应的具体集合类，
    // 理论上不会走到这里；防御性兜底
    const ExpectedClass = KIND_TO_COLLECTION_CLASS[this._kind]
    if (!(value instanceof ExpectedClass)) {
      this.notifyChanged()
      this.completeRun()
      return
    }

    const col = value as CollectionValue<Value>
    const wasEmpty = this.current === undefined
    if (wasEmpty) {
      this.current = col
      // 首次有待选集合 → 启动 5 分钟超时再提醒 + 发飞书推送
      this.scheduleReminder()
      const label = col.displayLabel || '待选择集合'
      const w = window as unknown as {
        notificationApi?: { show: (t: string, b?: string, m?: Record<string, unknown>) => Promise<unknown> }
        getCurrentCanvasId?: () => string
      }
      if (w.notificationApi) {
        const canvasId = w.getCurrentCanvasId?.()
        w.notificationApi.show('人工选择待处理', label, {
          ...(canvasId ? { canvasId } : {}),
          nodeId: this.id
        }).catch(() => { /* noop */ })
      }
      if (this.feishuEnabled && this.feishuPersonId) {
        void this.sendFeishuAsync(col, `人工选择待处理：${label}`).catch(() => { /* noop */ })
      }
    } else {
      this.queue.push(col)
    }
    this.notifyChanged()
    // 保持 dirty：有待处理集合等用户挑
  }

  /** 用户从 current 里挑第 index 个元素 → 透传并弹出 current，爆下一个 */
  selectItem(index: number): void {
    const items = this.current?.items
    if (!items) return
    if (index < 0 || index >= items.length) return

    const picked = items[index]
    this.selectionOutput.commit(picked.clone(), { force: true })
    // 更新飞书卡片为已处理状态
    this._updateFeishuCard(index, picked.displayLabel || picked.constructor.name)
    this.advance()
  }

  /** 选完一项后：弹出 current，爆下一个 → 如果还有下一个自动发飞书卡片 + 重启超时提醒 */
  private advance(): void {
    this.current = this.queue.shift()
    if (this.current !== undefined) {
      // 还有下一个 → 重启超时提醒 + 自动发飞书卡片
      this.clearReminder()
      this.scheduleReminder()
      const label = this.current.displayLabel || '待选择集合'
      if (this.feishuEnabled && this.feishuPersonId) {
        void this.sendFeishuAsync(this.current, `人工选择待处理：${label}`).catch(() => { /* noop */ })
      }
    } else {
      this.clearReminder()
    }
    this.notifyChanged()
    if (this.current === undefined) {
      // 队列空了 → stable
      this.completeRun()
    }
  }

  // —— 超时再提醒 ——

  /** 安排 5 分钟后再次发提醒；已有定时器则先清掉再重排 */
  private scheduleReminder(): void {
    this.clearReminder()
    this.reminderTimer = setTimeout(() => {
      // 触发时 current 可能已被选完，双重检查
      if (this.current === undefined) return
      const label = this.current.displayLabel || '待选择集合'
      const w = window as unknown as {
        notificationApi?: { show: (t: string, b?: string, m?: Record<string, unknown>) => Promise<unknown> }
      }
      if (w.notificationApi) {
        w.notificationApi.show('人工选择待处理（已超时）', label, { nodeId: this.id }).catch(() => { /* noop */ })
      }
      if (this.feishuEnabled && this.feishuPersonId) {
        void this.sendFeishuAsync(this.current, `人工选择已超时 5 分钟：${label}`).catch(() => { /* noop */ })
      }
      this.reminderTimer = undefined
    }, REMINDER_DELAY)
  }

  /** 清除待触发的提醒定时器 */
  private clearReminder(): void {
    if (this.reminderTimer !== undefined) {
      clearTimeout(this.reminderTimer)
      this.reminderTimer = undefined
    }
  }

  /**
   * 飞书异步推送——发 N 选 1 卡片（interactive）。
   * 卡片用 select_static 下拉选择器列出所有候选，用户选完点确认按钮提交。
   * 按钮 value 带 { action: 'pick', nodeId }，form_value 里带 pick_index（字符串形式的 index）。
   *
   * 图片类集合：逐张 uploadImage 拿 image_key → markdown + img element 展示
   * 文件类集合：卡片里只显示文件名
   * 其他类型：displayLabel 直接进 markdown
   */
  private async sendFeishuAsync(col: CollectionValue<Value>, textLabel: string): Promise<void> {
    if (!this.feishuEnabled || !this.feishuPersonId) return

    const w = window as unknown as {
      notificationApi?: { show: (t: string, b?: string, m?: Record<string, unknown>) => Promise<unknown> }
    }

    if (!this.feishuBotId) {
      w.notificationApi?.show('飞书推送失败', '请先在人工选择节点配置里选择飞书机器人')
      return
    }

    const person = window.feishuApi?.resolvePerson(this.feishuPersonId)
    if (!person) {
      w.notificationApi?.show('飞书推送失败', '联系人已删除或配置无效')
      return
    }
    if (!person.enabled) return

    const creds = window.feishuApi?.resolveBotCredentials(this.feishuBotId)
    if (!creds) {
      w.notificationApi?.show('飞书推送失败', '机器人凭证已删除或无效')
      return
    }

    try {
      // —— 确保 WS 长连接已建立（收 card.action.trigger 按钮回调需要）——
      // @ts-ignore
      await window.feishuApi.start({ appId: creds.appId, appSecret: creds.appSecret }).catch(() => {
        // WS 连接失败不阻塞发卡——REST 发消息不依赖 WS，只是收不到按钮回调
      })

      const items = col.items ?? []
      const imageKeys: string[] = []
      let descriptionBody = textLabel

      // —— 图片集合：逐张上传拿 image_key ——
      if (this._kind === 'imgfilecollection') {
        if (items.length === 0) {
          descriptionBody = `${textLabel}\n\n_(空图片集合)_`
        } else {
          for (const item of items) {
            const img = item as { file?: File }
            if (!img.file) continue
            const buffer = await img.file.arrayBuffer()
            // @ts-ignore
            const uploadRes = await window.feishuApi?.uploadImage({
              appId: creds.appId,
              appSecret: creds.appSecret,
              fileName: img.file.name || 'image.png',
              buffer
            })
            if (!uploadRes?.ok) {
              w.notificationApi?.show('飞书推送失败', uploadRes?.error || '图片上传失败')
              return
            }
            imageKeys.push(uploadRes.imageKey)
          }
          descriptionBody = `${textLabel}\n\n**图片**: \`${items.length} 张\``
        }
      } else {
        // 其他集合：在 description 里简单列出前几个候选名称 + 总数
        if (items.length === 0) {
          descriptionBody = `${textLabel}\n\n_(空集合)_`
        } else {
          const previewItems = items.slice(0, 5).map((it, i) => `${i + 1}. ${it.displayLabel || it.constructor.name}`).join('\n')
          const more = items.length > 5 ? `\n\n…还有 ${items.length - 5} 项` : ''
          const snippet = (previewItems + more).length > 800 ? (previewItems + more).slice(0, 800) + '\n…(已截断)' : (previewItems + more)
          descriptionBody = `${textLabel}\n\n**候选列表**（共 ${items.length} 项）:\n\n${snippet}`
        }
      }

      // —— 拼 select_static 的 options ——
      const options = items.map((it, i) => ({
        text: { tag: 'plain_text' as const, content: `${i + 1}. ${it.displayLabel || it.constructor.name}` },
        value: String(i)
      }))

      // —— 拼飞书卡片 JSON（Card JSON 2.0）——
      const card = {
        schema: '2.0',
        config: { wide_screen_mode: true, enable_forward: false },
        header: {
          title: { tag: 'plain_text', content: textLabel.length > 30 ? textLabel.slice(0, 30) + '…' : textLabel },
          template: 'blue'
        },
        body: {
          elements: [
            { tag: 'markdown', content: descriptionBody },
            ...imageKeys.map(key => ({ tag: 'img', img_key: key, alt: { tag: 'plain_text', content: '' } })),
            { tag: 'hr' },
            // select_static 下拉选择器 + 确认按钮
            {
              tag: 'form',
              name: 'pick_form',
              direction: 'vertical' as const,
              elements: [
                {
                  tag: 'select_static',
                  name: 'pick_index',
                  placeholder: { tag: 'plain_text', content: items.length > 0 ? '请选择一个候选' : '(无候选)' },
                  initial_option: options.length > 0 ? options[0].value : undefined,
                  options: options.length > 0 ? options : [{ text: { tag: 'plain_text' as const, content: '(无候选)' }, value: '-1' }]
                },
                {
                  tag: 'button',
                  name: 'btn_pick_submit',
                  text: { tag: 'plain_text', content: '✅ 确认选择' },
                  type: 'primary',
                  form_action_type: 'submit' as const,
                  behaviors: [{
                    type: 'callback' as const,
                    value: { action: 'pick', nodeId: this.id }
                  }]
                }
              ]
            }
          ]
        }
      }

      // @ts-ignore
      const sendRes = await window.feishuApi?.send({
        appId: creds.appId,
        appSecret: creds.appSecret,
        receiveId: person.receiveId,
        receiveIdType: person.receiveIdType,
        msgType: 'interactive',
        cardJson: JSON.stringify(card)
      })
      if (sendRes && !sendRes.ok) {
        w.notificationApi?.show('飞书推送失败', sendRes.error || '未知错误')
        return
      }

      // —— 存卡片状态（selectItem 后用来更新卡片为已处理状态）——
      if (sendRes?.messageId) {
        this._feishuCardState = {
          messageId: sendRes.messageId,
          appId: creds.appId,
          appSecret: creds.appSecret,
          originalTitle: textLabel
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      w.notificationApi?.show('飞书推送失败', msg)
    }
  }

  /**
   * 把飞书选择卡片更新成已处理状态（无按钮、显示选中结果）。
   * 仅当发卡片时存了 messageId + creds 才执行；不执行也不影响正常流程。
   */
  private _updateFeishuCard(index: number, pickedLabel: string): void {
    const state = this._feishuCardState
    if (!state) return
    // 异步更新，不阻塞 Canvas 主流程
    void (async () => {
      const processedCard = {
        schema: '2.0',
        header: {
          title: { tag: 'plain_text', content: '✅ 人工选择已完成' },
          template: 'green'
        },
        body: {
          elements: [
            {
              tag: 'markdown',
              content: `**结果**: ✅ 已选择第 ${index + 1} 项\n\n**选中内容**: \`${pickedLabel}\`\n\n${state.originalTitle}`
            }
          ]
        }
      }
      try {
        // @ts-ignore
        const res = await window.feishuApi?.update({
          appId: state.appId,
          appSecret: state.appSecret,
          messageId: state.messageId,
          msgType: 'interactive',
          content: JSON.stringify(processedCard)
        })
        if (res && !res.ok) {
          console.warn('[HumanPickerNode] 更新飞书卡片失败:', res.error)
        }
      } catch (err) {
        console.warn('[HumanPickerNode] 更新飞书卡片异常:', err)
      }
    })()
    // 更新完清掉状态，避免重复更新
    this._feishuCardState = undefined
  }

  // —— 持久化 ——

  getSaveDataByState(): Record<string, unknown> {
    return {
      ...super.getSaveDataByState(),
      kind: this._kind,
      box: [...this.box],
      feishuEnabled: this.feishuEnabled,
      feishuPersonId: this.feishuPersonId,
      feishuBotId: this.feishuBotId
    }
  }

  initStateBySaveData(state: Record<string, unknown>): void {
    super.initStateBySaveData(state)

    let needRebuild = false

    const storedKind = state.kind
    if (typeof storedKind === 'string' && (ALL_COLLECTION_KINDS as readonly string[]).includes(storedKind)) {
      this._kind = storedKind as CollectionKind
      needRebuild = true
    }

    if (needRebuild) {
      this.rebuildAllDynamicPorts()
    }

    const box = state.box as unknown
    if (Array.isArray(box) && box.length === 2 && typeof box[0] === 'number' && typeof box[1] === 'number') {
      this.setBox(box[0], box[1])
    }

    // 恢复飞书推送配置
    if (typeof state.feishuEnabled === 'boolean') this.feishuEnabled = state.feishuEnabled
    if (typeof state.feishuPersonId === 'string') this.feishuPersonId = state.feishuPersonId.trim()
    if (typeof state.feishuBotId === 'string') this.feishuBotId = state.feishuBotId.trim()
    // 运行态不持久化——队列由上游重新 commit 时自动重建
  }
}
