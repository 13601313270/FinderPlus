import { CollectionValue } from './CollectionValue'
import { StringValue } from './StringValue'
import type { ValueKind } from './Value'

/**
 * 字符串集合传输子：一个 Edge 里装 N 个 StringValue。
 *
 * 继承链：StringCollectionValue → CollectionValue → Value
 * fingerprint 由 CollectionValue 基类统一计算。
 */
export class StringCollectionValue extends CollectionValue<StringValue> {
  static readonly VALUE_NAME: ValueKind = 'string-collection'

  constructor(items?: readonly StringValue[]) {
    super(items)
  }

  override get displayLabel(): string {
    if (this.isNull) return '(null)'
    if (this.items!.length === 0) return '(empty string collection)'
    return `${this.items!.length} strings`
  }

  override clone(): StringCollectionValue {
    return new StringCollectionValue(this.items?.map(item => item.clone()))
  }
}
