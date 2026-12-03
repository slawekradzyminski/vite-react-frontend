const trimTrailingSlash = (value: string) => value.replace(/\/+$/, '');

type RuntimeEnv = {
  DEV?: boolean;
  VITE_API_BASE_URL?: string;
  VITE_WAREHOUSE_API_BASE_URL?: string;
  VITE_PAYMENT_API_BASE_URL?: string;
  VITE_NOTIFICATION_API_BASE_URL?: string;
  VITE_DELIVERY_API_BASE_URL?: string;
  VITE_DELIVERY_MFE_URL?: string;
  VITE_DELIVERY_ENABLED?: string;
  VITE_DOCKER?: string;
  VITE_WAREHOUSE_ENABLED?: string;
  VITE_PAYMENT_ENABLED?: string;
};

type RuntimeLocation = Pick<Location, 'origin'>;

const getRuntimeOrigin = (location: RuntimeLocation) => trimTrailingSlash(location.origin);

export const getApiBaseUrl = (
  env: RuntimeEnv = import.meta.env,
  location: RuntimeLocation = window.location,
) => {
  const configuredBaseUrl = env.VITE_API_BASE_URL?.trim();
  if (configuredBaseUrl) {
    return trimTrailingSlash(configuredBaseUrl);
  }

  if (env.DEV) {
    const isDocker = env.VITE_DOCKER === 'true';
    const host = isDocker ? 'host.docker.internal' : 'localhost';
    return `http://${host}:4001`;
  }

  return getRuntimeOrigin(location);
};

// Warehouse, returns and purchasing screens need warehouse-service, which every profile runs.
// A build without it sets VITE_WAREHOUSE_ENABLED=false to hide them and send no requests.
export const isWarehouseEnabled = (env: RuntimeEnv = import.meta.env) =>
  env.VITE_WAREHOUSE_ENABLED?.trim().toLowerCase() !== 'false';

// Card payment screens need payment-service, which every profile runs.
// A build without it sets VITE_PAYMENT_ENABLED=false to hide them and send no requests.
export const isPaymentEnabled = (env: RuntimeEnv = import.meta.env) =>
  env.VITE_PAYMENT_ENABLED?.trim().toLowerCase() !== 'false';

// Shipments, returns, suppliers, purchase orders and reorder suggestions are served by
// warehouse-service. Behind the gateway it shares the backend origin, so only direct-to-service
// development needs a separate origin.
export const getWarehouseApiBaseUrl = (
  env: RuntimeEnv = import.meta.env,
  location: RuntimeLocation = window.location,
) => {
  const configuredBaseUrl = env.VITE_WAREHOUSE_API_BASE_URL?.trim();
  if (configuredBaseUrl) {
    return trimTrailingSlash(configuredBaseUrl);
  }

  return getApiBaseUrl(env, location);
};

// Card payments are served by payment-service. Behind the gateway it shares the backend origin,
// so only direct-to-service development needs a separate origin.
export const getPaymentApiBaseUrl = (
  env: RuntimeEnv = import.meta.env,
  location: RuntimeLocation = window.location,
) => {
  const configuredBaseUrl = env.VITE_PAYMENT_API_BASE_URL?.trim();
  if (configuredBaseUrl) {
    return trimTrailingSlash(configuredBaseUrl);
  }

  return getApiBaseUrl(env, location);
};

// Webhooks, webhook inboxes and the commerce email log are served by notification-service.
// Behind the gateway it shares the backend origin, so only direct-to-service development
// needs a separate origin.
export const getNotificationApiBaseUrl = (
  env: RuntimeEnv = import.meta.env,
  location: RuntimeLocation = window.location,
) => {
  const configuredBaseUrl = env.VITE_NOTIFICATION_API_BASE_URL?.trim();
  if (configuredBaseUrl) {
    return trimTrailingSlash(configuredBaseUrl);
  }

  return getApiBaseUrl(env, location);
};

// Deliveries are served by delivery-service, which also ships the tracking micro-frontend.
// A build without it sets VITE_DELIVERY_ENABLED=false to hide its screens and load no script.
export const isDeliveryEnabled = (env: RuntimeEnv = import.meta.env) =>
  env.VITE_DELIVERY_ENABLED?.trim().toLowerCase() !== 'false';

// Behind the gateway delivery-service shares the backend origin, so only direct-to-service
// development needs a separate origin.
export const getDeliveryApiBaseUrl = (
  env: RuntimeEnv = import.meta.env,
  location: RuntimeLocation = window.location,
) => {
  const configuredBaseUrl = env.VITE_DELIVERY_API_BASE_URL?.trim();
  if (configuredBaseUrl) {
    return trimTrailingSlash(configuredBaseUrl);
  }

  return getApiBaseUrl(env, location);
};

// The micro-frontend's entry module; delivery-service serves it next to its API.
export const getDeliveryMfeUrl = (
  env: RuntimeEnv = import.meta.env,
  location: RuntimeLocation = window.location,
) => env.VITE_DELIVERY_MFE_URL?.trim() || `${getDeliveryApiBaseUrl(env, location)}/mfe/delivery/remote.js`;

export const getAbsoluteApiUrl = (
  path: string,
  env: RuntimeEnv = import.meta.env,
  location: RuntimeLocation = window.location,
) => new URL(path, `${getApiBaseUrl(env, location)}/`).toString();

// Set at container start by deploy/docker-entrypoint.d/40-app-config.sh into /config.js, which
// index.html loads before the bundle, so one image serves both modes without a rebuild.
export type AppConfig = { mode?: string | null };

type BugModeLocation = Pick<Location, 'hostname'>;

// Training mode is for local stacks only; the public deployment never honours it.
export const isBugMode = (
  config: AppConfig | undefined = window.__APP_CONFIG__,
  location: BugModeLocation = window.location,
) => config?.mode === 'training' && !location.hostname.endsWith('byst.re');
