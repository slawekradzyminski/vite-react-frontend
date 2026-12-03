import { BrowserRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, vi } from 'vitest';
import { auth, cart } from '../../lib/api';
import { renderWithProviders } from '../../test/test-utils';
import { Navigation } from './Navigation';
import { Role } from '../../types/auth';

vi.mock('../../lib/api', () => ({
  auth: {
    me: vi.fn(),
    logout: vi.fn().mockResolvedValue({}),
  },
  cart: {
    getCart: vi.fn().mockResolvedValue({
      data: {
        items: [],
        totalItems: 0,
        totalPrice: 0
      }
    }),
  },
}));

describe('Navigation', () => {
  const user = userEvent.setup();

  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    window.history.pushState({}, '', '/');
  });

  it('clears private caches when logging out before another user can sign in', async () => {
    // given
    localStorage.setItem('token', 'fake-token');
    localStorage.setItem('refreshToken', 'fake-refresh');
    vi.mocked(auth.me).mockResolvedValue({ data: {
      username: 'alice', firstName: 'Alice', lastName: 'Tester', roles: [Role.CLIENT],
    } } as never);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(['orders'], { data: { content: [{ id: 42, username: 'alice' }] } });
    client.setQueryData(['order', 42], { username: 'alice' });
    client.setQueryData(['inventory'], { private: true });
    render(<QueryClientProvider client={client}><BrowserRouter><Navigation /></BrowserRouter></QueryClientProvider>);
    // when
    await user.click(await screen.findByTestId('logout-button'));
    // then
    await waitFor(() => expect(localStorage.getItem('token')).toBeNull());
    expect(client.getQueryData(['orders'])).toBeUndefined();
    expect(client.getQueryData(['order', 42])).toBeUndefined();
    expect(client.getQueryData(['inventory'])).toBeUndefined();
  });

  it('shows login link when user is not authenticated', () => {
    // when
    renderWithProviders(<Navigation />);

    // then
    expect(screen.getByText('Login')).toBeInTheDocument();
    expect(screen.queryByText('Logout')).not.toBeInTheDocument();
  });

  it('shows no training-mode badge when bug mode is off', () => {
    // when
    renderWithProviders(<Navigation />);

    // then
    expect(screen.queryByTestId('training-mode-badge')).not.toBeInTheDocument();
  });

  it('shows the training-mode badge next to the brand when bug mode is on, signed out too', () => {
    // given
    window.__APP_CONFIG__ = { mode: 'training' };

    // when
    renderWithProviders(<Navigation />);

    // then
    const badge = screen.getByTestId('training-mode-badge');
    expect(badge).toHaveTextContent('Training mode');
    expect(screen.getByTestId('brand-link').nextElementSibling).toBe(badge);
  });

  it('keeps the session when an auth page is rendered while authenticated (BUG-003)', async () => {
    // given
    localStorage.setItem('token', 'fake-token');
    localStorage.setItem('refreshToken', 'fake-refresh');
    vi.mocked(auth.me).mockResolvedValue({
      data: {
        id: 1,
        username: 'testuser',
        email: 'test@example.com',
        firstName: 'Test',
        lastName: 'User',
        roles: [Role.CLIENT],
      },
      status: 200,
      statusText: 'OK',
      headers: {},
      config: {} as any,
    });
    window.history.pushState({}, '', '/login');

    // when
    renderWithProviders(<Navigation />);

    // then
    expect(await screen.findByText('Logout')).toBeInTheDocument();
    expect(auth.logout).not.toHaveBeenCalled();
    expect(localStorage.getItem('token')).toBe('fake-token');
    expect(localStorage.getItem('refreshToken')).toBe('fake-refresh');
  });

  it('shows user info and logout button when authenticated', async () => {
    // given
    localStorage.setItem('token', 'fake-token');
    localStorage.setItem('refreshToken', 'fake-refresh');
    vi.mocked(auth.me).mockResolvedValue({
      data: {
        id: 1,
        username: 'testuser',
        email: 'test@example.com',
        firstName: 'Test',
        lastName: 'User',
        roles: [Role.CLIENT],
      },
      status: 200,
      statusText: 'OK',
      headers: {},
      config: {} as any,
    });

    // when
    renderWithProviders(<Navigation />);

    // then
    await waitFor(() => {
      expect(screen.getByText('Test User')).toBeInTheDocument();
      expect(screen.getByText('Logout')).toBeInTheDocument();
      expect(screen.queryByText('Login')).not.toBeInTheDocument();
    });
  });

  it('navigates to profile page when username is clicked', async () => {
    // given
    localStorage.setItem('token', 'fake-token');
    localStorage.setItem('refreshToken', 'fake-refresh');
    vi.mocked(auth.me).mockResolvedValue({
      data: {
        id: 1,
        username: 'testuser',
        email: 'test@example.com',
        firstName: 'Test',
        lastName: 'User',
        roles: [Role.CLIENT],
      },
      status: 200,
      statusText: 'OK',
      headers: {},
      config: {} as any,
    });

    renderWithProviders(<Navigation />);

    // when
    const usernameLink = await screen.findByText('Test User');
    await user.click(usernameLink);

    // then
    expect(window.location.pathname).toBe('/profile');
  });

  it('shows the LLM link without the retired AI Lab link when authenticated', async () => {
    // given
    localStorage.setItem('token', 'fake-token');
    localStorage.setItem('refreshToken', 'fake-refresh');
    vi.mocked(auth.me).mockResolvedValue({
      data: {
        id: 1,
        username: 'testuser',
        email: 'test@example.com',
        firstName: 'Test',
        lastName: 'User',
        roles: [Role.CLIENT],
      },
      status: 200,
      statusText: 'OK',
      headers: {},
      config: {} as any,
    });

    // when
    renderWithProviders(<Navigation />);

    // then
    await waitFor(() => {
      expect(screen.getByText('LLM')).toBeInTheDocument();
      expect(screen.queryByText('AI Lab')).not.toBeInTheDocument();
    });
  });

  it('shows QR Code link when authenticated', async () => {
    // given
    localStorage.setItem('token', 'fake-token');
    localStorage.setItem('refreshToken', 'fake-refresh');
    vi.mocked(auth.me).mockResolvedValue({
      data: {
        id: 1,
        username: 'testuser',
        email: 'test@example.com',
        firstName: 'Test',
        lastName: 'User',
        roles: [Role.CLIENT],
      },
      status: 200,
      statusText: 'OK',
      headers: {},
      config: {} as any,
    });

    // when
    renderWithProviders(<Navigation />);

    // then
    await waitFor(() => {
      expect(screen.getByText('QR Code')).toBeInTheDocument();
    });
  });

  it('keeps inventory out of global navigation and directs administrators through Admin', async () => {
    localStorage.setItem('token', 'fake-token');
    vi.mocked(auth.me).mockResolvedValue({
      data: {
        id: 1,
        username: 'admin',
        email: 'admin@example.com',
        firstName: 'Admin',
        lastName: 'User',
        roles: [Role.ADMIN],
      },
      status: 200,
      statusText: 'OK',
      headers: {},
      config: {} as any,
    });

    renderWithProviders(<Navigation />);

    const adminLink = await screen.findByTestId('desktop-menu-admin');
    expect(adminLink).toHaveAttribute('href', '/admin');
    expect(screen.queryByTestId('desktop-menu-inventory')).not.toBeInTheDocument();
  });

  it('does not show inventory navigation to clients', async () => {
    localStorage.setItem('token', 'fake-token');
    vi.mocked(auth.me).mockResolvedValue({
      data: {
        id: 1,
        username: 'client',
        email: 'client@example.com',
        firstName: 'Client',
        lastName: 'User',
        roles: [Role.CLIENT],
      },
      status: 200,
      statusText: 'OK',
      headers: {},
      config: {} as any,
    });

    renderWithProviders(<Navigation />);

    await screen.findByText('Client User');
    expect(screen.queryByTestId('desktop-menu-admin')).not.toBeInTheDocument();
    expect(screen.queryByTestId('desktop-menu-inventory')).not.toBeInTheDocument();
  });

  it('handles logout correctly', async () => {
    // given
    localStorage.setItem('token', 'fake-token');
    localStorage.setItem('refreshToken', 'fake-refresh');
    vi.mocked(auth.me).mockResolvedValue({
      data: {
        id: 1,
        username: 'testuser',
        email: 'test@example.com',
        firstName: 'Test',
        lastName: 'User',
        roles: [Role.CLIENT],
      },
      status: 200,
      statusText: 'OK',
      headers: {},
      config: {} as any,
    });

    renderWithProviders(<Navigation />);
    
    // when
    const logoutButton = await screen.findByText('Logout');
    await user.click(logoutButton);

    // then
    expect(auth.logout).toHaveBeenCalledWith({ refreshToken: 'fake-refresh' });
    expect(localStorage.getItem('token')).toBeNull();
    expect(localStorage.getItem('refreshToken')).toBeNull();
    expect(window.location.pathname).toBe('/login');
  });

  it('starts a new traffic session on logout so the next user never sees this one', async () => {
    // given
    localStorage.setItem('token', 'fake-token');
    localStorage.setItem('refreshToken', 'fake-refresh');
    localStorage.setItem('clientSessionId', 'signed-in-user-session-01');
    vi.mocked(auth.me).mockResolvedValue({ data: {
      username: 'alice', firstName: 'Alice', lastName: 'Tester', roles: [Role.CLIENT],
    } } as never);
    renderWithProviders(<Navigation />);
    // when
    await user.click(await screen.findByTestId('logout-button'));
    // then
    await waitFor(() => expect(localStorage.getItem('token')).toBeNull());
    expect(auth.logout).toHaveBeenCalledWith({ refreshToken: 'fake-refresh' });
    expect(localStorage.getItem('clientSessionId')).not.toBe('signed-in-user-session-01');
    expect(localStorage.getItem('clientSessionId')).toMatch(/^[A-Za-z0-9_-]{16,128}$/);
  });

  it('still signs out and rotates the traffic session when the logout call is rejected', async () => {
    // given: the backend already revoked the session (logout elsewhere, password reset)
    localStorage.setItem('token', 'revoked-token');
    localStorage.setItem('refreshToken', 'revoked-refresh');
    localStorage.setItem('clientSessionId', 'signed-in-user-session-02');
    vi.mocked(auth.me).mockResolvedValue({ data: {
      username: 'alice', firstName: 'Alice', lastName: 'Tester', roles: [Role.CLIENT],
    } } as never);
    vi.mocked(auth.logout).mockRejectedValueOnce({ response: { status: 401 } });
    vi.spyOn(console, 'error').mockImplementation(() => {});
    renderWithProviders(<Navigation />);
    // when
    await user.click(await screen.findByTestId('logout-button'));
    // then
    await waitFor(() => expect(window.location.pathname).toBe('/login'));
    expect(localStorage.getItem('token')).toBeNull();
    expect(localStorage.getItem('refreshToken')).toBeNull();
    expect(localStorage.getItem('clientSessionId')).not.toBe('signed-in-user-session-02');
  });

  it('toggles mobile menu correctly', async () => {
    // given
    localStorage.setItem('token', 'fake-token');
    vi.mocked(auth.me).mockResolvedValue({
      data: {
        id: 1,
        username: 'testuser',
        email: 'test@example.com',
        firstName: 'Test',
        lastName: 'User',
        roles: [Role.CLIENT],
      },
      status: 200,
      statusText: 'OK',
      headers: {},
      config: {} as any,
    });

    renderWithProviders(<Navigation />);
    
    // when
    const menuButton = await screen.findByRole('button', { name: /open main menu/i });
    await user.click(menuButton);

    // then
    const mobileMenu = screen.getByTestId('mobile-menu');
    expect(mobileMenu).toBeVisible();
    expect(mobileMenu).toHaveTextContent('Products');
    expect(mobileMenu).toHaveTextContent('Cart');
    expect(mobileMenu).toHaveTextContent('Send Email');
    expect(mobileMenu).toHaveTextContent('LLM');
    expect(mobileMenu).not.toHaveTextContent('AI Lab');
    expect(mobileMenu).toHaveTextContent('Test User');

    // when
    await user.click(menuButton);

    // then
    expect(screen.queryByTestId('mobile-menu')).not.toBeInTheDocument();
  });

  it('closes mobile menu when a link is clicked', async () => {
    // given
    localStorage.setItem('token', 'fake-token');
    vi.mocked(auth.me).mockResolvedValue({
      data: {
        id: 1,
        username: 'testuser',
        email: 'test@example.com',
        firstName: 'Test',
        lastName: 'User',
        roles: [Role.CLIENT],
      },
      status: 200,
      statusText: 'OK',
      headers: {},
      config: {} as any,
    });

    renderWithProviders(<Navigation />);

    const menuButton = await screen.findByRole('button', { name: /open main menu/i });
    await user.click(menuButton);
    
    const mobileProductsLink = screen.getByTestId('mobile-menu-products');
    await user.click(mobileProductsLink);

    // then
    expect(screen.queryByTestId('mobile-menu')).not.toBeInTheDocument();
  });

  it('navigates to profile page when username is clicked in mobile menu', async () => {
    // given
    localStorage.setItem('token', 'fake-token');
    vi.mocked(auth.me).mockResolvedValue({
      data: {
        id: 1,
        username: 'testuser',
        email: 'test@example.com',
        firstName: 'Test',
        lastName: 'User',
        roles: [Role.CLIENT],
      },
      status: 200,
      statusText: 'OK',
      headers: {},
      config: {} as any,
    });

    renderWithProviders(<Navigation />);

    // when
    const menuButton = await screen.findByRole('button', { name: /open main menu/i });
    await user.click(menuButton);
    
    const mobileUsernameLink = screen.getByTestId('mobile-menu-username');
    await user.click(mobileUsernameLink);

    // then
    expect(window.location.pathname).toBe('/profile');
    expect(screen.queryByTestId('mobile-menu')).not.toBeInTheDocument();
  });

  it('shows mobile menu items in correct order (links, cart, username, logout)', async () => {
    // given
    localStorage.setItem('token', 'fake-token');
    vi.mocked(auth.me).mockResolvedValue({
      data: {
        id: 1,
        username: 'testuser',
        email: 'test@example.com',
        firstName: 'Test',
        lastName: 'User',
        roles: [Role.CLIENT],
      },
      status: 200,
      statusText: 'OK',
      headers: {},
      config: {} as any,
    });

    renderWithProviders(<Navigation />);
    
    // Wait for auth state to be loaded
    await waitFor(() => {
      expect(screen.getByTestId('mobile-menu-toggle')).toBeInTheDocument();
    });
    
    // when
    const menuButton = screen.getByTestId('mobile-menu-toggle');
    await user.click(menuButton);

    // then
    const mobileMenu = screen.getByTestId('mobile-menu');
    const menuItems = mobileMenu.querySelectorAll('a, button');
    const menuItemsArray = Array.from(menuItems);
    
    // First items should be navigation links
    expect(menuItemsArray[0]).toHaveTextContent('Products');
    expect(menuItemsArray[1]).toHaveTextContent('Wishlist');
    expect(menuItemsArray[2]).toHaveTextContent('Send Email');
    
    // Cart should come after navigation links but before username
    const cartIndex = menuItemsArray.findIndex(item => item.textContent?.includes('Cart'));
    const usernameIndex = menuItemsArray.findIndex(item => item.textContent?.includes('Test User'));
    const logoutIndex = menuItemsArray.findIndex(item => item.textContent?.includes('Logout'));
    
    expect(cartIndex).toBeGreaterThan(0);
    expect(usernameIndex).toBeGreaterThan(cartIndex);
    expect(logoutIndex).toBeGreaterThan(usernameIndex);
    expect(logoutIndex).toBe(menuItemsArray.length - 1); // Logout should be last
  });

  it('shows admin navigation link when user has admin role', async () => {
    localStorage.setItem('token', 'fake-token');
    vi.mocked(auth.me).mockResolvedValue({
      data: {
        id: 1,
        username: 'admin',
        email: 'admin@example.com',
        firstName: 'Admin',
        lastName: 'User',
        roles: [Role.ADMIN],
      },
      status: 200,
      statusText: 'OK',
      headers: {},
      config: {} as any,
    });

    renderWithProviders(<Navigation />);

    await waitFor(() => {
      expect(screen.getByText('Admin')).toBeInTheDocument();
    });
  });

  describe('warehouse link', () => {
    const signInAs = (roles: Role[]) => {
      localStorage.setItem('token', 'fake-token');
      vi.mocked(auth.me).mockResolvedValue({
        data: { id: 2, username: 'picker', email: 'picker@example.com', firstName: 'Pia', lastName: 'Picker', roles },
      } as never);
    };

    // A fresh cache per test, so one test's roles never leak into the next.
    const renderNavigation = () => render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <BrowserRouter><Navigation /></BrowserRouter>
      </QueryClientProvider>
    );

    afterEach(() => {
      vi.unstubAllEnvs();
    });

    it('stays hidden from warehouse staff when a build disables warehouse-service', async () => {
      vi.stubEnv('VITE_WAREHOUSE_ENABLED', 'false');
      signInAs([Role.WAREHOUSE]);

      renderNavigation();

      expect(await screen.findByTestId('logout-button')).toBeInTheDocument();
      expect(screen.queryByText('Warehouse')).not.toBeInTheDocument();
    });

    it('shows the warehouse board to warehouse staff by default', async () => {
      signInAs([Role.WAREHOUSE]);

      renderNavigation();

      expect(await screen.findByText('Warehouse')).toHaveAttribute('href', '/warehouse');
      expect(screen.queryByText('Admin')).not.toBeInTheDocument();
    });

    it('shows the deliveries list to warehouse staff and admins, not to clients', async () => {
      signInAs([Role.WAREHOUSE]);
      const view = renderNavigation();
      expect(await screen.findByText('Deliveries')).toHaveAttribute('href', '/deliveries');
      view.unmount();

      signInAs([Role.CLIENT]);
      renderNavigation();
      expect(await screen.findByTestId('logout-button')).toBeInTheDocument();
      expect(screen.queryByText('Deliveries')).not.toBeInTheDocument();
    });

    it('hides the deliveries list when a build disables delivery-service', async () => {
      vi.stubEnv('VITE_DELIVERY_ENABLED', 'false');
      signInAs([Role.ADMIN]);
      renderNavigation();
      expect(await screen.findByTestId('logout-button')).toBeInTheDocument();
      expect(screen.queryByText('Deliveries')).not.toBeInTheDocument();
    });

    it('keeps the warehouse board from clients', async () => {
      signInAs([Role.CLIENT]);

      renderNavigation();

      expect(await screen.findByTestId('logout-button')).toBeInTheDocument();
      expect(screen.queryByText('Warehouse')).not.toBeInTheDocument();
    });
  });

  it('displays cart badge when cart has items', async () => {
    localStorage.setItem('token', 'fake-token');
    vi.mocked(auth.me).mockResolvedValue({
      data: {
        id: 1,
        username: 'cartuser',
        email: 'cart@example.com',
        firstName: 'Cart',
        lastName: 'User',
        roles: [Role.CLIENT],
      },
      status: 200,
      statusText: 'OK',
      headers: {},
      config: {} as any,
    });
    vi.mocked(cart.getCart).mockResolvedValue({
      data: {
        items: [],
        totalItems: 3,
        totalPrice: 0,
      },
    } as any);

    renderWithProviders(<Navigation />);

    const badge = await screen.findByTestId('cart-item-count');
    expect(badge).toHaveTextContent('3');
  });

  describe('accessibility', () => {
    const signedInUser = () => {
      localStorage.setItem('token', 'fake-token');
      vi.mocked(auth.me).mockResolvedValue({
        data: { id: 1, username: 'testuser', email: 'test@example.com', firstName: 'Test', lastName: 'User', roles: [Role.CLIENT] },
      } as never);
    };

    it('gives the cart icon link an accessible name with the item count', async () => {
      // given
      signedInUser();
      vi.mocked(cart.getCart).mockResolvedValueOnce({ data: { items: [], totalItems: 3, totalPrice: 0 } } as never);

      // when
      renderWithProviders(<Navigation />);

      // then
      expect(await screen.findByRole('link', { name: 'Cart, 3 items' })).toHaveAttribute('href', '/cart');
    });

    it('names the cart icon link "Cart" when it is empty', async () => {
      // given
      signedInUser();
      vi.mocked(cart.getCart).mockResolvedValue({ data: { items: [], totalItems: 0, totalPrice: 0 } } as never);

      // when
      renderWithProviders(<Navigation />);

      // then
      expect(await screen.findByRole('link', { name: 'Cart' })).toHaveAttribute('data-testid', 'desktop-cart-icon');
    });

    it('uses the singular for one cart item', async () => {
      // given
      signedInUser();
      vi.mocked(cart.getCart).mockResolvedValueOnce({ data: { items: [], totalItems: 1, totalPrice: 0 } } as never);

      // when
      renderWithProviders(<Navigation />);

      // then
      expect(await screen.findByRole('link', { name: 'Cart, 1 item' })).toBeInTheDocument();
    });

    it('exposes the mobile menu state and controlled element on the toggle', async () => {
      // given
      signedInUser();
      renderWithProviders(<Navigation />);
      const toggle = await screen.findByRole('button', { name: 'Open main menu' });
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      expect(toggle).toHaveAttribute('aria-controls', 'mobile-main-menu');

      // when
      await user.click(toggle);

      // then
      expect(toggle).toHaveAttribute('aria-expanded', 'true');
      expect(toggle).toHaveAccessibleName('Close main menu');
      expect(screen.getByTestId('mobile-menu')).toHaveAttribute('id', 'mobile-main-menu');
    });

    it('closes the mobile menu on Escape and returns focus to the toggle', async () => {
      // given
      signedInUser();
      renderWithProviders(<Navigation />);
      await user.click(await screen.findByRole('button', { name: 'Open main menu' }));
      screen.getByTestId('mobile-menu-products').focus();

      // when
      await user.keyboard('{Escape}');

      // then
      expect(screen.queryByTestId('mobile-menu')).not.toBeInTheDocument();
      const toggle = screen.getByTestId('mobile-menu-toggle');
      expect(toggle).toHaveFocus();
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      expect(toggle).toHaveAccessibleName('Open main menu');
    });

    it('does not react to Escape once the menu has been closed', async () => {
      // given
      signedInUser();
      renderWithProviders(<Navigation />);
      const toggle = await screen.findByRole('button', { name: 'Open main menu' });
      await user.click(toggle);
      await user.click(toggle);
      const brandLink = screen.getByTestId('brand-link');
      brandLink.focus();

      // when
      await user.keyboard('{Escape}');

      // then
      expect(brandLink).toHaveFocus();
      expect(screen.queryByTestId('mobile-menu')).not.toBeInTheDocument();
    });

    it('does not move focus on Escape when the menu was never opened', async () => {
      // given
      signedInUser();
      renderWithProviders(<Navigation />);
      await screen.findByRole('button', { name: 'Open main menu' });
      const brandLink = screen.getByTestId('brand-link');
      brandLink.focus();

      // when
      await user.keyboard('{Escape}');

      // then
      expect(brandLink).toHaveFocus();
    });

    it('ignores other keys while the mobile menu is open', async () => {
      // given
      signedInUser();
      renderWithProviders(<Navigation />);
      await user.click(await screen.findByRole('button', { name: 'Open main menu' }));

      (document.activeElement as HTMLElement).blur();

      // when
      await user.keyboard('a{ArrowDown}');

      // then
      expect(screen.getByTestId('mobile-menu')).toBeInTheDocument();
    });
  });

  it('links signed-in users to their loyalty account', async () => {
    // given
    localStorage.setItem('token', 'fake-token');
    vi.mocked(auth.me).mockResolvedValue({ data: {
      username: 'alice', firstName: 'Alice', lastName: 'Tester', roles: [Role.CLIENT],
    } } as never);

    // when
    renderWithProviders(<Navigation />);

    // then
    expect(await screen.findByTestId('desktop-menu-loyalty')).toHaveAttribute('href', '/account/loyalty');
  });
});
