import type {
  AdminStudentVerification,
  Campus,
  CampusRef,
  MyCampus,
  PickupPoint,
  ProductSummary,
  StudentBadge,
  StudentMarketplace,
  StudentMarketplaceSection,
  StudentVerification,
  StudentVerificationStatus,
} from '@nexa/api-contract';

import type { MockAuthServer, MockResult } from '../auth/server';
import { CAMPUS_FIXTURE_STORES, MOCK_OTP_CODE, STUDENT_FIXTURES } from '../fixtures';
import type { ProductRecord } from '../fixtures/products';
import { mockLog as logger } from '../log';
import type { MockPersistence } from '../persistence';
import type { PublishedEvent } from '../notifications/server';
import type { MockProductServer } from '../products/server';
import type { MockStoreServer } from '../stores/server';
import {
  BOOKING_SOON,
  CAMPUS_SAFETY_TIPS,
  CAMPUS_SERVICES_GROUP,
  STUDENT_PRIVACY_NOTE,
  campusView,
  freshCampuses,
  freshPickupPoints,
  isCampusServiceCategory,
  type CampusRecord,
  type PickupPointRecord,
} from './data';

/**
 * R7 student marketplace (all proposed, `studentMarketplace`), acting like the real server:
 * - Campuses and pickup points (public places only); "my campus" for browsing (anyone).
 * - Student verification by school email domain (code 123456 in the mock, 10 minutes, resend
 *   after 60 s) or a student ID upload reviewed by the admin team (2 working days). Verified
 *   lasts 12 months; the re-check opens 30 days before (decision R7-2).
 * - The badge exists only while verified (never decided by the app). The school email is
 *   used only here and returned masked to its owner.
 * - Under-18 (decision R7-1): the "18 or older?" answer; payouts wait for an adult's details.
 * - Campus-first order: same campus, then the same city, then everyone.
 * - Behind the flag: with it off every endpoint answers STUDENT_MARKETPLACE_UNAVAILABLE and no
 *   badge, campus or service shows anywhere.
 */

const DAY = 86_400_000;
export const STUDENT_CODE_TTL_MS = 10 * 60_000;
export const STUDENT_RESEND_MS = 60_000;
export const STUDENT_VERIFIED_FOR_MS = 365 * DAY;
export const STUDENT_RENEW_BEFORE_MS = 30 * DAY;
export const STUDENT_REVIEW_MS = 2 * DAY;
const UPLOAD_TTL_MS = 15 * 60_000;
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const UPLOAD_TYPES = ['image/jpeg', 'image/png', 'application/pdf'];

type VerificationRecord = {
  id: string;
  userId: string;
  status: Exclude<StudentVerificationStatus, 'not_started'>;
  method: 'email' | 'id_upload';
  campusId: string;
  /** The school email (owner only, masked when shown; never public). */
  email: string | null;
  adult: boolean;
  name: string;
  username: string | null;
  documents: { id: string; kind: 'student_id_front' | 'admission_letter' }[];
  submittedAt: number;
  decidedAt: number | null;
  decidedBy: AdminStudentVerification['decidedBy'];
  verifiedAt: number | null;
  rejection: string | null;
  version: number;
};

type Db = {
  campuses: Record<string, CampusRecord>;
  points: Record<string, PickupPointRecord>;
  verifications: Record<string, VerificationRecord>;
  challenges: Record<
    string,
    { email: string; campusId: string; adult: boolean; expiresAt: number; resendAt: number }
  >;
  uploads: Record<
    string,
    { userId: string; kind: 'student_id_front' | 'admission_letter'; at: number }
  >;
  myCampus: Record<string, { campusId: string | null; recent: string[] }>;
  seq: number;
};

export type MockCampusServerOptions = {
  auth: MockAuthServer;
  stores: MockStoreServer;
  products: MockProductServer;
  persistence: MockPersistence;
  flagOn?: (flag: string) => boolean;
  now?: () => number;
};

const err = (
  status: number,
  code: string,
  message: string,
  details?: Record<string, unknown>,
): MockResult<never> => ({
  status,
  body: details ? { code, message, details } : { code, message },
});
const ok = <T>(body: T, status = 200): MockResult<T> => ({ status, body });
const off = () =>
  err(404, 'STUDENT_MARKETPLACE_UNAVAILABLE', 'The student marketplace isn’t available yet.');
const noCampus = () => err(404, 'CAMPUS_NOT_FOUND', 'We couldn’t find that campus. Search again.');

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** "chidi.okafor@live.unilag.edu.ng" → "c•••@live.unilag.edu.ng". */
export function maskSchoolEmail(email: string) {
  const [local, domain] = email.split('@');
  return `${(local ?? '').slice(0, 1)}•••@${domain ?? ''}`;
}

function freshDb(now: number): Db {
  const verifications: Record<string, VerificationRecord> = {};
  STUDENT_FIXTURES.forEach((f, i) => {
    const submittedAt = now - f.agoDays * DAY;
    const decided = f.status === 'pending' ? null : submittedAt + 3_600_000;
    verifications[f.userId] = {
      id: `stv_fx_${i + 1}`,
      userId: f.userId,
      // Expired fixtures are verified records past their 12 months (expiry is computed).
      status: f.status === 'expired' ? 'verified' : f.status,
      method: f.method,
      campusId: f.campusId,
      email: f.email,
      adult: f.adult,
      name: f.name,
      username: f.username,
      documents:
        f.method === 'id_upload'
          ? [{ id: `sdoc_fx_${i + 1}_front`, kind: 'student_id_front' }]
          : [],
      submittedAt,
      decidedAt: decided,
      decidedBy:
        decided && f.method === 'id_upload'
          ? { id: 'adm_bisi', name: 'Bisi Adeyemi', role: 'support' }
          : null,
      verifiedAt: f.status === 'verified' || f.status === 'expired' ? decided : null,
      rejection: f.rejection ?? null,
      version: 1,
    };
  });
  return {
    campuses: freshCampuses(),
    points: freshPickupPoints(),
    verifications,
    challenges: {},
    uploads: {},
    myCampus: {},
    seq: 1,
  };
}

export class MockCampusServer {
  private db: Db;
  private loaded: Promise<void> | null = null;
  private readonly now: () => number;
  private flagSource: (flag: string) => boolean;

  constructor(private readonly options: MockCampusServerOptions) {
    this.now = options.now ?? (() => Date.now());
    this.db = freshDb(this.now());
    this.flagSource = (flag) => options.flagOn?.(flag) ?? false;
    options.auth.onReset(() => this.reset());
  }

  setFlagSource(flagOn: (flag: string) => boolean) {
    this.flagSource = flagOn;
  }

  on() {
    return this.flagSource('studentMarketplace');
  }

  /** Admin only: the name on a student's check. */
  studentName(userId: string) {
    return this.db.verifications[userId]?.name ?? null;
  }

  // ── Storage ───────────────────────────────────────────────────────────────

  ensureLoaded() {
    this.loaded ??= this.options.persistence
      .load()
      .then((json) => {
        if (json) this.db = { ...freshDb(this.now()), ...(JSON.parse(json) as Partial<Db>) };
      })
      .catch(() => {
        this.db = freshDb(this.now());
      });
    return this.loaded;
  }

  private async persist() {
    await this.options.persistence
      .save(JSON.stringify(this.db))
      .catch(() => logger.warn('Mock campuses could not be saved'));
  }

  async reset() {
    this.db = freshDb(this.now());
    this.loaded = Promise.resolve();
    await this.options.persistence.clear();
  }

  private id(prefix: string) {
    return `${prefix}_${(this.db.seq++).toString(36)}`;
  }

  private iso(ms: number | null) {
    return ms === null ? null : new Date(ms).toISOString();
  }

  private async user(authorization: string | undefined) {
    await this.ensureLoaded();
    const { user, error } = await this.options.auth.resolveUser(authorization);
    if (error) return { error };
    if (!this.on()) return { error: off() };
    return { user };
  }

  // ── Facts for the other mocks (synchronous, read the current state) ───────

  campus(id: string | null | undefined): CampusRecord | null {
    return (id && this.db.campuses[id]) || null;
  }

  /** The status right now (verified records turn `expired` after 12 months). */
  private statusOf(v: VerificationRecord | undefined): StudentVerificationStatus {
    if (!v) return 'not_started';
    if (v.status === 'verified' && v.verifiedAt !== null) {
      return this.now() > v.verifiedAt + STUDENT_VERIFIED_FOR_MS ? 'expired' : 'verified';
    }
    return v.status;
  }

  private ownerOfStore(slug: string) {
    return this.options.stores.ownerOfSlug(slug) ?? CAMPUS_FIXTURE_STORES[slug]?.ownerId ?? null;
  }

  /** The student's campus (any status but not started): listings carry it. */
  campusOfUser(userId: string): string | null {
    return this.db.verifications[userId]?.campusId ?? null;
  }

  /** The campus of a store's listings (null for non-students or while the flag is off). */
  campusOfStore(slug: string): CampusRef | null {
    if (!this.on()) return null;
    const owner = this.ownerOfStore(slug);
    const campus = owner ? this.campus(this.campusOfUser(owner)) : null;
    return campus ? { id: campus.id, shortName: campus.shortName } : null;
  }

  isVerified(userId: string) {
    return this.statusOf(this.db.verifications[userId]) === 'verified';
  }

  /** Only while verified and the flag is on. */
  badgeOfUser(userId: string): StudentBadge | null {
    if (!this.on() || !this.isVerified(userId)) return null;
    const campus = this.campus(this.db.verifications[userId]!.campusId);
    return campus
      ? {
          campusId: campus.id,
          campusShortName: campus.shortName,
          label: `${campus.shortName} student`,
        }
      : null;
  }

  badgeOfStore(slug: string): StudentBadge | null {
    const owner = this.ownerOfStore(slug);
    return owner ? this.badgeOfUser(owner) : null;
  }

  verifiedStore(slug: string) {
    return !!this.badgeOfStore(slug);
  }

  /** F13: what a verified date of birth says about 18 or over (undefined: not known). */
  private verifiedAdult: (userId: string) => boolean | undefined = () => undefined;
  setVerifiedAgeLookup(lookup: (userId: string) => boolean | undefined) {
    this.verifiedAdult = lookup;
  }

  /**
   * Decision R7-1 (flag on): under 18. A verified date of birth always wins, for students and
   * everyone else; without one, the student's own answer counts.
   */
  isMinor(userId: string) {
    if (!this.on()) return false;
    const verified = this.verifiedAdult(userId);
    if (verified !== undefined) return !verified;
    return this.db.verifications[userId]?.adult === false;
  }

  /** The student hears when a person has decided on their ID (never the reason or the email). */
  private notify: (e: PublishedEvent) => Promise<void> = async () => undefined;
  setNotifier(notify: (e: PublishedEvent) => Promise<void>) {
    this.notify = notify;
  }

  /** Where a verified student seller may offer campus pickup and hostel delivery. */
  deliveryContext(userId: string): { campusId: string; pointIds: Set<string> } | null {
    if (!this.on() || !this.isVerified(userId)) return null;
    const campusId = this.db.verifications[userId]!.campusId;
    const pointIds = new Set(
      Object.values(this.db.points)
        .filter((p) => p.campusId === campusId && this.canPickPoint(p, userId))
        .map((p) => p.id),
    );
    return { campusId, pointIds };
  }

  /** Approved points, and a seller's own suggestions while they wait for approval. */
  private canPickPoint(p: PickupPointRecord, userId: string | null) {
    return (
      p.status === 'approved' ||
      (p.status === 'suggested' && !!userId && p.suggestedByUserId === userId)
    );
  }

  pickupPoint(id: string): PickupPointRecord | null {
    return this.db.points[id] ?? null;
  }

  pointView(p: PickupPointRecord): PickupPoint {
    return {
      id: p.id,
      campusId: p.campusId,
      name: p.name,
      kind: p.kind,
      hours: p.hours,
      status: p.status,
    };
  }

  safetyTips() {
    return [...CAMPUS_SAFETY_TIPS];
  }

  /** "Booking opens soon" until R9 (`servicesTab`) is on. */
  bookingOf(): ProductSummary['booking'] {
    const available = this.flagSource('servicesTab');
    return { available, message: available ? null : BOOKING_SOON };
  }

  /**
   * Campus-first rank of a listing for a viewer's campus: 0 same campus, 1 same city,
   * 2 a student elsewhere, 3 everyone else.
   */
  rankFor(campusId: string, storeSlug: string) {
    const own = this.campusOfStore(storeSlug);
    if (!own) return 3;
    if (own.id === campusId) return 0;
    const a = this.campus(campusId);
    const b = this.campus(own.id);
    return a && b && a.cityKey === b.cityKey ? 1 : 2;
  }

  // ── Campuses ──────────────────────────────────────────────────────────────

  async listCampuses(query: Map<string, string>) {
    await this.ensureLoaded();
    if (!this.on()) return off();
    const q = norm(query.get('q') ?? '');
    const state = query.get('state') || null;
    const type = query.get('type') || null;
    const limit = Math.min(50, Math.max(1, Number(query.get('limit') ?? 20) || 20));
    const start = Number(query.get('cursor') ?? 0) || 0;
    const scored = Object.values(this.db.campuses)
      .filter((c) => (!state || c.state === state) && (!type || c.type === type))
      .flatMap((c) => {
        if (!q) return [{ c, score: 0 }];
        const short = norm(c.shortName);
        const name = norm(c.name);
        const score =
          short === q
            ? 4
            : short.startsWith(q)
              ? 3
              : name.startsWith(q)
                ? 2
                : name.includes(q) || short.includes(q) || norm(c.city).includes(q)
                  ? 1
                  : 0;
        return score ? [{ c, score }] : [];
      })
      .sort((a, b) => b.score - a.score || a.c.name.localeCompare(b.c.name));
    const page = scored.slice(start, start + limit).map(({ c }) => campusView(c));
    return ok({
      data: page,
      nextCursor: start + limit < scored.length ? String(start + limit) : null,
    });
  }

  async getCampus(id: string) {
    await this.ensureLoaded();
    if (!this.on()) return off();
    const c = this.campus(id);
    return c ? ok(campusView(c, true)) : noCampus();
  }

  async listPickupPoints(authorization: string | undefined, id: string) {
    await this.ensureLoaded();
    if (!this.on()) return off();
    if (!this.campus(id)) return noCampus();
    const userId = authorization
      ? ((await this.options.auth.resolveUser(authorization)).user?.id ?? null)
      : null;
    const data = Object.values(this.db.points)
      .filter((p) => p.campusId === id && this.canPickPoint(p, userId))
      .map((p) => this.pointView(p));
    return ok({ data, nextCursor: null });
  }

  async suggestPickupPoint(
    authorization: string | undefined,
    id: string,
    body: Record<string, unknown>,
  ) {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    if (!user.roles.includes('seller'))
      return err(403, 'NOT_SELLER', 'Start selling first to create a store.');
    if (!this.campus(id)) return noCampus();
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (name.length < 3 || name.length > 60) {
      return err(400, 'VALIDATION_ERROR', 'Name the place in 3 to 60 characters.');
    }
    const kinds = ['gate', 'faculty', 'library', 'student_centre', 'other_public'];
    if (typeof body.kind !== 'string' || !kinds.includes(body.kind)) {
      return err(
        400,
        'VALIDATION_ERROR',
        'Choose a public place: a gate, faculty, library or student centre.',
      );
    }
    if (/\b(hostel|hall|room|block)\b/i.test(name)) {
      return err(
        400,
        'VALIDATION_ERROR',
        'Pickup points are public places, never a hostel or a room.',
      );
    }
    const note = typeof body.note === 'string' ? body.note.trim().slice(0, 140) || null : null;
    const store = await this.options.stores.findStoreRecordByOwner(user.id);
    const point: PickupPointRecord = {
      id: this.id('pp_sug'),
      campusId: id,
      name,
      kind: body.kind as PickupPointRecord['kind'],
      hours: null,
      status: 'suggested',
      suggestedBy: store?.slug ?? null,
      suggestedByUserId: user.id,
      note,
    };
    this.db.points[point.id] = point;
    await this.persist();
    return ok(this.pointView(point), 201);
  }

  // ── My campus ─────────────────────────────────────────────────────────────

  private async myCampusView(userId: string, state: string | null): Promise<MyCampus> {
    const mine = this.db.myCampus[userId];
    const verifiedCampus = this.isVerified(userId) ? this.campusOfUser(userId) : null;
    const campus = this.campus(mine?.campusId ?? verifiedCampus);
    const nearbyState = state ?? campus?.state ?? null;
    return {
      campus: campus ? campusView(campus) : null,
      recent: (mine?.recent ?? []).flatMap((id) => {
        const c = this.campus(id);
        return c ? [campusView(c)] : [];
      }),
      nearby: nearbyState
        ? Object.values(this.db.campuses)
            .filter((c) => c.state === nearbyState)
            .sort((a, b) => a.name.localeCompare(b.name))
            .slice(0, 8)
            .map((c) => campusView(c))
        : [],
    };
  }

  /** The user's state for "Campuses near you": a saved address, else Lagos (mock default). */
  private stateHint: (userId: string) => Promise<string | null> = async () => 'lagos';

  setStateHint(hint: (userId: string) => Promise<string | null>) {
    this.stateHint = hint;
  }

  async getMyCampus(authorization: string | undefined) {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    return ok(await this.myCampusView(user.id, await this.stateHint(user.id)));
  }

  async setMyCampus(authorization: string | undefined, body: Record<string, unknown>) {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    const id = typeof body.campusId === 'string' ? body.campusId : '';
    if (!this.campus(id)) return noCampus();
    const before = this.db.myCampus[user.id]?.recent ?? [];
    this.db.myCampus[user.id] = {
      campusId: id,
      recent: [id, ...before.filter((r) => r !== id)].slice(0, 5),
    };
    await this.persist();
    return ok(await this.myCampusView(user.id, await this.stateHint(user.id)));
  }

  /** The campus a viewer browses (picked, else their verified campus). */
  viewerCampus(userId: string | null): string | null {
    if (!userId) return null;
    return (
      this.db.myCampus[userId]?.campusId ??
      (this.isVerified(userId) ? this.campusOfUser(userId) : null)
    );
  }

  // ── Verification ──────────────────────────────────────────────────────────

  private verificationView(userId: string): StudentVerification {
    const v = this.db.verifications[userId];
    const status = this.statusOf(v);
    const campus = this.campus(v?.campusId);
    const expiresAt = v?.verifiedAt != null ? v.verifiedAt + STUDENT_VERIFIED_FOR_MS : null;
    const renewFrom = expiresAt !== null ? expiresAt - STUDENT_RENEW_BEFORE_MS : null;
    const renewOpen =
      status === 'expired' ||
      (status === 'verified' && renewFrom !== null && this.now() >= renewFrom);
    const canStart = status === 'not_started' || status === 'rejected' || renewOpen;
    return {
      status,
      method: v?.method ?? null,
      campus: campus ? campusView(campus) : null,
      maskedEmail: v?.email ? maskSchoolEmail(v.email) : null,
      submittedAt: this.iso(v?.submittedAt ?? null),
      expectedBy: status === 'pending' && v ? this.iso(v.submittedAt + STUDENT_REVIEW_MS) : null,
      verifiedAt: this.iso(v?.verifiedAt ?? null),
      expiresAt: status === 'verified' || status === 'expired' ? this.iso(expiresAt) : null,
      renewFrom: status === 'verified' ? this.iso(renewFrom) : null,
      rejection: status === 'rejected' && v?.rejection ? { message: v.rejection } : null,
      badge: this.badgeOfUser(userId),
      can: { startEmail: canStart, uploadId: canStart, renew: renewOpen },
      privacyNote: STUDENT_PRIVACY_NOTE,
    };
  }

  async getVerification(authorization: string | undefined) {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    return ok(this.verificationView(user.id));
  }

  private startBlocked(userId: string) {
    const view = this.verificationView(userId);
    if (view.status === 'pending') {
      return err(
        409,
        'VERIFICATION_PENDING',
        'We’re still checking your student ID. Check back in a day or two.',
      );
    }
    if (view.status === 'verified' && !view.can.renew) {
      return err(409, 'INVALID_STATE', 'You’re already verified as a student.');
    }
    return null;
  }

  /** The campus whose listed domain (or a subdomain of it) the address is on. */
  private campusForEmail(email: string) {
    const domain = email.split('@')[1]?.toLowerCase() ?? '';
    return (
      Object.values(this.db.campuses).find((c) =>
        c.domains.some((d) => domain === d || domain.endsWith(`.${d}`)),
      ) ?? null
    );
  }

  async startEmail(authorization: string | undefined, body: Record<string, unknown>) {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) {
      return err(400, 'VALIDATION_ERROR', 'Enter your school email address.');
    }
    if (typeof body.adult !== 'boolean') {
      return err(400, 'VALIDATION_ERROR', 'Tell us whether you’re 18 or older.');
    }
    const blocked = this.startBlocked(user.id);
    if (blocked) return blocked;
    const campus = this.campusForEmail(email);
    if (!campus) {
      return err(
        400,
        'EMAIL_DOMAIN_NOT_RECOGNISED',
        'We don’t recognise that school email yet. Try your student email, or upload your student ID instead.',
        { domain: email.split('@')[1] },
      );
    }
    const prev = this.db.challenges[user.id];
    const now = this.now();
    if (prev && prev.email === email && now < prev.resendAt) {
      return err(429, 'RATE_LIMITED', 'Wait a minute before asking for another code.', {
        retryAfterSec: Math.ceil((prev.resendAt - now) / 1000),
      });
    }
    this.db.challenges[user.id] = {
      email,
      campusId: campus.id,
      adult: body.adult,
      expiresAt: now + STUDENT_CODE_TTL_MS,
      resendAt: now + STUDENT_RESEND_MS,
    };
    logger.sensitive?.(`Mock school email code for ${maskSchoolEmail(email)}: ${MOCK_OTP_CODE}`);
    await this.persist();
    return ok({
      maskedEmail: maskSchoolEmail(email),
      campus: campusView(campus),
      expiresAt: new Date(now + STUDENT_CODE_TTL_MS).toISOString(),
      resendAt: new Date(now + STUDENT_RESEND_MS).toISOString(),
    });
  }

  async verifyEmail(authorization: string | undefined, body: Record<string, unknown>) {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const challenge = this.db.challenges[user.id];
    if (!challenge || this.now() > challenge.expiresAt) {
      return err(400, 'CODE_EXPIRED', 'That code has expired. Send a new one.');
    }
    if (!/^\d{6}$/.test(code) || code !== MOCK_OTP_CODE) {
      return err(400, 'CODE_INVALID', 'That code isn’t right. Check the email and try again.');
    }
    const me = await this.options.auth.findUserById(user.id);
    const now = this.now();
    const before = this.db.verifications[user.id];
    this.db.verifications[user.id] = {
      id: before?.id ?? this.id('stv'),
      userId: user.id,
      status: 'verified',
      method: 'email',
      campusId: challenge.campusId,
      email: challenge.email,
      adult: challenge.adult,
      name: me?.displayName ?? '',
      username: me?.username ?? null,
      documents: [],
      submittedAt: now,
      decidedAt: now,
      decidedBy: null,
      verifiedAt: now,
      rejection: null,
      version: (before?.version ?? 0) + 1,
    };
    delete this.db.challenges[user.id];
    await this.persist();
    return ok(this.verificationView(user.id));
  }

  async startUpload(authorization: string | undefined, body: Record<string, unknown>) {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    const kind = body.kind;
    if (kind !== 'student_id_front' && kind !== 'admission_letter') {
      return err(
        400,
        'VALIDATION_ERROR',
        'Upload the front of your student ID or an admission letter.',
      );
    }
    if (typeof body.contentType !== 'string' || !UPLOAD_TYPES.includes(body.contentType)) {
      return err(400, 'VALIDATION_ERROR', 'Use a JPEG, PNG or PDF.');
    }
    const size = Number(body.sizeBytes);
    if (!Number.isSafeInteger(size) || size <= 0 || size > MAX_UPLOAD_BYTES) {
      return err(400, 'VALIDATION_ERROR', 'Files can be up to 10 MB.');
    }
    const id = this.id('sup');
    this.db.uploads[id] = { userId: user.id, kind, at: this.now() };
    await this.persist();
    return ok(
      {
        id,
        uploadUrl: `https://uploads.mock.nexahub.ng/student-id/${id}`,
        expiresAt: new Date(this.now() + UPLOAD_TTL_MS).toISOString(),
      },
      201,
    );
  }

  async submitId(authorization: string | undefined, body: Record<string, unknown>) {
    const { user, error } = await this.user(authorization);
    if (error) return error;
    const campusId = typeof body.campusId === 'string' ? body.campusId : '';
    if (!this.campus(campusId)) return noCampus();
    if (typeof body.adult !== 'boolean') {
      return err(400, 'VALIDATION_ERROR', 'Tell us whether you’re 18 or older.');
    }
    const front =
      typeof body.frontUploadId === 'string' ? this.db.uploads[body.frontUploadId] : undefined;
    if (!front || front.userId !== user.id || front.kind !== 'student_id_front') {
      return err(400, 'VALIDATION_ERROR', 'Add a photo of the front of your student ID.');
    }
    const letterId =
      typeof body.admissionLetterUploadId === 'string' ? body.admissionLetterUploadId : null;
    if (letterId) {
      const letter = this.db.uploads[letterId];
      if (!letter || letter.userId !== user.id || letter.kind !== 'admission_letter') {
        return err(400, 'VALIDATION_ERROR', 'That admission letter upload was not found.');
      }
    }
    const blocked = this.startBlocked(user.id);
    if (blocked) return blocked;
    const me = await this.options.auth.findUserById(user.id);
    const before = this.db.verifications[user.id];
    this.db.verifications[user.id] = {
      id: before?.id ?? this.id('stv'),
      userId: user.id,
      status: 'pending',
      method: 'id_upload',
      campusId,
      email: null,
      adult: body.adult,
      name: me?.displayName ?? '',
      username: me?.username ?? null,
      documents: [
        { id: body.frontUploadId as string, kind: 'student_id_front' },
        ...(letterId ? [{ id: letterId, kind: 'admission_letter' as const }] : []),
      ],
      submittedAt: this.now(),
      decidedAt: null,
      decidedBy: null,
      verifiedAt: null,
      rejection: null,
      version: (before?.version ?? 0) + 1,
    };
    await this.persist();
    return ok(this.verificationView(user.id));
  }

  // ── Student Marketplace ───────────────────────────────────────────────────

  async marketplace(authorization: string | undefined, query: Map<string, string>) {
    await this.ensureLoaded();
    if (!this.on()) return off();
    let viewerId: string | null = null;
    if (authorization) {
      const { user } = await this.options.auth.resolveUser(authorization);
      viewerId = user?.id ?? null;
    }
    const campus = this.campus(query.get('campusId') || this.viewerCampus(viewerId));
    if (!campus) return err(404, 'CAMPUS_NOT_FOUND', 'Choose a campus first.');
    const listed = await this.options.products.listedRecords();
    const student = listed.filter((p) => !!this.campusOfStore(p.storeSlug));
    const ordered = (list: ProductRecord[]) =>
      list
        .map((p) => ({ p, rank: this.rankFor(campus.id, p.storeSlug) }))
        .sort(
          (a, b) =>
            a.rank - b.rank ||
            Number(this.verifiedStore(b.p.storeSlug)) - Number(this.verifiedStore(a.p.storeSlug)) ||
            Date.parse(b.p.publishedAt ?? b.p.createdAt) -
              Date.parse(a.p.publishedAt ?? a.p.createdAt),
        )
        .map(({ p }) => p);
    const summary = (list: ProductRecord[]) =>
      list.slice(0, 10).map((p) => this.options.products.summaryOf(p));
    const nearbyCampuses = Object.values(this.db.campuses).filter(
      (c) => c.cityKey === campus.cityKey && c.id !== campus.id,
    );
    const sections: StudentMarketplaceSection[] = [];
    const push = (s: Omit<StudentMarketplaceSection, 'items'>, items: ProductRecord[]) => {
      if (items.length) sections.push({ ...s, items: summary(items) });
    };
    const isPhysical = (p: ProductRecord) => p.contentMode === 'PHYSICAL';
    const isDigital = (p: ProductRecord) => !isPhysical(p) && p.contentMode !== 'SERVICE';
    push(
      {
        id: 'sm_campus',
        type: 'from_your_campus',
        title: `From ${campus.shortName}`,
        subtitle: campus.city,
        browse: { campus: campus.id, campusScope: 'campus' },
      },
      ordered(student.filter((p) => this.rankFor(campus.id, p.storeSlug) === 0)),
    );
    push(
      {
        id: 'sm_nearby',
        type: 'nearby_campuses',
        title: 'Nearby campuses',
        subtitle: nearbyCampuses.map((c) => c.shortName).join(', ') || null,
        browse: { campus: campus.id, campusScope: 'nearby' },
      },
      ordered(student.filter((p) => this.rankFor(campus.id, p.storeSlug) === 1)),
    );
    push(
      {
        id: 'sm_services',
        type: 'campus_services',
        title: 'Campus services',
        subtitle: null,
        browse: { category: CAMPUS_SERVICES_GROUP, campus: campus.id, campusScope: 'everywhere' },
      },
      ordered(student.filter((p) => p.contentMode === 'SERVICE')),
    );
    push(
      {
        id: 'sm_books',
        type: 'books_gadgets',
        title: 'Books & gadgets',
        subtitle: null,
        browse: { category: 'books', campus: campus.id, campusScope: 'everywhere' },
      },
      ordered(
        student.filter(
          (p) =>
            isPhysical(p) &&
            ['books', 'phones-accessories', 'electronics-accessories'].includes(
              p.categorySlug ?? '',
            ),
        ),
      ),
    );
    push(
      {
        id: 'sm_notes',
        type: 'notes_guides',
        title: 'Notes & guides',
        subtitle: null,
        browse: { category: 'education', campus: campus.id, campusScope: 'everywhere' },
      },
      ordered(student.filter(isDigital)),
    );
    push(
      {
        id: 'sm_thrift',
        type: 'thrift',
        title: 'Thrift',
        subtitle: null,
        browse: { category: 'thrift', campus: campus.id, campusScope: 'everywhere' },
      },
      ordered(
        student.filter(
          (p) => isPhysical(p) && ['thrift', 'fashion'].includes(p.categorySlug ?? ''),
        ),
      ),
    );
    const body: StudentMarketplace = {
      campus: campusView(campus),
      sections,
      safetyTips: this.safetyTips(),
    };
    return ok(body);
  }

  /** Home's Student marketplace section: the viewer's campus first (campus-first mix). */
  async homeSection(viewerId: string | null) {
    if (!this.on()) return null;
    await this.ensureLoaded();
    const campusId = this.viewerCampus(viewerId);
    const campus = this.campus(campusId);
    const listed = await this.options.products.listedRecords();
    const student = listed.filter((p) => !!this.campusOfStore(p.storeSlug));
    if (!student.length) return null;
    const items = student
      .map((p) => ({ p, rank: campus ? this.rankFor(campus.id, p.storeSlug) : 0 }))
      .sort(
        (a, b) =>
          a.rank - b.rank ||
          Date.parse(b.p.publishedAt ?? b.p.createdAt) -
            Date.parse(a.p.publishedAt ?? a.p.createdAt),
      )
      .slice(0, 10)
      .map(({ p }) => this.options.products.summaryOf(p));
    return {
      id: 'sec_student',
      type: 'student_marketplace' as const,
      title: campus ? `Student marketplace · ${campus.shortName}` : 'Student marketplace',
      campus: campus ? { id: campus.id, shortName: campus.shortName } : null,
      items,
    };
  }

  // ── Admin (the admin mock guards roles, reasons and the audit log) ────────

  verificationRows(status: string | null) {
    const order = (v: VerificationRecord) => (this.statusOf(v) === 'pending' ? 0 : 1);
    return Object.values(this.db.verifications)
      .filter((v) => !status || this.statusOf(v) === status)
      .sort((a, b) => order(a) - order(b) || a.submittedAt - b.submittedAt);
  }

  verification(id: string) {
    return Object.values(this.db.verifications).find((v) => v.id === id) ?? null;
  }

  adminVerificationView(v: VerificationRecord, canDecide: boolean): AdminStudentVerification {
    const status = this.statusOf(v);
    const campus = this.campus(v.campusId)!;
    const pending = status === 'pending';
    return {
      id: v.id,
      status,
      method: v.method,
      user: { id: v.userId, name: v.name, username: v.username },
      campus: campusView(campus),
      nameOnProfile: v.name,
      maskedEmail: v.email ? maskSchoolEmail(v.email) : null,
      adult: v.adult,
      documents: v.documents.map((d) => ({ ...d })),
      submittedAt: new Date(v.submittedAt).toISOString(),
      decidedAt: this.iso(v.decidedAt),
      decidedBy: v.decidedBy,
      rejectionMessage: status === 'rejected' ? v.rejection : null,
      expiresAt: v.verifiedAt !== null ? this.iso(v.verifiedAt + STUDENT_VERIFIED_FOR_MS) : null,
      version: v.version,
      can: { approve: pending && canDecide, reject: pending && canDecide },
    };
  }

  async decide(
    v: VerificationRecord,
    outcome: 'approve' | 'reject',
    by: NonNullable<AdminStudentVerification['decidedBy']>,
    studentMessage: string | null,
  ) {
    const now = this.now();
    v.status = outcome === 'approve' ? 'verified' : 'rejected';
    v.decidedAt = now;
    v.decidedBy = by;
    v.verifiedAt = outcome === 'approve' ? now : null;
    v.rejection = outcome === 'reject' ? studentMessage : null;
    v.version += 1;
    await this.persist();
    await this.notify({
      event: 'student_id_decided',
      userId: v.userId,
      target: { type: 'student_verification', id: null },
      productTitle: this.campus(v.campusId)?.shortName,
      detail: outcome === 'approve' ? 'approved' : 'rejected',
    });
  }

  campusRows(q: string) {
    const n = norm(q);
    return Object.values(this.db.campuses)
      .filter((c) => !n || norm(c.name).includes(n) || norm(c.shortName).includes(n))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  pointsOf(campusId: string) {
    return Object.values(this.db.points).filter((p) => p.campusId === campusId);
  }

  verifiedCount(campusId: string) {
    return Object.values(this.db.verifications).filter(
      (v) => v.campusId === campusId && this.statusOf(v) === 'verified',
    ).length;
  }

  async saveCampus(c: CampusRecord) {
    this.db.campuses[c.id] = c;
    await this.persist();
  }

  async savePoint(p: PickupPointRecord) {
    this.db.points[p.id] = p;
    await this.persist();
  }

  newPointId() {
    return this.id('pp');
  }

  // ── Dev settings ──────────────────────────────────────────────────────────

  /** Dev: pending ID checks to approve or reject from the phone. */
  async devPending() {
    await this.ensureLoaded();
    return this.verificationRows('pending').map((v) => ({
      id: v.id,
      userId: v.userId,
      name: v.name,
    }));
  }

  async devDecide(id: string, outcome: 'approve' | 'reject', message?: string) {
    await this.ensureLoaded();
    const v = this.verification(id);
    if (!v || this.statusOf(v) !== 'pending') return false;
    await this.decide(
      v,
      outcome,
      { id: 'adm_dev', name: 'Dev settings', role: 'support' },
      outcome === 'reject'
        ? (message ??
            'The photo is too blurry to read. Upload a clearer photo of the front of your ID.')
        : null,
    );
    return true;
  }

  /** Dev: move a user's verification to just past its 12 months (tests the expiry). */
  async devExpire(userId: string) {
    await this.ensureLoaded();
    const v = this.db.verifications[userId];
    if (!v || v.verifiedAt === null) return false;
    v.verifiedAt = this.now() - STUDENT_VERIFIED_FOR_MS - 1000;
    await this.persist();
    return true;
  }

  /** Is this category one of the campus services? */
  static isService(slug: string | null) {
    return isCampusServiceCategory(slug);
  }
}

export type { Campus };
