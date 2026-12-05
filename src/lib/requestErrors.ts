import axios from 'axios';

// GraphQL answers 200 with errors[].extensions.code; these codes mean the same as their HTTP status.
const GRAPHQL_STATUS: Record<string, number> = {
  BAD_REQUEST: 400, FORBIDDEN: 403, NOT_FOUND: 404, CONFLICT: 409,
};

function graphqlCode(error: unknown) {
  return error instanceof Error && error.name === 'CommerceGraphQlError' && 'code' in error && typeof error.code === 'string'
    ? error.code
    : undefined;
}

export function responseStatus(error: unknown) {
  if (axios.isAxiosError(error)) return error.response?.status;
  const code = graphqlCode(error);
  return code === undefined ? undefined : GRAPHQL_STATUS[code];
}

// The backend rejected the credentials themselves. The axios interceptors only let a 401 through
// after the token refresh failed or the retried request was still unauthorized.
export function isSessionRejected(error: unknown) {
  return responseStatus(error) === 401;
}

export function isClientError(error: unknown) {
  const status = responseStatus(error);
  return status !== undefined && status >= 400 && status < 500;
}

// The request was aborted by the axios timeout (ECONNABORTED) or the OS (ETIMEDOUT).
export function isTimeout(error: unknown) {
  return axios.isAxiosError(error) && (error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT');
}

// Retrying a 4xx only delays the error the user will see anyway (BUG-006). A timeout has already
// kept the user waiting for the full request timeout, so it is not retried either.
export function retryServerErrors(failureCount: number, error: unknown) {
  return !isClientError(error) && !isTimeout(error) && failureCount < 3;
}

export function describeCartError(error: unknown, fallback: string) {
  switch (responseStatus(error)) {
    case 409:
      return 'Not enough stock for the requested quantity.';
    case 404:
      return 'This product is no longer available.';
    default:
      return fallback;
  }
}

// Keys of the generic error envelope ({timestamp, status, error, path}) sent for unreadable
// bodies: they describe the request, not what went wrong, so they are never shown as a message.
const ENVELOPE_KEYS = new Set(['timestamp', 'path', 'status', 'trace', 'requestId']);

// Prefers the backend's explanation: ErrorDto.message, then the first field
// validation message, then {"error": "..."} maps.
export function serverMessage(error: unknown, fallback: string) {
  if (!axios.isAxiosError(error)) return fallback;
  const data: unknown = error.response?.data;
  if (!data || typeof data !== 'object') return fallback;
  const record = data as Record<string, unknown>;
  if (typeof record.message === 'string' && record.message.trim()) return record.message;
  // In the envelope "error" is only the reason phrase ("Bad Request").
  const envelope = 'timestamp' in record;
  const firstText = Object.entries(record)
    .filter(([key]) => !ENVELOPE_KEYS.has(key) && !(envelope && key === 'error'))
    .map(([, value]) => value)
    .find((value): value is string => typeof value === 'string' && value.trim() !== '');
  return firstText ?? fallback;
}

// A 400 body that maps field names to messages ({"description": "Product description is required"}),
// as the backend's validation handler sends it; anything else yields no field errors.
export function serverFieldErrors(error: unknown): Record<string, string> {
  if (!axios.isAxiosError(error) || error.response?.status !== 400) return {};
  const data: unknown = error.response.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {};
  return Object.fromEntries(
    Object.entries(data as Record<string, unknown>)
      .filter((entry): entry is [string, string] => entry[0] !== 'message' && typeof entry[1] === 'string' && entry[1].trim() !== ''),
  );
}
