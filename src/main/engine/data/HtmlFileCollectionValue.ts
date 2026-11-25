import { FileCollectionValue } from './FileCollectionValue'
import { HtmlFileValue } from './HtmlFileValue'
import type { ValueKind } from './Value'

/**
 * HTML 文件集合传输子：一个 Edge 里装 N 个 HtmlFileValue。
 *
 * 继承链：HtmlFileCollectionValue → FileCollectionValue → CollectionValue → Value
 * fingerprint 由 CollectionValue 基类统一计算，跟 HtmlFileValue 自身的文件内容 hash 对齐。
 */
export class HtmlFileCollectionValue extends FileCollectionValue<HtmlFileValue> {
  static readonly VALUE_NAME: ValueKind = 'html-file-collection'

  constructor(items?: readonly HtmlFileValue[]) {
    super(items)
  }

  override get displayLabel(): string {
    if (this.isNull) return '(null)'
    if (this.items!.length === 0) return '(empty HTML collection)'
    return `${this.items!.length} HTML files`
  }
  
  override clone(): HtmlFileCollectionValue {
    return new HtmlFileCollectionValue(this.items?.map(item => item.clone()))
  }
}
