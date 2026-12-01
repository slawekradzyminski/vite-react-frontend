import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  adminGiftCards,
  adminOrders,
  adminPayments,
  adminReturns,
  adminWebhooks,
  auth,
  cart,
  cartCoupon,
  cartTenders,
  catalogCsv,
  coupons,
  currencies,
  DEFAULT_REQUEST_TIMEOUT_MS,
  giftCards,
  inventory,
  loyalty,
  notifications,
  ollama,
  orders,
  payments,
  productSearch,
  products,
  purchasing,
  qr,
  returns,
  reviews,
  tracking,
  vatRates,
  warehouse,
  webhookInboxes,
  webhooks,
  refreshSession,
} from './api';
import { getApiBaseUrl, getNotificationApiBaseUrl, getPaymentApiBaseUrl, getWarehouseApiBaseUrl } from './runtimeConfig';
import { Role } from '../types/auth';
import { pendingWriteCount } from './pendingWrites';

// api.ts creates the backend instance first, the warehouse-service instance second, the
// payment-service instance third and the notification-service instance fourth.
const mockAxios = vi.hoisted(() => {
  const makeInstance = () => {
    const instance: any = vi.fn(() => Promise.resolve({ data: {} }));
    instance.interceptors = {
      request: { use: vi.fn((onSuccess) => { instance.requestInterceptor = onSuccess; }) },
      response: { use: vi.fn((onSuccess, onError) => {
        instance.responseSuccessInterceptor = onSuccess;
        instance.responseErrorInterceptor = onError;
      }) },
    };
    instance.post = vi.fn();
    instance.get = vi.fn();
    instance.put = vi.fn();
    instance.delete = vi.fn();
    instance.defaults = { baseURL: 'http://localhost:4001' };
    return instance;
  };
  const main = makeInstance();
  const warehouseInstance = makeInstance();
  const paymentInstance = makeInstance();
  const notificationInstance = makeInstance();
  main.warehouseInstance = warehouseInstance;
  main.paymentInstance = paymentInstance;
  main.notificationInstance = notificationInstance;
  const instances = [main, warehouseInstance, paymentInstance, notificationInstance];
  main.create = vi.fn(() => instances[main.create.mock.calls.length - 1]);
  return main;
});
// What the refresh endpoint answers when the refresh token is no longer valid.
const refreshRejection = (message: string, status = 401) => Object.assign(new Error(message), { response: { status } });

const mockWarehouseAxios = mockAxios.warehouseInstance;
const mockPaymentAxios = mockAxios.paymentInstance;
const mockNotificationAxios = mockAxios.notificationInstance;

describe('inventory API', () => {
  beforeEach(() => {
    mockAxios.get.mockReset();
    mockAxios.post.mockReset();
  });

  it('lists inventory with the backend paging and filter parameters', async () => {
    const params = {
      page: 2,
      size: 20,
      search: 'cable',
      category: 'Accessories',
      status: 'LOW_STOCK' as const,
      lowStockThreshold: 4,
    };

    await inventory.list(params);

    expect(mockAxios.get).toHaveBeenCalledWith('/api/v1/admin/inventory', { params });
  });

  it('gets inventory detail with the selected low-stock threshold', async () => {
    await inventory.get(42, 7);

    expect(mockAxios.get).toHaveBeenCalledWith('/api/v1/admin/inventory/42', {
      params: { lowStockThreshold: 7 },
    });
  });

  it('posts a signed stock adjustment with its idempotency request id', async () => {
    const adjustment = {
      delta: -3,
      reason: 'Damaged during handling',
      requestId: '3e4b5ce0-822b-4d09-9f5a-bc6bc87a65cc',
    };

    await inventory.adjust(42, adjustment);

    expect(mockAxios.post).toHaveBeenCalledWith(
      '/api/v1/admin/inventory/42/adjustments',
      adjustment
    );
  });

  it('gets paged movement history with explicit defaults', async () => {
    await inventory.movements(42);

    expect(mockAxios.get).toHaveBeenCalledWith('/api/v1/admin/inventory/42/movements', {
      params: { page: 0, size: 20 },
    });
  });
});

vi.mock('axios', () => ({
  default: mockAxios,
}));

const originalFetch = global.fetch;
const localStorageStore = new Map<string, string>();

Object.defineProperty(window, 'localStorage', {
  configurable: true,
  value: {
    getItem: vi.fn((key: string) => localStorageStore.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      localStorageStore.set(key, value);
    }),
    removeItem: vi.fn((key: string) => {
      localStorageStore.delete(key);
    }),
    clear: vi.fn(() => {
      localStorageStore.clear();
    }),
  },
});

describe('auth API', () => {
  afterEach(() => {
    mockAxios.mockClear();
    mockAxios.post.mockReset();
    mockAxios.get.mockReset();
    mockAxios.put.mockReset();
    mockAxios.delete.mockReset();
    localStorage.clear();
  });

  describe('login', () => {
    it('calls the correct endpoint with credentials', async () => {
      await auth.login({
        username: 'testuser',
        password: 'password123',
      });

      expect(mockAxios.post).toHaveBeenCalledWith('/api/v1/users/signin', {
        username: 'testuser',
        password: 'password123',
      });
    });

    it('completes an MFA login challenge on the public endpoint', async () => {
      await auth.completeMfaLogin({ challengeToken: 'challenge-123', code: '123456' });

      expect(mockAxios.post).toHaveBeenCalledWith('/api/v1/users/signin/2fa', {
        challengeToken: 'challenge-123',
        code: '123456',
      });
    });
  });

  describe('MFA management', () => {
    it('calls status, setup, confirmation, recovery replacement, and disable endpoints', async () => {
      await auth.mfa.status();
      await auth.mfa.setup();
      await auth.mfa.confirm({ code: '123456' });
      await auth.mfa.regenerateRecoveryCodes({ password: 'password', code: '234567' });
      await auth.mfa.disable({ password: 'password', code: 'AAAA-BBBB-CCCC-DDDD-EEEE' });

      expect(mockAxios.get).toHaveBeenCalledWith('/api/v1/users/2fa/status');
      expect(mockAxios.post).toHaveBeenCalledWith('/api/v1/users/2fa/setup');
      expect(mockAxios.post).toHaveBeenCalledWith('/api/v1/users/2fa/confirm', { code: '123456' });
      expect(mockAxios.post).toHaveBeenCalledWith('/api/v1/users/2fa/recovery-codes', { password: 'password', code: '234567' });
      expect(mockAxios.post).toHaveBeenCalledWith('/api/v1/users/2fa/disable', { password: 'password', code: 'AAAA-BBBB-CCCC-DDDD-EEEE' });
    });
  });

  describe('register', () => {
    it('calls the correct endpoint with user data', async () => {
      const registerData = {
        username: 'newuser',
        password: 'password123',
        email: 'test@example.com',
        firstName: 'Test',
        lastName: 'User',
        roles: [Role.CLIENT],
      };

      await auth.register(registerData);

      expect(mockAxios.post).toHaveBeenCalledWith('/api/v1/users/signup', registerData);
    });
  });

  describe('getUsers', () => {
    it('calls the correct endpoint', async () => {
      await auth.getUsers();

      expect(mockAxios.get).toHaveBeenCalledWith('/api/v1/users');
    });
  });

  describe('deleteUser', () => {
    it('calls the correct endpoint with username', async () => {
      const username = 'testuser';

      await auth.deleteUser(username);

      expect(mockAxios.delete).toHaveBeenCalledWith(`/api/v1/users/${username}`);
    });
  });

  describe('logout', () => {
    it('calls logout endpoint with refresh payload', async () => {
      await auth.logout({ refreshToken: 'refresh-123' });

      expect(mockAxios.post).toHaveBeenCalledWith('/api/v1/users/logout', { refreshToken: 'refresh-123' });
    });
  });
});

describe('API Client', () => {
  beforeEach(() => {
    mockAxios.mockClear();
    mockAxios.post.mockReset();
    mockAxios.get.mockReset();
    mockAxios.put.mockReset();
    mockAxios.delete.mockReset();
    localStorage.clear();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  describe('QR API', () => {
    it('should generate QR code', async () => {
      const mockBlob = new Blob(['test'], { type: 'image/png' });
      mockAxios.post.mockResolvedValue({ data: mockBlob });

      const response = await qr.create({ text: 'test' });

      expect(mockAxios.post).toHaveBeenCalledWith('/api/v1/qr/create', { text: 'test' }, { responseType: 'blob' });
      expect(response.type).toBe('image/png');
      expect(response.data).toBeInstanceOf(Blob);
    });

    it('should handle API errors', async () => {
      const error = new Error('API Error');
      mockAxios.post.mockRejectedValue(error);

      await expect(qr.create({ text: '' })).rejects.toThrow('API Error');
    });
  });

  describe('axios interceptors', () => {
    const getRequestInterceptor = () => {
      if (!mockAxios.requestInterceptor) {
        throw new Error('Request interceptor was not registered');
      }
      return mockAxios.requestInterceptor;
    };

    const getErrorInterceptor = () => {
      if (!mockAxios.responseErrorInterceptor) {
        throw new Error('Response interceptor was not registered');
      }
      return mockAxios.responseErrorInterceptor;
    };

    it('attaches bearer token for protected requests', () => {
      const requestInterceptor = getRequestInterceptor();
      localStorage.setItem('token', 'test-token');

      const config = requestInterceptor({
        url: '/api/v1/orders',
        headers: {},
      });

      expect(config.headers.Authorization).toBe('Bearer test-token');
      expect(config.headers['X-Client-Session-Id']).toEqual(expect.any(String));
    });

    it('skips auth header for public endpoints', () => {
      const requestInterceptor = getRequestInterceptor();
      localStorage.setItem('token', 'test-token');

      const config = requestInterceptor({
        url: '/api/v1/users/signin',
        headers: {},
      });

      expect(config.headers.Authorization).toBeUndefined();
      expect(config.headers['X-Client-Session-Id']).toEqual(expect.any(String));
    });

    it('treats MFA challenge completion as a public endpoint', () => {
      const requestInterceptor = getRequestInterceptor();
      localStorage.setItem('token', 'stale-token');

      const config = requestInterceptor({
        url: '/api/v1/users/signin/2fa',
        headers: {},
      });

      expect(config.headers.Authorization).toBeUndefined();
    });

    it('reuses an existing client session id', () => {
      const requestInterceptor = getRequestInterceptor();
      localStorage.setItem('clientSessionId', 'client-session-123');

      const config = requestInterceptor({
        url: '/api/v1/orders',
        headers: {},
      });

      expect(config.headers['X-Client-Session-Id']).toBe('client-session-123');
    });

    it('stores client session id returned by the server', async () => {
      const successInterceptor = mockAxios.responseSuccessInterceptor;
      if (!successInterceptor) {
        throw new Error('Success interceptor was not registered');
      }

      const response = successInterceptor({
        headers: {
          'x-client-session-id': 'server-session-456',
        },
      });

      expect(localStorage.getItem('clientSessionId')).toBe('server-session-456');
      expect(response).toEqual({
        headers: {
          'x-client-session-id': 'server-session-456',
        },
      });
    });

    it('refreshes token and retries the original request on 401', async () => {
      const errorInterceptor = getErrorInterceptor();
      localStorage.setItem('token', 'expired-token');
      localStorage.setItem('refreshToken', 'refresh-123');
      const refreshSpy = vi.spyOn(auth, 'refresh').mockResolvedValue({
        data: {
          token: 'new-token',
          refreshToken: 'new-refresh',
        },
      } as any);
      mockAxios.mockResolvedValueOnce({ data: { ok: true } });

      const response = await errorInterceptor({
        config: { url: '/api/v1/orders', headers: {}, _retry: false },
        response: { status: 401 },
      } as any);

      expect(refreshSpy).toHaveBeenCalledWith({ refreshToken: 'refresh-123' });
      expect(localStorage.getItem('token')).toBe('new-token');
      expect(localStorage.getItem('refreshToken')).toBe('new-refresh');
      expect(mockAxios).toHaveBeenCalledWith(expect.objectContaining({
        url: '/api/v1/orders',
        headers: expect.objectContaining({ Authorization: 'Bearer new-token' }),
      }));
      expect(response).toEqual({ data: { ok: true } });
      refreshSpy.mockRestore();
    });

    it('clears tokens and redirects when refresh fails', async () => {
      const errorInterceptor = getErrorInterceptor();
      localStorage.setItem('token', 'expired-token');
      localStorage.setItem('refreshToken', 'refresh-123');
      const refreshSpy = vi.spyOn(auth, 'refresh').mockRejectedValue(refreshRejection('Invalid refresh token'));
      const originalLocation = window.location;
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: { href: 'http://localhost/' } as Location,
      });

      await expect(
        errorInterceptor({
          config: { url: '/api/v1/orders', headers: {}, _retry: false },
          response: { status: 401 },
        } as any)
      ).rejects.toThrow('Invalid refresh token');

      expect(localStorage.getItem('token')).toBeNull();
      expect(localStorage.getItem('refreshToken')).toBeNull();
      expect(window.location.href).toBe('/login');
      refreshSpy.mockRestore();
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: originalLocation,
      });
    });

    it('redirects immediately when no refresh token is available', async () => {
      const errorInterceptor = getErrorInterceptor();
      localStorage.setItem('token', 'expired-token');
      const originalLocation = window.location;
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: { href: 'http://localhost/' } as Location,
      });

      const error = { response: { status: 401 }, message: 'Unauthorized' };
      await expect(errorInterceptor(error)).rejects.toBe(error);

      expect(localStorage.getItem('token')).toBeNull();
      expect(window.location.href).toBe('/login');

      Object.defineProperty(window, 'location', {
        configurable: true,
        value: originalLocation,
      });
    });

    it('starts a new client session when a rejected session signs the user out', async () => {
      const errorInterceptor = getErrorInterceptor();
      localStorage.setItem('token', 'revoked-token');
      localStorage.setItem('clientSessionId', 'previous-user-session-0001');
      const originalLocation = window.location;
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: { href: 'http://localhost/' } as Location,
      });

      const error = { config: { url: '/api/v1/users/me', headers: {} }, response: { status: 401 } };
      await expect(errorInterceptor(error as any)).rejects.toBe(error as any);

      expect(window.location.href).toBe('/login');
      expect(localStorage.getItem('token')).toBeNull();
      expect(localStorage.getItem('clientSessionId')).not.toBe('previous-user-session-0001');
      expect(localStorage.getItem('clientSessionId')).toMatch(/^[A-Za-z0-9_-]{16,128}$/);

      Object.defineProperty(window, 'location', {
        configurable: true,
        value: originalLocation,
      });
    });

    it('clears tokens when the refresh endpoint returns 401', async () => {
      const errorInterceptor = getErrorInterceptor();
      localStorage.setItem('token', 'expired-token');
      localStorage.setItem('refreshToken', 'refresh-123');
      const refreshSpy = vi.spyOn(auth, 'refresh');
      const originalLocation = window.location;
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: { href: 'http://localhost/' } as Location,
      });

      const error = {
        config: { url: '/api/v1/users/refresh', headers: {}, _retry: false },
        response: { status: 401 },
      };

      await expect(errorInterceptor(error as any)).rejects.toBe(error as any);
      expect(refreshSpy).not.toHaveBeenCalled();
      expect(localStorage.getItem('token')).toBeNull();
      expect(localStorage.getItem('refreshToken')).toBeNull();
      expect(window.location.href).toBe('/login');

      refreshSpy.mockRestore();
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: originalLocation,
      });
    });

    it.each([
      ['a network error', () => Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' })],
      ['a timeout', () => Object.assign(new Error('timeout of 15000ms exceeded'), { code: 'ECONNABORTED' })],
      ['a 503', () => refreshRejection('Service Unavailable', 503)],
      ['a 500', () => refreshRejection('Internal Server Error', 500)],
      ['no error value at all', () => undefined],
    ])('keeps the tokens when the refresh fails with %s', async (_label, makeError) => {
      const errorInterceptor = getErrorInterceptor();
      localStorage.setItem('token', 'expired-token');
      localStorage.setItem('refreshToken', 'refresh-123');
      const refreshError = makeError();
      const refreshSpy = vi.spyOn(auth, 'refresh').mockRejectedValue(refreshError);
      const originalLocation = window.location;
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: { href: 'http://localhost/orders' } as Location,
      });

      await expect(
        errorInterceptor({ config: { url: '/api/v1/orders', headers: {} }, response: { status: 401 } } as any)
      ).rejects.toBe(refreshError);

      expect(localStorage.getItem('token')).toBe('expired-token');
      expect(localStorage.getItem('refreshToken')).toBe('refresh-123');
      expect(window.location.href).toBe('http://localhost/orders');
      refreshSpy.mockRestore();
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: originalLocation,
      });
    });

    it.each([400, 401, 403])('signs out when the refresh endpoint itself answers %i', async (status) => {
      const errorInterceptor = getErrorInterceptor();
      localStorage.setItem('token', 'expired-token');
      localStorage.setItem('refreshToken', 'refresh-123');
      const originalLocation = window.location;
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: { href: 'http://localhost/' } as Location,
      });

      const error = { config: { url: '/api/v1/users/refresh', headers: {} }, response: { status } };
      await expect(errorInterceptor(error as any)).rejects.toBe(error as any);

      expect(localStorage.getItem('refreshToken')).toBeNull();
      expect(window.location.href).toBe('/login');
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: originalLocation,
      });
    });

    it.each([
      ['a 502', { response: { status: 502 } }],
      ['a network error', { message: 'Network Error' }],
    ])('keeps the tokens when the refresh endpoint fails with %s', async (_label, failure) => {
      const errorInterceptor = getErrorInterceptor();
      localStorage.setItem('token', 'expired-token');
      localStorage.setItem('refreshToken', 'refresh-123');
      const originalLocation = window.location;
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: { href: 'http://localhost/' } as Location,
      });

      const error = { config: { url: '/api/v1/users/refresh', headers: {} }, ...failure };
      await expect(errorInterceptor(error as any)).rejects.toBe(error as any);

      expect(localStorage.getItem('token')).toBe('expired-token');
      expect(localStorage.getItem('refreshToken')).toBe('refresh-123');
      expect(window.location.href).toBe('http://localhost/');
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: originalLocation,
      });
    });

    it('passes through non-auth errors without redirect', async () => {
      const errorInterceptor = getErrorInterceptor();
      localStorage.setItem('token', 'test-token');

      const error = { response: { status: 500 }, message: 'Server Error' };
      await expect(errorInterceptor(error)).rejects.toBe(error);

      expect(localStorage.getItem('token')).toBe('test-token');
    });

    it.each([
      '/api/v1/users/signin',
      '/api/v1/users/signin/2fa',
      '/api/v1/users/signup',
      '/api/v1/users/password/forgot',
      '/api/v1/users/password/reset',
    ])('does not redirect on a 401 response of the public endpoint %s', async (url) => {
      const errorInterceptor = getErrorInterceptor();
      const originalLocation = window.location;
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: { href: 'http://localhost/' } as Location,
      });

      const error = {
        config: { url, headers: {}, _retry: false },
        response: { status: 401 },
      };

      await expect(errorInterceptor(error as any)).rejects.toBe(error as any);
      expect(localStorage.getItem('token')).toBeNull();
      expect(window.location.href).toBe('http://localhost/');

      Object.defineProperty(window, 'location', {
        configurable: true,
        value: originalLocation,
      });
    });

    it('does not attach an Authorization header when there is no access token', () => {
      const config = getRequestInterceptor()({
        url: '/api/v1/orders',
        headers: {},
      });

      expect(config.headers.Authorization).toBeUndefined();
    });

    it('keeps the client session id when a response carries none', () => {
      const successInterceptor = mockAxios.responseSuccessInterceptor;
      if (!successInterceptor) {
        throw new Error('Success interceptor was not registered');
      }
      localStorage.setItem('clientSessionId', 'existing-session');

      successInterceptor({ headers: { 'x-client-session-id': '   ' } });
      successInterceptor({ headers: undefined });

      expect(localStorage.getItem('clientSessionId')).toBe('existing-session');
    });

    it('shares one token refresh between parallel 401 responses', async () => {
      const errorInterceptor = getErrorInterceptor();
      localStorage.setItem('refreshToken', 'refresh-123');
      let resolveRefresh: (value: unknown) => void = () => {};
      const refreshSpy = vi.spyOn(auth, 'refresh').mockReturnValue(
        new Promise((resolve) => {
          resolveRefresh = resolve;
        }) as any
      );
      mockAxios.mockResolvedValue({ data: { ok: true } });

      const first = errorInterceptor({
        config: { url: '/api/v1/orders', headers: {} },
        response: { status: 401 },
      } as any);
      const second = errorInterceptor({
        config: { url: '/api/v1/cart', headers: {} },
        response: { status: 401 },
      } as any);
      resolveRefresh({ data: { token: 'new-token', refreshToken: 'new-refresh' } });
      await Promise.all([first, second]);

      expect(refreshSpy).toHaveBeenCalledTimes(1);
      expect(mockAxios).toHaveBeenCalledTimes(2);
      expect(mockAxios).toHaveBeenCalledWith(expect.objectContaining({
        url: '/api/v1/cart',
        _retry: true,
        headers: expect.objectContaining({ Authorization: 'Bearer new-token' }),
      }));
      refreshSpy.mockRestore();
      mockAxios.mockReset();
    });

    it('redirects instead of refreshing again when a retried request is still unauthorized', async () => {
      const errorInterceptor = getErrorInterceptor();
      localStorage.setItem('token', 'new-token');
      localStorage.setItem('refreshToken', 'refresh-123');
      const refreshSpy = vi.spyOn(auth, 'refresh');
      const originalLocation = window.location;
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: { href: 'http://localhost/' } as Location,
      });

      const error = {
        config: { url: '/api/v1/orders', headers: {}, _retry: true },
        response: { status: 401 },
      };
      await expect(errorInterceptor(error as any)).rejects.toBe(error as any);

      expect(refreshSpy).not.toHaveBeenCalled();
      expect(localStorage.getItem('token')).toBeNull();
      expect(window.location.href).toBe('/login');
      refreshSpy.mockRestore();
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: originalLocation,
      });
    });

    it('does not attempt a refresh for a 401 when no refresh token is stored', async () => {
      const errorInterceptor = getErrorInterceptor();
      localStorage.setItem('token', 'expired-token');
      const refreshSpy = vi.spyOn(auth, 'refresh');
      const originalLocation = window.location;
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: { href: 'http://localhost/' } as Location,
      });

      const error = {
        config: { url: '/api/v1/orders', headers: {} },
        response: { status: 401 },
      };
      await expect(errorInterceptor(error as any)).rejects.toBe(error as any);

      expect(refreshSpy).not.toHaveBeenCalled();
      expect(window.location.href).toBe('/login');
      refreshSpy.mockRestore();
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: originalLocation,
      });
    });

    it('keeps the session on a backend 403 and passes it to the caller', async () => {
      const errorInterceptor = getErrorInterceptor();
      localStorage.setItem('token', 'valid-token');
      localStorage.setItem('refreshToken', 'refresh-123');
      const refreshSpy = vi.spyOn(auth, 'refresh');
      const originalLocation = window.location;
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: { href: 'http://localhost/products/3' } as Location,
      });

      // A business rule, not a session problem: the backend refuses a review from someone who
      // did not receive the product.
      const error = {
        config: { url: '/api/v1/products/3/reviews', headers: {} },
        response: { status: 403, data: { message: 'Only customers who received this product can review it' } },
      };
      await expect(errorInterceptor(error as any)).rejects.toBe(error as any);

      expect(refreshSpy).not.toHaveBeenCalled();
      expect(localStorage.getItem('token')).toBe('valid-token');
      expect(localStorage.getItem('refreshToken')).toBe('refresh-123');
      expect(window.location.href).toBe('http://localhost/products/3');
      refreshSpy.mockRestore();
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: originalLocation,
      });
    });
  });

  describe('ollama API', () => {
    const requestBody = {
      model: 'mistral',
      prompt: 'hello',
      think: false,
      options: { temperature: 0.5 },
    };
    const apiBase =
      import.meta.env.VITE_DOCKER === 'true'
        ? 'http://host.docker.internal:4001'
        : 'http://localhost:4001';

    beforeEach(() => {
      global.fetch = vi.fn();
    });

    it('sends generate requests with auth header', async () => {
      const mockResponse = new Response('stream');
      vi.mocked(global.fetch).mockResolvedValue(mockResponse);
      localStorage.setItem('token', 'abc');
      localStorage.setItem('clientSessionId', 'client-session-789');

      const response = await ollama.generate(requestBody);

      expect(global.fetch).toHaveBeenCalledWith(
        `${apiBase}/api/v1/ollama/generate`,
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            'Content-Type': 'application/json',
            Authorization: 'Bearer abc',
            'X-Client-Session-Id': 'client-session-789',
          }),
          body: JSON.stringify(requestBody),
        })
      );
      expect(response).toBe(mockResponse);
    });

    it('stores client session id returned from streaming responses', async () => {
      const mockResponse = new Response('stream', {
        headers: {
          'X-Client-Session-Id': 'server-stream-session',
        },
      });
      vi.mocked(global.fetch).mockResolvedValue(mockResponse);
      localStorage.setItem('token', 'abc');

      await ollama.generate(requestBody);

      expect(localStorage.getItem('clientSessionId')).toBe('server-stream-session');
    });

    it('refreshes tokens and retries generate requests on 401', async () => {
      const unauthorizedResponse = new Response(null, {
        status: 401,
        statusText: 'Unauthorized',
      });
      const okResponse = new Response('stream');
      vi.mocked(global.fetch)
        .mockResolvedValueOnce(unauthorizedResponse)
        .mockResolvedValueOnce(okResponse);
      localStorage.setItem('token', 'expired');
      localStorage.setItem('refreshToken', 'refresh-token');
      const refreshSpy = vi.spyOn(auth, 'refresh').mockResolvedValue({
        data: {
          token: 'new-stream-token',
          refreshToken: 'new-refresh-token',
        },
      } as any);

      const response = await ollama.generate(requestBody);

      expect(refreshSpy).toHaveBeenCalledWith({ refreshToken: 'refresh-token' });
      expect(response).toBe(okResponse);
      expect(global.fetch).toHaveBeenLastCalledWith(
        `${apiBase}/api/v1/ollama/generate`,
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer new-stream-token',
          }),
        })
      );
      expect(localStorage.getItem('token')).toBe('new-stream-token');
      expect(localStorage.getItem('refreshToken')).toBe('new-refresh-token');
      refreshSpy.mockRestore();
    });

    it('clears auth and redirects when generate receives 401 without a refresh token', async () => {
      const unauthorizedResponse = new Response(null, {
        status: 401,
        statusText: 'Unauthorized',
      });
      vi.mocked(global.fetch).mockResolvedValue(unauthorizedResponse);
      localStorage.setItem('token', 'abc');
      const originalLocation = window.location;
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: { href: 'http://localhost/' } as Location,
      });

      await expect(ollama.generate(requestBody)).rejects.toThrow(
        'Failed to fetch stream: Unauthorized'
      );
      expect(localStorage.getItem('token')).toBeNull();
      expect(localStorage.getItem('refreshToken')).toBeNull();
      expect(window.location.href).toBe('/login');

      Object.defineProperty(window, 'location', {
        configurable: true,
        value: originalLocation,
      });
    });

    it('does not retry a stream with the stale token when the refresh fails', async () => {
      vi.mocked(global.fetch).mockResolvedValue(
        new Response(null, { status: 401, statusText: 'Unauthorized' })
      );
      localStorage.setItem('token', 'expired');
      localStorage.setItem('refreshToken', 'revoked-refresh-token');
      const refreshSpy = vi.spyOn(auth, 'refresh').mockRejectedValue(refreshRejection('refresh rejected', 400));
      const originalLocation = window.location;
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: { href: 'http://localhost/' } as Location,
      });

      await expect(ollama.generate(requestBody)).rejects.toThrow('Failed to refresh session');
      expect(global.fetch).toHaveBeenCalledTimes(1);
      expect(refreshSpy).toHaveBeenCalledWith({ refreshToken: 'revoked-refresh-token' });
      expect(localStorage.getItem('token')).toBeNull();
      expect(localStorage.getItem('refreshToken')).toBeNull();
      expect(window.location.href).toBe('/login');

      refreshSpy.mockRestore();
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: originalLocation,
      });
    });

    it('keeps the tokens when the refresh behind a stream fails with a network error', async () => {
      vi.mocked(global.fetch).mockResolvedValue(
        new Response(null, { status: 401, statusText: 'Unauthorized' })
      );
      localStorage.setItem('token', 'expired');
      localStorage.setItem('refreshToken', 'valid-refresh-token');
      const refreshSpy = vi.spyOn(auth, 'refresh').mockRejectedValue(new Error('Network Error'));
      const originalLocation = window.location;
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: { href: 'http://localhost/llm' } as Location,
      });

      await expect(ollama.generate(requestBody)).rejects.toThrow('Failed to refresh session');
      expect(localStorage.getItem('refreshToken')).toBe('valid-refresh-token');
      expect(window.location.href).toBe('http://localhost/llm');

      refreshSpy.mockRestore();
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: originalLocation,
      });
    });

    it('keeps the session when a stream is forbidden', async () => {
      vi.mocked(global.fetch).mockResolvedValue(
        new Response(null, { status: 403, statusText: 'Forbidden' })
      );
      localStorage.setItem('token', 'abc');
      const originalLocation = window.location;
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: { href: 'http://localhost/' } as Location,
      });

      await expect(ollama.generate(requestBody)).rejects.toThrow('Failed to fetch stream: Forbidden');
      expect(localStorage.getItem('token')).toBe('abc');
      expect(window.location.href).toBe('http://localhost/');

      Object.defineProperty(window, 'location', {
        configurable: true,
        value: originalLocation,
      });
    });

    it('keeps the session when a stream fails with a server error', async () => {
      vi.mocked(global.fetch).mockResolvedValue(
        new Response(null, { status: 500, statusText: 'Internal Server Error' })
      );
      localStorage.setItem('token', 'abc');
      localStorage.setItem('refreshToken', 'refresh-token');
      const refreshSpy = vi.spyOn(auth, 'refresh');
      const originalLocation = window.location;
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: { href: 'http://localhost/' } as Location,
      });

      await expect(ollama.generate(requestBody)).rejects.toThrow(
        'Failed to fetch stream: Internal Server Error'
      );
      expect(refreshSpy).not.toHaveBeenCalled();
      expect(localStorage.getItem('token')).toBe('abc');
      expect(window.location.href).toBe('http://localhost/');

      refreshSpy.mockRestore();
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: originalLocation,
      });
    });

    it('sends chat requests with auth header', async () => {
      const mockResponse = new Response('stream');
      vi.mocked(global.fetch).mockResolvedValue(mockResponse);
      localStorage.setItem('token', 'xyz');
      const chatBody = { model: 'qwen', messages: [], think: true, options: { temperature: 0.7 } };

      await ollama.chat(chatBody);

      expect(global.fetch).toHaveBeenCalledWith(
        `${apiBase}/api/v1/ollama/chat`,
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            Authorization: 'Bearer xyz',
            'Content-Type': 'application/json',
          }),
          body: JSON.stringify(chatBody),
        })
      );
    });
  });
});

describe('commerce API headers', () => {
  const address = { street: 'Main 1', city: 'Warsaw', state: 'MZ', zipCode: '00-001', country: 'PL' };

  beforeEach(() => {
    mockAxios.get.mockReset();
    mockAxios.post.mockReset();
    mockAxios.put.mockReset();
  });

  it('sends the Idempotency-Key header only when a key is supplied', async () => {
    mockAxios.post.mockResolvedValue({ data: {} });

    await orders.createOrder(address, 'checkout-key-1');
    await orders.createOrder(address);

    expect(mockAxios.post).toHaveBeenNthCalledWith(1, '/api/v1/orders', address, { headers: { 'Idempotency-Key': 'checkout-key-1' } });
    expect(mockAxios.post).toHaveBeenNthCalledWith(2, '/api/v1/orders', address, undefined);
  });

  it('makes product updates conditional only when an entity tag is supplied', async () => {
    mockAxios.put.mockResolvedValue({ data: {} });

    await products.updateProduct(3, { price: 10 }, '"4"');
    await products.updateProduct(3, { price: 11 });

    expect(mockAxios.put).toHaveBeenNthCalledWith(1, '/api/v1/products/3', { price: 10 }, { headers: { 'If-Match': '"4"' } });
    expect(mockAxios.put).toHaveBeenNthCalledWith(2, '/api/v1/products/3', { price: 11 }, undefined);
  });

  it('applies coupons and drives shipments through their REST endpoints', async () => {
    mockAxios.put.mockResolvedValue({ data: {} });
    mockWarehouseAxios.post.mockReset();
    mockWarehouseAxios.post.mockResolvedValue({ data: {} });

    await cartCoupon.apply('WELCOME10');
    await warehouse.pack(7, 1.25);
    await warehouse.ship(7, 'DHL', '1234567890');

    expect(mockAxios.put).toHaveBeenCalledWith('/api/v1/cart/coupon', { code: 'WELCOME10' });
    expect(mockWarehouseAxios.post).toHaveBeenCalledWith('/api/v1/warehouse/shipments/7/pack', { weightKg: 1.25 });
    expect(mockWarehouseAxios.post).toHaveBeenCalledWith('/api/v1/warehouse/shipments/7/ship', { carrier: 'DHL', trackingNumber: '1234567890' });
    expect(mockAxios.post).not.toHaveBeenCalled();
  });

  it('uploads CSV imports as multipart with the dry-run flag', async () => {
    mockAxios.post.mockResolvedValue({ data: {} });
    const file = new File(['name\n'], 'products.csv', { type: 'text/csv' });

    await catalogCsv.import(file, true);

    const [url, body, config] = mockAxios.post.mock.calls[0];
    expect(url).toBe('/api/v1/admin/products/import');
    expect((body as FormData).get('file')).toBe(file);
    expect(config).toEqual({ params: { dryRun: true }, headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120_000 });
  });

  it('gives the CSV export a longer timeout than the default', async () => {
    mockAxios.get.mockResolvedValue({ data: new Blob() });

    await catalogCsv.export();

    expect(mockAxios.get).toHaveBeenCalledWith('/api/v1/admin/products/export', {
      responseType: 'blob',
      headers: { Accept: 'text/csv' },
      timeout: 120_000,
    });
  });
});

describe('warehouse-service API client', () => {
  const resetInstance = (instance: any) => {
    instance.mockReset();
    instance.mockImplementation(() => Promise.resolve({ data: {} }));
    instance.get.mockReset();
    instance.post.mockReset();
    instance.put.mockReset();
    instance.delete.mockReset();
  };
  let originalLocation: Location;

  beforeEach(() => {
    resetInstance(mockAxios);
    resetInstance(mockWarehouseAxios);
    localStorage.clear();
    originalLocation = window.location;
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { href: 'http://localhost/' } as Location,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
  });

  it('gives every axios instance the default request timeout', () => {
    expect(DEFAULT_REQUEST_TIMEOUT_MS).toBe(15_000);
    mockAxios.create.mock.calls.forEach(([config]: [{ timeout?: number }]) => {
      expect(config.timeout).toBe(DEFAULT_REQUEST_TIMEOUT_MS);
    });
  });

  it('creates a separate instance on the warehouse base URL with JSON headers', () => {
    expect(mockAxios.create).toHaveBeenCalledTimes(4);
    expect(mockAxios.create).toHaveBeenNthCalledWith(1, {
      baseURL: getApiBaseUrl(),
      timeout: 15_000,
      headers: { 'Content-Type': 'application/json' },
    });
    expect(mockAxios.create).toHaveBeenNthCalledWith(2, {
      baseURL: getWarehouseApiBaseUrl(),
      timeout: 15_000,
      headers: { 'Content-Type': 'application/json' },
    });
  });

  it('sends shipment, tracking, return, supplier, purchase-order and reorder calls to warehouse-service', async () => {
    await warehouse.queue();
    await warehouse.trackOrder(42);
    await warehouse.create(42);
    await returns.create(42, { reason: 'DAMAGED', items: [{ productId: 3, quantity: 1 }] });
    await returns.mine();
    await adminReturns.approve(5);
    await adminReturns.reject(5, 'Outside window');
    await purchasing.suppliers();
    await purchasing.submit(9);
    await purchasing.reorderSuggestions(3);

    expect(mockWarehouseAxios.get).toHaveBeenCalledWith('/api/v1/warehouse/queue', { params: { page: 0, size: 20 } });
    expect(mockWarehouseAxios.get).toHaveBeenCalledWith('/api/v1/orders/42/shipment');
    expect(mockWarehouseAxios.post).toHaveBeenCalledWith('/api/v1/warehouse/shipments', { orderId: 42 });
    expect(mockWarehouseAxios.post).toHaveBeenCalledWith('/api/v1/orders/42/returns', { reason: 'DAMAGED', items: [{ productId: 3, quantity: 1 }] });
    expect(mockWarehouseAxios.get).toHaveBeenCalledWith('/api/v1/returns', { params: { page: 0, size: 20 } });
    expect(mockWarehouseAxios.post).toHaveBeenCalledWith('/api/v1/admin/returns/5/approve');
    expect(mockWarehouseAxios.post).toHaveBeenCalledWith('/api/v1/admin/returns/5/reject', { note: 'Outside window' });
    expect(mockWarehouseAxios.get).toHaveBeenCalledWith('/api/v1/admin/suppliers');
    expect(mockWarehouseAxios.post).toHaveBeenCalledWith('/api/v1/admin/purchase-orders/9/submit');
    expect(mockWarehouseAxios.get).toHaveBeenCalledWith('/api/v1/admin/inventory/reorder-suggestions', { params: { lowStockThreshold: 3 } });
    expect(mockAxios.get).not.toHaveBeenCalled();
    expect(mockAxios.post).not.toHaveBeenCalled();
  });

  it('routes every remaining shipment, return and purchasing call to its warehouse-service path', async () => {
    const receipt = { lines: [{ productId: 3, quantity: 2 }] };
    const supplier = { name: 'Acme', email: 'orders@acme.test' };
    const purchaseOrder = { supplierId: 1, lines: [{ productId: 3, quantity: 5, unitCost: 10 }] };

    await warehouse.shipments('PACKED', 1, 10);
    await warehouse.pickList(7);
    await warehouse.pick(7);
    await warehouse.deliver(7);
    await warehouse.cancel(7);
    await adminReturns.list('REQUESTED', 2, 5);
    await adminReturns.receive(5, [{ productId: 3, condition: 'RESELLABLE' }]);
    await adminReturns.refund(5);
    await purchasing.createSupplier(supplier as never);
    await purchasing.list('SUBMITTED', 1, 15);
    await purchasing.create(purchaseOrder as never);
    await purchasing.cancel(9);
    await purchasing.receive(9, receipt as never);

    expect(mockWarehouseAxios.get.mock.calls).toEqual([
      ['/api/v1/warehouse/shipments', { params: { page: 1, size: 10, status: 'PACKED' } }],
      ['/api/v1/warehouse/shipments/7/pick-list'],
      ['/api/v1/admin/returns', { params: { page: 2, size: 5, status: 'REQUESTED' } }],
      ['/api/v1/admin/purchase-orders', { params: { page: 1, size: 15, status: 'SUBMITTED' } }],
    ]);
    expect(mockWarehouseAxios.post.mock.calls).toEqual([
      ['/api/v1/warehouse/shipments/7/pick'],
      ['/api/v1/warehouse/shipments/7/deliver'],
      ['/api/v1/warehouse/shipments/7/cancel'],
      ['/api/v1/admin/returns/5/receive', { items: [{ productId: 3, condition: 'RESELLABLE' }] }],
      ['/api/v1/admin/returns/5/refund'],
      ['/api/v1/admin/suppliers', supplier],
      ['/api/v1/admin/purchase-orders', purchaseOrder],
      ['/api/v1/admin/purchase-orders/9/cancel'],
      ['/api/v1/admin/purchase-orders/9/receipts', receipt],
    ]);
    expect(mockAxios.get).not.toHaveBeenCalled();
    expect(mockAxios.post).not.toHaveBeenCalled();
  });

  it('adds auth headers to a warehouse request that carries no headers yet', () => {
    localStorage.setItem('token', 'warehouse-token');

    const config = mockWarehouseAxios.requestInterceptor({ url: '/api/v1/returns' });

    expect(config.headers.Authorization).toBe('Bearer warehouse-token');
    expect(config.headers['X-Client-Session-Id']).toEqual(expect.any(String));
  });

  it('rejects with the original error when warehouse-service cannot be reached', async () => {
    localStorage.setItem('token', 'client-token');
    const networkError = { config: { url: '/api/v1/warehouse/queue', headers: {} }, message: 'Network Error' };

    await expect(mockWarehouseAxios.responseErrorInterceptor(networkError)).rejects.toBe(networkError);

    expect(localStorage.getItem('token')).toBe('client-token');
    expect(window.location.href).toBe('http://localhost/');
  });

  it('keeps coupons, reviews and inventory on the backend instance', async () => {
    await coupons.list();
    await reviews.summary(3);
    await inventory.get(3);

    expect(mockAxios.get).toHaveBeenCalledTimes(3);
    expect(mockWarehouseAxios.get).not.toHaveBeenCalled();
  });

  it('attaches the bearer token and client session id to warehouse requests', () => {
    localStorage.setItem('token', 'warehouse-token');
    localStorage.setItem('clientSessionId', 'client-session-wh');

    const config = mockWarehouseAxios.requestInterceptor({ url: '/api/v1/warehouse/queue', headers: {} });

    expect(config.headers.Authorization).toBe('Bearer warehouse-token');
    expect(config.headers['X-Client-Session-Id']).toBe('client-session-wh');
  });

  it('stores the client session id returned by warehouse-service', () => {
    const response = { headers: { 'x-client-session-id': 'warehouse-session' } };

    expect(mockWarehouseAxios.responseSuccessInterceptor(response)).toBe(response);
    expect(localStorage.getItem('clientSessionId')).toBe('warehouse-session');
  });

  it('refreshes the token and retries a warehouse request on the warehouse instance', async () => {
    localStorage.setItem('token', 'expired-token');
    localStorage.setItem('refreshToken', 'refresh-123');
    const refreshSpy = vi.spyOn(auth, 'refresh').mockResolvedValue({
      data: { token: 'new-token', refreshToken: 'new-refresh' },
    } as any);
    mockWarehouseAxios.mockResolvedValueOnce({ data: { retried: true } });

    const response = await mockWarehouseAxios.responseErrorInterceptor({
      config: { url: '/api/v1/warehouse/queue', headers: {} },
      response: { status: 401 },
    });

    expect(refreshSpy).toHaveBeenCalledWith({ refreshToken: 'refresh-123' });
    expect(localStorage.getItem('token')).toBe('new-token');
    expect(mockWarehouseAxios).toHaveBeenCalledWith(expect.objectContaining({
      url: '/api/v1/warehouse/queue',
      _retry: true,
      headers: expect.objectContaining({ Authorization: 'Bearer new-token' }),
    }));
    expect(mockAxios).not.toHaveBeenCalled();
    expect(response).toEqual({ data: { retried: true } });
  });

  it('shares one token refresh between backend and warehouse 401 responses', async () => {
    localStorage.setItem('refreshToken', 'refresh-123');
    let resolveRefresh: (value: unknown) => void = () => {};
    const refreshSpy = vi.spyOn(auth, 'refresh').mockReturnValue(
      new Promise((resolve) => {
        resolveRefresh = resolve;
      }) as any,
    );

    const backendRetry = mockAxios.responseErrorInterceptor({
      config: { url: '/api/v1/orders', headers: {} },
      response: { status: 401 },
    });
    const warehouseRetry = mockWarehouseAxios.responseErrorInterceptor({
      config: { url: '/api/v1/returns', headers: {} },
      response: { status: 401 },
    });
    resolveRefresh({ data: { token: 'shared-token', refreshToken: 'shared-refresh' } });
    await Promise.all([backendRetry, warehouseRetry]);

    expect(refreshSpy).toHaveBeenCalledTimes(1);
    expect(mockAxios).toHaveBeenCalledTimes(1);
    expect(mockAxios).toHaveBeenCalledWith(expect.objectContaining({ url: '/api/v1/orders' }));
    expect(mockWarehouseAxios).toHaveBeenCalledTimes(1);
    expect(mockWarehouseAxios).toHaveBeenCalledWith(expect.objectContaining({
      url: '/api/v1/returns',
      headers: expect.objectContaining({ Authorization: 'Bearer shared-token' }),
    }));
  });

  it('signs out when a warehouse refresh fails', async () => {
    localStorage.setItem('token', 'expired-token');
    localStorage.setItem('refreshToken', 'refresh-123');
    vi.spyOn(auth, 'refresh').mockRejectedValue(refreshRejection('Invalid refresh token'));

    await expect(mockWarehouseAxios.responseErrorInterceptor({
      config: { url: '/api/v1/admin/suppliers', headers: {} },
      response: { status: 401 },
    })).rejects.toThrow('Invalid refresh token');

    expect(mockWarehouseAxios).not.toHaveBeenCalled();
    expect(localStorage.getItem('token')).toBeNull();
    expect(window.location.href).toBe('/login');
  });

  it('keeps the refreshed session when warehouse-service still answers 401 after the retry', async () => {
    localStorage.setItem('token', 'fresh-token');
    localStorage.setItem('refreshToken', 'refresh-123');
    const refreshSpy = vi.spyOn(auth, 'refresh');
    const error = { config: { url: '/api/v1/admin/suppliers', headers: {}, _retry: true }, response: { status: 401 } };

    await expect(mockWarehouseAxios.responseErrorInterceptor(error)).rejects.toBe(error);

    expect(refreshSpy).not.toHaveBeenCalled();
    expect(localStorage.getItem('token')).toBe('fresh-token');
    expect(window.location.href).toBe('http://localhost/');
  });

  it('keeps the session on a warehouse 403 without refreshing', async () => {
    localStorage.setItem('token', 'client-token');
    localStorage.setItem('refreshToken', 'refresh-123');
    const refreshSpy = vi.spyOn(auth, 'refresh');
    const error = { config: { url: '/api/v1/admin/purchase-orders', headers: {} }, response: { status: 403 } };

    await expect(mockWarehouseAxios.responseErrorInterceptor(error)).rejects.toBe(error);

    expect(refreshSpy).not.toHaveBeenCalled();
    expect(localStorage.getItem('token')).toBe('client-token');
    expect(window.location.href).toBe('http://localhost/');
  });

  it('signs out on a warehouse 401 when no refresh token is stored', async () => {
    localStorage.setItem('token', 'expired-token');
    const error = { config: { url: '/api/v1/returns', headers: {} }, response: { status: 401 } };

    await expect(mockWarehouseAxios.responseErrorInterceptor(error)).rejects.toBe(error);

    expect(mockWarehouseAxios).not.toHaveBeenCalled();
    expect(localStorage.getItem('token')).toBeNull();
    expect(window.location.href).toBe('/login');
  });

  it('passes warehouse server errors through without signing out', async () => {
    localStorage.setItem('token', 'client-token');
    const error = { config: { url: '/api/v1/warehouse/queue', headers: {} }, response: { status: 500 } };

    await expect(mockWarehouseAxios.responseErrorInterceptor(error)).rejects.toBe(error);

    expect(localStorage.getItem('token')).toBe('client-token');
    expect(window.location.href).toBe('http://localhost/');
  });
});

describe('payment-service API client', () => {
  const resetInstance = (instance: any) => {
    instance.mockReset();
    instance.mockImplementation(() => Promise.resolve({ data: {} }));
    instance.get.mockReset();
    instance.post.mockReset();
    instance.put.mockReset();
    instance.delete.mockReset();
  };
  let originalLocation: Location;
  const card = { number: '4242424242424242', expiryMonth: 12, expiryYear: 2030, cvc: '123', holderName: 'Ada Client' };
  const paymentId = '0b9f6c1e-7d2a-4c1b-9a59-3f0f2d6b1c11';

  beforeEach(() => {
    resetInstance(mockAxios);
    resetInstance(mockWarehouseAxios);
    resetInstance(mockPaymentAxios);
    localStorage.clear();
    originalLocation = window.location;
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { href: 'http://localhost/' } as Location,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
  });

  it('creates a third instance on the payment base URL with JSON headers', () => {
    expect(mockAxios.create).toHaveBeenNthCalledWith(3, {
      baseURL: getPaymentApiBaseUrl(),
      timeout: 15_000,
      headers: { 'Content-Type': 'application/json' },
    });
  });

  it('sends a payment with its idempotency key', async () => {
    await payments.create({ orderId: 42, card }, 'checkout-42-attempt-1');

    expect(mockPaymentAxios.post).toHaveBeenCalledWith(
      '/api/v1/payments',
      { orderId: 42, card },
      { headers: { 'Idempotency-Key': 'checkout-42-attempt-1' } },
    );
  });

  it('reads payments, confirms 3-D Secure and lists them for admins on payment-service', async () => {
    await payments.get(paymentId);
    await payments.confirmThreeDs(paymentId, '123456');
    await payments.forOrder(42);
    await adminPayments.list();
    await adminPayments.list('FAILED', 2, 5);

    expect(mockPaymentAxios.get.mock.calls).toEqual([
      [`/api/v1/payments/${paymentId}`],
      ['/api/v1/orders/42/payments'],
      ['/api/v1/admin/payments', { params: { page: 0, size: 20, status: undefined } }],
      ['/api/v1/admin/payments', { params: { page: 2, size: 5, status: 'FAILED' } }],
    ]);
    expect(mockPaymentAxios.post).toHaveBeenCalledWith(`/api/v1/payments/${paymentId}/3ds`, { code: '123456' });
    expect(mockAxios.get).not.toHaveBeenCalled();
    expect(mockAxios.post).not.toHaveBeenCalled();
    expect(mockWarehouseAxios.get).not.toHaveBeenCalled();
  });

  it('attaches the bearer token and client session id to payment requests', () => {
    localStorage.setItem('token', 'payment-token');
    localStorage.setItem('clientSessionId', 'client-session-pay');

    const config = mockPaymentAxios.requestInterceptor({ url: '/api/v1/payments', headers: {} });

    expect(config.headers.Authorization).toBe('Bearer payment-token');
    expect(config.headers['X-Client-Session-Id']).toBe('client-session-pay');
  });

  it('stores the client session id returned by payment-service', () => {
    const response = { headers: { 'x-client-session-id': 'payment-session' } };

    expect(mockPaymentAxios.responseSuccessInterceptor(response)).toBe(response);
    expect(localStorage.getItem('clientSessionId')).toBe('payment-session');
  });

  it('refreshes the token and retries a payment request on the payment instance', async () => {
    localStorage.setItem('token', 'expired-token');
    localStorage.setItem('refreshToken', 'refresh-123');
    const refreshSpy = vi.spyOn(auth, 'refresh').mockResolvedValue({
      data: { token: 'new-token', refreshToken: 'new-refresh' },
    } as any);
    mockPaymentAxios.mockResolvedValueOnce({ data: { retried: true } });

    const response = await mockPaymentAxios.responseErrorInterceptor({
      config: { url: '/api/v1/orders/42/payments', headers: {} },
      response: { status: 401 },
    });

    expect(refreshSpy).toHaveBeenCalledWith({ refreshToken: 'refresh-123' });
    expect(mockPaymentAxios).toHaveBeenCalledWith(expect.objectContaining({
      url: '/api/v1/orders/42/payments',
      _retry: true,
      headers: expect.objectContaining({ Authorization: 'Bearer new-token' }),
    }));
    expect(mockAxios).not.toHaveBeenCalled();
    expect(mockWarehouseAxios).not.toHaveBeenCalled();
    expect(response).toEqual({ data: { retried: true } });
  });

  it('keeps the session when payment-service denies access to an order', async () => {
    localStorage.setItem('token', 'client-token');
    localStorage.setItem('refreshToken', 'refresh-123');
    const refreshSpy = vi.spyOn(auth, 'refresh');
    const error = { config: { url: '/api/v1/orders/2/payments', headers: {} }, response: { status: 403 } };

    await expect(mockPaymentAxios.responseErrorInterceptor(error)).rejects.toBe(error);

    expect(refreshSpy).not.toHaveBeenCalled();
    expect(localStorage.getItem('token')).toBe('client-token');
    expect(localStorage.getItem('refreshToken')).toBe('refresh-123');
    expect(window.location.href).toBe('http://localhost/');
  });

  it('keeps the refreshed session when payment-service still answers 401 after the retry', async () => {
    localStorage.setItem('token', 'fresh-token');
    localStorage.setItem('refreshToken', 'refresh-123');
    const refreshSpy = vi.spyOn(auth, 'refresh');
    const error = { config: { url: '/api/v1/orders/2/payments', headers: {}, _retry: true }, response: { status: 401 } };

    await expect(mockPaymentAxios.responseErrorInterceptor(error)).rejects.toBe(error);

    expect(refreshSpy).not.toHaveBeenCalled();
    expect(mockPaymentAxios).not.toHaveBeenCalled();
    expect(localStorage.getItem('token')).toBe('fresh-token');
    expect(window.location.href).toBe('http://localhost/');
  });

  it('signs out on a payment 401 that carries no request config', async () => {
    localStorage.setItem('token', 'expired-token');
    const error = { response: { status: 401 } };

    await expect(mockPaymentAxios.responseErrorInterceptor(error)).rejects.toBe(error);

    expect(localStorage.getItem('token')).toBeNull();
    expect(window.location.href).toBe('/login');
  });

  it('signs out when the refresh behind a payment 401 fails', async () => {
    localStorage.setItem('token', 'expired-token');
    localStorage.setItem('refreshToken', 'refresh-123');
    vi.spyOn(auth, 'refresh').mockRejectedValue(refreshRejection('Invalid refresh token'));

    await expect(mockPaymentAxios.responseErrorInterceptor({
      config: { url: '/api/v1/orders/2/payments', headers: {} },
      response: { status: 401 },
    })).rejects.toThrow('Invalid refresh token');

    expect(localStorage.getItem('token')).toBeNull();
    expect(window.location.href).toBe('/login');
  });

  it('passes payment validation and conflict errors through without signing out', async () => {
    localStorage.setItem('token', 'client-token');
    const error = { config: { url: '/api/v1/payments', headers: {} }, response: { status: 409 } };

    await expect(mockPaymentAxios.responseErrorInterceptor(error)).rejects.toBe(error);

    expect(localStorage.getItem('token')).toBe('client-token');
    expect(window.location.href).toBe('http://localhost/');
  });
});

describe('notification-service API client', () => {
  const resetInstance = (instance: any) => {
    instance.mockReset();
    instance.mockImplementation(() => Promise.resolve({ data: {} }));
    instance.get.mockReset();
    instance.post.mockReset();
    instance.put.mockReset();
    instance.delete.mockReset();
  };
  let originalLocation: Location;

  beforeEach(() => {
    resetInstance(mockAxios);
    resetInstance(mockWarehouseAxios);
    resetInstance(mockPaymentAxios);
    resetInstance(mockNotificationAxios);
    localStorage.clear();
    originalLocation = window.location;
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { href: 'http://localhost/' } as Location,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
  });

  it('creates a fourth instance on the notification base URL with JSON headers', () => {
    expect(mockAxios.create).toHaveBeenNthCalledWith(4, {
      baseURL: getNotificationApiBaseUrl(),
      timeout: 15_000,
      headers: { 'Content-Type': 'application/json' },
    });
  });

  it('attaches the bearer token and client session id to notification requests', () => {
    localStorage.setItem('token', 'notification-token');
    localStorage.setItem('clientSessionId', 'client-session-n');

    const config = mockNotificationAxios.requestInterceptor({ url: '/api/v1/webhooks', headers: {} });

    expect(config.headers.Authorization).toBe('Bearer notification-token');
    expect(config.headers['X-Client-Session-Id']).toBe('client-session-n');
  });

  it('refreshes the token and retries a webhook request on the notification instance', async () => {
    localStorage.setItem('token', 'expired-token');
    localStorage.setItem('refreshToken', 'refresh-123');
    const refreshSpy = vi.spyOn(auth, 'refresh').mockResolvedValue({
      data: { token: 'new-token', refreshToken: 'new-refresh' },
    } as any);
    mockNotificationAxios.mockResolvedValueOnce({ data: { retried: true } });

    const response = await mockNotificationAxios.responseErrorInterceptor({
      config: { url: '/api/v1/webhooks', headers: {} },
      response: { status: 401 },
    });

    expect(refreshSpy).toHaveBeenCalledWith({ refreshToken: 'refresh-123' });
    expect(mockNotificationAxios).toHaveBeenCalledWith(expect.objectContaining({
      url: '/api/v1/webhooks',
      _retry: true,
      headers: expect.objectContaining({ Authorization: 'Bearer new-token' }),
    }));
    expect(mockAxios).not.toHaveBeenCalled();
    expect(response).toEqual({ data: { retried: true } });
  });

  it('keeps the session when notification-service answers 403', async () => {
    localStorage.setItem('token', 'client-token');
    localStorage.setItem('refreshToken', 'refresh-123');
    const error = { config: { url: '/api/v1/notifications/emails', headers: {} }, response: { status: 403 } };

    await expect(mockNotificationAxios.responseErrorInterceptor(error)).rejects.toBe(error);

    expect(localStorage.getItem('token')).toBe('client-token');
    expect(window.location.href).toBe('http://localhost/');
  });

  it('keeps the refreshed session when notification-service still answers 401 after the retry', async () => {
    localStorage.setItem('token', 'fresh-token');
    const error = { config: { url: '/api/v1/webhooks', headers: {}, _retry: true }, response: { status: 401 } };

    await expect(mockNotificationAxios.responseErrorInterceptor(error)).rejects.toBe(error);

    expect(mockNotificationAxios).not.toHaveBeenCalled();
    expect(localStorage.getItem('token')).toBe('fresh-token');
    expect(window.location.href).toBe('http://localhost/');
  });
});

describe('shipment tracking API', () => {
  beforeEach(() => {
    mockAxios.get.mockReset();
    mockAxios.post.mockReset();
    mockWarehouseAxios.get.mockReset();
    mockWarehouseAxios.post.mockReset();
  });

  it('reads order and public tracking and advances the simulated carrier on warehouse-service', async () => {
    await tracking.forOrder(42);
    await tracking.byNumber('1Z 999/AA');
    await tracking.advance(7);

    expect(mockWarehouseAxios.get.mock.calls).toEqual([
      ['/api/v1/orders/42/shipment/tracking'],
      ['/api/v1/tracking/1Z%20999%2FAA'],
    ]);
    expect(mockWarehouseAxios.post).toHaveBeenCalledWith('/api/v1/warehouse/shipments/7/carrier/advance');
    expect(mockAxios.get).not.toHaveBeenCalled();
    expect(mockAxios.post).not.toHaveBeenCalled();
  });

  it('lists parcels, manages locations and moves parcel lines on warehouse-service', async () => {
    mockWarehouseAxios.put.mockReset();
    await warehouse.parcels(42);
    await warehouse.locations();
    await warehouse.reconciliation();
    await warehouse.setLocationActive('GDN/2', false);
    await warehouse.reallocate(7);
    await warehouse.reallocate(7, 'GDN');
    await warehouse.shortPick(7, { productId: 3, missingQuantity: 1 });

    expect(mockWarehouseAxios.get.mock.calls).toEqual([
      ['/api/v1/orders/42/shipments'],
      ['/api/v1/warehouse/locations'],
      ['/api/v1/warehouse/reconciliation'],
    ]);
    expect(mockWarehouseAxios.put).toHaveBeenCalledWith('/api/v1/warehouse/locations/GDN%2F2', { active: false });
    expect(mockWarehouseAxios.post.mock.calls).toEqual([
      ['/api/v1/warehouse/shipments/7/reallocate', {}],
      ['/api/v1/warehouse/shipments/7/reallocate', { targetLocation: 'GDN' }],
      ['/api/v1/warehouse/shipments/7/short-pick', { productId: 3, missingQuantity: 1 }],
    ]);
    expect(mockAxios.get).not.toHaveBeenCalled();
  });

  it('leaves the tracking number out so warehouse-service simulates the carrier', async () => {
    await warehouse.ship(7, 'INPOST');
    await warehouse.ship(7, 'DPD', '');

    expect(mockWarehouseAxios.post.mock.calls).toEqual([
      ['/api/v1/warehouse/shipments/7/ship', { carrier: 'INPOST' }],
      ['/api/v1/warehouse/shipments/7/ship', { carrier: 'DPD' }],
    ]);
  });
});

describe('backend commerce extensions API', () => {
  beforeEach(() => {
    mockAxios.get.mockReset();
    mockAxios.post.mockReset();
    mockAxios.put.mockReset();
    mockAxios.delete.mockReset();
    mockWarehouseAxios.get.mockReset();
    mockPaymentAxios.get.mockReset();
    mockNotificationAxios.get.mockReset();
    mockNotificationAxios.post.mockReset();
    mockNotificationAxios.put.mockReset();
    mockNotificationAxios.delete.mockReset();
  });

  it('searches products with repeated category parameters', async () => {
    const params = { q: 'cable', category: ['Accessories', 'Audio'], minPrice: 5, inStock: true, sort: 'price_asc' as const, page: 1, size: 12 };

    await productSearch.search(params);
    await productSearch.search();

    expect(mockAxios.get.mock.calls).toEqual([
      ['/api/v1/products/search', { params, paramsSerializer: { indexes: null } }],
      ['/api/v1/products/search', { params: {}, paramsSerializer: { indexes: null } }],
    ]);
  });

  it('reads and maintains VAT rates and previews cart tax', async () => {
    await vatRates.list();
    await vatRates.get('PL');
    await vatRates.preview('DE');
    await vatRates.preview();
    await vatRates.upsert('PL', { countryName: 'Poland', rate: 0.23 });

    expect(mockAxios.get.mock.calls).toEqual([
      ['/api/v1/vat-rates'],
      ['/api/v1/vat-rates/PL'],
      ['/api/v1/cart/tax-preview', { params: { country: 'DE' } }],
      ['/api/v1/cart/tax-preview', { params: { country: undefined } }],
    ]);
    expect(mockAxios.put).toHaveBeenCalledWith('/api/v1/admin/vat-rates/PL', { countryName: 'Poland', rate: 0.23 });
  });

  it('lists, converts and maintains currencies', async () => {
    await currencies.list();
    await currencies.convert(19.99, 'USD', 'EUR');
    await currencies.upsert('EUR', { name: 'Euro', symbol: '€', rateToUsd: 1.08 });

    expect(mockAxios.get.mock.calls).toEqual([
      ['/api/v1/currencies'],
      ['/api/v1/currencies/convert', { params: { amount: 19.99, from: 'USD', to: 'EUR' } }],
    ]);
    expect(mockAxios.put).toHaveBeenCalledWith('/api/v1/admin/currencies/EUR', { name: 'Euro', symbol: '€', rateToUsd: 1.08 });
  });

  it('checks gift card balances and manages gift cards as admin', async () => {
    await giftCards.balance('GC-AB12/CD');
    await adminGiftCards.list();
    await adminGiftCards.list('ACTIVE', 1, 5);
    await adminGiftCards.get('GC-1');
    await adminGiftCards.create({ amount: 50, recipientUsername: 'client' });
    await adminGiftCards.disable('GC-1');

    expect(mockAxios.get.mock.calls).toEqual([
      ['/api/v1/gift-cards/GC-AB12%2FCD'],
      ['/api/v1/admin/gift-cards', { params: { page: 0, size: 20, status: undefined } }],
      ['/api/v1/admin/gift-cards', { params: { page: 1, size: 5, status: 'ACTIVE' } }],
      ['/api/v1/admin/gift-cards/GC-1'],
    ]);
    expect(mockAxios.post.mock.calls).toEqual([
      ['/api/v1/admin/gift-cards', { amount: 50, recipientUsername: 'client' }],
      ['/api/v1/admin/gift-cards/GC-1/disable'],
    ]);
  });

  it('reads the loyalty account and its paged transactions', async () => {
    await loyalty.account();
    await loyalty.transactions();
    await loyalty.transactions(3, 10);

    expect(mockAxios.get.mock.calls).toEqual([
      ['/api/v1/loyalty'],
      ['/api/v1/loyalty/transactions', { params: { page: 0, size: 20 } }],
      ['/api/v1/loyalty/transactions', { params: { page: 3, size: 10 } }],
    ]);
  });

  it('applies and removes gift card and loyalty point tenders on the cart', async () => {
    await cartTenders.applyGiftCard('GC-1');
    await cartTenders.applyPoints(250);
    await cartTenders.removeGiftCard();
    await cartTenders.removePoints();

    expect(mockAxios.put.mock.calls).toEqual([
      ['/api/v1/cart/gift-card', { code: 'GC-1' }],
      ['/api/v1/cart/loyalty-points', { points: 250 }],
    ]);
    expect(mockAxios.delete.mock.calls).toEqual([
      ['/api/v1/cart/gift-card'],
      ['/api/v1/cart/loyalty-points'],
    ]);
  });

  it('manages webhook subscriptions and their deliveries on notification-service', async () => {
    const deliveryId = '5b0c1d3e-1111-4a2b-8c3d-9e8f7a6b5c4d';
    const subscription = { url: 'http://localhost:8081/hooks/abc', events: ['order.created'] };

    await webhooks.list();
    await webhooks.get(3);
    await webhooks.eventTypes();
    await webhooks.deliveries(3);
    await webhooks.deliveries(3, 'FAILED', 1, 5);
    await webhooks.delivery(3, deliveryId);
    await webhooks.create(subscription);
    await webhooks.rotateSecret(3);
    await webhooks.test(3);
    await webhooks.redeliver(3, deliveryId);
    await webhooks.update(3, { ...subscription, active: false });
    await webhooks.remove(3);

    expect(mockNotificationAxios.get.mock.calls).toEqual([
      ['/api/v1/webhooks'],
      ['/api/v1/webhooks/3'],
      ['/api/v1/webhooks/event-types'],
      ['/api/v1/webhooks/3/deliveries', { params: { page: 0, size: 20, status: undefined } }],
      ['/api/v1/webhooks/3/deliveries', { params: { page: 1, size: 5, status: 'FAILED' } }],
      [`/api/v1/webhooks/3/deliveries/${deliveryId}`],
    ]);
    expect(mockNotificationAxios.post.mock.calls).toEqual([
      ['/api/v1/webhooks', subscription],
      ['/api/v1/webhooks/3/rotate-secret'],
      ['/api/v1/webhooks/3/test'],
      [`/api/v1/webhooks/3/deliveries/${deliveryId}/redeliver`],
    ]);
    expect(mockNotificationAxios.put).toHaveBeenCalledWith('/api/v1/webhooks/3', { ...subscription, active: false });
    expect(mockNotificationAxios.delete).toHaveBeenCalledWith('/api/v1/webhooks/3');
  });

  it('manages webhook inboxes and lists subscriptions for admins on notification-service', async () => {
    await webhookInboxes.list();
    await webhookInboxes.create();
    await webhookInboxes.requests('tok/1');
    await webhookInboxes.remove('tok/1');
    await adminWebhooks.list();
    await adminWebhooks.list('client', 2, 10);

    expect(mockNotificationAxios.get.mock.calls).toEqual([
      ['/api/v1/webhook-inboxes'],
      ['/api/v1/webhook-inboxes/tok%2F1/requests'],
      ['/api/v1/admin/webhooks', { params: { page: 0, size: 20, username: undefined } }],
      ['/api/v1/admin/webhooks', { params: { page: 2, size: 10, username: 'client' } }],
    ]);
    expect(mockNotificationAxios.post).toHaveBeenCalledWith('/api/v1/webhook-inboxes');
    expect(mockNotificationAxios.delete).toHaveBeenCalledWith('/api/v1/webhook-inboxes/tok%2F1');
    expect(mockAxios.get).not.toHaveBeenCalled();
    expect(mockAxios.post).not.toHaveBeenCalled();
    expect(mockAxios.delete).not.toHaveBeenCalled();
  });

  it('lists the caller\'s commerce emails on notification-service', async () => {
    await notifications.emails();
    await notifications.emails(2, 5);

    expect(mockNotificationAxios.get.mock.calls).toEqual([
      ['/api/v1/notifications/emails', { params: { page: 0, size: 20 } }],
      ['/api/v1/notifications/emails', { params: { page: 2, size: 5 } }],
    ]);
    expect(mockAxios.get).not.toHaveBeenCalled();
  });

  it('expires an order reservation through the admin endpoint on the backend', async () => {
    await adminOrders.expireReservation(42);

    expect(mockAxios.post).toHaveBeenCalledWith('/api/v1/admin/orders/42/expire-reservation');
    expect(mockNotificationAxios.post).not.toHaveBeenCalled();
  });

  it('keeps backend commerce extensions off the warehouse and payment instances', async () => {
    await loyalty.account();
    await giftCards.balance('GC-1');

    expect(mockWarehouseAxios.get).not.toHaveBeenCalled();
    expect(mockPaymentAxios.get).not.toHaveBeenCalled();
    expect(mockNotificationAxios.get).not.toHaveBeenCalled();
  });
});

describe('cart API pending writes', () => {
  it('counts cart writes as pending until they settle, but not reads', async () => {
    // given
    let finish!: (value: unknown) => void;
    mockAxios.post.mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }));
    mockAxios.get.mockResolvedValueOnce({ data: { items: [] } });

    // when
    const read = cart.getCart();
    const countDuringRead = pendingWriteCount();
    const write = cart.addToCart({ productId: 1, quantity: 2 });

    // then
    expect(countDuringRead).toBe(0);
    expect(pendingWriteCount()).toBe(1);
    expect(mockAxios.post).toHaveBeenCalledWith('/api/v1/cart/items', { productId: 1, quantity: 2 });

    // when
    finish({ data: { items: [] } });
    await Promise.all([read, write]);

    // then
    expect(pendingWriteCount()).toBe(0);
  });

  describe('refreshSession (for micro-frontends)', () => {
    const withLocation = async (run: () => Promise<void>) => {
      const originalLocation = window.location;
      Object.defineProperty(window, 'location', { configurable: true, value: { href: 'http://localhost/' } as Location });
      try {
        await run();
      } finally {
        Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
      }
    };

    afterEach(() => {
      localStorage.clear();
      vi.restoreAllMocks();
    });

    it('stores the refreshed tokens', async () => {
      localStorage.setItem('token', 'expired');
      localStorage.setItem('refreshToken', 'refresh-1');
      vi.spyOn(auth, 'refresh').mockResolvedValue({ data: { token: 'fresh', refreshToken: 'refresh-2' } } as any);
      await expect(refreshSession()).resolves.toBe(true);
      expect(localStorage.getItem('token')).toBe('fresh');
      expect(localStorage.getItem('refreshToken')).toBe('refresh-2');
    });

    it('signs out when the refresh token is rejected or missing', async () => {
      await withLocation(async () => {
        localStorage.setItem('token', 'expired');
        localStorage.setItem('refreshToken', 'refresh-1');
        vi.spyOn(auth, 'refresh').mockRejectedValue(refreshRejection('Invalid refresh token'));
        await expect(refreshSession()).resolves.toBe(false);
        expect(localStorage.getItem('token')).toBeNull();
        expect(window.location.href).toBe('/login');
      });
      await withLocation(async () => {
        await expect(refreshSession()).resolves.toBe(false);
        expect(window.location.href).toBe('/login');
      });
    });

    it('keeps the session when the refresh fails for another reason', async () => {
      await withLocation(async () => {
        localStorage.setItem('token', 'expired');
        localStorage.setItem('refreshToken', 'refresh-1');
        vi.spyOn(auth, 'refresh').mockRejectedValue(refreshRejection('Service unavailable', 503));
        await expect(refreshSession()).resolves.toBe(false);
        expect(localStorage.getItem('refreshToken')).toBe('refresh-1');
        expect(window.location.href).toBe('http://localhost/');
      });
    });
  });
});
