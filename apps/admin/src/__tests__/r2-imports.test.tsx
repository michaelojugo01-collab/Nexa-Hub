import { createMockBackend } from '@nexa/mocks';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { adminApi, setAdminFetch } from '@/lib/api';
import { renderPanel } from '@/test/render';

const REASON = 'Stuck for six hours; the seller asked us to stop it.';

/** Pretend servers with the R2 flags on (the seeded imports exist either way). */
function r2Backend() {
  const backend = createMockBackend({ flagOn: () => true });
  setAdminFetch(backend.fetch({ delayMs: 0 }));
  return backend;
}

describe('imports (R2)', () => {
  it('support lists imports, opens a stuck one and cancels it with a reason (audited)', async () => {
    r2Backend();
    const { user } = await renderPanel('/imports', { as: 'support' });
    const table = await screen.findByTestId('imports-table');
    expect(await within(table).findByText('imp_fx_stuck')).toBeInTheDocument();
    expect(within(table).getByText('imp_fx_done')).toBeInTheDocument();

    await user.click(within(table).getByText('imp_fx_stuck'));
    expect(await screen.findByTestId('import-detail')).toBeInTheDocument();
    expect(screen.getByTestId('import-progress')).toHaveTextContent(/of \d+ rows/);
    await user.click(screen.getByTestId('import-cancel'));
    await user.type(await screen.findByTestId('import-cancel-dialog-reason'), REASON);
    await user.click(screen.getByTestId('import-cancel-dialog-confirm'));

    await waitFor(() => expect(screen.getByTestId('import-status')).toHaveTextContent('Cancelled'));
    expect(screen.queryByTestId('import-cancel')).toBeNull();
    const log = await adminApi.listAuditLog({ action: 'import.cancel' });
    expect(log.data[0]).toMatchObject({ reason: REASON });
  });

  it('the detail shows counts and reasons only, never row contents', async () => {
    const backend = r2Backend();
    await renderPanel('/imports/imp_fx_done', { as: 'super_admin' });
    const reasons = await screen.findByTestId('import-reasons');
    expect(reasons).toHaveTextContent(/[A-Z_]+/);
    const detail = await backend.imports.adminGet('imp_fx_done');
    expect(JSON.stringify(detail)).not.toMatch(/@/);
    expect(screen.queryByText(/@example\.com/)).toBeNull();
  });

  it('a finished import cannot be cancelled; moderators cannot open imports', async () => {
    r2Backend();
    await renderPanel('/imports/imp_fx_done', { as: 'support' });
    expect(await screen.findByTestId('import-detail')).toBeInTheDocument();
    expect(screen.queryByTestId('import-cancel')).toBeNull();
  });

  it('moderators are refused', async () => {
    r2Backend();
    await renderPanel('/imports', { as: 'moderator' });
    expect(await screen.findByTestId('not-allowed')).toBeInTheDocument();
  });

  it('the three R2 flags are in the flags screen', async () => {
    r2Backend();
    await renderPanel('/flags', { as: 'super_admin' });
    expect(await screen.findByTestId('flag-imports')).toBeInTheDocument();
    expect(screen.getByTestId('flag-importCustomers')).toBeInTheDocument();
    expect(screen.getByTestId('flag-importInvites')).toBeInTheDocument();
  });
});
