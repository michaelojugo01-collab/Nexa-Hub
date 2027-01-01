import type {
  EventInput,
  EventKind,
  EventOrganiserKind,
  EventRefundPolicyKey,
  EventState,
} from '@nexa/api-contract';

import { iso, money } from '../earner/shared';
import { DAY, emptyEvent, HOUR, lagosAt, MINUTE, type TicketTypeRecord } from './rules';
import type { ReviewRecord, StaffRecord, UpdateRecord } from './part-b';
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
  /** Where the buyer came from (R6). */
  source?: string;
  /** The guest agreed to share their contacts (E20). */
  contacts?: boolean;
  answers?: Record<string, string>;
};
/** A ticket that was let in: a named one, or the nth one still unused. */
export type SeedScan = {
  eventId: string;
  ticketId?: string;
  nth?: number;
  at: number;
  device: string;
  again?: { at: number; device: string };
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
      /** The exact start, for events that are on now. */
      at?: number;
      hours: number;
      doors?: number;
      input: Partial<EventInput> & { title: string };
      cover?: string | null;
      photos?: string[];
      note?: string;
      refund?: EventRefundPolicyKey;
      more?: Partial<EventRecord>;
    },
  ) => {
    const startsAt = o.at ?? lagosAt(now, o.days, o.from);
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
      ...o.more,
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
    more: { views: 1_284 },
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
    by: ['seller', 'usr_funmi'],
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
    more: { views: 2_610 },
    days: 13,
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
    more: { postponedAt: now - 3 * DAY, views: 140 },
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
      ticketTypes: [ticket({ id: 'tt_run', name: 'Runner', price: 2_000, quantity: 50 })],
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
  add('evt_fx_summit', {
    slug: 'creators-summit-lagos',
    by: ['seller', 'usr_adaeze'],
    state: 'published',
    more: { views: 3_905 },
    days: 9,
    from: 9,
    hours: 8,
    doors: 1,
    refund: 'until_24_hours',
    input: {
      title: 'Creators’ Summit Lagos',
      categorySlug: 'business',
      description:
        'One full day on turning what you make into a living: pricing, contracts, tax and talking to brands.',
      lineup: [{ name: 'Adaeze Okafor', role: 'Host' }],
      venue: lagosVenue('Harbour Point', '4 Wilmot Point Road, Victoria Island'),
      capacity: 250,
      ticketTypes: [ticket({ id: 'tt_summit', name: 'Full day', price: 40_000, quantity: 250 })],
    },
  });
  add('evt_fx_live', {
    slug: 'poster-making-night',
    by: ['seller', 'usr_adaeze'],
    state: 'live',
    more: { views: 612 },
    days: 0,
    from: 0,
    at: now - HOUR,
    hours: 4,
    doors: 1,
    input: {
      title: 'Poster Making Night',
      categorySlug: 'arts',
      description: 'Screen print two posters, take them home, and meet other people who like ink.',
      venue: lagosVenue('Print Room', '8 Commercial Avenue, Yaba', 'Above the bakery'),
      capacity: 40,
      ticketTypes: [
        ticket({ id: 'tt_poster', name: 'Entry', price: 3_000, quantity: 30 }),
        ticket({ id: 'tt_poster_vip', name: 'Front table', price: 6_000, quantity: 10 }),
      ],
      questions: [
        {
          id: 'q_poster_shirt',
          label: 'Apron size',
          kind: 'choice',
          options: ['Small', 'Medium', 'Large'],
          required: true,
        },
      ],
    },
  });
  add('evt_fx_online_now', {
    slug: 'exam-week-questions',
    kind: 'online',
    by: ['seller', 'usr_tunde'],
    state: 'published',
    days: 0,
    from: 0,
    at: now + 20 * MINUTE,
    hours: 1,
    input: {
      title: 'Exam Week: Ask Me Anything',
      categorySlug: 'workshops',
      description: 'An hour of questions about exams, sleep and planning. Cameras off is fine.',
      online: { platform: 'Google Meet', joinUrl: 'https://meet.example.com/exam-week' },
      capacity: 100,
      ticketTypes: [ticket({ id: 'tt_ama', name: 'Free entry', quantity: 100 })],
    },
  });
  add('evt_fx_yesterday', {
    slug: 'thrift-and-tunes',
    by: ['seller', 'usr_kemi'],
    state: 'ended',
    more: { views: 330 },
    days: 0,
    from: 0,
    at: now - 26 * HOUR,
    hours: 4,
    input: {
      title: 'Thrift and Tunes',
      categorySlug: 'music',
      description: 'Racks of second-hand finds, a live band and small chops.',
      venue: lagosVenue('Garden Yard', '20 Bode Thomas Street, Surulere'),
      capacity: 60,
      ticketTypes: [ticket({ id: 'tt_thrift', name: 'Entry', price: 2_500, quantity: 60 })],
    },
  });
  add('evt_fx_settled', {
    slug: 'logo-clinic',
    by: ['seller', 'usr_adaeze'],
    state: 'ended',
    more: { views: 205 },
    days: -12,
    from: 14,
    hours: 3,
    input: {
      title: 'Logo Clinic',
      categorySlug: 'workshops',
      description: 'Bring a logo that isn’t working and leave with three ways to fix it.',
      venue: lagosVenue('The Zone', '12 Gbagada Expressway, Gbagada'),
      capacity: 25,
      ticketTypes: [ticket({ id: 'tt_logo', name: 'Seat', price: 4_000, quantity: 25 })],
    },
  });
  add('evt_fx_no_show', {
    slug: 'rooftop-karaoke',
    by: ['seller', 'usr_funmi'],
    state: 'ended',
    more: { views: 96 },
    days: -4,
    from: 18,
    hours: 3,
    input: {
      title: 'Rooftop Karaoke',
      categorySlug: 'music',
      description: 'Sing badly with good people, on a roof in Yaba.',
      venue: lagosVenue('Freedom Hall roof', '4 Herbert Macaulay Way, Yaba'),
      capacity: 30,
      ticketTypes: [ticket({ id: 'tt_karaoke', name: 'Entry', price: 2_000, quantity: 30 })],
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
    more: Pick<SeedSale, 'source' | 'contacts' | 'answers'> = {},
  ): SeedSale => ({
    eventId,
    ticketTypeId,
    quantity,
    agoDays,
    buyerId,
    name,
    ticketIds,
    ...more,
  });
  const sources = ['Nexa', 'Instagram', 'WhatsApp', 'Nexa', 'X'];
  const sizes = ['Small', 'Medium', 'Large'];
  const guests = 'Bola Yusuf Ada Ikenna Hauwa Dami Chioma Segun Zainab Uche'.split(' ');
  const sales: SeedSale[] = [
    sale('evt_fx_design_night', 'tt_design_regular', 2, 3, 'usr_chidi', 'Chidi Nwosu', [
      'tkt_fx_chidi_1',
      'tkt_fx_chidi_2',
    ]),
    ...guests.map((g, i) =>
      sale(
        'evt_fx_design_night',
        'tt_design_regular',
        (i % 4) + 1,
        12 - i,
        `usr_fx_g${i}`,
        g,
        undefined,
        { source: sources[i % 5] },
      ),
    ),
    ...guests.map((g, i) => sale('evt_fx_summit', 'tt_summit', 2, 9 - (i % 6), `usr_fx_g${i}`, g)),
    sale('evt_fx_live', 'tt_poster', 1, 4, 'usr_chidi', 'Chidi Nwosu', ['tkt_fx_chidi_live'], {
      contacts: true,
      answers: { q_poster_shirt: 'Large' },
      source: 'Instagram',
    }),
    ...guests.map((g, i) =>
      sale(
        'evt_fx_live',
        i < 7 ? 'tt_poster' : 'tt_poster_vip',
        i % 3 === 0 ? 2 : 1,
        6 - (i % 5),
        `usr_fx_g${i}`,
        g,
        undefined,
        { answers: { q_poster_shirt: sizes[i % 3]! }, source: sources[i % 5] },
      ),
    ),
    sale('evt_fx_online_now', 'tt_ama', 1, 2, 'usr_chidi', 'Chidi Nwosu', ['tkt_fx_chidi_now']),
    sale('evt_fx_yesterday', 'tt_thrift', 1, 5, 'usr_chidi', 'Chidi Nwosu', [
      'tkt_fx_chidi_yesterday',
    ]),
    ...guests
      .slice(0, 6)
      .map((g, i) => sale('evt_fx_yesterday', 'tt_thrift', 2, 4, `usr_fx_g${i}`, g)),
    sale('evt_fx_postponed', 'tt_film', 1, 6, 'usr_chidi', 'Chidi Nwosu', ['tkt_fx_chidi_film']),
    sale('evt_fx_postponed', 'tt_film', 3, 6, 'usr_fx_g2', 'Ada'),
    ...guests
      .slice(0, 8)
      .map((g, i) =>
        sale('evt_fx_settled', 'tt_logo', 1, 18, `usr_fx_g${i}`, g, [`tkt_fx_logo_${i}`]),
      ),
    ...guests
      .slice(0, 4)
      .map((g, i) => sale('evt_fx_no_show', 'tt_karaoke', 1, 8, `usr_fx_g${i}`, g)),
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
  // Who got in. At the live event one ticket let two people in, on two phones without network.
  const scans: SeedScan[] = [
    ...guests.slice(0, 6).map((_, i) => ({
      eventId: 'evt_fx_live',
      nth: 1,
      at: now - (55 - i * 6) * MINUTE,
      device: i % 2 ? 'Tunde’s phone' : 'Front door',
      ...(i === 2 ? { again: { at: now - 30 * MINUTE, device: 'Side door' } } : {}),
    })),
    {
      eventId: 'evt_fx_yesterday',
      ticketId: 'tkt_fx_chidi_yesterday',
      at: now - 25.5 * HOUR,
      device: 'Front door',
    },
    ...guests.slice(0, 7).map((_, i) => ({
      eventId: 'evt_fx_yesterday',
      at: now - (25 * HOUR - i * 4 * MINUTE),
      device: 'Front door',
    })),
    { eventId: 'evt_fx_past', ticketId: 'tkt_fx_chidi_past', at: now - 25 * DAY, device: 'Door' },
    ...guests.slice(0, 7).map((_, i) => ({
      eventId: 'evt_fx_settled',
      ticketId: `tkt_fx_logo_${i}`,
      at: lagosAt(now, -12, 14) + i * 5 * MINUTE,
      device: 'Front door',
    })),
  ];
  const updates: UpdateRecord[] = [
    {
      id: 'upd_fx_design',
      eventId: 'evt_fx_design_night',
      kind: 'message',
      title: 'Message from the organiser',
      message:
        'Portfolio reviews start at 7 pm. Put your three best pieces first, and bring a pen.',
      at: now - 30 * HOUR,
    },
    {
      id: 'upd_fx_live',
      eventId: 'evt_fx_live',
      kind: 'message',
      title: 'Message from the organiser',
      message: 'Parking is behind the bakery. Wear something you don’t mind getting ink on.',
      at: now - 5 * HOUR,
    },
    {
      id: 'upd_fx_film',
      eventId: 'evt_fx_postponed',
      kind: 'postponed',
      title: 'The date is changing',
      message:
        'Rain is forecast all evening, so we’re choosing a new date.\n\nYour ticket stays valid and we’ll tell you the new date. You can also get your money back.',
      at: now - 3 * DAY,
    },
  ];
  const review = (i: number, rating: number, comment: string | null): ReviewRecord => ({
    id: `erv_fx_${i}`,
    eventId: 'evt_fx_settled',
    ticketId: `tkt_fx_logo_${i}`,
    userId: `usr_fx_g${i}`,
    rating,
    comment,
    at: now - (10 - i) * DAY,
  });
  const reviews = [
    review(0, 5, 'Left with a logo I’m proud of. Worth every naira.'),
    review(1, 4, 'Great tips. The room was a bit small.'),
    review(2, 5, null),
  ];
  const staff: StaffRecord[] = [
    {
      id: 'stf_fx_tunde',
      eventId: 'evt_fx_live',
      userId: 'usr_tunde',
      phone: null,
      addedAt: now - 2 * DAY,
    },
    {
      id: 'stf_fx_phone',
      eventId: 'evt_fx_live',
      userId: null,
      phone: '+2348061234567',
      addedAt: now - DAY,
    },
  ];
  /** Nexa let Adaeze skip the track record (never the identity, age, account or debt checks). */
  const trusted = ['usr_adaeze'];
  return { events, sales, promos, groups, scans, updates, reviews, staff, trusted };
}
