import type { Address, HoodieSize, RewardClaimStatus } from '@nexa/api-contract';

import type { ChallengeRecord } from './challenges';

const DAY = 86_400_000;

export const FIXTURE_STOCK: Record<HoodieSize, number> = { S: 4, M: 12, L: 9, XL: 3, XXL: 0 };

/** Challenges in every state, relative to the mock's start, with who already joined. */
export function fixtureChallenges(start: number): (ChallengeRecord & { joined: string[] })[] {
  const base = {
    published: true,
    endedEarly: false,
    version: 1,
    winnerLimit: null,
    eligibility: { categorySlugs: [], campusSlugs: [], levels: [] },
  };
  return [
    {
      ...base,
      id: 'chl_fx_sprint',
      name: 'Year-end sprint',
      description: 'Close the year strong. Complete 10 sales and the Earner hoodie is yours.',
      metric: 'sales_count',
      target: 10,
      startsAt: start - 12 * DAY,
      endsAt: start + 9 * DAY,
      rewardType: 'hoodie',
      rewardTitle: 'Earner hoodie',
      rewardDescription: 'Black, heavy cotton, sent to you anywhere in Nigeria.',
      joined: ['usr_adaeze', 'usr_kola', 'usr_tobi'],
    },
    {
      ...base,
      id: 'chl_fx_first200',
      name: 'Race to ₦200,000',
      description: 'The first five sellers to complete ₦200,000 in sales get ₦20,000 from Nexa.',
      metric: 'sales_volume',
      target: 20_000_000,
      startsAt: start - 5 * DAY,
      endsAt: start + 16 * DAY,
      winnerLimit: 5,
      rewardType: 'airdrop',
      rewardTitle: '₦20,000 airdrop',
      rewardDescription: 'Sent to your Earnings after we confirm the winners.',
      joined: ['usr_zainab'],
    },
    {
      ...base,
      id: 'chl_fx_newyear',
      name: 'New year launch',
      description: 'Start January with five completed sales and get a week at the top of Home.',
      metric: 'sales_count',
      target: 5,
      startsAt: start + 10 * DAY,
      endsAt: start + 31 * DAY,
      rewardType: 'featured_slot',
      rewardTitle: 'A week featured on Home',
      rewardDescription: 'Pick one product. We put it in Featured for 7 days.',
      joined: [],
    },
    {
      ...base,
      id: 'chl_fx_gold',
      name: 'Gold club',
      description: 'For Gold and Platinum sellers: complete 20 sales this season.',
      metric: 'sales_count',
      target: 20,
      startsAt: start - 3 * DAY,
      endsAt: start + 25 * DAY,
      eligibility: { categorySlugs: [], campusSlugs: [], levels: ['gold', 'platinum'] },
      rewardType: 'badge',
      rewardTitle: 'Gold club',
      rewardDescription: 'A badge that shows you did it.',
      joined: ['usr_kola'],
    },
    {
      ...base,
      id: 'chl_fx_closers',
      name: 'November closers',
      description: 'Complete two sales before the month is out.',
      metric: 'sales_count',
      target: 2,
      startsAt: start - 60 * DAY,
      endsAt: start - 21 * DAY,
      rewardType: 'hoodie',
      rewardTitle: 'Earner hoodie',
      rewardDescription: 'Black, heavy cotton, sent to you anywhere in Nigeria.',
      joined: ['usr_adaeze', 'usr_kola', 'usr_tobi', 'usr_zainab', 'usr_funmi'],
    },
    {
      ...base,
      id: 'chl_fx_big',
      name: 'The big one',
      description: 'Complete 500 sales in a month.',
      metric: 'sales_count',
      target: 500,
      startsAt: start - 95 * DAY,
      endsAt: start - 65 * DAY,
      rewardType: 'badge',
      rewardTitle: 'The big one',
      rewardDescription: 'A badge that shows you did it.',
      joined: ['usr_adaeze', 'usr_kola'],
    },
    {
      ...base,
      published: false,
      id: 'chl_fx_draft',
      name: 'Valentine week',
      description: 'Complete ₦100,000 in sales in the week before Valentine’s Day.',
      metric: 'sales_volume',
      target: 10_000_000,
      startsAt: start + 45 * DAY,
      endsAt: start + 52 * DAY,
      rewardType: 'hoodie',
      rewardTitle: 'Earner hoodie',
      rewardDescription: 'Black, heavy cotton, sent to you anywhere in Nigeria.',
      joined: [],
    },
  ];
}

const address = (id: string, name: string, street: string): Address => ({
  id,
  name,
  phone: '+2348030000000',
  street,
  state: 'lagos',
  stateName: 'Lagos',
  lga: 'Ikeja',
  landmark: null,
  notes: null,
  isDefault: true,
  summary: `${street}, Ikeja, Lagos`,
});

/** One claim in each step (Adaeze's is still to claim). */
export const FIXTURE_CLAIMS: {
  challengeId: string;
  userId: string;
  status: RewardClaimStatus;
  size: HoodieSize;
  trackingNote: string | null;
  address: Address;
}[] = [
  {
    challengeId: 'chl_fx_closers',
    userId: 'usr_tobi',
    status: 'claimed',
    size: 'L',
    trackingNote: null,
    address: address('adr_fx_1', 'Tobi A.', '4 Allen Avenue'),
  },
  {
    challengeId: 'chl_fx_closers',
    userId: 'usr_funmi',
    status: 'address_confirmed',
    size: 'M',
    trackingNote: null,
    address: address('adr_fx_2', 'Funmi O.', '18 Opebi Road'),
  },
  {
    challengeId: 'chl_fx_closers',
    userId: 'usr_kola',
    status: 'shipped',
    size: 'XL',
    trackingNote: 'Sent with a dispatch rider, arrives in 2 days.',
    address: address('adr_fx_3', 'Kola B.', '7 Toyin Street'),
  },
  {
    challengeId: 'chl_fx_closers',
    userId: 'usr_zainab',
    status: 'delivered',
    size: 'S',
    trackingNote: 'Left with the front desk.',
    address: address('adr_fx_4', 'Zainab M.', '22 Adeniyi Jones Avenue'),
  },
];
