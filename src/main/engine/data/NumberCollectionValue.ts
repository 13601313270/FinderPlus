import { CollectionValue } from './CollectionValue'
import { NumberValue } from './NumberValue'
import type { ValueKind } from './Value'

/**
 * 数字集合传输子：一个 Edge 里装 N 个 NumberValue。
 *
 * 继承链：NumberCollectionValue → CollectionValue → Value
 * fingerprint 由 CollectionValue 基类统一计算。
 */
export class NumberCollectionValue extends CollectionValue<NumberValue> {
  static readonly VALUE_NAME: ValueKind = 'number-collection'

  constructor(items?: readonly NumberValue[]) {
    super(items)
  }

  override get displayLabel(): string {
    if (this.isNull) return '(null)'
    if (this.items!.length === 0) return '(empty number collection)'
    return `${this.items!.length} numbers`
  }
  
  override clone(): NumberCollectionValue {
    return new NumberCollectionValue(this.items?.map(item => item.clone()))
  }
}
