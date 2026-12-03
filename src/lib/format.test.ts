import { describe, it, expect } from 'vitest';
import { formatCount, formatPrice } from './format';

describe('formatPrice', () => {
  it('formats US dollars with thousands separators and two decimals', () => {
    expect(formatPrice(1999.99)).toBe('$1,999.99');
    expect(formatPrice(99999999.99)).toBe('$99,999,999.99');
    expect(formatPrice(12.5)).toBe('$12.50');
    expect(formatPrice(0)).toBe('$0.00');
  });
});

describe('formatCount', () => {
  it('uses the singular for exactly one and the plural otherwise', () => {
    expect(formatCount(1, 'item')).toBe('1 item');
    expect(formatCount(0, 'item')).toBe('0 items');
    expect(formatCount(2, 'item')).toBe('2 items');
    expect(formatCount(1, 'category', 'categories')).toBe('1 category');
    expect(formatCount(3, 'category', 'categories')).toBe('3 categories');
  });
});
