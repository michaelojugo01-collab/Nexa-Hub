import { describe, expect, it } from 'vitest';

import {
  ApiError,
  createAdminClient,
  createApiClient,
  type AdminClient,
  type AdminRole,
} from '@nexa/api-contract';

import { MockAdminServer } from '../admin/server';
import { MockAuthServer } from '../auth/server';
import { MockEarningsServer } from '../earnings/server';
import { MOCK_OTP_CODE } from '../fixtures';
import { MockLibraryServer } from '../library/server';
import { createMockFetch } from '../mock-fetch';
import { MockOrderServer } from '../orders/server';
import { memoryPersistence } from '../persistence';
import { MockProductServer } from '../products/server';
import { MockStoreServer } from '../stores/server';

const EMAIL: Record<AdminRole, string> = {
  support: 'bisi@nexahub.ng',
  moderator: 'kemi@nexahub.ng',
  finance: 'femi@nexahub.ng',
  super_admin: 'ola@nexahub.ng',
};
const ROLES = Object.keys(EMAIL) as AdminRole[];
const REASON = 'Checked the reports and the store history.';

function setup() {
  let now = Date.parse('2026-12-03T09:00:00Z');
  const clock = () => now;
  const p = () => memoryPersistence();
  const auth = new MockAuthServer({ persistence: p(), accessTokenTtlSec: 1e9, now: clock });
  const stores = new MockStoreServer({ auth, persistence: p() });
  const products = new MockProductServer({ auth, stores, persistence: p() });
  const library = new MockLibraryServer({ auth, stores, products, persistence: p(), now: clock });
  const orders = new MockOrderServer({
    auth,
    stores,
    products,
    library,
    persistence: p(),
    now: clock,
  });
  const earnings = new MockEarningsServer({ auth, stores, orders, persistence: p(), now: clock });
  const admin = new MockAdminServer({ auth, products, orders, earnings, now: clock });
  const fetch = createMockFetch({
    server: auth,
    stores,
    products,
    library,
    orders,
    earnings,
    admin,
  });

  async function as(role: AdminRole): Promise<AdminClient> {
    let token: string | null = null;
    const client = createAdminClient({
      baseUrl: 'https://t',
      fetch,
      getToken: () => token,
      onSessionEnded: () => {},
    });
    const { twoStepToken } = await client.signIn({ email: EMAIL[role], password: 'nexa-admin' });
    token = (await client.twoStep({ twoStepToken, code: '123456' })).accessToken;
    return client;
  }
  const app = createApiClient({ baseUrl: 'https://t', fetch });
  return { admin, earnings, fetch, as, app, advance: (ms: number) => (now += ms) };
}

async function code(p: Promise<unknown>) {
  try {
    await p;
    return 'OK';
  } catch (e) {
    return e instanceof ApiError ? e.code : String(e);
  }
}

/** The approved matrix, written out independently of the server's table. */
const CASES: {
  name: string;
  allowed: AdminRole[];
  run: (c: AdminClient) => Promise<unknown>;
  audited: string | null;
}[] = [
  { name: 'list users', allowed: ROLES, run: (c) => c.listUsers(), audited: null },
  {
    name: 'restrict a user',
    allowed: ['support', 'moderator', 'super_admin'],
    run: (c) => c.userAction('usr_dir_001', 'restrict', { reason: REASON, expectedVersion: 1 }),
    audited: 'users.restrict',
  },
  {
    name: 'suspend a user',
    allowed: ['moderator', 'super_admin'],
    run: (c) => c.userAction('usr_dir_001', 'suspend', { reason: REASON, expectedVersion: 1 }),
    audited: 'users.suspend',
  },
  {
    name: 'reveal a phone',
    allowed: ['finance', 'super_admin'],
    run: (c) => c.revealUserField('usr_adaeze', { field: 'phone', reason: REASON }),
    audited: 'users.reveal',
  },
  {
    name: 'reveal a bank account',
    allowed: ['finance', 'super_admin'],
    run: (c) => c.revealUserField('usr_adaeze', { field: 'bank_account', reason: REASON }),
    audited: 'users.reveal',
  },
  {
    name: 'change a flag',
    allowed: ['super_admin'],
    run: (c) => c.updateFlag('servicesTab', { enabled: true, reason: REASON, expectedVersion: 1 }),
    audited: 'flags.update',
  },
  ...(
    [
      ['checkout', ['finance', 'super_admin']],
      ['payouts', ['finance', 'super_admin']],
      ['signups', ['super_admin']],
      ['publishing', ['moderator', 'super_admin']],
      ['uploads', ['moderator', 'super_admin']],
    ] as const
  ).map(([key, allowed]) => ({
    name: `switch off ${key}`,
    allowed: [...allowed],
    run: (c: AdminClient) =>
      c.setKillSwitch(key, { switchedOff: true, reason: REASON, expectedVersion: 1 }),
    audited: 'kill_switches.set',
  })),
  { name: 'read the audit log', allowed: ROLES, run: (c) => c.listAuditLog(), audited: null },
  {
    name: 'export users',
    allowed: ROLES,
    run: (c) => c.createExport({ table: 'users', filters: {}, columns: ['name', 'phone'] }),
    audited: 'exports.create',
  },
];

describe('admin permission matrix (server enforced)', () => {
  for (const c of CASES) {
    for (const role of ROLES) {
      const allowed = c.allowed.includes(role);
      it(`${role} ${allowed ? 'can' : 'cannot'} ${c.name}`, async () => {
        const { as, admin } = setup();
        const client = await as(role);
        const before = admin.auditEntries().length;
        expect(await code(c.run(client))).toBe(allowed ? 'OK' : 'FORBIDDEN_ROLE');
        const added = admin.auditEntries().slice(0, admin.auditEntries().length - before);
        if (allowed && c.audited) {
          expect(added).toHaveLength(1);
          const entry = added[0]!;
          expect(entry.action).toBe(c.audited);
          expect(entry.actor.role).toBe(role);
          expect(entry.at).toBe('2026-12-03T09:00:00.000Z');
          if (c.audited !== 'exports.create') expect(entry.reason).toBe(REASON);
        } else {
          expect(added).toHaveLength(0);
        }
      });
    }
  }

  it('me lists the sections and permissions the panel may show', async () => {
    const { as } = setup();
    const me = await (await as('support')).getMe();
    expect(me.sections).toEqual([
      'home',
      'users',
      'reports',
      'lists',
      'disputes',
      'physical_orders',
      'reviews',
      'badges',
      'payouts',
      'earners',
      'leaderboards',
      'challenges',
      'reward_claims',
      'airdrops',
      'imports',
      'campaigns',
      'referrals',
      'flags',
      'kill_switches',
      'audit_log',
    ]);
    expect(me.permissions).toContain('imports.cancel');
    expect(me.permissions).not.toContain('users.reveal_contact');
    expect(me.permissions).toContain('payouts.view');
    expect(me.permissions).not.toContain('payouts.act');
    expect(me.idleTimeoutSec).toBe(900);
  });
});

describe('admin rules', () => {
  it('every change needs a reason and the current version', async () => {
    const { as } = setup();
    const ola = await as('super_admin');
    expect(
      await code(
        ola.userAction('usr_dir_002', 'restrict', { reason: '  short ', expectedVersion: 1 }),
      ),
    ).toBe('REASON_REQUIRED');
    expect(await code(ola.revealUserField('usr_adaeze', { field: 'email', reason: '' }))).toBe(
      'REASON_REQUIRED',
    );
    const user = await ola.userAction('usr_dir_002', 'restrict', {
      reason: REASON,
      expectedVersion: 1,
    });
    expect(user.status).toBe('restricted');
    expect(user.version).toBe(2);
    expect(
      await code(ola.userAction('usr_dir_002', 'suspend', { reason: REASON, expectedVersion: 1 })),
    ).toBe('STALE_VERSION');
    expect(
      await code(ola.updateFlag('tips', { enabled: true, reason: REASON, expectedVersion: 9 })),
    ).toBe('STALE_VERSION');
  });

  it('audits before → after and never the revealed value', async () => {
    const { as, admin } = setup();
    const kemi = await as('moderator');
    await kemi.userAction('usr_dir_003', 'suspend', { reason: REASON, expectedVersion: 1 });
    const [entry] = admin.auditEntries();
    expect(entry).toMatchObject({
      action: 'users.suspend',
      actor: { id: 'adm_kemi', name: 'Kemi Bello', role: 'moderator' },
      target: { type: 'user', id: 'usr_dir_003' },
      before: { status: 'active' },
      after: { status: 'suspended' },
      reason: REASON,
    });
    const femi = await as('finance');
    const revealed = await femi.revealUserField('usr_adaeze', {
      field: 'bank_account',
      reason: REASON,
    });
    expect(revealed.value).toBe('0123456789');
    expect(JSON.stringify(admin.auditEntries())).not.toContain('0123456789');
    expect(admin.auditEntries()[0]).toMatchObject({
      action: 'users.reveal',
      after: { field: 'bank_account' },
    });
  });

  it('masks personal data in lists, details and exports', async () => {
    const { as } = setup();
    const bisi = await as('support');
    const adaeze = await bisi.getUser('usr_adaeze');
    expect(adaeze.phone?.masked).toBe('+234 ••• ••• 4567');
    expect(adaeze.email?.masked).toBe('a•••@example.com');
    expect(adaeze.bankAccount?.accountNumber.masked).toBe('•••• 6789');
    expect(adaeze.can).toMatchObject({
      revealContact: false,
      revealBank: false,
      restrict: true,
      suspend: false,
    });
    const page = await bisi.listUsers({ q: 'adaeze' });
    expect(JSON.stringify(page)).not.toContain('2348031234567');
    const file = await bisi.createExport({
      table: 'users',
      filters: { q: 'adaeze' },
      columns: ['name', 'phone', 'email'],
    });
    const csv = decodeURIComponent(file.url.split(',')[1]!);
    expect(csv).toContain('Adaeze Okafor');
    expect(csv).not.toContain('8031234567');
  });

  it('lists users with server paging, filters and sorting', async () => {
    const { as } = setup();
    const c = await as('support');
    const first = await c.listUsers({ limit: 10, sort: 'name' });
    expect(first.data).toHaveLength(10);
    expect(first.total).toBe(146); // R6 added Kemi (usr_kemi);
    const names = first.data.map((u) => u.displayName ?? '');
    expect([...names].sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))).toEqual(
      names,
    );
    const second = await c.listUsers({ limit: 10, sort: 'name', cursor: first.nextCursor! });
    expect(second.data[0]!.id).not.toBe(first.data[0]!.id);
    const sellers = await c.listUsers({ role: 'seller', limit: 100 });
    expect(sellers.data.every((u) => u.roles.includes('seller'))).toBe(true);
    expect(await code(c.listUsers({ limit: 500 }))).toBe('VALIDATION_ERROR');
    const found = await c.search('4567');
    expect(found.data[0]).toMatchObject({ kind: 'user', id: 'usr_adaeze' });
  });

  it('non-super-admins only see their own audit entries', async () => {
    const { as } = setup();
    const kemi = await as('moderator');
    const bisi = await as('support');
    await kemi.userAction('usr_dir_004', 'restrict', { reason: REASON, expectedVersion: 1 });
    const own = await bisi.listAuditLog();
    expect(own.data.every((e) => e.actor.id === 'adm_bisi')).toBe(true);
    const all = await (await as('super_admin')).listAuditLog({ action: 'users.restrict' });
    expect(all.data.map((e) => e.actor.id)).toContain('adm_kemi');
  });
});

describe('admin sessions', () => {
  it('needs the 2-step code before anything else', async () => {
    const { fetch } = setup();
    let token: string | null = null;
    const c = createAdminClient({
      baseUrl: 'https://t',
      fetch,
      getToken: () => token,
      onSessionEnded: () => {},
    });
    expect(await code(c.signIn({ email: 'ola@nexahub.ng', password: 'wrong' }))).toBe(
      'INVALID_CREDENTIALS',
    );
    const { twoStepToken } = await c.signIn({ email: 'ola@nexahub.ng', password: 'nexa-admin' });
    token = twoStepToken;
    expect(await code(c.getMe())).toBe('TWO_STEP_REQUIRED');
    expect(await code(c.twoStep({ twoStepToken, code: '000000' }))).toBe('TWO_STEP_INVALID');
    token = (await c.twoStep({ twoStepToken, code: '123456' })).accessToken;
    expect((await c.getMe()).role).toBe('super_admin');
  });

  it('locks sign-in after 5 wrong passwords', async () => {
    const { fetch } = setup();
    const c = createAdminClient({
      baseUrl: 'https://t',
      fetch,
      getToken: () => null,
      onSessionEnded: () => {},
    });
    for (let i = 0; i < 5; i++) await code(c.signIn({ email: 'femi@nexahub.ng', password: 'x' }));
    expect(await code(c.signIn({ email: 'femi@nexahub.ng', password: 'nexa-admin' }))).toBe(
      'RATE_LIMITED',
    );
  });

  it('ends after 15 minutes without a request (and slides while active)', async () => {
    const { as, advance } = setup();
    const c = await as('finance');
    advance(14 * 60_000);
    await c.getMe();
    advance(14 * 60_000);
    await c.getMe();
    advance(15 * 60_000 + 1);
    expect(await code(c.getMe())).toBe('SESSION_EXPIRED');
  });
});

describe('kill switches reach the app', () => {
  it('checkout, sign-ups and payouts', async () => {
    const { as, app, earnings } = setup();
    const ola = await as('super_admin');
    await ola.setKillSwitch('signups', { switchedOff: true, reason: REASON, expectedVersion: 1 });
    const fresh = await app.requestOtp({ phone: '+2348091112222', channel: 'sms' });
    expect(
      await code(
        app.verifyOtp({ challengeId: fresh.challengeId, code: MOCK_OTP_CODE, deviceId: 'd' }),
      ),
    ).toBe('SIGNUPS_DISABLED');
    // Existing users still sign in.
    const chidi = await app.requestOtp({ phone: '+2348055550000', channel: 'sms' });
    await app.verifyOtp({ challengeId: chidi.challengeId, code: MOCK_OTP_CODE, deviceId: 'd' });

    await ola.setKillSwitch('payouts', { switchedOff: true, reason: REASON, expectedVersion: 1 });
    expect(await earnings.payoutsDisabled()).toBe(true);
    const switches = await ola.listKillSwitches();
    expect(switches.data.find((s) => s.key === 'payouts')).toMatchObject({
      switchedOff: true,
      changedBy: { name: 'Ola Danjuma' },
      reason: REASON,
      version: 2,
    });
  });

  it('suspended users are signed out and cannot sign in', async () => {
    const { as, app, fetch } = setup();
    const c = await app.requestOtp({ phone: '+2348055550000', channel: 'sms' });
    const s = await app.verifyOtp({
      challengeId: c.challengeId,
      code: MOCK_OTP_CODE,
      deviceId: 'd',
    });
    const chidi = createApiClient({
      baseUrl: 'https://t',
      fetch,
      auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
    });
    await chidi.getMe();
    await (
      await as('moderator')
    ).userAction('usr_chidi', 'suspend', { reason: REASON, expectedVersion: 1 });
    expect(await code(chidi.getMe())).toBe('UNAUTHENTICATED');
    const again = await app.requestOtp({ phone: '+2348055550000', channel: 'sms' });
    expect(
      await code(
        app.verifyOtp({ challengeId: again.challengeId, code: MOCK_OTP_CODE, deviceId: 'd' }),
      ),
    ).toBe('ACCOUNT_SUSPENDED');
  });

  it('publishing and uploads switches, and restricted sellers', async () => {
    const { as, app, fetch } = setup();
    const c = await app.requestOtp({ phone: '+2348031234567', channel: 'sms' });
    const s = await app.verifyOtp({
      challengeId: c.challengeId,
      code: MOCK_OTP_CODE,
      deviceId: 'd',
    });
    const adaeze = createApiClient({
      baseUrl: 'https://t',
      fetch,
      auth: { getAccessToken: () => s.accessToken, refresh: async () => null, onSessionEnded() {} },
    });
    const kemi = await as('moderator');
    await kemi.setKillSwitch('publishing', {
      switchedOff: true,
      reason: REASON,
      expectedVersion: 1,
    });
    await kemi.setKillSwitch('uploads', { switchedOff: true, reason: REASON, expectedVersion: 1 });
    expect(await code(adaeze.publishProduct('prd_001', 'public'))).toBe('PUBLISHING_DISABLED');
    expect(
      await code(
        adaeze.startProductUpload('prd_001', {
          kind: 'main',
          fileName: 'a.pdf',
          contentType: 'application/pdf',
          sizeBytes: 10,
        } as never),
      ),
    ).toBe('UPLOADS_DISABLED');
    await kemi.setKillSwitch('publishing', {
      switchedOff: false,
      reason: REASON,
      expectedVersion: 2,
    });
    await kemi.userAction('usr_adaeze', 'restrict', { reason: REASON, expectedVersion: 1 });
    expect(await code(adaeze.publishProduct('prd_001', 'public'))).toBe('ACCOUNT_RESTRICTED');
    // Restricted, not suspended: she can still use the app.
    expect((await adaeze.getMe()).id).toBe('usr_adaeze');
  });

  it('GET /v1/flags follows the panel', async () => {
    const { as, app } = setup();
    expect((await app.getAppFlags()).flags.servicesTab).toBe(false);
    await (
      await as('super_admin')
    ).updateFlag('servicesTab', { enabled: true, reason: REASON, expectedVersion: 1 });
    expect((await app.getAppFlags()).flags.servicesTab).toBe(true);
  });
});
