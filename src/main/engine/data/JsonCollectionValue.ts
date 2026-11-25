import { CollectionValue } from './CollectionValue'
import { JsonValue } from './JsonValue'
import type { ValueKind } from './Value'

/**
 * JSON 集合传输子：一个 Edge 里装 N 个 JsonValue。
 *
 * 继承链：JsonCollectionValue → CollectionValue → Value
 * fingerprint 由 CollectionValue 基类统一计算。
 */
export class JsonCollectionValue extends CollectionValue<JsonValue> {
  static readonly VALUE_NAME: ValueKind = 'json-collection'

  constructor(items?: readonly JsonValue[]) {
    super(items)
  }

  override get displayLabel(): string {
    if (this.isNull) return '(null)'
    if (this.items!.length === 0) return '(empty json collection)'
    return `${this.items!.length} json values`
  }
  
  override clone(): JsonCollectionValue {
    return new JsonCollectionValue(this.items?.map(item => item.clone()))
  }
}
