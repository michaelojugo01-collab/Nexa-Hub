import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { adminApi } from '@/lib/api';
import { renderPanel } from '@/test/render';

const REASON = 'New hire in support, starting Monday.';

afterEach(() => vi.restoreAllMocks());

describe('admin users (Part C)', () => {
  it.each([
    ['super_admin', true],
    ['finance', false],
    ['support', false],
    ['moderator', false],
  ] as const)('%s sees the section: %s', async (as, shown) => {
    await renderPanel('/', { as });
    const sidebar = await screen.findByTestId('sidebar');
    expect(!!within(sidebar).queryByTestId('nav-admin_users')).toBe(shown);
  });

  it('adds an admin, changes a role and disables (typing the name); no buttons on yourself', async () => {
    const { user } = await renderPanel('/admin-users', { as: 'super_admin' });
    const table = await screen.findByTestId('admin-users-table');
    const me = (await adminApi.listAdminAccounts()).data.find((a) => a.isYou)!;
    await within(table).findByText('Kemi Bello');
    expect(screen.queryByTestId(`admin-role-${me.id}`)).toBeNull();
    expect(screen.queryByTestId(`admin-disable-${me.id}`)).toBeNull();

    await user.click(screen.getByTestId('admin-users-add'));
    await user.type(await screen.findByTestId('admin-add-name'), 'Tolu Ade');
    await user.type(screen.getByTestId('admin-add-email'), 'tolu@nexahub.ng');
    await user.type(screen.getByTestId('admin-add-reason'), REASON);
    await user.click(screen.getByTestId('admin-add-confirm'));
    await waitFor(() => expect(within(table).getByText('Tolu Ade')).toBeInTheDocument());
    const tolu = (await adminApi.listAdminAccounts()).data.find((a) => a.name === 'Tolu Ade')!;
    expect(screen.getByTestId(`admin-status-${tolu.id}`)).toHaveTextContent('Two-step to set up');

    await user.click(screen.getByTestId(`admin-role-${tolu.id}`));
    await user.selectOptions(await screen.findByTestId('admin-role-select'), 'finance');
    await user.type(screen.getByTestId('admin-role-dialog-reason'), REASON);
    await user.click(screen.getByTestId('admin-role-dialog-confirm'));
    await waitFor(async () =>
      expect((await adminApi.listAdminAccounts()).data.find((a) => a.id === tolu.id)!.role).toBe(
        'finance',
      ),
    );

    await user.click(await screen.findByTestId(`admin-disable-${tolu.id}`));
    await user.type(await screen.findByTestId('admin-disable-dialog-reason'), REASON);
    expect(screen.getByTestId('admin-disable-dialog-confirm')).toBeDisabled();
    await user.type(screen.getByTestId('admin-disable-dialog-typed'), 'Tolu Ade');
    await user.click(screen.getByTestId('admin-disable-dialog-confirm'));
    await waitFor(() =>
      expect(screen.getByTestId(`admin-status-${tolu.id}`)).toHaveTextContent('Disabled'),
    );
    expect(screen.getByTestId(`admin-enable-${tolu.id}`)).toBeInTheDocument();
    const log = await adminApi.listAuditLog({ targetType: 'admin_user' } as never);
    expect(log.data.map((e) => e.action)).toEqual(
      expect.arrayContaining(['admin_users.create', 'admin_users.role', 'admin_users.disable']),
    );
  });
});
