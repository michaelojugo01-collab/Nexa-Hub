import { createMockBackend, type MockBackend } from '@nexa/mocks';
import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter } from 'react-router';

import { App } from '@/App';
import { adminApi, setAdminFetch } from '@/lib/api';
import { createQueryClient } from '@/lib/query-client';
import { session } from '@/lib/session';
import { routes } from '@/router';

/** The five mock admins (password nexa-admin, code 123456). */
export const ADMINS = {
  support: 'bisi@nexahub.ng',
  moderator: 'kemi@nexahub.ng',
  finance: 'femi@nexahub.ng',
  finance2: 'ifeoma@nexahub.ng',
  super_admin: 'ola@nexahub.ng',
} as const;

/** Fresh pretend servers (same handlers as `pnpm mock:server`), answering at once. */
export function freshBackend(): MockBackend {
  const backend = createMockBackend();
  setAdminFetch(backend.fetch({ delayMs: 0 }));
  return backend;
}

export async function signInAs(who: keyof typeof ADMINS) {
  const { twoStepToken } = await adminApi.signIn({ email: ADMINS[who], password: 'nexa-admin' });
  const { accessToken } = await adminApi.twoStep({ twoStepToken, code: '123456' });
  session.start(accessToken);
  return accessToken;
}

/** The whole panel at `path` (memory router), optionally signed in first. */
export async function renderPanel(
  path: string,
  options: { as?: keyof typeof ADMINS; backend?: MockBackend } = {},
) {
  const backend = options.backend ?? freshBackend();
  if (options.as) await signInAs(options.as);
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const queryClient = createQueryClient();
  const user = userEvent.setup();
  const view = render(<App queryClient={queryClient} router={router} />);
  return { ...view, router, queryClient, backend, user };
}
