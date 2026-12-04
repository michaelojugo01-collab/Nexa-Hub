import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { adminApi } from '@/lib/api';
import { freshBackend, renderPanel, signInAs } from '@/test/render';

const REASON = 'Campaign for new sellers this fortnight.';

/** A Lagos datetime-local value `days` from now. */
function lagosLocal(days: number) {
  const d = new Date(Date.now() + days * 86_400_000 + 3_600_000 + 10 * 60_000);
  return d.toISOString().slice(0, 16);
}

afterEach(() => vi.restoreAllMocks());

describe('featured (Part C)', () => {
  it.each([
    ['moderator', true],
    ['super_admin', true],
    ['support', false],
    ['finance', false],
  ] as const)('%s sees the section: %s', async (as, shown) => {
    await renderPanel('/', { as });
    const sidebar = await screen.findByTestId('sidebar');
    expect(!!within(sidebar).queryByTestId('nav-featured')).toBe(shown);
  });

  it('features a product, shows the server’s refusal for a taken position, then removes it', async () => {
    const backend = freshBackend();
    await signInAs('moderator');
    const page = await adminApi.listFeatured();
    const used = new Set(page.data.map((s) => s.product.id));
    const product = (await backend.products.listedRecords()).find((p) => !used.has(p.id))!;
    const taken = page.data.find((s) => s.status === 'live')!.position;
    const free = [1, 2, 3, 4, 5, 6].find(
      (n) =>
        !page.data.some((s) => s.position === n && s.status !== 'ended' && s.status !== 'removed'),
    )!;
    const { user } = await renderPanel('/featured', { backend });
    await user.click(await screen.findByTestId('featured-add'));
    await user.selectOptions(await screen.findByTestId('featured-position'), String(taken));
    await user.type(screen.getByTestId('featured-product'), product.id);
    await user.type(screen.getByTestId('featured-start'), lagosLocal(1));
    await user.type(screen.getByTestId('featured-end'), lagosLocal(8));
    await user.type(screen.getByTestId('featured-reason'), REASON);
    await user.click(screen.getByTestId('featured-confirm'));
    expect(await screen.findByTestId('featured-error')).toHaveTextContent(/already taken/);

    await user.selectOptions(screen.getByTestId('featured-position'), String(free));
    await user.click(screen.getByTestId('featured-confirm'));
    const table = await screen.findByTestId('featured-table');
    await waitFor(() => expect(within(table).getByText(product.title)).toBeInTheDocument());
    const slot = (await adminApi.listFeatured()).data.find((s) => s.product.id === product.id)!;
    expect(slot.status).toBe('scheduled');

    await user.click(screen.getByTestId(`featured-remove-${slot.id}`));
    await user.type(await screen.findByTestId('featured-remove-dialog-reason'), REASON);
    await user.click(screen.getByTestId('featured-remove-dialog-confirm'));
    await waitFor(() =>
      expect(screen.getByTestId(`featured-status-${slot.id}`)).toHaveTextContent('Removed'),
    );
  });

  it('support can’t open the page', async () => {
    await renderPanel('/featured', { as: 'support' });
    expect(await screen.findByTestId('not-allowed')).toBeInTheDocument();
  });
});
