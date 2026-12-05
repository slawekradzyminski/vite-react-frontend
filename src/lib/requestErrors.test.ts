import { describe, it, expect } from 'vitest';
import { AxiosError, AxiosHeaders } from 'axios';
import { describeCartError, isSessionRejected, isTimeout, responseStatus, retryServerErrors, serverFieldErrors, serverMessage } from './requestErrors';
import { CommerceGraphQlError } from './commerceGraphql';

const httpError = (status: number) =>
  new AxiosError('failed', 'ERR', undefined, undefined, {
    status,
    statusText: '',
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: {},
  });

describe('retryServerErrors', () => {
  it.each([400, 404, 409])('does not retry HTTP %i', (status) => {
    expect(retryServerErrors(0, httpError(status))).toBe(false);
  });

  it('does not retry a request that timed out', () => {
    expect(retryServerErrors(0, new AxiosError('timeout of 15000ms exceeded', 'ECONNABORTED'))).toBe(false);
    expect(retryServerErrors(0, new AxiosError('connect ETIMEDOUT', 'ETIMEDOUT'))).toBe(false);
  });

  it('retries server and network errors up to three times', () => {
    expect(retryServerErrors(0, httpError(500))).toBe(true);
    expect(retryServerErrors(2, new Error('network'))).toBe(true);
    expect(retryServerErrors(3, httpError(503))).toBe(false);
  });
});

describe('describeCartError', () => {
  it('explains stock conflicts and missing products', () => {
    expect(describeCartError(httpError(409), 'fallback')).toBe('Not enough stock for the requested quantity.');
    expect(describeCartError(httpError(404), 'fallback')).toBe('This product is no longer available.');
  });

  it('falls back for other failures', () => {
    expect(describeCartError(httpError(500), 'fallback')).toBe('fallback');
    expect(describeCartError(new Error('network'), 'fallback')).toBe('fallback');
  });
});

describe('serverMessage', () => {
  const axiosError = (data: unknown) => Object.assign(new Error('Request failed'), { isAxiosError: true, response: { status: 400, data } });

  it('prefers the ErrorDto message', () => {
    expect(serverMessage(axiosError({ message: 'Coupon has expired' }), 'fallback')).toBe('Coupon has expired');
  });

  it('falls back to the first validation message or error map', () => {
    expect(serverMessage(axiosError({ code: 'Coupon code is required' }), 'fallback')).toBe('Coupon code is required');
    expect(serverMessage(axiosError({ error: 'lowStockThreshold must be at least 1' }), 'fallback')).toBe('lowStockThreshold must be at least 1');
  });

  it('never shows the generic error envelope of an unreadable body as the message', () => {
    // given the body sent for a quantity that does not fit an integer
    const envelope = { timestamp: '2026-12-04T18:09:46.954+00:00', status: 400, error: 'Bad Request', path: '/api/v1/admin/purchase-orders' };

    // when / then
    expect(serverMessage(axiosError(envelope), 'Unable to create the purchase order.')).toBe('Unable to create the purchase order.');
  });

  it('uses the fallback for non-HTTP errors and empty bodies', () => {
    expect(serverMessage(new Error('boom'), 'fallback')).toBe('fallback');
    expect(serverMessage(axiosError(null), 'fallback')).toBe('fallback');
    expect(serverMessage(axiosError({ message: '  ' }), 'fallback')).toBe('fallback');
  });
});

describe('serverFieldErrors', () => {
  const badRequest = (data: unknown, status = 400) => Object.assign(new Error('Request failed'), { isAxiosError: true, response: { status, data } });

  it('returns the field messages of a 400 field map', () => {
    expect(serverFieldErrors(badRequest({ description: 'Product description is required', name: 'Too short' })))
      .toEqual({ description: 'Product description is required', name: 'Too short' });
  });

  it('ignores the ErrorDto message, blank and non-text values', () => {
    expect(serverFieldErrors(badRequest({ message: 'Validation failed', name: ' ', price: 3 }))).toEqual({});
  });

  it('returns nothing for other statuses, arrays and non-HTTP errors', () => {
    expect(serverFieldErrors(badRequest({ name: 'Taken' }, 409))).toEqual({});
    expect(serverFieldErrors(badRequest(['name']))).toEqual({});
    expect(serverFieldErrors(badRequest('text'))).toEqual({});
    expect(serverFieldErrors(new Error('network'))).toEqual({});
  });

  it('returns nothing for a network error without a response', () => {
    expect(serverFieldErrors(Object.assign(new Error('Network Error'), { isAxiosError: true }))).toEqual({});
  });
});

describe('isSessionRejected', () => {
  it('is true only for a 401 response', () => {
    expect(isSessionRejected(httpError(401))).toBe(true);
    expect(isSessionRejected(httpError(403))).toBe(false);
    expect(isSessionRejected(httpError(503))).toBe(false);
    expect(isSessionRejected(new AxiosError('Network Error', 'ERR_NETWORK'))).toBe(false);
    expect(isSessionRejected(new Error('boom'))).toBe(false);
  });
});

describe('isTimeout', () => {
  it('recognises axios and OS timeouts only', () => {
    expect(isTimeout(new AxiosError('timeout of 15000ms exceeded', 'ECONNABORTED'))).toBe(true);
    expect(isTimeout(new AxiosError('connect ETIMEDOUT', 'ETIMEDOUT'))).toBe(true);
    expect(isTimeout(new AxiosError('Network Error', 'ERR_NETWORK'))).toBe(false);
    expect(isTimeout(httpError(504))).toBe(false);
    expect(isTimeout(new Error('timeout'))).toBe(false);
  });
});

describe('responseStatus', () => {
  it('reads the HTTP status of a GraphQL error code', () => {
    // given another customer's order requested over GraphQL
    const notFound = new CommerceGraphQlError([{ message: 'Order not found', extensions: { code: 'NOT_FOUND' } }]);

    // when / then
    expect(responseStatus(notFound)).toBe(404);
    expect(retryServerErrors(0, notFound)).toBe(false);
    expect(responseStatus(new CommerceGraphQlError([{ message: 'boom', extensions: { code: 'INTERNAL_ERROR' } }]))).toBeUndefined();
  });
});
