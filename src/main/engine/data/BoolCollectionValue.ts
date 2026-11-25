import { CollectionValue } from './CollectionValue'
import { BoolValue } from './BoolValue'
import type { ValueKind } from './Value'

/**
 * 布尔集合传输子：一个 Edge 里装 N 个 BoolValue。
 *
 * 继承链：BoolCollectionValue → CollectionValue → Value
 * fingerprint 由 CollectionValue 基类统一计算。
 */
export class BoolCollectionValue extends CollectionValue<BoolValue> {
  static readonly VALUE_NAME: ValueKind = 'bool-collection'

  constructor(items?: readonly BoolValue[]) {
    super(items)
  }

  override get displayLabel(): string {
    if (this.isNull) return '(null)'
    if (this.items!.length === 0) return '(empty bool collection)'
    return `${this.items!.length} booleans`
  }
  
  override clone(): BoolCollectionValue {
    return new BoolCollectionValue(this.items?.map(item => item.clone()))
  }
}
