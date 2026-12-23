import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

import { QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { describe, expect, it } from 'vitest';

import { RequireSection } from '@/components/guards';
import { createQueryClient } from '@/lib/query-client';
import { queryKeys } from '@/lib/query-keys';
import { session } from '@/lib/session';

const root = path.resolve(import.meta.dirname, '../..');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory())
      return name === '__tests__' || name === 'test' ? [] : files(full);
    return /\.(ts|tsx)$/.test(name) ? [full] : [];
  });
}

describe('F12 safety rules', () => {
  it('is never indexed (meta robots, robots.txt, X-Robots-Tag)', () => {
    expect(readFileSync(path.join(root, 'index.html'), 'utf8')).toMatch(
      /<meta name="robots" content="noindex, nofollow/,
    );
    expect(readFileSync(path.join(root, 'public/robots.txt'), 'utf8')).toMatch(/Disallow: \//);
    expect(readFileSync(path.join(root, 'vite.config.ts'), 'utf8')).toContain(
      "'X-Robots-Tag': 'noindex, nofollow'",
    );
  });

  it('holds no secrets and keeps nothing in localStorage or cookies', () => {
    for (const file of files(path.join(root, 'src'))) {
      const source = readFileSync(file, 'utf8');
      expect(source, file).not.toMatch(/localStorage\.|document\.cookie|indexedDB\./);
      expect(source, file).not.toMatch(/sk_(live|test)_|secret[_-]?key|PRIVATE KEY/i);
      // Only the public mock values are allowed in env reads.
      for (const m of source.matchAll(/import\.meta\.env\.(\w+)/g)) {
        expect(m[1], file).toMatch(
          /^(VITE_API_URL|VITE_LOCAL_API_URL|VITE_ADMIN_ENV|DEV|PROD|MODE)$/,
        );
      }
    }
  });

  it('never decides access itself: sections and permissions come from the server', () => {
    const source = files(path.join(root, 'src'))
      .map((f) => readFileSync(f, 'utf8'))
      .join('\n');
    expect(source).not.toMatch(/role\s*===\s*['"](support|finance|moderator|super_admin)['"]/);
  });

  it('shows Not allowed for a section the server didn’t give the role', async () => {
    session.start('adm.test');
    const queryClient = createQueryClient();
    queryClient.setQueryData(queryKeys.me, {
      sections: ['home'],
      permissions: [],
    } as never);
    const router = createMemoryRouter(
      [{ path: '/', element: <RequireSection section="users">users page</RequireSection> }],
      { initialEntries: ['/'] },
    );
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    expect(await screen.findByTestId('not-allowed')).toBeInTheDocument();
    expect(screen.queryByText('users page')).toBeNull();
  });
});
