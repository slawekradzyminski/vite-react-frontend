// The backend states coupon minimums as a bare USD number ("Order subtotal must be at least 100.00").
const MINIMUM = /^(Order subtotal must be at least )(\d+(?:\.\d+)?)$/;

/** Shows a coupon minimum with its currency, in the shopper's display currency; other messages stay as sent. */
export function localiseCouponMessage(message: string, formatMoney: (amountUsd: number) => string) {
  const match = MINIMUM.exec(message.trim());
  return match ? `${match[1]}${formatMoney(Number(match[2]))}` : message;
}
