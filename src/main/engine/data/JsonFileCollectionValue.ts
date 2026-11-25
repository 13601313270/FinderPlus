import { FileCollectionValue } from './FileCollectionValue'
import { JsonFileValue } from './JsonFileValue'
import type { ValueKind } from './Value'

/**
 * JSON 文件集合传输子：一个 Edge 里装 N 个 JsonFileValue。
 *
 * 继承链：JsonFileCollectionValue → FileCollectionValue → CollectionValue → Value
 * fingerprint 由 CollectionValue 基类统一计算，跟 JsonFileValue 自身的文件内容 hash 对齐。
 */
export class JsonFileCollectionValue extends FileCollectionValue<JsonFileValue> {
  static readonly VALUE_NAME: ValueKind = 'json-file-collection'

  constructor(items?: readonly JsonFileValue[]) {
    super(items)
  }

  override get displayLabel(): string {
    if (this.isNull) return '(null)'
    if (this.items!.length === 0) return '(empty JSON file collection)'
    return `${this.items!.length} JSON files`
  }
  
  override clone(): JsonFileCollectionValue {
    return new JsonFileCollectionValue(this.items?.map(item => item.clone()))
  }
}
