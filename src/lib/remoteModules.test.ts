import { afterEach, describe, expect, it, vi } from 'vitest';
import { forgetRemotes, loadRemote } from './remoteModules';

describe('remoteModules', () => {
  afterEach(() => {
    forgetRemotes();
    vi.useRealTimers();
  });

  it('loads each URL once', async () => {
    const load = vi.fn().mockResolvedValue({ VERSION: '1' });
    await expect(loadRemote('https://a.test/remote.js', load)).resolves.toEqual({ VERSION: '1' });
    await loadRemote('https://a.test/remote.js', load);
    await loadRemote('https://b.test/remote.js', load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('gives up after ten seconds and tries again next time', async () => {
    vi.useFakeTimers();
    const load = vi.fn().mockReturnValueOnce(new Promise(() => {})).mockResolvedValue({});
    const first = loadRemote('https://slow.test/remote.js', load);
    vi.advanceTimersByTime(10_000);
    await expect(first).rejects.toThrow('Timed out loading https://slow.test/remote.js');
    await expect(loadRemote('https://slow.test/remote.js', load)).resolves.toEqual({});
    expect(load).toHaveBeenCalledTimes(2);
  });
});
