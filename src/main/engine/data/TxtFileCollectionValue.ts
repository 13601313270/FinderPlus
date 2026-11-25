import { FileCollectionValue } from './FileCollectionValue'
import { TxtFileValue } from './TxtFileValue'
import type { ValueKind } from './Value'

/**
 * 文本文件集合传输子：一个 Edge 里装 N 个 TxtFileValue。
 *
 * 继承链：TxtFileCollectionValue → FileCollectionValue → CollectionValue → Value
 * fingerprint 由 CollectionValue 基类统一计算，跟 TxtFileValue 自身的文件内容 hash 对齐。
 */
export class TxtFileCollectionValue extends FileCollectionValue<TxtFileValue> {
  static readonly VALUE_NAME: ValueKind = 'txt-file-collection'

  constructor(items?: readonly TxtFileValue[]) {
    super(items)
  }

  override get displayLabel(): string {
    if (this.isNull) return '(null)'
    if (this.items!.length === 0) return '(empty text collection)'
    return `${this.items!.length} text files`
  }
  
  override clone(): TxtFileCollectionValue {
    return new TxtFileCollectionValue(this.items?.map(item => item.clone()))
  }
}
