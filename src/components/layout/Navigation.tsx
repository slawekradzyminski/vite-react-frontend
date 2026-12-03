import { Link, useLocation, useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Menu, X, ShoppingCart } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { auth, cart } from '../../lib/api';
import { Button } from '../ui/button';
import { authStorage } from '../../lib/authStorage';
import { hasRole } from '../../lib/roles';
import { isBugMode, isDeliveryEnabled, isWarehouseEnabled } from '../../lib/runtimeConfig';
import { brandMarkSrc } from '../../lib/brandingAssets';
import { CommerceTransportSelector } from './CommerceTransportSelector';
import { CurrencySelector } from './CurrencySelector';
import { useMe } from '../../hooks/useMe';

const PRODUCT_NAME = 'Awesome Testing';
const MOBILE_MENU_ID = 'mobile-main-menu';

type MenuItem = {
  label: string;
  path: string;
};

export function Navigation() {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const menuToggleRef = useRef<HTMLButtonElement>(null);
  
  const hasToken = !!authStorage.getAccessToken();

  const { data: user } = useMe({ enabled: hasToken });

  const { data: cartData } = useQuery({
    queryKey: ['cart'],
    queryFn: cart.getCart,
    retry: false,
    enabled: hasToken,
  });

  const cartItemCount = cartData?.data?.totalItems || 0;

  const handleLogout = useCallback(async () => {
    const { refreshToken } = authStorage.getTokens();
    try {
      if (refreshToken) {
        await auth.logout({ refreshToken });
      }
    } catch (error) {
      console.error('Failed to logout:', error);
    } finally {
      authStorage.signOut();
      queryClient.clear();
      navigate('/login');
    }
  }, [navigate, queryClient]);

  const toggleMenu = () => {
    setIsOpen(!isOpen);
  };

  useEffect(() => {
    setIsOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!isOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setIsOpen(false);
      menuToggleRef.current?.focus();
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [isOpen]);

  const isAdmin = hasRole(user?.data?.roles, 'ADMIN');
  const isActive = (path: string) =>
    path === '/' || path === '/admin' ? location.pathname === path : location.pathname.startsWith(path);
  const authLinkClass = (path: '/login' | '/register') =>
    `rounded-full px-4 py-2 text-sm font-medium transition ${
      location.pathname === path
        ? 'bg-slate-900 text-stone-50 hover:bg-slate-800'
        : 'text-slate-600 hover:bg-white hover:text-slate-900'
    }`;

  const authMenuItems: MenuItem[] = [
    { label: 'Products', path: '/products' },
    { label: 'Wishlist', path: '/wishlist' },
    { label: 'Send Email', path: '/email' },
    { label: 'QR Code', path: '/qr' },
    { label: 'LLM', path: '/llm' },
    { label: 'Traffic Monitor', path: '/traffic' },
    { label: 'Loyalty', path: '/account/loyalty' },
  ];

  const isWarehouse = hasRole(user?.data?.roles, 'WAREHOUSE');
  const staffMenuItems = [
    ...(isWarehouseEnabled() && (isAdmin || isWarehouse) ? [{ label: 'Warehouse', path: '/warehouse' }] : []),
    ...(isDeliveryEnabled() && (isAdmin || isWarehouse) ? [{ label: 'Deliveries', path: '/deliveries' }] : []),
    ...(isAdmin ? [{ label: 'Admin', path: '/admin' }] : []),
  ];

  return (
    <nav
      className="sticky top-0 z-40 border-b border-stone-200/80 bg-stone-50/88 backdrop-blur-xl"
      data-testid="navigation"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex min-h-18 items-center justify-between gap-4 py-3">
          <div className="flex min-w-0 items-center gap-4">
            <Link
              to={user?.data ? '/' : '/login'}
              className="group flex shrink-0 items-center justify-center rounded-2xl p-1 transition hover:bg-white/70"
              data-testid="brand-link"
            >
              <img
                src={brandMarkSrc}
                alt={PRODUCT_NAME}
                className="block h-11 w-11 object-contain sm:h-12 sm:w-12"
                data-testid="brand-logo"
              />
            </Link>

            {isBugMode() && (
              <span
                className="shrink-0 rounded-full border border-amber-300 bg-amber-100 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-amber-900"
                data-testid="training-mode-badge"
              >
                Training mode
              </span>
            )}

            <div className="hidden xl:flex xl:items-center xl:gap-2" data-testid="desktop-menu">
              {user?.data && authMenuItems.map((item) => {
                const className = `inline-flex items-center rounded-full px-3 py-2 text-sm font-medium transition ${
                    isActive(item.path)
                      ? 'bg-slate-900 text-stone-50 shadow-[0_10px_25px_-16px_rgba(15,23,42,0.75)]'
                      : 'text-slate-600 hover:bg-white hover:text-slate-900'
                  }`;
                const testId = `desktop-menu-${item.label.toLowerCase().replace(' ', '-')}`;
                return <Link key={item.path} to={item.path} className={className} data-testid={testId}>{item.label}</Link>;
              })}

              {staffMenuItems.map((item) => (
                <Link
                  key={item.path}
                  to={item.path}
                  className={`inline-flex items-center rounded-full px-3 py-2 text-sm font-medium transition ${
                    isActive(item.path)
                      ? 'bg-slate-900 text-stone-50 shadow-[0_10px_25px_-16px_rgba(15,23,42,0.75)]'
                      : 'text-slate-600 hover:bg-white hover:text-slate-900'
                  }`}
                  data-testid={`desktop-menu-${item.label.toLowerCase().replace(' ', '-')}`}
                >
                  {item.label}
                </Link>
              ))}
            </div>
          </div>

          {/* Below 640 px the two selectors do not fit next to the logo, cart and menu (320 px phones),
              so they take their own row above the cart and menu; reading and focus order stay the same. */}
          <div className="flex flex-col items-end gap-2 sm:flex-row sm:items-center" data-testid="navigation-actions">
            {user?.data ? (
              <>
                <div className="flex items-center gap-2" data-testid="navigation-preferences">
                  <CommerceTransportSelector />
                  <CurrencySelector />
                </div>
                <div className="flex items-center gap-2" data-testid="navigation-account-actions">
                  <Link
                    to="/cart"
                    className="relative inline-flex h-11 w-11 items-center justify-center rounded-full border border-stone-200 bg-white text-slate-600 shadow-[0_10px_25px_-20px_rgba(15,23,42,0.75)] transition hover:-translate-y-0.5 hover:border-stone-300 hover:text-slate-900"
                    aria-label={cartItemCount > 0 ? `Cart, ${cartItemCount} ${cartItemCount === 1 ? 'item' : 'items'}` : 'Cart'}
                    data-testid="desktop-cart-icon"
                  >
                    <ShoppingCart className="h-5 w-5" aria-hidden="true" />
                    {cartItemCount > 0 && (
                      <span
                        className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-sky-600 text-xs font-bold text-white"
                        data-testid="cart-item-count"
                      >
                        {cartItemCount}
                      </span>
                    )}
                  </Link>

                  <div className="hidden xl:flex xl:items-center xl:gap-3" data-testid="user-actions">
                    <Link
                      to="/profile" 
                      className="rounded-full border border-transparent px-4 py-2 text-sm font-medium text-slate-600 transition hover:border-stone-200 hover:bg-white hover:text-slate-900"
                      data-testid="username-profile-link"
                    >
                      {user.data.firstName} {user.data.lastName}
                    </Link>
                    <Button
                      variant="ghost"
                      onClick={handleLogout}
                      className="rounded-full px-4 text-sm font-medium text-slate-600 hover:bg-white hover:text-slate-900"
                      data-testid="logout-button"
                    >
                      Logout
                    </Button>
                  </div>
                  <div className="flex items-center xl:hidden">
                    <button
                      ref={menuToggleRef}
                      type="button"
                      onClick={toggleMenu}
                      aria-expanded={isOpen}
                      aria-controls={MOBILE_MENU_ID}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-stone-200 bg-white text-slate-600 transition hover:border-stone-300 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-sky-600"
                      data-testid="mobile-menu-toggle"
                    >
                      <span className="sr-only">{isOpen ? 'Close main menu' : 'Open main menu'}</span>
                      {isOpen ? (
                        <X className="block h-5 w-5" aria-hidden="true" data-testid="mobile-menu-close-icon" />
                      ) : (
                        <Menu className="block h-5 w-5" aria-hidden="true" data-testid="mobile-menu-open-icon" />
                      )}
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex items-center gap-2" data-testid="auth-actions">
                <Link
                  to="/login"
                  className={authLinkClass('/login')}
                  data-testid="login-link"
                >
                  Login
                </Link>
                <Link
                  to="/register"
                  className={authLinkClass('/register')}
                  data-testid="register-link"
                >
                  Register
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
      {isOpen && user?.data && (
        // The nav is sticky, so a menu taller than the screen scrolls inside itself; the border and
        // shadow separate it from the page content underneath. The header above it is two rows
        // (about 8rem) below 640 px and one row (4.5rem) above.
        <div className="max-h-[calc(100dvh-8rem)] overflow-y-auto sm:max-h-[calc(100dvh-4.5rem)] overscroll-contain border-t border-b-2 border-stone-200/80 border-b-stone-300 bg-stone-50 px-4 pb-4 pt-3 shadow-[0_24px_40px_-24px_rgba(15,23,42,0.45)] xl:hidden" id={MOBILE_MENU_ID} data-testid="mobile-menu">
          <div className="space-y-2">
            {authMenuItems.map((item) => {
              const className = `block rounded-2xl px-4 py-3 text-base font-medium transition ${
                  isActive(item.path)
                    ? 'bg-slate-900 text-stone-50'
                    : 'bg-white/80 text-slate-700 hover:bg-white hover:text-slate-900'
                }`;
              const testId = `mobile-menu-${item.label.toLowerCase().replace(' ', '-')}`;
              return <Link key={item.path} to={item.path} className={className} onClick={() => setIsOpen(false)} data-testid={testId}>{item.label}</Link>;
            })}

            {staffMenuItems.map((item) => (
              <Link
                key={item.path}
                to={item.path}
                className={`block rounded-2xl px-4 py-3 text-base font-medium transition ${
                  isActive(item.path)
                    ? 'bg-slate-900 text-stone-50'
                    : 'bg-white/80 text-slate-700 hover:bg-white hover:text-slate-900'
                }`}
                onClick={() => setIsOpen(false)}
                data-testid={`mobile-menu-${item.label.toLowerCase().replace(' ', '-')}`}
              >
                {item.label}
              </Link>
            ))}

            <div className="rounded-[1.5rem] border border-stone-200 bg-white/90 p-2 shadow-[0_18px_40px_-32px_rgba(15,23,42,0.8)]">
              <Link
                to="/cart"
                className="flex items-center justify-between rounded-2xl px-4 py-3 text-base font-medium text-slate-700 transition hover:bg-stone-50 hover:text-slate-900"
                onClick={() => setIsOpen(false)}
                data-testid="mobile-menu-cart"
              >
                <span>Cart</span>
                {cartItemCount > 0 && (
                  <span
                    className="ml-2 flex h-6 min-w-6 items-center justify-center rounded-full bg-sky-600 px-2 text-xs font-bold text-white"
                    data-testid="mobile-cart-item-count"
                  >
                    {cartItemCount}
                  </span>
                )}
              </Link>

              <Link
                to="/profile"
                className="block rounded-2xl px-4 py-3 text-base font-medium text-slate-700 transition hover:bg-stone-50 hover:text-slate-900"
                onClick={() => setIsOpen(false)}
                data-testid="mobile-menu-username"
              >
                {user.data.firstName} {user.data.lastName}
              </Link>

              <Button
                variant="ghost"
                onClick={() => {
                  handleLogout();
                  setIsOpen(false);
                }}
                className="flex h-auto w-full items-center justify-start rounded-2xl px-4 py-3 text-left text-base font-medium text-slate-700 hover:bg-stone-50 hover:text-slate-900"
                data-testid="mobile-menu-logout"
              >
                Logout
              </Button>
            </div>
          </div>
        </div>
      )}
    </nav>
  );
} 
