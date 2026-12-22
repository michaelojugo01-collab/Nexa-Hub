import {
  SERVICE_AREA_MAX,
  SERVICE_CHOICE_MAX_LENGTH,
  SERVICE_CHOICES_MAX,
  SERVICE_DELIVERY_DAYS_MAX,
  SERVICE_DELIVERY_DAYS_MIN,
  SERVICE_GALLERY_MAX,
  SERVICE_INCLUDE_MAX_LENGTH,
  SERVICE_INCLUDES_MAX,
  SERVICE_MEETING_NOTE_MAX,
  SERVICE_PACKAGE_NAME_MAX,
  SERVICE_PACKAGES_MAX,
  SERVICE_QUESTION_MAX_LENGTH,
  SERVICE_QUESTION_MIN_LENGTH,
  SERVICE_QUESTIONS_MAX,
  SERVICE_REVISIONS_MAX,
  type RequirementKind,
  type RequirementQuestion,
  type ServiceCategory,
  type ServiceDetails,
  type ServiceFormat,
  type ServicePackage,
  type ServiceUpdate,
} from '@nexa/api-contract';

import { platformFeeKobo } from '../orders/fees';

/**
 * R9 service listings (proposed): packages, the requirements form and the format, kept on the
 * product record (`ProductRecord.service`). Every limit is R9-D10 (defaults, not final); the
 * app shows them and the server refuses anything outside them.
 */

export const SERVICE_MIN_PRICE_KOBO = 10_000; // ₦100
export const SERVICE_MAX_PRICE_KOBO = 50_000_000; // ₦500,000

export type ServicePackageRecord = {
  id: string;
  name: string;
  priceKobo: number;
  deliveryDays: number;
  revisions: number;
  includes: string[];
  retainer: boolean;
};

export type ServiceRecord = {
  format: ServiceFormat;
  packages: ServicePackageRecord[];
  requirements: RequirementQuestion[];
  meetingNote: string | null;
  area: string | null;
  /** Gallery uploads (kind `cover`), in order; the first is the cover. */
  galleryAssetIds: string[];
};

/** Service categories (general, then the campus group; R7 isn't built, so no student badge). */
export const serviceCategories: ServiceCategory[] = [
  {
    slug: 'design-services',
    name: 'Design',
    description: 'Logos, flyers, social media graphics and brand kits.',
    group: 'general',
  },
  {
    slug: 'writing-services',
    name: 'Writing and editing',
    description: 'CVs, cover letters, copy, proofreading and editing.',
    group: 'general',
  },
  {
    slug: 'video-services',
    name: 'Video and photo editing',
    description: 'Short videos, reels, photo retouching.',
    group: 'general',
  },
  {
    slug: 'coaching-services',
    name: 'Coaching and consulting',
    description: 'One-to-one sessions, reviews and audits.',
    group: 'general',
  },
  {
    slug: 'tech-services',
    name: 'Tech and websites',
    description: 'Websites, store setup, spreadsheets and small apps.',
    group: 'general',
  },
  {
    slug: 'social-services',
    name: 'Social media management',
    description: 'Posting, captions and growing a page.',
    group: 'general',
  },
  {
    slug: 'campus-tutoring',
    name: 'Tutoring',
    description: 'Course tutoring and exam prep with fellow students.',
    group: 'campus',
  },
  {
    slug: 'campus-beauty',
    name: 'Hair, nails and makeup',
    description: 'Braids, nails and makeup on or near campus.',
    group: 'campus',
  },
  {
    slug: 'campus-errands',
    name: 'Typing, printing and errands',
    description: 'Typing assignments, printing and running small errands.',
    group: 'campus',
  },
];

export function serviceCategory(slug: string | null | undefined) {
  return serviceCategories.find((c) => c.slug === slug) ?? null;
}

export const isCampus = (slug: string | null | undefined) =>
  serviceCategory(slug)?.group === 'campus';

/** In-person services: how to meet safely (words to confirm with the owner). */
const SAFETY_TIPS = [
  'Meet somewhere public or busy the first time, in daylight if you can.',
  'Tell a friend where you’re going and when you’ll be back.',
  'Pay only through Nexa. Your money is held until you approve the work.',
  'If something feels wrong, leave. You can report a problem from the order.',
] as const;

const FORMAT_LABEL: Record<ServiceFormat, string> = {
  files: 'Delivered as files',
  live_online: 'Live online session',
  in_person: 'In person',
  ongoing: 'Ongoing work',
};

export function formatLabel(format: ServiceFormat) {
  return FORMAT_LABEL[format];
}

export function deliveryLabel(days: number) {
  return days === 1 ? 'Delivered in 1 day' : `Delivered in ${days} days`;
}

export function revisionsLabel(revisions: number) {
  return revisions === 0
    ? 'No revisions'
    : revisions === 1
      ? '1 revision'
      : `${revisions} revisions`;
}

export function freshService(): ServiceRecord {
  return {
    format: 'files',
    packages: [],
    requirements: [],
    meetingNote: null,
    area: null,
    galleryAssetIds: [],
  };
}

export function packageView(p: ServicePackageRecord, owner: boolean): ServicePackage {
  return {
    id: p.id,
    name: p.name,
    price: { amountKobo: p.priceKobo, currency: 'NGN' },
    deliveryDays: p.deliveryDays,
    deliveryLabel: p.retainer
      ? `${deliveryLabel(p.deliveryDays)}, every month`
      : deliveryLabel(p.deliveryDays),
    revisions: p.revisions,
    revisionsLabel: revisionsLabel(p.revisions),
    includes: [...p.includes],
    retainer: p.retainer,
    youReceive: owner
      ? { amountKobo: p.priceKobo - platformFeeKobo(p.priceKobo), currency: 'NGN' }
      : null,
  };
}

export function serviceView(
  s: ServiceRecord,
  categorySlug: string | null,
  owner: boolean,
  /** Owner only: the uploaded images (id and address), in order. */
  gallery: NonNullable<ServiceDetails['gallery']> = [],
  bookingOpen = true,
): ServiceDetails {
  return {
    format: s.format,
    formatLabel: formatLabel(s.format),
    packages: s.packages.map((p) => packageView(p, owner)),
    requirements: s.requirements.map((q) => ({ ...q, options: [...q.options] })),
    meetingNote: s.format === 'live_online' ? s.meetingNote : null,
    area: s.format === 'in_person' ? s.area : null,
    campus: isCampus(categorySlug),
    booking: {
      open: bookingOpen,
      message: bookingOpen
        ? null
        : 'Booking opens soon. You can look around and message the seller for now.',
    },
    safetyTips: s.format === 'in_person' ? [...SAFETY_TIPS] : [],
    ...(owner ? { gallery } : {}),
  };
}

/** The lowest package price (cards show "From ₦X" when packages differ). */
export function lowestPackage(s: ServiceRecord) {
  // One-off prices first: a monthly price is only shown when it is all there is.
  const oneOff = s.packages.filter((p) => !p.retainer);
  const prices = (oneOff.length ? oneOff : s.packages).map((p) => p.priceKobo);
  if (prices.length === 0) return null;
  const lowest = Math.min(...prices);
  return { lowestKobo: lowest, priceFrom: new Set(prices).size > 1 };
}

type Problem = { code: string; message: string };
const problem = (code: string, message: string): Problem => ({ code, message });

const FORMATS: ServiceFormat[] = ['files', 'live_online', 'in_person', 'ongoing'];
const KINDS: RequirementKind[] = ['short_text', 'long_text', 'choice', 'file'];

/**
 * Checks a PATCH's `service` part against R9-D10. Null when fine. `retainersOn` gates the
 * retainer package (Part B; one per service, R9-D12).
 */
export function servicePatchProblem(
  body: ServiceUpdate,
  options: { retainersOn: boolean; galleryReady: (assetId: string) => boolean },
): Problem | null {
  if (body.format !== undefined && !FORMATS.includes(body.format)) {
    return problem('VALIDATION_ERROR', 'Choose how you deliver this service.');
  }
  if (body.packages !== undefined) {
    if (!Array.isArray(body.packages) || body.packages.length > SERVICE_PACKAGES_MAX) {
      return problem('VALIDATION_ERROR', 'Offer 1 to 3 packages.');
    }
    const names = new Set<string>();
    let retainers = 0;
    for (const p of body.packages) {
      const name = (p?.name ?? '').trim();
      if (!name || name.length > SERVICE_PACKAGE_NAME_MAX) {
        return problem('VALIDATION_ERROR', 'Give each package a name of up to 30 characters.');
      }
      if (names.has(name.toLowerCase())) {
        return problem('VALIDATION_ERROR', 'Give each package a different name.');
      }
      names.add(name.toLowerCase());
      const kobo = p.price?.amountKobo;
      if (!Number.isSafeInteger(kobo) || p.price?.currency !== 'NGN') {
        return problem('VALIDATION_ERROR', 'Prices are whole kobo in NGN.');
      }
      if (kobo < SERVICE_MIN_PRICE_KOBO) {
        return problem('PRICE_TOO_LOW', 'The minimum price is ₦100.');
      }
      if (kobo > SERVICE_MAX_PRICE_KOBO) {
        return problem('PRICE_TOO_HIGH', 'The highest price for a package is ₦500,000.');
      }
      if (
        !Number.isInteger(p.deliveryDays) ||
        p.deliveryDays < SERVICE_DELIVERY_DAYS_MIN ||
        p.deliveryDays > SERVICE_DELIVERY_DAYS_MAX
      ) {
        return problem('VALIDATION_ERROR', 'Delivery time is 1 to 30 days.');
      }
      if (
        !Number.isInteger(p.revisions) ||
        p.revisions < 0 ||
        p.revisions > SERVICE_REVISIONS_MAX
      ) {
        return problem('VALIDATION_ERROR', 'Offer 0 to 5 revisions.');
      }
      if (
        !Array.isArray(p.includes) ||
        p.includes.length > SERVICE_INCLUDES_MAX ||
        p.includes.some(
          (line) =>
            typeof line !== 'string' || !line.trim() || line.length > SERVICE_INCLUDE_MAX_LENGTH,
        )
      ) {
        return problem('VALIDATION_ERROR', 'List up to 8 things included, 80 characters each.');
      }
      if (p.retainer) {
        if (!options.retainersOn) {
          return problem('RETAINERS_UNAVAILABLE', 'Monthly retainers aren’t available yet.');
        }
        retainers++;
      }
    }
    if (retainers > 1) {
      return problem('VALIDATION_ERROR', 'Only one package can be a monthly retainer.');
    }
  }
  if (body.requirements !== undefined) {
    if (!Array.isArray(body.requirements) || body.requirements.length > SERVICE_QUESTIONS_MAX) {
      return problem('VALIDATION_ERROR', 'Ask up to 10 questions.');
    }
    for (const q of body.requirements) {
      if (!q || !KINDS.includes(q.kind)) {
        return problem('VALIDATION_ERROR', 'Choose a type for each question.');
      }
      const prompt = (q.prompt ?? '').trim();
      if (
        prompt.length < SERVICE_QUESTION_MIN_LENGTH ||
        prompt.length > SERVICE_QUESTION_MAX_LENGTH
      ) {
        return problem('VALIDATION_ERROR', 'Write each question in 3 to 200 characters.');
      }
      if (q.kind === 'choice') {
        const options = (q.options ?? []).map((o) => (typeof o === 'string' ? o.trim() : ''));
        if (
          options.length < 2 ||
          options.length > SERVICE_CHOICES_MAX ||
          options.some((o) => !o || o.length > SERVICE_CHOICE_MAX_LENGTH)
        ) {
          return problem('VALIDATION_ERROR', 'A choice question has 2 to 6 choices.');
        }
        if (new Set(options.map((o) => o.toLowerCase())).size !== options.length) {
          return problem('VALIDATION_ERROR', 'Give each choice a different name.');
        }
      }
    }
  }
  if (
    body.meetingNote !== undefined &&
    body.meetingNote !== null &&
    body.meetingNote.length > SERVICE_MEETING_NOTE_MAX
  ) {
    return problem('VALIDATION_ERROR', 'Keep the session note to 200 characters.');
  }
  if (body.area !== undefined && body.area !== null && body.area.length > SERVICE_AREA_MAX) {
    return problem('VALIDATION_ERROR', 'Keep the area to 80 characters.');
  }
  if (body.galleryAssetIds !== undefined) {
    if (
      !Array.isArray(body.galleryAssetIds) ||
      body.galleryAssetIds.length > SERVICE_GALLERY_MAX ||
      new Set(body.galleryAssetIds).size !== body.galleryAssetIds.length
    ) {
      return problem('VALIDATION_ERROR', 'Add up to 5 gallery images.');
    }
    if (body.galleryAssetIds.some((id) => !options.galleryReady(id))) {
      return problem('ASSET_NOT_READY', 'That image hasn’t finished uploading.');
    }
  }
  return null;
}

/** Applies a checked PATCH. Package and question ids are kept when sent, minted otherwise. */
export function applyServicePatch(
  s: ServiceRecord,
  body: ServiceUpdate,
  newId: (prefix: string) => string,
) {
  if (body.format !== undefined) s.format = body.format;
  if (body.packages !== undefined) {
    const known = new Set(s.packages.map((p) => p.id));
    s.packages = body.packages.map((p) => ({
      id: p.id && known.has(p.id) ? p.id : newId('pkg'),
      name: p.name.trim(),
      priceKobo: p.price.amountKobo,
      deliveryDays: p.deliveryDays,
      revisions: p.revisions,
      includes: p.includes.map((line) => line.trim()),
      retainer: !!p.retainer,
    }));
  }
  if (body.requirements !== undefined) {
    const known = new Set(s.requirements.map((q) => q.id));
    s.requirements = body.requirements.map((q) => ({
      id: q.id && known.has(q.id) ? q.id : newId('rq'),
      kind: q.kind,
      prompt: q.prompt.trim(),
      required: !!q.required,
      options: q.kind === 'choice' ? (q.options ?? []).map((o) => o.trim()) : [],
      multiple: q.kind === 'choice' ? !!q.multiple : false,
    }));
  }
  if (body.meetingNote !== undefined) s.meetingNote = body.meetingNote?.trim() || null;
  if (body.area !== undefined) s.area = body.area?.trim() || null;
  if (body.galleryAssetIds !== undefined) s.galleryAssetIds = [...body.galleryAssetIds];
}

/** What still stops a service from publishing (null when ready). */
export function servicePublishProblem(
  s: ServiceRecord,
  categorySlug: string | null,
): Problem | null {
  if (!serviceCategory(categorySlug)) {
    return problem('VALIDATION_ERROR', 'Choose a service category.');
  }
  if (s.packages.length === 0) {
    return problem('VALIDATION_ERROR', 'Add at least one package with a price.');
  }
  if (s.galleryAssetIds.length === 0) {
    return problem('COVER_REQUIRED', 'Add at least one gallery image.');
  }
  if (s.format === 'in_person' && !s.area) {
    return problem('VALIDATION_ERROR', 'Say the area where you meet buyers.');
  }
  return null;
}
