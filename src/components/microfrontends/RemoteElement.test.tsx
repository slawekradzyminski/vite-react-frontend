import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authStorage } from '../../lib/authStorage';
import { RemoteElement } from './RemoteElement';
import { forgetRemotes, loadRemote } from '../../lib/remoteModules';

vi.mock('../../lib/api', () => ({ refreshSession: vi.fn() }));
import { refreshSession } from '../../lib/api';

class FakeTracking extends HTMLElement {
  apiBaseUrl?: string;
  getAccessToken?: () => string | null;
  reload = vi.fn();
}
if (!customElements.get('fake-tracking')) customElements.define('fake-tracking', FakeTracking);

const renderRemote = (load: (src: string) => Promise<unknown>, attributes = { 'order-id': '17' }) =>
  render(
    <MemoryRouter initialEntries={['/orders/17/delivery']}>
      <Routes>
        <Route
          path="/orders/17/delivery"
          element={
            <RemoteElement
              src="https://shop.test/mfe/delivery/remote.js"
              tag="fake-tracking"
              eventPrefix="delivery"
              apiBaseUrl="https://shop.test"
              attributes={attributes}
              testId="order-delivery-remote"
              unavailableMessage="Delivery tracking is unavailable right now."
              load={load}
            />
          }
        />
        <Route path="/orders/18/delivery" element={<p>page:Other</p>} />
      </Routes>
    </MemoryRouter>,
  );

const mounted = () => screen.getByTestId('order-delivery-remote').querySelector('fake-tracking') as FakeTracking | null;

describe('RemoteElement', () => {
  beforeEach(() => {
    forgetRemotes();
    vi.mocked(refreshSession).mockReset();
    authStorage.setTokens({ token: 'access-token', refreshToken: 'refresh-token' });
  });

  afterEach(() => {
    authStorage.clearTokens();
  });

  it('loads the module once and mounts the element with the shell contract', async () => {
    const load = vi.fn().mockResolvedValue({});
    renderRemote(load);
    expect(screen.getByTestId('order-delivery-remote-loading')).toBeInTheDocument();
    await waitFor(() => expect(mounted()).not.toBeNull());
    const element = mounted()!;
    expect(element.getAttribute('order-id')).toBe('17');
    expect(element.apiBaseUrl).toBe('https://shop.test');
    expect(element.getAccessToken?.()).toBe('access-token');
    expect(screen.queryByTestId('order-delivery-remote-loading')).not.toBeInTheDocument();

    await loadRemote('https://shop.test/mfe/delivery/remote.js', load);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('shows a notice when the module cannot be loaded and retries on the next mount', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('404')).mockResolvedValue({});
    const first = renderRemote(load);
    expect(await screen.findByTestId('order-delivery-remote-unavailable')).toHaveTextContent(
      'Delivery tracking is unavailable right now.',
    );
    first.unmount();
    renderRemote(load);
    await waitFor(() => expect(mounted()).not.toBeNull());
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('refreshes the session on a 401 and asks the element to reload, once per cooldown', async () => {
    vi.mocked(refreshSession).mockResolvedValue(true);
    renderRemote(vi.fn().mockResolvedValue({}));
    await waitFor(() => expect(mounted()).not.toBeNull());
    const element = mounted()!;
    await act(async () => {
      element.dispatchEvent(new CustomEvent('delivery:unauthorized', { bubbles: true, composed: true }));
    });
    await waitFor(() => expect(element.reload).toHaveBeenCalledTimes(1));
    await act(async () => {
      element.dispatchEvent(new CustomEvent('delivery:unauthorized', { bubbles: true, composed: true }));
    });
    expect(refreshSession).toHaveBeenCalledTimes(1);
  });

  it('does not reload when the refresh fails', async () => {
    vi.mocked(refreshSession).mockResolvedValue(false);
    renderRemote(vi.fn().mockResolvedValue({}));
    await waitFor(() => expect(mounted()).not.toBeNull());
    const element = mounted()!;
    await act(async () => {
      element.dispatchEvent(new CustomEvent('delivery:unauthorized'));
    });
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(element.reload).not.toHaveBeenCalled();
  });

  it('follows in-app links and ignores others', async () => {
    renderRemote(vi.fn().mockResolvedValue({}));
    await waitFor(() => expect(mounted()).not.toBeNull());
    const element = mounted()!;
    act(() => {
      element.dispatchEvent(new CustomEvent('delivery:navigate', { detail: { path: '//evil.example' } }));
      element.dispatchEvent(new CustomEvent('delivery:navigate', { detail: { path: 'https://evil.example' } }));
    });
    expect(screen.queryByText('page:Other')).not.toBeInTheDocument();
    act(() => {
      element.dispatchEvent(new CustomEvent('delivery:navigate', { detail: { path: '/orders/18/delivery' } }));
    });
    expect(await screen.findByText('page:Other')).toBeInTheDocument();
  });
});
