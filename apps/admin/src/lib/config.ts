/**
 * Build-time settings. Public values only: the panel holds no secrets (F12). The real backend
 * authenticates with an httpOnly cookie; the mock hands out a token we keep for the tab only.
 */
const ENVIRONMENTS = ['mock', 'staging', 'production'] as const;
export type AdminEnvironment = (typeof ENVIRONMENTS)[number];

const clean = (url: string) => url.replace(/\/+$/, '');
const env = (import.meta.env.VITE_ADMIN_ENV ?? 'mock').toLowerCase();

export const config = {
  /** The shared mock server unless VITE_ADMIN_ENV says staging or production. */
  apiUrl: clean(import.meta.env.VITE_API_URL ?? 'http://localhost:4010'),
  /** The API on your own machine: where parts switched to "real" go (development only). */
  localApiUrl: import.meta.env.DEV
    ? clean(import.meta.env.VITE_LOCAL_API_URL ?? 'http://localhost:4000')
    : '',
  environment: (ENVIRONMENTS as readonly string[]).includes(env)
    ? (env as AdminEnvironment)
    : 'mock',
};
