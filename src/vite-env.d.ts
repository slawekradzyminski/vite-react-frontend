/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_DEFAULT_OLLAMA_MODEL?: string;
}

interface Window {
  /** Runtime settings from /config.js; see src/lib/runtimeConfig.ts. */
  __APP_CONFIG__?: { mode?: string | null };
}
