import { createMockBackend } from '@nexa/mocks';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { setAdminFetch } from '@/lib/api';
import { renderPanel } from '@/test/render';

const REASON = 'These orders came from accounts the seller opened.';

function r12Backend() {
  const backend = createMockBackend({ flagOn: () => true });
  setAdminFetch(backend.fetch({ delayMs: 0 }));
  return backend;
}

describe('Earner levels (R12 Part A)', () => {
  it('finance leaves faked orders out with a reason; the level is worked out again', async () => {
    const backend = r12Backend();
    await backend.earner.devAddSale('usr_amaka', 1_000_000);
    const fake = await backend.earner.devAddSale('usr_amaka', 60_000_000);
    const { user } = await renderPanel('/earners?q=amaka', { as: 'finance', backend });
    const table = await screen.findByTestId('earners-table');
    await user.click(await within(table).findByText('₦610,000'));

    expect(await screen.findByTestId('earner-level')).toHaveTextContent('Gold');
    expect(screen.getByTestId('earner-volume')).toHaveTextContent('₦610,000');
    expect(screen.getByTestId('earner-reset')).toBeDisabled();
    await user.click(screen.getByTestId(`earner-pick-${fake}`));
    await user.click(screen.getByTestId('earner-reset'));
    await user.type(await screen.findByTestId('earner-reset-dialog-reason'), REASON);
    const store = (await backend.stores.findStoreRecordByOwner('usr_amaka'))!.name;
    await user.type(screen.getByTestId('earner-reset-dialog-typed'), store);
    await user.click(screen.getByTestId('earner-reset-dialog-confirm'));
    await waitFor(() => expect(screen.getByTestId('earner-level')).toHaveTextContent('Bronze'));
    expect(screen.getByTestId('earner-volume')).toHaveTextContent('₦10,000');
    expect(backend.admin.auditEntries()[0]).toMatchObject({
      action: 'earner.level_lowered',
      reason: REASON,
    });
  });

  it('support sees linked orders and why, with nothing to change', async () => {
    const backend = r12Backend();
    const { user } = await renderPanel('/earners?linked=true', { as: 'support', backend });
    const table = await screen.findByTestId('earners-table');
    await user.click(await within(table).findByText('3 left out'));
    const orders = await screen.findByTestId('earner-orders');
    expect(within(orders).getAllByText('Linked accounts')).toHaveLength(3);
    expect(within(orders).queryAllByRole('checkbox')).toHaveLength(0);
    expect(screen.queryByTestId('earner-reset')).toBeNull();
  });
});
