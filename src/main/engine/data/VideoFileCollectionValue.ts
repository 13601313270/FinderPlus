import { FileCollectionValue } from './FileCollectionValue'
import { VideoFileValue } from './VideoFileValue'
import type { ValueKind } from './Value'

/**
 * 视频文件集合传输子：一个 Edge 里装 N 个 VideoFileValue。
 *
 * 继承链：VideoFileCollectionValue → FileCollectionValue → CollectionValue → Value
 * fingerprint 由 CollectionValue 基类统一计算，跟 VideoFileValue 自身的文件内容 hash 对齐。
 */
export class VideoFileCollectionValue extends FileCollectionValue<VideoFileValue> {
  static readonly VALUE_NAME: ValueKind = 'video-file-collection'

  constructor(items?: readonly VideoFileValue[]) {
    super(items)
  }

  override get displayLabel(): string {
    if (this.isNull) return '(null)'
    if (this.items!.length === 0) return '(empty video collection)'
    return `${this.items!.length} videos`
  }

  override clone(): VideoFileCollectionValue {
    return new VideoFileCollectionValue(this.items?.map(item => item.clone()))
  }
}
