/**
 * Build-time settings. Public values only: the panel holds no secrets (F12). The real backend
 * authenticates with an httpOnly cookie; the mock hands out a token we keep for the tab only.
 */
const ENVIRONMENTS = ['mock', 'staging', 'production'] as const;
export type AdminEnvironment = (typeof ENVIRONMENTS)[number];

const env = (import.meta.env.VITE_ADMIN_ENV ?? 'mock').toLowerCase();

export const config = {
  apiUrl: (import.meta.env.VITE_API_URL ?? 'http://localhost:4010').replace(/\/+$/, ''),
  environment: (ENVIRONMENTS as readonly string[]).includes(env)
    ? (env as AdminEnvironment)
    : 'mock',
};
