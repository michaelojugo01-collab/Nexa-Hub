import type { Me } from '@nexa/api-contract';

import { stores, toSummary } from './stores';

export const meBuyer: Me = {
  id: 'usr_chidi',
  username: 'chidi',
  displayName: 'Chidi Nwosu',
  avatarUrl: null,
  bio: null,
  phone: '+2348055550000',
  email: 'chidi@example.com',
  emailVerified: true,
  interests: ['education', 'tech'],
  roles: ['buyer'],
  store: null,
  createdAt: '2026-11-10T08:00:00Z',
};

export const meSeller: Me = {
  id: 'usr_adaeze',
  username: 'adaeze',
  displayName: 'Adaeze Okafor',
  avatarUrl: stores[0]!.avatarUrl,
  bio: 'Textile designer in Yaba.',
  phone: '+2348031234567',
  email: 'adaeze@example.com',
  emailVerified: true,
  interests: ['fashion', 'art'],
  roles: ['buyer', 'seller'],
  store: toSummary(stores[0]!),
  createdAt: '2026-10-02T09:15:00Z',
};

const storeBySlug = (slug: string) => toSummary(stores.find((s) => s.slug === slug)!);

/** F7: a seller with no sales yet (her guide is "Shea Butter Skincare Guide", prd_006). */
export const meAmaka: Me = {
  id: 'usr_amaka',
  username: 'amaka',
  displayName: 'Amaka Obi',
  avatarUrl: null,
  bio: null,
  phone: '+2348077770000',
  email: 'amaka@example.com',
  emailVerified: true,
  interests: ['beauty'],
  roles: ['buyer', 'seller'],
  store: storeBySlug('amakaskincare'),
  createdAt: '2026-09-05T09:00:00Z',
};

/** F7: a seller with one first sale and no bank account yet. */
export const meTunde: Me = {
  id: 'usr_tunde',
  username: 'tunde',
  displayName: 'Tunde Bakare',
  avatarUrl: null,
  bio: null,
  phone: '+2348066660000',
  email: 'tunde@example.com',
  emailVerified: true,
  interests: ['education'],
  roles: ['buyer', 'seller'],
  store: storeBySlug('studysmartabuja'),
  createdAt: '2026-08-20T09:00:00Z',
};

/** R6: a busy physical vendor with a year of orders (fixtures/kemi.ts). */
export const meKemi: Me = {
  id: 'usr_kemi',
  username: 'kemi',
  displayName: 'Kemi Adebayo',
  avatarUrl: null,
  bio: 'Clothes and accessories, made in Lagos.',
  phone: '+2348098880000',
  email: 'kemi@example.com',
  emailVerified: true,
  interests: ['fashion'],
  roles: ['buyer', 'seller'],
  store: storeBySlug('kemithreads'),
  createdAt: '2025-12-01T09:00:00Z',
};

/** F8: a buyer over the refund abuse limit (server-only; the app never shows the limit). */
export const meNgozi: Me = {
  id: 'usr_ngozi',
  username: 'ngozi',
  displayName: 'Ngozi Eze',
  avatarUrl: null,
  bio: null,
  phone: '+2348044440000',
  email: 'ngozi@example.com',
  emailVerified: true,
  interests: ['fashion'],
  roles: ['buyer'],
  store: null,
  createdAt: '2026-07-01T09:00:00Z',
};
