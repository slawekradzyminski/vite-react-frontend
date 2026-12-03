import { afterEach, describe, expect, it } from 'vitest';
import { bugOn } from './bugMode';

describe('bugOn', () => {
  afterEach(() => {
    delete window.__APP_CONFIG__;
  });

  it('is off without a runtime config', () => {
    expect(bugOn('B17')).toBe(false);
  });

  it('is off when the mode is null', () => {
    window.__APP_CONFIG__ = { mode: null };
    expect(bugOn('B27')).toBe(false);
  });

  it('is on for every ID in training mode', () => {
    window.__APP_CONFIG__ = { mode: 'training' };
    expect(bugOn('B17')).toBe(true);
    expect(bugOn('B27')).toBe(true);
  });
});
