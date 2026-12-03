/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** The admin API, e.g. http://localhost:4010 (the shared local mock server). */
  readonly VITE_API_URL?: string;
  /** Shown as the environment badge: mock | staging | production. */
  readonly VITE_ADMIN_ENV?: string;
}
