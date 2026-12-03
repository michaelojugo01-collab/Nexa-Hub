import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { adminApi } from '@/lib/api';
import { renderPanel } from '@/test/render';

describe('users & sellers table', () => {
  it('lists users with masked contact details and server paging', async () => {
    await renderPanel('/users', { as: 'support' });
    const table = await screen.findByTestId('users-table');
    await waitFor(() => expect(within(table).getAllByRole('row').length).toBeGreaterThan(20));
    expect(screen.getByTestId('users-table-range')).toHaveTextContent(/1–25 of 145/);
    // Masked: never a full number or address.
    expect(table.textContent).not.toMatch(/\+234\d{10}/);
    expect(table.textContent).toContain('•••');
  });

  it('keeps filters, sort and page in the URL', async () => {
    const { user, router } = await renderPanel('/users', { as: 'support' });
    await screen.findByTestId('users-table-range');
    await user.click(screen.getByTestId('users-table-next'));
    await waitFor(() => expect(router.state.location.search).toContain('cursor='));
    await user.selectOptions(screen.getByTestId('users-filter-role'), 'seller');
    await waitFor(() => expect(router.state.location.search).toContain('role=seller'));
    // A filter goes back to page 1.
    expect(router.state.location.search).not.toContain('cursor=');
    await user.click(screen.getByTestId('users-table-sort-name'));
    await waitFor(() => expect(router.state.location.search).toMatch(/sort=-?name/));
  });

  it('opens a user from the table and shows no match with Clear filters', async () => {
    const { user, router } = await renderPanel('/users?q=zzzz-nobody', { as: 'support' });
    expect(await screen.findByTestId('users-table-no-match')).toBeInTheDocument();
    await user.click(within(screen.getByTestId('users-table-no-match')).getByRole('button'));
    await waitFor(() => expect(router.state.location.search).not.toContain('q='));
    await screen.findByTestId('users-table-range');
    const first = screen.getAllByTestId(/^users-table-row-/)[0]!;
    const id = first.getAttribute('data-testid')!.replace('users-table-row-', '');
    await user.click(first);
    expect(await screen.findByTestId('user-detail')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/users/${id}`);
  });

  it('exports the filtered table (audited)', async () => {
    const { user, backend } = await renderPanel('/users?status=active', { as: 'support' });
    await screen.findByTestId('users-table-range');
    await user.click(screen.getByTestId('users-table-export'));
    await waitFor(async () => {
      const log = await adminApi.listAuditLog({ action: 'exports.create' });
      expect(log.data[0]?.after).toMatchObject({ table: 'users' });
    });
    expect(backend).toBeTruthy();
  });
});

describe('user detail', () => {
  it('support sees masked data with no reveal and can only restrict', async () => {
    await renderPanel('/users/usr_adaeze', { as: 'support' });
    expect(await screen.findByTestId('user-phone')).toHaveTextContent('+234 ••• ••• 4567');
    expect(screen.queryByTestId('reveal-phone')).toBeNull();
    expect(screen.queryByTestId('reveal-bank_account')).toBeNull();
    expect(screen.getByTestId('user-restrict')).toBeInTheDocument();
    expect(screen.queryByTestId('user-suspend')).toBeNull();
  });

  it('a reveal needs a reason, shows the value and is audited', async () => {
    const { user } = await renderPanel('/users/usr_adaeze', { as: 'finance' });
    await user.click(await screen.findByTestId('reveal-phone'));
    await user.click(await screen.findByTestId('reveal-phone-dialog-confirm'));
    expect(await screen.findByTestId('reveal-phone-dialog-reason-error')).toBeInTheDocument();
    await user.type(
      screen.getByTestId('reveal-phone-dialog-reason'),
      'Payout call-back, ticket 812.',
    );
    await user.click(screen.getByTestId('reveal-phone-dialog-confirm'));
    await waitFor(() =>
      expect(screen.getByTestId('user-phone')).toHaveTextContent('+2348031234567'),
    );
    const log = await adminApi.listAuditLog({ action: 'users.reveal' });
    expect(log.data[0]).toMatchObject({ reason: 'Payout call-back, ticket 812.' });
    // The value itself is never written to the audit log.
    expect(JSON.stringify(log.data)).not.toContain('8031234567');
  });

  it('suspending needs a reason and the typed username; history and status update', async () => {
    const { user } = await renderPanel('/users/usr_adaeze', { as: 'moderator' });
    await user.click(await screen.findByTestId('user-suspend'));
    const confirm = await screen.findByTestId('user-suspend-dialog-confirm');
    await user.type(
      screen.getByTestId('user-suspend-dialog-reason'),
      'Repeated fake listings reported.',
    );
    expect(confirm).toBeDisabled();
    await user.type(screen.getByTestId('user-suspend-dialog-typed'), 'adaez');
    expect(confirm).toBeDisabled();
    await user.type(screen.getByTestId('user-suspend-dialog-typed'), 'e');
    expect(confirm).toBeEnabled();
    await user.click(confirm);
    await waitFor(() => expect(screen.getByTestId('user-status')).toHaveTextContent('Suspended'));
    expect(screen.getByTestId('user-history')).toHaveTextContent(
      'Repeated fake listings reported.',
    );
    expect(screen.getByTestId('user-reinstate')).toBeInTheDocument();
  });

  it('a stale version is refused and offers Reload', async () => {
    const { user, backend } = await renderPanel('/users/usr_adaeze', { as: 'moderator' });
    await user.click(await screen.findByTestId('user-restrict'));
    // Someone else changes the account meanwhile.
    await adminApi.userAction('usr_adaeze', 'restrict', {
      reason: 'Another admin got there first.',
      expectedVersion: 1,
    });
    await user.type(
      await screen.findByTestId('user-restrict-dialog-reason'),
      'Listing copied from another store.',
    );
    await user.click(screen.getByTestId('user-restrict-dialog-confirm'));
    expect(await screen.findByTestId('user-restrict-dialog-error')).toBeInTheDocument();
    await user.click(screen.getByTestId('user-restrict-dialog-reload'));
    await waitFor(() => expect(screen.getByTestId('user-status')).toHaveTextContent('Restricted'));
    expect(backend).toBeTruthy();
  });

  it('the server refuses what the role can’t do (FORBIDDEN_ROLE), whatever the panel shows', async () => {
    await renderPanel('/users/usr_adaeze', { as: 'support' });
    await screen.findByTestId('user-detail');
    await expect(
      adminApi.userAction('usr_adaeze', 'suspend', {
        reason: 'Trying from the console.',
        expectedVersion: 1,
      }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN_ROLE', status: 403 });
    await expect(
      adminApi.revealUserField('usr_adaeze', { field: 'phone', reason: 'Just curious about it.' }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN_ROLE' });
  });
});
