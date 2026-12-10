import type { Role } from '@nexa/api-contract';

/**
 * Extra accounts for the admin users table (F12 mock only): the five mock logins are too few
 * to show paging, sorting and filters. They exist only in the admin view (no app sign-in).
 * Deterministic: the same 140 people every time, joined relative to "now".
 */
export type DirectoryUser = {
  id: string;
  displayName: string;
  username: string;
  phone: string;
  email: string;
  roles: Role[];
  store: { id: string; name: string; slug: string } | null;
  joinedAt: string;
  lastActiveAt: string | null;
  ordersCount: number;
  salesCount: number;
  productsCount: number;
  bank: { bankName: string; accountNumber: string } | null;
};

const FIRST = [
  'Tolu',
  'Ngozi',
  'Emeka',
  'Aisha',
  'Femi',
  'Chioma',
  'Yusuf',
  'Bola',
  'Ifeanyi',
  'Zainab',
  'Segun',
  'Halima',
  'Uche',
  'Funke',
  'Musa',
  'Kelechi',
  'Temi',
  'Sani',
  'Ada',
  'Dayo',
];
const LAST = [
  'Okonkwo',
  'Bello',
  'Adeleke',
  'Ibrahim',
  'Eze',
  'Ogunleye',
  'Abubakar',
  'Nnamdi',
  'Afolabi',
  'Danladi',
  'Uzor',
  'Balogun',
  'Okeke',
];
const STORE_WORDS = [
  'Prints',
  'Notes',
  'Studio',
  'Academy',
  'Beats',
  'Designs',
  'Templates',
  'Hub',
];
const BANKS = ['Access Bank', 'Guaranty Trust Bank (GTBank)', 'Zenith Bank', 'OPay', 'Kuda Bank'];
const DAY = 86_400_000;

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1_103_515_245 + 12_345) % 2_147_483_648;
    return s / 2_147_483_648;
  };
}

let cache: { day: number; users: DirectoryUser[] } | null = null;

export function directoryUsers(now: number): DirectoryUser[] {
  const day = Math.floor(now / DAY);
  if (cache?.day === day) return cache.users;
  const rand = seeded(42);
  const users: DirectoryUser[] = [];
  for (let i = 0; i < 140; i++) {
    const first = FIRST[i % FIRST.length]!;
    const last = LAST[(i * 7) % LAST.length]!;
    const n = String(i + 1).padStart(3, '0');
    const username = `${first}${last}${i + 1}`.toLowerCase();
    const seller = rand() < 0.4;
    const slug = `${first.toLowerCase()}-${STORE_WORDS[i % STORE_WORDS.length]!.toLowerCase()}-${n}`;
    const joinedDaysAgo = Math.floor(rand() * 300) + 1;
    const activeDaysAgo = rand() < 0.15 ? null : Math.floor(rand() * Math.min(joinedDaysAgo, 30));
    const digits = String(1_000_0000 + Math.floor(rand() * 8_999_9999)).slice(0, 8);
    users.push({
      id: `usr_dir_${n}`,
      displayName: `${first} ${last}`,
      username,
      phone: `+23480${(i % 2) + 6}${digits}`.slice(0, 14),
      email: `${username}@example.com`,
      roles: seller ? ['buyer', 'seller'] : ['buyer'],
      store: seller
        ? { id: `sto_dir_${n}`, name: `${first} ${STORE_WORDS[i % STORE_WORDS.length]}`, slug }
        : null,
      joinedAt: new Date((day - joinedDaysAgo) * DAY + 9 * 3_600_000).toISOString(),
      lastActiveAt:
        activeDaysAgo === null
          ? null
          : new Date(now - activeDaysAgo * DAY - 3_600_000).toISOString(),
      ordersCount: Math.floor(rand() * 12),
      salesCount: seller ? Math.floor(rand() * 80) : 0,
      productsCount: seller ? Math.floor(rand() * 15) + 1 : 0,
      bank: seller
        ? {
            bankName: BANKS[i % BANKS.length]!,
            accountNumber: String(1_000_000_000 + Math.floor(rand() * 8_999_999_999)).slice(0, 10),
          }
        : null,
    });
  }
  cache = { day, users };
  return users;
}
