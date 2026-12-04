import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { adminApi } from '@/lib/api';
import { freshBackend, renderPanel, signInAs } from '@/test/render';

afterEach(() => vi.restoreAllMocks());

describe('metrics on Home (Part C)', () => {
  it('shows the server’s figures as sent, with the launch target', async () => {
    const backend = freshBackend();
    await signInAs('finance');
    const m = await adminApi.metrics({ range: '7d' });
    await renderPanel('/', { backend });
    const gmv = m.groups[0]!.metrics.find((x) => x.key === 'gmv')!;
    expect(await screen.findByTestId('metric-gmv-value')).toHaveTextContent(gmv.display);
    expect(screen.getByTestId('metric-sellers_with_live_product-target')).toHaveTextContent(
      'Launch target: 1,000',
    );
    for (const g of ['money', 'orders', 'payouts', 'people']) {
      expect(screen.getByTestId(`metrics-group-${g}`)).toBeInTheDocument();
    }
  });

  it('switches the period through the URL; custom dates go to the server', async () => {
    const { user, router } = await renderPanel('/', { as: 'moderator' });
    await screen.findByTestId('metric-gmv');
    await user.click(screen.getByTestId('metrics-range-30d'));
    await waitFor(() =>
      expect(screen.getByTestId('metrics-range')).toHaveTextContent('Last 30 days'),
    );
    expect(router.state.location.search).toContain('range=30d');
    await user.click(screen.getByTestId('metrics-range-custom'));
    await user.type(screen.getByTestId('metrics-from'), '2026-11-01');
    await user.type(screen.getByTestId('metrics-to'), '2026-11-30');
    await user.click(screen.getByTestId('metrics-apply'));
    await waitFor(() =>
      expect(screen.getByTestId('metrics-range')).toHaveTextContent('2026-11-01 to 2026-11-30'),
    );
  });

  it('every role sees metrics', async () => {
    for (const as of ['support', 'super_admin'] as const) {
      const { unmount } = await renderPanel('/', { as });
      expect(await screen.findByTestId('home-metrics')).toBeInTheDocument();
      unmount();
    }
  });
});
