import { createApiClient } from '@nexa/api-contract';
import { MOCK_OTP_CODE, type MockBackend } from '@nexa/mocks';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { adminApi } from '@/lib/api';
import { freshBackend, renderPanel, signInAs } from '@/test/render';

const REASON = 'Checked the ID photo against the profile.';
type Panel = Awaited<ReturnType<typeof renderPanel>>;

/** Turned on the way the owner will: through Feature flags. */
async function r7Backend() {
  const backend = freshBackend();
  await signInAs('super_admin');
  const flag = (await adminApi.listFlags()).data.find((f) => f.key === 'studentMarketplace')!;
  await adminApi.updateFlag(flag.key, {
    enabled: true,
    reason: 'Turning it on for the test.',
    expectedVersion: flag.version,
  });
  return backend;
}

async function confirm(user: Panel['user'], dialog: string) {
  await user.type(await screen.findByTestId(`${dialog}-reason`), REASON);
  await user.click(screen.getByTestId(`${dialog}-confirm`));
}

async function sellerApi(backend: MockBackend, phone: string) {
  const fetch = backend.fetch({ delayMs: 0 });
  const anon = createApiClient({ baseUrl: 'http://mock', fetch });
  const { challengeId } = await anon.requestOtp({ phone, channel: 'sms' });
  const s = await anon.verifyOtp({ challengeId, code: MOCK_OTP_CODE, deviceId: 'd' });
  return createApiClient({
    baseUrl: 'http://mock',
    fetch,
    auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
  });
}

describe('student marketplace off', () => {
  it('leaves no trace in the panel except the flag itself', async () => {
    const { user } = await renderPanel('/lists', { as: 'super_admin', backend: freshBackend() });
    const sidebar = await screen.findByTestId('sidebar');
    await screen.findByTestId('categories-list');
    expect(within(sidebar).queryByTestId('nav-students')).toBeNull();
    expect(within(sidebar).queryByTestId('nav-campuses')).toBeNull();
    expect(screen.queryByTestId('lists-tab-campus')).toBeNull();
    // Campus words never leak into the general answer either.
    const all = await adminApi.listKeywords();
    expect(all.data.some((k) => k.list === 'campus')).toBe(false);
    await user.click(within(sidebar).getByTestId('nav-flags'));
    expect(await screen.findByText('studentMarketplace')).toBeInTheDocument();
  });

  it.each(['/students', '/campuses'])('%s is not reachable', async (path) => {
    await renderPanel(path, { as: 'super_admin', backend: freshBackend() });
    expect(await screen.findByTestId('not-allowed')).toBeInTheDocument();
  });
});

describe('who sees what', () => {
  it.each([
    ['support', ['students'], ['campuses']],
    ['moderator', [], ['students', 'campuses']],
    ['finance', [], ['students', 'campuses']],
    ['super_admin', ['students', 'campuses'], []],
  ] as const)('%s', async (as, shown, hidden) => {
    await renderPanel('/', { as, backend: await r7Backend() });
    const sidebar = await screen.findByTestId('sidebar');
    for (const key of shown) expect(within(sidebar).getByTestId(`nav-${key}`)).toBeInTheDocument();
    for (const key of hidden) expect(within(sidebar).queryByTestId(`nav-${key}`)).toBeNull();
  });
});

describe('student checks', () => {
  it('support opens the ID (audited) and approves', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const { user } = await renderPanel('/students', { as: 'support', backend: await r7Backend() });
    await user.click(
      await within(await screen.findByTestId('students-table')).findByText('Seun Ajayi'),
    );
    expect(await screen.findByTestId('student-facts')).toHaveTextContent('Seun Ajayi');

    await user.click(screen.getByTestId('student-doc-student_id_front'));
    await confirm(user, 'student-doc-student_id_front-dialog');
    await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
    expect(open.mock.calls[0]![2]).toContain('noopener');
    open.mockRestore();

    await user.click(screen.getByTestId('student-approve'));
    await confirm(user, 'student-approve-dialog');
    await waitFor(() => expect(screen.getByTestId('student-status')).toHaveTextContent('Verified'));
    expect(screen.queryByTestId('student-approve')).toBeNull();
    for (const action of ['students.document_open', 'students.approve']) {
      expect((await adminApi.listAuditLog({ action })).data[0]).toMatchObject({ reason: REASON });
    }
  });

  it('rejecting needs a note the student reads', async () => {
    const { user } = await renderPanel('/students', { as: 'support', backend: await r7Backend() });
    await user.click(
      await within(await screen.findByTestId('students-table')).findByText('Seun Ajayi'),
    );
    await user.click(await screen.findByTestId('student-reject'));
    await confirm(user, 'student-reject-dialog');
    expect(await screen.findByTestId('student-reject-dialog-note-error')).toBeInTheDocument();
    await user.type(
      screen.getByTestId('student-reject-dialog-note'),
      'The name is cut off. Send the whole card.',
    );
    await user.click(screen.getByTestId('student-reject-dialog-confirm'));
    expect(await screen.findByTestId('student-decision')).toHaveTextContent('The name is cut off');
  });
});

describe('campuses', () => {
  it('confirms a domain and saves the list as a whole', async () => {
    const backend = await r7Backend();
    const { user } = await renderPanel('/campuses/cmp_unilag', { as: 'super_admin', backend });
    const before = (await adminApi.getCampus('cmp_unilag')).emailDomains!;
    const first = before[0]!;
    await user.click(await screen.findByTestId(`domain-${first.domain}-toggle`));
    await confirm(user, 'campus-change-dialog');
    await waitFor(() => expect(screen.queryByTestId('campus-change-dialog')).toBeNull());
    const after = (await adminApi.getCampus('cmp_unilag')).emailDomains!;
    expect(after).toHaveLength(before.length);
    expect(after[0]!.confirmed).toBe(!first.confirmed);
  });

  it('a seller’s suggested pickup point reaches buyers only once approved', async () => {
    const backend = await r7Backend();
    const temi = await sellerApi(backend, '+2348081110000');
    await temi.suggestPickupPoint('cmp_unilag', {
      name: 'Senate House steps',
      kind: 'other_public',
    });
    const { user } = await renderPanel('/campuses/cmp_unilag', { as: 'super_admin', backend });
    const chidi = await sellerApi(backend, '+2348055550000');
    const names = async () => (await chidi.listPickupPoints('cmp_unilag')).data.map((p) => p.name);
    expect(await names()).not.toContain('Senate House steps');

    const row = (await screen.findByText('Senate House steps')).closest('li')!;
    expect(row).toHaveTextContent('Suggested');
    await user.click(within(row).getByText('Offer to buyers'));
    await confirm(user, 'campus-change-dialog');
    await waitFor(async () => expect(await names()).toContain('Senate House steps'));
  });

  it('adds a campus with an unconfirmed domain', async () => {
    const { user, router } = await renderPanel('/campuses', {
      as: 'super_admin',
      backend: await r7Backend(),
    });
    await user.click(await screen.findByTestId('campus-add-open'));
    await user.type(screen.getByTestId('campus-add-name'), 'Test University of Lagos');
    await user.type(screen.getByTestId('campus-add-short'), 'TUL');
    await user.type(screen.getByTestId('campus-add-city'), 'Epe');
    await screen.findByRole('option', { name: 'Lagos' });
    await user.selectOptions(screen.getByTestId('campus-add-state'), 'lagos');
    await user.type(screen.getByTestId('campus-add-domain'), 'student.tul.edu.ng');
    await user.click(screen.getByTestId('campus-add-submit'));
    await confirm(user, 'campus-add-dialog');
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/campuses\/cmp_/));
    expect(await screen.findByTestId('campus-domains')).toHaveTextContent('Not confirmed');
  });
});

describe('campus words', () => {
  it('a moderator adds a blocking word, kept apart from the general list', async () => {
    const { user } = await renderPanel('/lists?tab=campus', {
      as: 'moderator',
      backend: await r7Backend(),
    });
    await user.type(await screen.findByTestId('keyword-add-term'), 'sit your exam');
    await user.selectOptions(screen.getByTestId('keyword-add-action'), 'block');
    await user.click(screen.getByTestId('keyword-add-submit'));
    await confirm(user, 'keyword-add-dialog');
    const row = (
      await within(await screen.findByTestId('keywords-list')).findByText('sit your exam')
    ).closest('div')!;
    expect(row).toHaveTextContent('Block');
    const general = await adminApi.listKeywords({ list: 'general' });
    expect(general.data.some((k) => k.term === 'sit your exam')).toBe(false);
  });

  it('a blocked academic listing says what approving does', async () => {
    const { user } = await renderPanel('/moderation?source=academic_block', {
      as: 'moderator',
      backend: await r7Backend(),
    });
    const table = await screen.findByTestId('moderation-table');
    await waitFor(() => expect(within(table).getAllByRole('row').length).toBeGreaterThan(1));
    await user.click(within(table).getAllByRole('row')[1]!);
    expect(await screen.findByTestId('moderation-academic')).toHaveTextContent('publishes');
  });
});
