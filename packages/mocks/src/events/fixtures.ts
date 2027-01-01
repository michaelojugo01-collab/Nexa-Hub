import type {
  EventInput,
  EventKind,
  EventOrganiserKind,
  EventRefundPolicyKey,
  EventState,
} from '@nexa/api-contract';

import { iso, money } from '../earner/shared';
import { DAY, emptyEvent, HOUR, lagosAt, type TicketTypeRecord } from './rules';
import type { CampusGroupRecord, EventRecord, PromoRecord } from './server';

/**
 * R15 fixtures (proposed, `events`), made when the module is first used with its flag on. Dates
 * are relative to the pretend server's clock. `sales` become real pretend purchases, so tickets,
 * places and Earnings agree.
 */
const naira = (n: number) => money(n * 100);

type TypeSeed = Partial<Omit<TicketTypeRecord, 'price'>> & {
  id: string;
  name: string;
  price?: number;
  quantity: number;
};
const ticket = (t: TypeSeed): TicketTypeRecord => ({
  description: null,
  perks: [],
  seatsPerTicket: 1,
  perOrderLimit: 6,
  salesStartAt: null,
  salesEndAt: null,
  earlyBird: null,
  ...t,
  price: t.price ? naira(t.price) : null,
});

export type SeedSale = {
  eventId: string;
  ticketTypeId: string;
  quantity: number;
  buyerId: string;
  name: string;
  agoDays: number;
  /** Fixed ids for the tickets, for links in fixtures and screenshots. */
  ticketIds?: string[];
};

export function eventFixtures(now: number) {
  const events: EventRecord[] = [];
  const add = (
    id: string,
    o: {
      slug: string;
      kind?: EventKind;
      by: [EventOrganiserKind, string, string?];
      state: EventState;
      days: number;
      from: number;
      hours: number;
      doors?: number;
      input: Partial<EventInput> & { title: string };
      cover?: string | null;
      photos?: string[];
      note?: string;
      refund?: EventRefundPolicyKey;
    },
  ) => {
    const startsAt = lagosAt(now, o.days, o.from);
    const published = !['draft', 'in_review', 'rejected'].includes(o.state);
    events.push({
      id,
      slug: o.slug,
      kind: o.kind ?? 'in_person',
      organiserKind: o.by[0],
      organiserId: o.by[1],
      groupId: o.by[2] ?? null,
      state: o.state,
      input: {
        ...emptyEvent(),
        startsAt: iso(startsAt),
        endsAt: iso(startsAt + o.hours * HOUR),
        doorsAt: o.doors ? iso(startsAt - o.doors * HOUR) : null,
        refundPolicy: o.refund ?? 'until_7_days',
        ...o.input,
      },
      images: [
        ...(o.cover === null
          ? []
          : [
              {
                id: `${id}_cover`,
                kind: 'cover' as const,
                url: `https://picsum.photos/seed/${o.cover ?? id}/1280/720`,
              },
            ]),
        ...(o.photos ?? []).map((seed, i) => ({
          id: `${id}_photo_${i + 1}`,
          kind: 'photo' as const,
          url: `https://picsum.photos/seed/${seed}/1280/720`,
        })),
      ],
      version: 1,
      createdAt: now - 20 * DAY,
      updatedAt: now - (events.length + 1) * HOUR,
      reviewNote: o.note ?? null,
      publishedAt: published ? now - 15 * DAY : null,
      heldBack: {},
      soldOutTold: [],
    });
  };
  const lagosVenue = (name: string, address: string, landmark: string | null = null) => ({
    name,
    address,
    landmark,
    city: 'Lagos',
    stateSlug: 'lagos',
  });

  add('evt_fx_design_night', {
    slug: 'lagos-design-night',
    by: ['seller', 'usr_adaeze'],
    state: 'published',
    days: 12,
    from: 18,
    hours: 4,
    doors: 1,
    photos: ['nexa-evt-design-2', 'nexa-evt-design-3'],
    input: {
      title: 'Lagos Design Night',
      categorySlug: 'arts',
      description:
        'An evening of talks, portfolio reviews and music for people who make things. Three designers show how they price, pitch and finish work, then the floor is open.\n\nBring your laptop or a printed portfolio if you want a review.',
      lineup: [
        { name: 'Adaeze Okafor', role: 'Host, brand designer' },
        { name: 'Femi Ladipo', role: 'Type and lettering' },
        { name: 'DJ Kaya', role: 'Music' },
      ],
      venue: lagosVenue('The Zone', '12 Gbagada Expressway, Gbagada', 'Opposite the phone market'),
      capacity: 300,
      ticketTypes: [
        ticket({
          id: 'tt_design_regular',
          name: 'Regular',
          price: 7_500,
          quantity: 200,
          description: 'Entry and all talks.',
          earlyBird: { price: naira(5_000), until: iso(now + 4 * DAY), firstTickets: 60 },
        }),
        ticket({
          id: 'tt_design_vip',
          name: 'VIP',
          price: 20_000,
          quantity: 30,
          perOrderLimit: 4,
          perks: ['Front seats', 'A 15-minute portfolio review', 'One drink'],
        }),
        ticket({
          id: 'tt_design_table',
          name: 'Table for 5',
          price: 32_000,
          quantity: 8,
          seatsPerTicket: 5,
          perOrderLimit: 2,
          perks: ['Your own table', 'One QR code per person'],
        }),
      ],
      questions: [
        {
          id: 'q_design_work',
          label: 'What kind of work do you do?',
          kind: 'choice',
          options: ['Brand', 'Product', 'Illustration', 'I’m learning'],
          required: true,
        },
        {
          id: 'q_design_access',
          label: 'Anything we should know to make your visit easier?',
          kind: 'text',
          options: [],
          required: false,
        },
      ],
      attendeeNamesRequired: true,
    },
  });
  add('evt_fx_comedy', {
    slug: 'mainland-comedy-night',
    by: ['seller', 'usr_amaka'],
    state: 'sold_out',
    days: 9,
    from: 19,
    hours: 3,
    doors: 1,
    refund: 'until_24_hours',
    input: {
      title: 'Mainland Comedy Night',
      categorySlug: 'comedy',
      description:
        'Six comedians, one small room and no front-row mercy. The show starts on time, so come early.',
      lineup: [{ name: 'Mama Put Chronicles', role: null }],
      venue: lagosVenue('Freedom Hall', '4 Herbert Macaulay Way, Yaba'),
      capacity: 12,
      ticketTypes: [ticket({ id: 'tt_comedy', name: 'Seat', price: 4_000, quantity: 12 })],
    },
  });
  add('evt_fx_workshop', {
    slug: 'study-smarter-live',
    kind: 'online',
    by: ['seller', 'usr_tunde'],
    state: 'published',
    days: 6,
    from: 16,
    hours: 2,
    refund: 'until_24_hours',
    input: {
      title: 'Study Smarter, Live',
      categorySlug: 'workshops',
      description:
        'A two-hour class on planning revision, past questions and staying calm on exam day. Ask anything at the end.',
      online: { platform: 'Google Meet', joinUrl: 'https://meet.example.com/study-smarter' },
      capacity: 200,
      ticketTypes: [
        ticket({ id: 'tt_study', name: 'Class ticket', price: 2_500, quantity: 200 }),
        ticket({ id: 'tt_study_free', name: 'Listen only', quantity: 50, perOrderLimit: 1 }),
      ],
    },
  });
  add('evt_fx_meetup', {
    slug: 'nexa-sellers-meetup-abuja',
    by: ['nexa', 'nexa'],
    state: 'published',
    days: 20,
    from: 11,
    hours: 4,
    refund: 'no_refunds',
    input: {
      title: 'Nexa Sellers Meetup, Abuja',
      categorySlug: 'business',
      description:
        'Meet other sellers, ask the Nexa team anything and get your store looked at. Free, with snacks.',
      venue: {
        name: 'Ventures Park',
        address: '5 Kashim Ibrahim Way, Wuse 2',
        landmark: null,
        city: 'Abuja',
        stateSlug: 'fct',
      },
      capacity: 150,
      ticketTypes: [ticket({ id: 'tt_meetup', name: 'Free entry', quantity: 150 })],
    },
  });
  add('evt_fx_afterdark', {
    slug: 'ankara-after-dark',
    by: ['seller', 'usr_kemi'],
    state: 'published',
    days: 15,
    from: 21,
    hours: 6,
    doors: 1,
    refund: 'no_refunds',
    input: {
      title: 'Ankara After Dark',
      categorySlug: 'nightlife',
      description:
        'A fashion party: wear your best print, walk the runway if you dare, dance until late.',
      venue: lagosVenue('Harbour Point', '4 Wilmot Point Road, Victoria Island'),
      capacity: 120,
      minimumAge: 18,
      ticketTypes: [
        ticket({ id: 'tt_dark', name: 'Entry', price: 10_000, quantity: 100 }),
        ticket({
          id: 'tt_dark_couple',
          name: 'For two',
          price: 18_000,
          quantity: 10,
          seatsPerTicket: 2,
        }),
      ],
    },
  });
  add('evt_fx_campus', {
    slug: 'unilag-freshers-games',
    by: ['campus_group', 'usr_temi', 'cgr_fx_games'],
    state: 'published',
    days: 5,
    from: 14,
    hours: 4,
    input: {
      title: 'UNILAG Freshers’ Games',
      categorySlug: 'campus-life',
      description:
        'Board games, table tennis and a small prize for the winning team. Come alone and we’ll find you a team.',
      venue: lagosVenue('UNILAG Sports Centre', 'University of Lagos, Akoka', 'Behind the library'),
      capacity: 100,
      ticketTypes: [
        ticket({ id: 'tt_games_free', name: 'Free entry', quantity: 60, perOrderLimit: 2 }),
        ticket({
          id: 'tt_games_team',
          name: 'Team of 4',
          price: 3_000,
          quantity: 10,
          seatsPerTicket: 4,
        }),
      ],
    },
  });
  add('evt_fx_postponed', {
    slug: 'sunset-film-club',
    by: ['seller', 'usr_kemi'],
    state: 'postponed',
    days: 8,
    from: 17,
    hours: 3,
    input: {
      title: 'Sunset Film Club',
      categorySlug: 'arts',
      description: 'A short film on the lawn, popcorn, and a chat with the director afterwards.',
      venue: lagosVenue('Muri Okunola Park', 'Victoria Island'),
      capacity: 80,
      ticketTypes: [ticket({ id: 'tt_film', name: 'Entry', price: 3_000, quantity: 80 })],
    },
  });
  add('evt_fx_cancelled', {
    slug: 'harmattan-run',
    by: ['seller', 'usr_kemi'],
    state: 'cancelled',
    days: 3,
    from: 7,
    hours: 2,
    input: {
      title: 'Harmattan 5K Run',
      categorySlug: 'sports',
      description: 'An easy morning run around Ikoyi for every level, with water at each stop.',
      venue: lagosVenue('Ikoyi Club gate', 'Ikoyi Club Road, Ikoyi'),
      capacity: 50,
      ticketTypes: [ticket({ id: 'tt_run', name: 'Runner', quantity: 50 })],
    },
  });
  add('evt_fx_past', {
    slug: 'brand-basics-day',
    by: ['seller', 'usr_adaeze'],
    state: 'ended',
    days: -25,
    from: 10,
    hours: 5,
    input: {
      title: 'Brand Basics Day',
      categorySlug: 'workshops',
      description: 'A day of short classes on logos, colour and talking to clients.',
      venue: lagosVenue('The Zone', '12 Gbagada Expressway, Gbagada'),
      capacity: 40,
      ticketTypes: [ticket({ id: 'tt_basics', name: 'Free entry', quantity: 40 })],
    },
  });
  for (const [id, owner] of [
    ['evt_fx_past_kemi', 'usr_kemi'],
    ['evt_fx_past_tunde', 'usr_tunde'],
  ] as const)
    add(id, {
      slug: id.replaceAll('_', '-'),
      by: ['seller', owner],
      state: 'ended',
      days: -40,
      from: 15,
      hours: 2,
      input: {
        title: owner === 'usr_kemi' ? 'Print Pop-up' : 'Past Questions Clinic',
        categorySlug: 'community',
        description: 'An afternoon to meet people who buy from the store.',
        venue: lagosVenue('Yaba Market Hall', 'Yaba'),
        capacity: 30,
        ticketTypes: [ticket({ id: `tt_${id}`, name: 'Free entry', quantity: 30 })],
      },
    });
  add('evt_fx_changes', {
    slug: 'freelance-pricing-workshop',
    by: ['seller', 'usr_adaeze'],
    state: 'draft',
    days: 30,
    from: 10,
    hours: 3,
    note: 'Please say who is teaching, and add the full address of the place. Then send it again.',
    input: {
      title: 'Freelance Pricing Workshop',
      categorySlug: 'business',
      description: 'Work out your day rate, your minimum price and how to say both out loud.',
      venue: lagosVenue('Co-working space', ''),
      capacity: 600,
      ticketTypes: [ticket({ id: 'tt_pricing', name: 'Seat', price: 15_000, quantity: 600 })],
    },
  });
  add('evt_fx_review', {
    slug: 'ankara-sewing-class',
    by: ['seller', 'usr_kemi'],
    state: 'in_review',
    days: 26,
    from: 12,
    hours: 3,
    input: {
      title: 'Sew Your First Ankara Skirt',
      categorySlug: 'workshops',
      description: 'Bring two yards of fabric and go home with a skirt you made yourself.',
      venue: lagosVenue('Kemi Threads Studio', '9 Bode Thomas Street, Surulere'),
      capacity: 15,
      ticketTypes: [ticket({ id: 'tt_sewing', name: 'Place', price: 60_000, quantity: 15 })],
    },
  });
  add('evt_fx_rejected', {
    slug: 'miracle-weight-loss-day',
    by: ['seller', 'usr_kemi'],
    state: 'rejected',
    days: 18,
    from: 9,
    hours: 3,
    note: 'Events can’t promote medicines or supplements. Read the prohibited items policy, then start a new event.',
    input: {
      title: 'Lose Weight in a Day',
      categorySlug: 'community',
      description: 'A day about quick weight loss with herbal products on sale at the door.',
      venue: lagosVenue('Ikeja Hall', 'Allen Avenue, Ikeja'),
      capacity: 100,
      ticketTypes: [ticket({ id: 'tt_weight', name: 'Entry', price: 2_000, quantity: 100 })],
    },
  });

  const sale = (
    eventId: string,
    ticketTypeId: string,
    quantity: number,
    agoDays: number,
    buyerId = 'usr_fx_guest',
    name = 'Guest',
    ticketIds?: string[],
  ): SeedSale => ({ eventId, ticketTypeId, quantity, agoDays, buyerId, name, ticketIds });
  const guests = 'Bola Yusuf Ada Ikenna Hauwa Dami Chioma Segun Zainab Uche'.split(' ');
  const sales: SeedSale[] = [
    sale('evt_fx_design_night', 'tt_design_regular', 2, 3, 'usr_chidi', 'Chidi Nwosu', [
      'tkt_fx_chidi_1',
      'tkt_fx_chidi_2',
    ]),
    ...guests.map((g, i) =>
      sale('evt_fx_design_night', 'tt_design_regular', (i % 4) + 1, 12 - i, `usr_fx_g${i}`, g),
    ),
    sale('evt_fx_design_night', 'tt_design_vip', 2, 5, 'usr_fx_g1', 'Yusuf'),
    sale('evt_fx_design_night', 'tt_design_table', 1, 4, 'usr_fx_g3', 'Ikenna'),
    sale('evt_fx_comedy', 'tt_comedy', 2, 6, 'usr_tunde', 'Tunde Bakare', [
      'tkt_fx_tunde_1',
      'tkt_fx_tunde_2',
    ]),
    sale('evt_fx_comedy', 'tt_comedy', 6, 7, 'usr_fx_g4', 'Hauwa'),
    sale('evt_fx_comedy', 'tt_comedy', 4, 5, 'usr_fx_g5', 'Dami'),
    sale('evt_fx_afterdark', 'tt_dark', 6, 9, 'usr_fx_g6', 'Chioma'),
    sale('evt_fx_afterdark', 'tt_dark_couple', 6, 8, 'usr_fx_g7', 'Segun'),
    sale('evt_fx_workshop', 'tt_study', 1, 4, 'usr_chidi', 'Chidi Nwosu', ['tkt_fx_chidi_online']),
    sale('evt_fx_cancelled', 'tt_run', 1, 10, 'usr_chidi', 'Chidi Nwosu', ['tkt_fx_chidi_run']),
    sale('evt_fx_past', 'tt_basics', 1, 30, 'usr_chidi', 'Chidi Nwosu', ['tkt_fx_chidi_past']),
  ];
  const promos: PromoRecord[] = [
    {
      id: 'pro_fx_kaya',
      eventId: 'evt_fx_design_night',
      active: true,
      createdAt: now - 6 * DAY,
      input: {
        code: 'KAYA10',
        percent: 10,
        amountOff: null,
        ticketTypeIds: [],
        maxUses: 50,
        maxPerPerson: 1,
        endsAt: null,
      },
    },
    {
      id: 'pro_fx_old',
      eventId: 'evt_fx_design_night',
      active: true,
      createdAt: now - 14 * DAY,
      input: {
        code: 'NEWYEAR',
        percent: null,
        amountOff: naira(1_000),
        ticketTypeIds: ['tt_design_vip'],
        maxUses: null,
        maxPerPerson: null,
        endsAt: iso(now - 2 * DAY),
      },
    },
  ];
  const groups: CampusGroupRecord[] = [
    {
      id: 'cgr_fx_games',
      name: 'UNILAG Games Club',
      about: 'Board games and sport for everyone on campus, every other Friday.',
      campusId: 'cmp_unilag',
      userId: 'usr_temi',
      state: 'approved',
    },
  ];
  return { events, sales, promos, groups };
}
