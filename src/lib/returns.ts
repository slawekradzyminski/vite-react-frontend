import type { ReturnRequest } from '../types/commerce';
import type { Order } from '../types/order';

/** Units of each product still returnable: bought minus units in the order's other non-rejected returns. */
export function returnableUnits(order: Pick<Order, 'items'>, orderReturns: ReturnRequest[]) {
  const claimed = new Map<number, number>();
  orderReturns
    .filter((request) => request.status !== 'REJECTED')
    .flatMap((request) => request.items ?? [])
    .forEach((line) => {
      if (line.productId != null) claimed.set(line.productId, (claimed.get(line.productId) ?? 0) + (line.quantity ?? 0));
    });
  return new Map(order.items.map((item) => [item.productId, Math.max(item.quantity - (claimed.get(item.productId) ?? 0), 0)]));
}
