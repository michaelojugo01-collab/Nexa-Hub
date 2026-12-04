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

/**
 * What a moderator does in the admin panel (F12 Part B): the product's category goes on the
 * prohibited list, its listing is rejected with a note for the seller, then the category is
 * taken off the list again (so only this listing changes).
 */
export async function rejectListingAsModerator(productId: string, sellerNote: string) {
  const auth = await superAdmin();
  const reason = 'Test: rejecting from the moderation queue.';
  const record = (await mockAdmin!.options.products!.allRecords()).find((p) => p.id === productId)!;
  const added = await mockAdmin!.partB.addProhibitedCategory(auth, {
    slug: record.categorySlug,
    name: 'Test ban',
    reason,
  });
  const category = added.body as { id: string };
  const queue = await mockAdmin!.partB.listModeration(auth, new Map([['limit', '100']]));
  const item = (queue.body as { data: { id: string; product: { id: string } }[] }).data.find(
    (i) => i.product.id === productId,
  )!;
  const res = await mockAdmin!.partB.decideListing(auth, item.id, 'reject', {
    reason,
    sellerNote,
    expectedVersion: 1,
  });
  if (res.status !== 200) throw new Error(`reject ${productId}: ${res.status}`);
  await mockAdmin!.partB.updateProhibitedCategory(auth, category.id, {
    status: 'retired',
    reason,
    expectedVersion: 1,
  });
}
