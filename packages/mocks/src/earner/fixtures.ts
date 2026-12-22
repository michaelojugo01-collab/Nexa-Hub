import type { VolumeFact } from '../earnings/server';
import { directoryUsers } from '../admin/directory';

const DAY = 86_400_000;

/**
 * Completed sales of sellers nobody signs in as, so that every level (and just below each
 * line) has someone in it. They live here, not in the earnings mock: its ledger and its totals
 * stay exactly as they were. Amounts are kobo.
 */
const PLANS: { sellerId: string; totalKobo: number; orders: number; linked?: number }[] = [
  { sellerId: 'usr_kola', totalKobo: 620_000_000, orders: 14 }, // Platinum
  { sellerId: 'usr_tobi', totalKobo: 495_000_000, orders: 12 }, // Gold, just below Platinum
  { sellerId: 'usr_zainab', totalKobo: 49_200_000, orders: 10 }, // Silver, just below Gold
  { sellerId: 'usr_funmi', totalKobo: 4_800_000, orders: 6 }, // Bronze, just below Silver
  // Would be Silver, but three orders came from an account on the same phone.
  { sellerId: 'usr_emeka', totalKobo: 3_100_000, orders: 4, linked: 3 },
];

/** Buyers known to be the seller's own other accounts. */
export const FIXTURE_LINKS: Record<string, string> = { usr_emeka: 'byr_emeka_2' };

const DIRECTORY_TOTALS = [
  83_000_000, 6_400_000, 51_000_000, 1_250_000, 512_000_000, 22_000_000, 900_000, 9_800_000,
  130_000_000, 3_300_000, 17_500_000, 640_000,
];

export function earnerFixtureFacts(start: number): VolumeFact[] {
  const out: VolumeFact[] = [];
  const add = (sellerId: string, buyerId: string, grossKobo: number, at: number, n: string) =>
    out.push({
      id: `earner_fx_${sellerId}_${n}`,
      orderId: `ord_efx_${sellerId.slice(4)}_${n}`,
      sellerId,
      buyerId,
      grossKobo,
      completedAt: at,
      undoneAt: null,
    });
  const spread = (sellerId: string, total: number, orders: number, seed: number) => {
    const each = Math.floor(total / orders);
    for (let i = 0; i < orders; i++) {
      // The last order takes the rounding, so the total is exact. Newest about 2 days ago.
      const kobo = i === orders - 1 ? total - each * (orders - 1) : each;
      const daysAgo = 2 + (orders - 1 - i) * 9 + (seed % 5);
      add(sellerId, `byr_fx_${seed}_${i}`, kobo, start - daysAgo * DAY, String(i + 1));
    }
  };
  PLANS.forEach((p, i) => {
    spread(p.sellerId, p.totalKobo, p.orders, i);
    for (let k = 0; k < (p.linked ?? 0); k++) {
      const at = start - (3 + k) * DAY;
      add(p.sellerId, FIXTURE_LINKS[p.sellerId]!, 1_000_000, at, `linked_${k + 1}`);
    }
  });
  directoryUsers(start)
    .filter((u) => u.store)
    .slice(12, 12 + DIRECTORY_TOTALS.length)
    .forEach((u, i) => spread(u.id, DIRECTORY_TOTALS[i]!, 5 + (i % 4), 10 + i));
  return out;
}
