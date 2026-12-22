import type { Me } from '@nexa/api-contract';

import { meAmaka, meBuyer, meKemi, meNgozi, meSeller, meTunde } from './me';

/** Returning users you can sign in as in mock mode (any other number creates a new user). */
export const fixtureUsers: Me[] = [meSeller, meBuyer, meAmaka, meTunde, meNgozi, meKemi];

/** Usernames that belong to other (fixture) accounts. */
export const takenUsernames = [
  'adaeze',
  'chidi',
  'tunde',
  'amaka',
  'ngozi',
  'kemi',
  'kolacreates',
  'beatsbytobi',
];

/** Usernames nobody can register. The real list lives on the server. */
export const reservedUsernames = [
  'admin',
  'administrator',
  'nexa',
  'nexahub',
  'support',
  'help',
  'root',
  'api',
  'staff',
  'official',
  'payments',
  'payouts',
  'security',
  'moderator',
  'system',
];

/** Same code every time in mock mode. */
export const MOCK_OTP_CODE = '123456';
