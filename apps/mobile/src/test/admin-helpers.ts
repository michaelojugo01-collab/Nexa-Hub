import type { KillSwitchKey } from '@nexa/api-contract';
import { MOCK_ADMIN_PASSWORD, MOCK_ADMIN_TWO_STEP_CODE } from '@nexa/mocks';

import { mockAdmin } from '@/lib/api/client';

/** Signs the mock super-admin in (in-process admin mock, F12) and returns the header. */
async function superAdmin() {
  const challenge = await mockAdmin!.signIn({
    email: 'ola@nexahub.ng',
    password: MOCK_ADMIN_PASSWORD,
  });
  const { twoStepToken } = challenge.body as { twoStepToken: string };
  const session = await mockAdmin!.twoStep({ twoStepToken, code: MOCK_ADMIN_TWO_STEP_CODE });
  return `Bearer ${(session.body as { accessToken: string }).accessToken}`;
}

/** What the admin panel does: flip a kill switch (with a reason). */
export async function setKillSwitch(key: KillSwitchKey, switchedOff: boolean) {
  const auth = await superAdmin();
  const list = await mockAdmin!.listKillSwitches(auth);
  const current = (list.body as { data: { key: string; version: number }[] }).data.find(
    (s) => s.key === key,
  )!;
  const res = await mockAdmin!.setKillSwitch(auth, key, {
    switchedOff,
    reason: 'Test: switching from the admin panel.',
    expectedVersion: current.version,
  });
  if (res.status !== 200) throw new Error(`setKillSwitch ${key}: ${res.status}`);
}

/** What the admin panel does: turn a release-module flag on or off. */
export async function setServerFlag(key: string, enabled: boolean) {
  const auth = await superAdmin();
  const list = await mockAdmin!.listFlags(auth);
  const flag = (list.body as { data: { key: string; version: number }[] }).data.find(
    (f) => f.key === key,
  )!;
  const res = await mockAdmin!.updateFlag(auth, key, {
    enabled,
    reason: 'Test: changing a flag from the admin panel.',
    expectedVersion: flag.version,
  });
  if (res.status !== 200) throw new Error(`updateFlag ${key}: ${res.status}`);
}
