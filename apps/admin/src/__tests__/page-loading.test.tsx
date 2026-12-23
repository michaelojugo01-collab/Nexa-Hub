import { render, screen } from '@testing-library/react';
import { lazy } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';

import { PageLoader } from '@/components/PageLoader';
import { renderPanel } from '@/test/render';

/** Audit F-02: pages are fetched when opened. */
afterEach(() => vi.restoreAllMocks());

it('shows loading rows, then the page', async () => {
  let arrive: (m: { default: () => React.ReactElement }) => void = () => {};
  const Page = lazy(() => new Promise<{ default: () => React.ReactElement }>((r) => (arrive = r)));
  render(
    <PageLoader>
      <Page />
    </PageLoader>,
  );
  expect(screen.getByTestId('page-loading')).toBeTruthy();
  arrive({ default: () => <h1>Users</h1> });
  expect(await screen.findByText('Users')).toBeTruthy();
});

it('a page that can’t be fetched says what to do', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const Page = lazy(() => Promise.reject(new Error('Failed to fetch dynamically imported module')));
  render(
    <MemoryRouter>
      <PageLoader>
        <Page />
      </PageLoader>
    </MemoryRouter>,
  );
  expect(await screen.findByTestId('page-failed')).toHaveTextContent('reload the panel');
});

it('a section the role can’t open is refused before its page is fetched', async () => {
  await renderPanel('/ledger', { as: 'support' });
  expect(await screen.findByTestId('not-allowed')).toBeTruthy();
});
