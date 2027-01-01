import { onlineManager } from '@tanstack/react-query';

import { api, mockEvents } from '@/lib/api/client';
import { secureStorage } from '@/lib/auth/secure-storage';
import { signOutLocally } from '@/lib/auth/sign-out';
import {
  checkTicket,
  downloadPack,
  isStale,
  loadDoor,
  sendWaiting,
  tidyDoors,
  useDoorStore,
} from '@/features/events/door/door-store';
import { doorFiles } from '@/features/events/door/door-files';
import { useFlagOverrides } from '@/lib/flags';
import { resetEarnerTest } from '@/test/earner-helpers';
import { signInAs } from '@/test/session-helpers';

jest.mock('@/lib/config', () => require('@/test/mock-config'));

const EVENT = 'evt_fx_live';
const files = (jest.requireMock('expo-file-system') as { __fs: Map<string, Uint8Array> }).__fs;
const door = () => useDoorStore.getState().doors[EVENT]!;
const doorFileNames = () => [...files.keys()].filter((f) => f.includes('nexa-door-'));
const code = async (key: string) => {
  const all = await mockEvents!.dev.codes(EVENT);
  return all.find((c) => c.key === key || c.key.startsWith(key))!.token;
};
const offline = () => onlineManager.setOnline(false);

beforeEach(async () => {
  await resetEarnerTest();
  files.clear();
  useDoorStore.setState({ doors: {} });
  useFlagOverrides.getState().setOverride('events', true);
  await signInAs('+2348031234567');
  await loadDoor(EVENT);
});
afterEach(() => {
  onlineManager.setOnline(true);
  doorFiles.remove(EVENT);
  jest.restoreAllMocks();
  resetEarnerTest.flags();
});

describe('the guest list on the phone', () => {
  it('is encrypted: no name, code or key can be read from the file', async () => {
    expect(await downloadPack(EVENT)).toBe(true);
    const names = doorFileNames();
    expect(names).toHaveLength(2);
    const text = names.map((f) => new TextDecoder().decode(files.get(f))).join('\n');
    const pack = door().pack!;
    for (const secret of [pack.tickets[0]!.name, pack.tickets[0]!.code, pack.publicKey, 'tickets'])
      expect(text).not.toContain(secret);
    const back = await doorFiles.read<{ pack: unknown }>(EVENT, 'pack');
    expect(back?.value.pack).toEqual(pack);
    expect(JSON.stringify(pack)).not.toMatch(/\+234|@/);
  });

  it('is deleted when its time is up, even with the wrong clock, and on sign-out', async () => {
    const real = Date.now();
    const pack = await api.getDoorPack(EVENT);
    jest.spyOn(api, 'getDoorPack').mockResolvedValue(pack);
    jest.spyOn(Date, 'now').mockReturnValue(real + 400 * 86_400_000);
    await downloadPack(EVENT);
    const life = Date.parse(pack.deleteAt) - Date.parse(pack.issuedAt);
    expect(doorFiles.sweep()).toEqual([EVENT]);
    jest.spyOn(Date, 'now').mockReturnValue(real + 400 * 86_400_000 + life + 1000);
    expect(doorFiles.sweep()).toEqual([]);
    expect(doorFileNames()).toEqual([]);

    jest.restoreAllMocks();
    await downloadPack(EVENT);
    expect(await secureStorage.getDoorKey()).toBeTruthy();
    await signOutLocally(null);
    expect(doorFileNames()).toEqual([]);
    expect(await secureStorage.getDoorKey()).toBeNull();
    expect(useDoorStore.getState().doors).toEqual({});
  });

  it('goes at once when the server says this person isn’t a helper any more', async () => {
    await downloadPack(EVENT);
    const error = Object.assign(
      new (jest.requireActual('@nexa/api-contract').ApiError)(403, {
        code: 'NOT_DOOR_STAFF',
        message: 'You don’t check tickets for this event.',
      }),
    );
    jest.spyOn(api, 'syncDoorScans').mockRejectedValue(error);
    await expect(checkTicket(EVENT, { text: await code('good') })).rejects.toThrow(/don’t check/);
    expect(doorFileNames()).toEqual([]);
    expect(useDoorStore.getState().doors[EVENT]).toBeUndefined();
  });
});

describe('scanning without network', () => {
  const scan = async (key: string) => checkTicket(EVENT, { text: await code(key) });

  it('valid once, then already checked in; used, sent on, refunded, fake and other are refused', async () => {
    await mockEvents!.dev.transfer(EVENT);
    await downloadPack(EVENT);
    offline();
    const good = await scan('good');
    expect(good).toMatchObject({ outcome: 'valid', offline: true });
    expect(good.name).toBeTruthy();
    expect(await scan('good')).toMatchObject({
      outcome: 'already_used',
      message: expect.stringMatching(/on this phone/),
    });
    expect((await scan('used')).outcome).toBe('already_used');
    expect((await scan('sent')).outcome).toBe('revoked');
    expect((await scan('fake')).outcome).toBe('invalid');
    expect((await scan('other')).outcome).toBe('wrong_event');
    expect((await checkTicket(EVENT, { text: 'https://example.com' })).outcome).toBe('invalid');
    // Only the one we let in waits: a refusal must never check anyone in later.
    expect(door().waiting).toHaveLength(1);
    expect(door().waiting[0]).toMatchObject({ letIn: true });
  });

  it('a ticket bought after the download has a real signature: it passes', async () => {
    await downloadPack(EVENT);
    const token = await code('good');
    const id = token.split('.')[1]!;
    const pack = { ...door().pack!, tickets: door().pack!.tickets.filter((t) => t.id !== id) };
    useDoorStore.setState({ doors: { [EVENT]: { ...door(), pack } } });
    offline();
    expect(await checkTicket(EVENT, { text: token })).toMatchObject({
      outcome: 'valid',
      name: null,
    });
  });

  it('keeps the scans through a restart and sends them when the network is back', async () => {
    await downloadPack(EVENT);
    offline();
    const before = (await mockEvents!.dev.codes(EVENT)).length;
    expect(before).toBeGreaterThan(0);
    const token = await code('good');
    await checkTicket(EVENT, { text: token });
    await tidyDoors();
    expect(door().waiting).toHaveLength(1);
    onlineManager.setOnline(true);
    await sendWaiting(EVENT);
    expect(door().waiting).toEqual([]);
    expect(door().syncedAt).not.toBeNull();
    const mine = door().pack!.tickets.find((t) => t.id === token.split('.')[1])!;
    expect(mine.state).toBe('used');
    expect((await api.getDoorStatus(EVENT)).event.id).toBe(EVENT);
  });

  it('with no network and no list, nobody is let in by guesswork', async () => {
    offline();
    await expect(scan('good')).rejects.toThrow(/Connect once/);
  });
});

describe('scanning with network', () => {
  it('the server decides, and the phone remembers in case the network goes', async () => {
    await downloadPack(EVENT);
    const text = await code('good');
    expect(await checkTicket(EVENT, { text })).toMatchObject({ outcome: 'valid', offline: false });
    expect(door().waiting).toEqual([]);
    offline();
    expect((await checkTicket(EVENT, { text })).outcome).toBe('already_used');
  });

  it('no answer in time: the phone decides, and the same scan counts once', async () => {
    jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick', 'setImmediate'] });
    try {
      await downloadPack(EVENT);
      const real = api.syncDoorScans;
      const slow = jest.spyOn(api, 'syncDoorScans').mockImplementation(async (...args) => {
        await real(...args);
        return new Promise(() => {});
      });
      const text = await code('good');
      const check = checkTicket(EVENT, { text });
      await jest.advanceTimersByTimeAsync(4100);
      expect(await check).toMatchObject({ outcome: 'valid', offline: true });
      const first = slow.mock.calls[0]![1].scans[0]!;
      slow.mockRestore();
      expect(door().waiting[0]!.scanId).toBe(first.scanId);
      const alerts = (await api.getDoorStatus(EVENT)).alerts.length;
      await sendWaiting(EVENT);
      expect((await api.getDoorStatus(EVENT)).alerts).toHaveLength(alerts);
    } finally {
      jest.useRealTimers();
    }
  });

  it('a list made before transfers ended asks for a new one', async () => {
    await downloadPack(EVENT);
    const pack = door().pack!;
    const made = Date.parse(pack.issuedAt);
    const at = (ms: number) => new Date(made + ms).toISOString();
    expect(isStale({ ...door(), pack: { ...pack, syncAgainAfter: at(60_000) } })).toBe(false);
    const later = { ...door(), packAt: door().packAt - 120_000 };
    expect(isStale({ ...later, pack: { ...pack, syncAgainAfter: at(60_000) } })).toBe(true);
    expect(isStale({ ...later, pack: { ...pack, syncAgainAfter: at(-60_000) } })).toBe(false);
  });
});
