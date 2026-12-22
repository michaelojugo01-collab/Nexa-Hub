import type {
  AdminCampus,
  AdminStudentVerification,
  CampusType,
  KycDocumentLink,
  PickupPointKind,
} from '@nexa/api-contract';

import type { MockResult } from '../auth/server';
import { campusView, type CampusRecord, type PickupPointRecord } from '../campus/data';
import type { MockCampusServer } from '../campus/server';
import { KYC_DOCUMENT_LINK_TTL_MS } from './kyc';
import type { Account, MockAdminServer } from './server';

const err = (status: number, code: string, message: string): MockResult<never> => ({
  status,
  body: { code, message },
});
const ok = <T>(body: T, status = 200): MockResult<T> => ({ status, body });

export const MOCK_STUDENT_DOCUMENT_ORIGIN = 'https://student-documents.mock.nexahub.app';

const STATUSES = ['not_started', 'pending', 'verified', 'rejected', 'expired'];
const CAMPUS_TYPES: CampusType[] = ['university', 'polytechnic', 'college_of_education'];
const POINT_KINDS: PickupPointKind[] = [
  'gate',
  'faculty',
  'library',
  'student_centre',
  'other_public',
];
/** Pickup points are public places only (never a hostel, hall or room). */
const PRIVATE_PLACE = /\b(hostel|hall|room|block|lodge|apartment)\b/i;
const DOMAIN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

/**
 * R7 admin (proposed): the student verification queue (`students.review`: support and
 * super-admin) and campus management (`campuses.view`, `campuses.manage`: super-admin). Every
 * change takes a reason and `expectedVersion` and is audited; ID photos open through a signed
 * 5-minute link, audited with its reason. School emails are masked. While
 * `studentMarketplace` is off the endpoints answer STUDENT_MARKETPLACE_UNAVAILABLE.
 */
export class AdminCampusPart {
  constructor(private readonly core: MockAdminServer) {}

  private campus: MockCampusServer | null = null;

  attach(campus: MockCampusServer) {
    this.campus = campus;
  }

  /** Whether the student marketplace is on (sections, campus words). */
  on() {
    return this.campus?.on() ?? false;
  }

  /** A pretend student seller's name (they have no account in the auth mock). */
  studentName(userId: string) {
    return this.campus?.studentName(userId) ?? null;
  }

  private async ready(): Promise<MockCampusServer | MockResult<never>> {
    if (!this.campus || !this.on()) {
      return err(
        404,
        'STUDENT_MARKETPLACE_UNAVAILABLE',
        'The student marketplace isn’t available yet.',
      );
    }
    await this.campus.ensureLoaded();
    return this.campus;
  }

  // ── Student verifications ─────────────────────────────────────────────────

  private view(c: MockCampusServer, id: string, account: Account) {
    const v = c.verification(id)!;
    return c.adminVerificationView(v, this.core.can(account.role, 'students.review'));
  }

  async list(authorization: string | undefined, query: Map<string, string>) {
    const auth = this.core.guard(authorization, 'students.review');
    if ('error' in auth) return auth.error;
    const c = await this.ready();
    if ('status' in c) return c;
    const status = query.get('status') || null;
    if (status && !STATUSES.includes(status)) {
      return err(400, 'VALIDATION_ERROR', 'Choose a status from the list.');
    }
    const rows: AdminStudentVerification[] = c
      .verificationRows(status)
      .map((v) => this.view(c, v.id, auth.account));
    const page = this.core.page(rows, query);
    if ('error' in page) return page.error;
    return ok(page);
  }

  async get(authorization: string | undefined, id: string) {
    const auth = this.core.guard(authorization, 'students.review');
    if ('error' in auth) return auth.error;
    const c = await this.ready();
    if ('status' in c) return c;
    if (!c.verification(id)) return err(404, 'NOT_FOUND', 'We couldn’t find that check.');
    return ok(this.view(c, id, auth.account));
  }

  async documentUrl(
    authorization: string | undefined,
    id: string,
    documentId: string,
    body: { reason?: unknown },
  ): Promise<MockResult<KycDocumentLink>> {
    const auth = this.core.guard(authorization, 'students.review');
    if ('error' in auth) return auth.error;
    const c = await this.ready();
    if ('status' in c) return c;
    const v = c.verification(id);
    const doc = v?.documents.find((d) => d.id === documentId);
    if (!v || !doc) return err(404, 'NOT_FOUND', 'We couldn’t find that document.');
    const reason = this.core.checkReason(body?.reason);
    if ('error' in reason) return reason.error;
    const expiresAt = this.core.now() + KYC_DOCUMENT_LINK_TTL_MS;
    this.core.audit(
      auth.account,
      'students.document_open',
      { type: 'student_verification', id, label: v.name },
      null,
      { documentId, kind: doc.kind },
      reason.reason,
    );
    return ok({
      url: `${MOCK_STUDENT_DOCUMENT_ORIGIN}/${documentId}?signature=mock&expires=${expiresAt}`,
      expiresAt: this.core.iso(expiresAt),
    });
  }

  async decide(
    authorization: string | undefined,
    id: string,
    outcome: 'approve' | 'reject',
    body: { reason?: unknown; expectedVersion?: unknown; studentMessage?: unknown },
  ) {
    const auth = this.core.guard(authorization, 'students.review');
    if ('error' in auth) return auth.error;
    const c = await this.ready();
    if ('status' in c) return c;
    const v = c.verification(id);
    if (!v) return err(404, 'NOT_FOUND', 'We couldn’t find that check.');
    const reason = this.core.checkReason(body?.reason);
    if ('error' in reason) return reason.error;
    let message: string | null = null;
    if (outcome === 'reject') {
      message = typeof body.studentMessage === 'string' ? body.studentMessage.trim() : '';
      if (message.length < 10 || message.length > 300) {
        return err(
          400,
          'VALIDATION_ERROR',
          'Write what the student should do next (10–300 characters).',
        );
      }
    }
    const stale = this.core.checkVersion(body?.expectedVersion, v.version);
    if (stale) return stale;
    const before = c.adminVerificationView(v, false).status;
    if (before !== 'pending') {
      return err(409, 'ALREADY_DECIDED', 'This check was already decided.');
    }
    await c.decide(v, outcome, this.core.actor(auth.account), message);
    this.core.audit(
      auth.account,
      outcome === 'approve' ? 'students.approve' : 'students.reject',
      { type: 'student_verification', id, label: v.name },
      { status: before },
      { status: outcome === 'approve' ? 'verified' : 'rejected' },
      reason.reason,
    );
    return ok(this.view(c, id, auth.account));
  }

  // ── Campuses ──────────────────────────────────────────────────────────────

  private campusAdminView(c: MockCampusServer, rec: CampusRecord, account: Account): AdminCampus {
    return {
      ...campusView(rec, true),
      emailDomains: rec.domains.map((domain) => ({
        domain,
        confirmed: !!rec.domainStatus[domain],
      })),
      pickupPoints: c.pointsOf(rec.id).map((p) => ({
        ...c.pointView(p),
        suggestedBy: p.suggestedBy,
      })),
      verifiedStudents: c.verifiedCount(rec.id),
      version: rec.version,
      can: { edit: this.core.can(account.role, 'campuses.manage') },
    };
  }

  async listCampuses(authorization: string | undefined, query: Map<string, string>) {
    const auth = this.core.guard(authorization, 'campuses.view');
    if ('error' in auth) return auth.error;
    const c = await this.ready();
    if ('status' in c) return c;
    const rows = c
      .campusRows(query.get('q') ?? '')
      .map((rec) => this.campusAdminView(c, rec, auth.account));
    const page = this.core.page(rows, query);
    if ('error' in page) return page.error;
    return ok(page);
  }

  async getCampus(authorization: string | undefined, id: string) {
    const auth = this.core.guard(authorization, 'campuses.view');
    if ('error' in auth) return auth.error;
    const c = await this.ready();
    if ('status' in c) return c;
    const rec = c.campus(id);
    if (!rec) return err(404, 'CAMPUS_NOT_FOUND', 'We couldn’t find that campus.');
    return ok(this.campusAdminView(c, rec, auth.account));
  }

  private domainsOf(raw: unknown): { domain: string; confirmed: boolean }[] | null {
    if (!Array.isArray(raw) || raw.length > 10) return null;
    const out: { domain: string; confirmed: boolean }[] = [];
    for (const d of raw as { domain?: unknown; confirmed?: unknown }[]) {
      const domain = typeof d?.domain === 'string' ? d.domain.trim().toLowerCase() : '';
      if (!DOMAIN.test(domain) || typeof d.confirmed !== 'boolean') return null;
      out.push({ domain, confirmed: d.confirmed });
    }
    return out;
  }

  async createCampus(authorization: string | undefined, body: Record<string, unknown>) {
    const auth = this.core.guard(authorization, 'campuses.manage');
    if ('error' in auth) return auth.error;
    const c = await this.ready();
    if ('status' in c) return c;
    const reason = this.core.checkReason(body?.reason);
    if ('error' in reason) return reason.error;
    const text = (k: string, max: number) =>
      typeof body[k] === 'string' ? (body[k] as string).trim().slice(0, max + 1) : '';
    const name = text('name', 120);
    const shortName = text('shortName', 16);
    const city = text('city', 80);
    const state = text('state', 40).toLowerCase();
    const type = body.type as CampusType;
    const domains = this.domainsOf(body.emailDomains);
    if (
      name.length < 3 ||
      name.length > 120 ||
      shortName.length < 2 ||
      shortName.length > 16 ||
      !city ||
      !state ||
      !CAMPUS_TYPES.includes(type) ||
      !domains
    ) {
      return err(
        400,
        'VALIDATION_ERROR',
        'Add the name, short name, city, state, type and email domains.',
      );
    }
    if (c.campusRows('').some((r) => r.shortName.toLowerCase() === shortName.toLowerCase())) {
      return err(409, 'INVALID_STATE', 'A campus with that short name already exists.');
    }
    const id = `cmp_${shortName.toLowerCase().replace(/[^a-z0-9]+/g, '')}`;
    const rec: CampusRecord = {
      id,
      name,
      shortName,
      city,
      cityKey: city.toLowerCase().split(',')[0]!.trim(),
      state,
      type,
      domains: domains.map((d) => d.domain),
      domainStatus: Object.fromEntries(domains.map((d) => [d.domain, d.confirmed])),
      version: 1,
    };
    await c.saveCampus(rec);
    this.core.audit(
      auth.account,
      'campuses.create',
      { type: 'campus', id, label: shortName },
      null,
      { name, domains: rec.domains },
      reason.reason,
    );
    return ok(this.campusAdminView(c, rec, auth.account), 201);
  }

  async updateCampus(authorization: string | undefined, id: string, body: Record<string, unknown>) {
    const auth = this.core.guard(authorization, 'campuses.manage');
    if ('error' in auth) return auth.error;
    const c = await this.ready();
    if ('status' in c) return c;
    const rec = c.campus(id);
    if (!rec) return err(404, 'CAMPUS_NOT_FOUND', 'We couldn’t find that campus.');
    const reason = this.core.checkReason(body?.reason);
    if ('error' in reason) return reason.error;
    const stale = this.core.checkVersion(body?.expectedVersion, rec.version);
    if (stale) return stale;
    const next: CampusRecord = { ...rec, domainStatus: { ...rec.domainStatus } };
    for (const k of ['name', 'shortName', 'city'] as const) {
      if (body[k] === undefined) continue;
      const v = typeof body[k] === 'string' ? (body[k] as string).trim() : '';
      if (v.length < 2 || v.length > (k === 'shortName' ? 16 : 120)) {
        return err(400, 'VALIDATION_ERROR', `Check the ${k === 'shortName' ? 'short name' : k}.`);
      }
      next[k] = v;
    }
    if (body.emailDomains !== undefined) {
      const domains = this.domainsOf(body.emailDomains);
      if (!domains) return err(400, 'VALIDATION_ERROR', 'Check the email domains.');
      next.domains = domains.map((d) => d.domain);
      next.domainStatus = Object.fromEntries(domains.map((d) => [d.domain, d.confirmed]));
    }
    const points: PickupPointRecord[] = [];
    if (body.pickupPoints !== undefined) {
      if (!Array.isArray(body.pickupPoints) || body.pickupPoints.length > 30) {
        return err(400, 'VALIDATION_ERROR', 'Send up to 30 pickup points.');
      }
      for (const raw of body.pickupPoints as Record<string, unknown>[]) {
        const existing = typeof raw?.id === 'string' ? c.pickupPoint(raw.id) : null;
        if (raw?.id !== undefined && (!existing || existing.campusId !== id)) {
          return err(404, 'NOT_FOUND', 'We couldn’t find that pickup point.');
        }
        const name = typeof raw.name === 'string' ? raw.name.trim() : (existing?.name ?? '');
        if (name.length < 3 || name.length > 60) {
          return err(400, 'VALIDATION_ERROR', 'Pickup point names are 3 to 60 characters.');
        }
        if (PRIVATE_PLACE.test(name)) {
          return err(
            400,
            'VALIDATION_ERROR',
            'Pickup points must be public places (gates, faculties, libraries), never hostels.',
          );
        }
        const kind = (raw.kind ?? existing?.kind ?? 'other_public') as PickupPointKind;
        if (!POINT_KINDS.includes(kind)) {
          return err(400, 'VALIDATION_ERROR', 'Choose a kind of place from the list.');
        }
        const status = raw.status ?? existing?.status ?? 'approved';
        if (status !== 'approved' && status !== 'rejected') {
          return err(400, 'VALIDATION_ERROR', 'A point is approved or rejected.');
        }
        const hours =
          raw.hours === undefined
            ? (existing?.hours ?? null)
            : typeof raw.hours === 'string'
              ? raw.hours.trim().slice(0, 80) || null
              : null;
        points.push({
          id: existing?.id ?? c.newPointId(),
          campusId: id,
          name,
          kind,
          hours,
          status,
          suggestedBy: existing?.suggestedBy ?? null,
          suggestedByUserId: existing?.suggestedByUserId,
          note: existing?.note ?? null,
        });
      }
    }
    next.version = rec.version + 1;
    await c.saveCampus(next);
    for (const p of points) await c.savePoint(p);
    this.core.audit(
      auth.account,
      'campuses.update',
      { type: 'campus', id, label: next.shortName },
      { name: rec.name, domains: rec.domains },
      {
        name: next.name,
        domains: next.domains,
        ...(points.length ? { pickupPoints: points.map((p) => `${p.id}:${p.status}`) } : {}),
      },
      reason.reason,
    );
    return ok(this.campusAdminView(c, next, auth.account));
  }
}
