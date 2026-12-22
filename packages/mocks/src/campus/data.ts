import type {
  Campus,
  CampusType,
  Category,
  PickupPoint,
  PickupPointKind,
} from '@nexa/api-contract';

/**
 * R7 seed data (proposed): campuses, pickup points, the campus service categories and the
 * campus keyword list. Shaped for the full national list later (one row per campus). Every
 * email domain is UNCONFIRMED: student addresses often use a different subdomain from staff
 * ones, so the admin team checks each before marking it confirmed.
 */

export type CampusSeed = {
  id: string;
  name: string;
  shortName: string;
  city: string;
  /** Campuses with the same key count as "nearby" (same city). */
  cityKey: string;
  state: string;
  type: CampusType;
  domains: string[];
};

const u = (
  id: string,
  name: string,
  shortName: string,
  city: string,
  cityKey: string,
  state: string,
  domains: string[],
  type: CampusType = 'university',
): CampusSeed => ({ id, name, shortName, city, cityKey, state, type, domains });

export const CAMPUS_SEEDS: CampusSeed[] = [
  // South West
  u('cmp_unilag', 'University of Lagos', 'UNILAG', 'Akoka, Lagos', 'lagos', 'lagos', [
    'unilag.edu.ng',
    'live.unilag.edu.ng',
  ]),
  u('cmp_lasu', 'Lagos State University', 'LASU', 'Ojo, Lagos', 'lagos', 'lagos', [
    'lasu.edu.ng',
    'st.lasu.edu.ng',
  ]),
  u(
    'cmp_yabatech',
    'Yaba College of Technology',
    'YABATECH',
    'Yaba, Lagos',
    'lagos',
    'lagos',
    ['yabatech.edu.ng'],
    'polytechnic',
  ),
  u(
    'cmp_fceakoka',
    'Federal College of Education (Technical), Akoka',
    'FCE Akoka',
    'Akoka, Lagos',
    'lagos',
    'lagos',
    ['fceakoka.edu.ng'],
    'college_of_education',
  ),
  u('cmp_ui', 'University of Ibadan', 'UI', 'Ibadan, Oyo', 'ibadan', 'oyo', [
    'ui.edu.ng',
    'stu.ui.edu.ng',
  ]),
  u(
    'cmp_polyibadan',
    'The Polytechnic, Ibadan',
    'Poly Ibadan',
    'Ibadan, Oyo',
    'ibadan',
    'oyo',
    ['polyibadan.edu.ng'],
    'polytechnic',
  ),
  u(
    'cmp_lautech',
    'Ladoke Akintola University of Technology',
    'LAUTECH',
    'Ogbomoso, Oyo',
    'ogbomoso',
    'oyo',
    ['lautech.edu.ng', 'student.lautech.edu.ng'],
  ),
  u('cmp_oau', 'Obafemi Awolowo University', 'OAU', 'Ile-Ife, Osun', 'ile-ife', 'osun', [
    'oauife.edu.ng',
    'student.oauife.edu.ng',
  ]),
  u('cmp_futa', 'Federal University of Technology, Akure', 'FUTA', 'Akure, Ondo', 'akure', 'ondo', [
    'futa.edu.ng',
  ]),
  u('cmp_covenant', 'Covenant University', 'Covenant', 'Ota, Ogun', 'ota', 'ogun', [
    'covenantuniversity.edu.ng',
    'stu.cu.edu.ng',
  ]),
  u('cmp_babcock', 'Babcock University', 'Babcock', 'Ilishan-Remo, Ogun', 'ilishan', 'ogun', [
    'babcock.edu.ng',
    'student.babcock.edu.ng',
  ]),
  u(
    'cmp_ilaro',
    'Federal Polytechnic, Ilaro',
    'Poly Ilaro',
    'Ilaro, Ogun',
    'ilaro',
    'ogun',
    ['federalpolyilaro.edu.ng'],
    'polytechnic',
  ),
  // North Central
  u('cmp_unilorin', 'University of Ilorin', 'UNILORIN', 'Ilorin, Kwara', 'ilorin', 'kwara', [
    'unilorin.edu.ng',
    'students.unilorin.edu.ng',
  ]),
  u('cmp_kwasu', 'Kwara State University', 'KWASU', 'Malete, Kwara', 'ilorin', 'kwara', [
    'kwasu.edu.ng',
  ]),
  u('cmp_uniabuja', 'University of Abuja', 'UNIABUJA', 'Gwagwalada, Abuja', 'abuja', 'fct', [
    'uniabuja.edu.ng',
  ]),
  u('cmp_unijos', 'University of Jos', 'UNIJOS', 'Jos, Plateau', 'jos', 'plateau', [
    'unijos.edu.ng',
  ]),
  u(
    'cmp_futminna',
    'Federal University of Technology, Minna',
    'FUTMINNA',
    'Minna, Niger',
    'minna',
    'niger',
    ['futminna.edu.ng', 'st.futminna.edu.ng'],
  ),
  // North West and North East
  u('cmp_abu', 'Ahmadu Bello University', 'ABU', 'Zaria, Kaduna', 'zaria', 'kaduna', [
    'abu.edu.ng',
  ]),
  u(
    'cmp_kadpoly',
    'Kaduna Polytechnic',
    'Kaduna Poly',
    'Kaduna',
    'kaduna',
    'kaduna',
    ['kadunapolytechnic.edu.ng'],
    'polytechnic',
  ),
  u('cmp_buk', 'Bayero University Kano', 'BUK', 'Kano', 'kano', 'kano', ['buk.edu.ng']),
  u('cmp_unimaid', 'University of Maiduguri', 'UNIMAID', 'Maiduguri, Borno', 'maiduguri', 'borno', [
    'unimaid.edu.ng',
  ]),
  // South East
  u('cmp_unn', 'University of Nigeria, Nsukka', 'UNN', 'Nsukka, Enugu', 'nsukka', 'enugu', [
    'unn.edu.ng',
  ]),
  u('cmp_unizik', 'Nnamdi Azikiwe University', 'UNIZIK', 'Awka, Anambra', 'awka', 'anambra', [
    'unizik.edu.ng',
    'stu.unizik.edu.ng',
  ]),
  u(
    'cmp_futo',
    'Federal University of Technology, Owerri',
    'FUTO',
    'Owerri, Imo',
    'owerri',
    'imo',
    ['futo.edu.ng'],
  ),
  u(
    'cmp_nekede',
    'Federal Polytechnic Nekede',
    'Poly Nekede',
    'Owerri, Imo',
    'owerri',
    'imo',
    ['fpno.edu.ng'],
    'polytechnic',
  ),
  u(
    'cmp_alvan',
    'Alvan Ikoku Federal College of Education',
    'Alvan Ikoku',
    'Owerri, Imo',
    'owerri',
    'imo',
    ['alvanikoku.edu.ng'],
    'college_of_education',
  ),
  // South South
  u('cmp_uniben', 'University of Benin', 'UNIBEN', 'Benin City, Edo', 'benin', 'edo', [
    'uniben.edu',
    'uniben.edu.ng',
  ]),
  u(
    'cmp_auchi',
    'Auchi Polytechnic',
    'Auchi Poly',
    'Auchi, Edo',
    'auchi',
    'edo',
    ['auchipoly.edu.ng'],
    'polytechnic',
  ),
  u(
    'cmp_uniport',
    'University of Port Harcourt',
    'UNIPORT',
    'Choba, Rivers',
    'port-harcourt',
    'rivers',
    ['uniport.edu.ng'],
  ),
  u(
    'cmp_unical',
    'University of Calabar',
    'UNICAL',
    'Calabar, Cross River',
    'calabar',
    'cross-river',
    ['unical.edu.ng'],
  ),
  u('cmp_uniuyo', 'University of Uyo', 'UNIUYO', 'Uyo, Akwa Ibom', 'uyo', 'akwa-ibom', [
    'uniuyo.edu.ng',
  ]),
];

type PointSeed = [id: string, name: string, kind: PickupPointKind, hours: string | null];

/** Public places only (gates, faculties, libraries, student centres). Never hostels or rooms. */
const POINTS: Record<string, PointSeed[]> = {
  cmp_unilag: [
    ['pp_unilag_main_gate', 'Main gate (by the bus stop)', 'gate', 'Daytime, 8am–6pm'],
    ['pp_unilag_library', 'University library entrance', 'library', 'Weekdays, 9am–5pm'],
    ['pp_unilag_sub', 'Student union building (SUB)', 'student_centre', 'Daytime, 9am–7pm'],
    ['pp_unilag_engineering', 'Faculty of Engineering car park', 'faculty', 'Weekdays, 8am–5pm'],
  ],
  cmp_lasu: [
    ['pp_lasu_main_gate', 'Main gate, Ojo', 'gate', 'Daytime, 8am–6pm'],
    ['pp_lasu_library', 'Main library', 'library', 'Weekdays, 9am–5pm'],
  ],
  cmp_yabatech: [
    ['pp_yabatech_gate', 'Main gate, Herbert Macaulay Way', 'gate', 'Daytime, 8am–6pm'],
    ['pp_yabatech_sug', 'Student centre', 'student_centre', 'Daytime, 9am–6pm'],
  ],
  cmp_ui: [
    ['pp_ui_main_gate', 'Main gate', 'gate', 'Daytime, 8am–6pm'],
    ['pp_ui_kdl', 'Kenneth Dike Library', 'library', 'Weekdays, 9am–5pm'],
    ['pp_ui_sub', 'Student union building', 'student_centre', 'Daytime, 9am–7pm'],
  ],
  cmp_oau: [
    ['pp_oau_main_gate', 'Main gate', 'gate', 'Daytime, 8am–6pm'],
    ['pp_oau_sub', 'Student union building', 'student_centre', 'Daytime, 9am–7pm'],
  ],
  cmp_unn: [
    ['pp_unn_gate', 'Main gate', 'gate', 'Daytime, 8am–6pm'],
    ['pp_unn_library', 'Nnamdi Azikiwe Library', 'library', 'Weekdays, 9am–5pm'],
  ],
};

/** Campuses without hand-written points get a main gate and the library (mock). */
function defaultPoints(seed: CampusSeed): PointSeed[] {
  const key = seed.id.replace('cmp_', '');
  return [
    [`pp_${key}_main_gate`, 'Main gate', 'gate', 'Daytime, 8am–6pm'],
    [`pp_${key}_library`, 'Main library', 'library', 'Weekdays, 9am–5pm'],
  ];
}

export type PickupPointRecord = PickupPoint & {
  /** The suggesting seller's store slug (for the admin team). */
  suggestedBy: string | null;
  /** The suggesting seller: only they see the point before it is approved. */
  suggestedByUserId?: string;
  note: string | null;
};

export function freshPickupPoints(): Record<string, PickupPointRecord> {
  const out: Record<string, PickupPointRecord> = {};
  for (const seed of CAMPUS_SEEDS) {
    for (const [id, name, kind, hours] of POINTS[seed.id] ?? defaultPoints(seed)) {
      out[id] = {
        id,
        campusId: seed.id,
        name,
        kind,
        hours,
        status: 'approved',
        suggestedBy: null,
        note: null,
      };
    }
  }
  return out;
}

export type CampusRecord = CampusSeed & {
  domainStatus: Record<string, boolean>;
  version: number;
};

export function freshCampuses(): Record<string, CampusRecord> {
  return Object.fromEntries(
    CAMPUS_SEEDS.map((s) => [
      s.id,
      {
        ...s,
        domains: [...s.domains],
        domainStatus: Object.fromEntries(s.domains.map((d) => [d, false])),
        version: 1,
      },
    ]),
  );
}

export function stateName(slug: string) {
  if (slug === 'fct') return 'FCT (Abuja)';
  return slug
    .split('-')
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join(' ');
}

export function campusView(c: CampusRecord, withDomains = false): Campus {
  return {
    id: c.id,
    name: c.name,
    shortName: c.shortName,
    city: c.city,
    state: c.state,
    stateName: stateName(c.state),
    type: c.type,
    logoUrl: null,
    ...(withDomains
      ? {
          emailDomains: c.domains.map((domain) => ({
            domain,
            confirmed: !!c.domainStatus[domain],
          })),
        }
      : {}),
  };
}

// ── Campus services (proposed): one group, seven sub-categories ─────────────────────────

export const CAMPUS_SERVICES_GROUP = 'campus-services';

export const CAMPUS_SERVICE_CATEGORIES: (Category & { group: string; description: string })[] = [
  {
    id: 'cat_cs_tutoring',
    slug: 'campus-tutoring',
    name: 'Tutoring',
    group: CAMPUS_SERVICES_GROUP,
    description: 'Lessons and study help from students who know the course.',
  },
  {
    id: 'cat_cs_typing',
    slug: 'campus-typing-printing',
    name: 'Typing and printing',
    group: CAMPUS_SERVICES_GROUP,
    description: 'Typing, formatting, printing and binding.',
  },
  {
    id: 'cat_cs_cv',
    slug: 'campus-cv-writing',
    name: 'CV writing',
    group: CAMPUS_SERVICES_GROUP,
    description: 'CVs, cover letters and LinkedIn profiles.',
  },
  {
    id: 'cat_cs_photo',
    slug: 'campus-photography',
    name: 'Photography',
    group: CAMPUS_SERVICES_GROUP,
    description: 'Portraits, events and convocation shoots.',
  },
  {
    id: 'cat_cs_tailoring',
    slug: 'campus-tailoring',
    name: 'Tailoring',
    group: CAMPUS_SERVICES_GROUP,
    description: 'Sewing, fitting and alterations.',
  },
  {
    id: 'cat_cs_hair',
    slug: 'campus-hair',
    name: 'Hair',
    group: CAMPUS_SERVICES_GROUP,
    description: 'Braids, barbing, wigs and styling.',
  },
  {
    id: 'cat_cs_errands',
    slug: 'campus-errands',
    name: 'Errands',
    group: CAMPUS_SERVICES_GROUP,
    description: 'Deliveries, queues and help around campus.',
  },
];

export const CAMPUS_SERVICES_CATEGORY: Category & { group: null; description: string } = {
  id: 'cat_campus_services',
  slug: CAMPUS_SERVICES_GROUP,
  name: 'Campus services',
  group: null,
  description: 'Skills from students on your campus.',
};

export const isCampusServiceCategory = (slug: string | null | undefined) =>
  !!slug &&
  (slug === CAMPUS_SERVICES_GROUP || CAMPUS_SERVICE_CATEGORIES.some((c) => c.slug === slug));

// ── Campus keyword list (decision R7-4, PLACEHOLDER until the owner confirms) ──────────

export const CAMPUS_BLOCK_KEYWORDS = [
  'ghostwriting',
  'project writing',
  'thesis writing',
  'seminar writing',
  'assignment writing',
  'write your project',
  'do your assignment',
  'leaked questions',
  'leaked paper',
  'exam expo',
  'expo questions',
  'expo answers',
  'waec expo',
  'neco expo',
  'jamb runs',
  'post-utme expo',
  'write exam for you',
  'sorting',
] as const;

export const CAMPUS_FLAG_KEYWORDS = [
  'expo',
  'runs',
  'assignment help',
  'project help',
  'thesis help',
  'proposal writing',
  'chapter one',
  'term paper',
  'siwes report writing',
  'it report writing',
  'cbt answers',
  'exam help',
] as const;

/** Short meetup tips for campus pickup (the server's words). */
export const CAMPUS_SAFETY_TIPS = [
  'Meet at the pickup point in daylight, where other people are around.',
  'Check the item before you share your pickup code.',
  'Never pay outside Nexa. Your money is held until you confirm.',
  'Bring a friend if you can, and tell someone where you’re going.',
];

export const BOOKING_SOON = 'Booking opens soon. Follow the seller to hear when it does.';
/** A campus service whose seller's student check has lapsed (proposed words). */
export const BOOKING_PAUSED =
  'This seller isn’t taking bookings right now. Follow them to hear when they do.';
export const ORIGINAL_WORK_RULE =
  'I made this myself, or I have the right to sell it. It isn’t someone else’s coursework or an exam paper.';
export const STUDENT_PRIVACY_NOTE =
  'We use your school email only to check you’re a student. We never show it. ID photos are seen only by our team and deleted 90 days after the check.';
