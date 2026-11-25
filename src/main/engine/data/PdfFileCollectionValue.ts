import { FileCollectionValue } from './FileCollectionValue'
import { PdfFileValue } from './PdfFileValue'
import type { ValueKind } from './Value'

/**
 * PDF 文件集合传输子：一个 Edge 里装 N 个 PdfFileValue。
 *
 * 继承链：PdfFileCollectionValue → FileCollectionValue → CollectionValue → Value
 * fingerprint 由 CollectionValue 基类统一计算，跟 PdfFileValue 自身的文件内容 hash 对齐。
 */
export class PdfFileCollectionValue extends FileCollectionValue<PdfFileValue> {
  static readonly VALUE_NAME: ValueKind = 'pdf-file-collection'

  constructor(items?: readonly PdfFileValue[]) {
    super(items)
  }

  override get displayLabel(): string {
    if (this.isNull) return '(null)'
    if (this.items!.length === 0) return '(empty PDF collection)'
    return `${this.items!.length} PDFs`
  }
  
  override clone(): PdfFileCollectionValue {
    return new PdfFileCollectionValue(this.items?.map(item => item.clone()))
  }
}
