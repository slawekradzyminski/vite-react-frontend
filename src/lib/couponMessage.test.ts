import { describe, expect, it } from 'vitest';
import { localiseCouponMessage } from './couponMessage';

describe('localiseCouponMessage', () => {
  const asPln = (amountUsd: number) => `${(amountUsd * 4).toFixed(2)} zł`;

  it('formats the minimum order amount in the display currency', () => {
    // given / when / then
    expect(localiseCouponMessage('Order subtotal must be at least 100.00', asPln)).toBe('Order subtotal must be at least 400.00 zł');
  });

  it('leaves every other message unchanged', () => {
    // given / when / then
    expect(localiseCouponMessage('Coupon has expired', asPln)).toBe('Coupon has expired');
  });
});
