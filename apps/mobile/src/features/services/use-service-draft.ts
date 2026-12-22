import {
  PRODUCT_DESCRIPTION_MAX,
  PRODUCT_TITLE_MAX,
  SERVICE_AREA_MAX,
  SERVICE_CHOICE_MAX_LENGTH,
  SERVICE_DELIVERY_DAYS_MAX,
  SERVICE_DELIVERY_DAYS_MIN,
  SERVICE_INCLUDE_MAX_LENGTH,
  SERVICE_INCLUDES_MAX,
  SERVICE_MEETING_NOTE_MAX,
  SERVICE_PACKAGE_NAME_MAX,
  SERVICE_QUESTION_MAX_LENGTH,
  SERVICE_QUESTION_MIN_LENGTH,
  type OwnProduct,
  type ProductUpdate,
  type RequirementKind,
  type RequirementQuestionInput,
  type ServiceFormat,
  type ServicePackageInput,
  type ServiceUpdate,
} from '@nexa/api-contract';
import { formatKobo, koboToNairaInput, parseNairaToKobo } from '@nexa/ui';
import { File, Paths } from 'expo-file-system';
import { useEffect, useRef, useState } from 'react';

import { SERVER_SAVE_DELAY_MS, type SaveStatus } from '@/features/products/use-product-draft';
import { applyOwnProduct } from '@/features/products/use-own-product';
import { api } from '@/lib/api/client';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { logger } from '@/lib/logger';

import { copy } from './copy';

/** One package while it is being edited. Text keeps exactly what the seller typed. */
export type PackageForm = {
  /** Stable while editing; the server's `id` arrives with the first save. */
  key: string;
  id: string | null;
  name: string;
  priceText: string;
  daysText: string;
  revisions: number;
  /** One included thing per line. */
  includesText: string;
  retainer: boolean;
};

export type QuestionForm = {
  key: string;
  id: string | null;
  kind: RequirementKind;
  prompt: string;
  required: boolean;
  options: string[];
  multiple: boolean;
};

export type ServiceDraftValues = {
  title: string;
  description: string;
  categorySlug: string;
  format: ServiceFormat;
  meetingNote: string;
  area: string;
  packages: PackageForm[];
  questions: QuestionForm[];
  /** R7: the original-work tick (student sellers). */
  originalWork: boolean;
};

let seq = 0;
const newKey = () => `k${Date.now().toString(36)}${(seq++).toString(36)}`;

export function blankPackage(index: number): PackageForm {
  return {
    key: newKey(),
    id: null,
    name: copy.packages.names[index] ?? '',
    priceText: '',
    daysText: '3',
    revisions: 1,
    includesText: '',
    retainer: false,
  };
}

export function blankQuestion(kind: RequirementKind): QuestionForm {
  return {
    key: newKey(),
    id: null,
    kind,
    prompt: '',
    required: true,
    options: kind === 'choice' ? ['', ''] : [],
    multiple: false,
  };
}

export const includeLines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

/** What still needs fixing in a package (field → message). Empty when it can be saved. */
export function packageErrors(p: PackageForm, minKobo: number) {
  const errors: Partial<Record<'name' | 'price' | 'days' | 'includes', string>> = {};
  const name = p.name.trim();
  if (!name) errors.name = copy.packages.nameError;
  else if (name.length > SERVICE_PACKAGE_NAME_MAX) {
    errors.name = copy.editor.tooLong(name.length, SERVICE_PACKAGE_NAME_MAX);
  }
  const kobo = parseNairaToKobo(p.priceText);
  if (kobo === null) errors.price = copy.packages.priceError;
  else if (kobo < minKobo) errors.price = copy.packages.priceLow(formatKobo(minKobo));
  const days = Number(p.daysText);
  if (
    !Number.isInteger(days) ||
    days < SERVICE_DELIVERY_DAYS_MIN ||
    days > SERVICE_DELIVERY_DAYS_MAX
  ) {
    errors.days = copy.packages.daysError(SERVICE_DELIVERY_DAYS_MIN, SERVICE_DELIVERY_DAYS_MAX);
  }
  const lines = includeLines(p.includesText);
  if (lines.length > SERVICE_INCLUDES_MAX) {
    errors.includes = copy.packages.includesTooMany(SERVICE_INCLUDES_MAX);
  } else if (lines.some((line) => line.length > SERVICE_INCLUDE_MAX_LENGTH)) {
    errors.includes = copy.packages.includesTooLong(SERVICE_INCLUDE_MAX_LENGTH);
  }
  return errors;
}

export function questionReady(q: QuestionForm) {
  const prompt = q.prompt.trim();
  if (prompt.length < SERVICE_QUESTION_MIN_LENGTH || prompt.length > SERVICE_QUESTION_MAX_LENGTH) {
    return false;
  }
  if (q.kind !== 'choice') return true;
  const options = q.options.map((o) => o.trim()).filter(Boolean);
  return options.length >= 2 && options.every((o) => o.length <= SERVICE_CHOICE_MAX_LENGTH);
}

const packageBody = (p: PackageForm): ServicePackageInput => ({
  ...(p.id ? { id: p.id } : {}),
  name: p.name.trim(),
  price: { amountKobo: parseNairaToKobo(p.priceText)!, currency: 'NGN' },
  deliveryDays: Number(p.daysText),
  revisions: p.revisions,
  includes: includeLines(p.includesText),
  retainer: p.retainer,
});

const questionBody = (q: QuestionForm): RequirementQuestionInput => ({
  ...(q.id ? { id: q.id } : {}),
  kind: q.kind,
  prompt: q.prompt.trim(),
  required: q.required,
  ...(q.kind === 'choice'
    ? { options: q.options.map((o) => o.trim()).filter(Boolean), multiple: q.multiple }
    : {}),
});

export function valuesFromService(product: OwnProduct): ServiceDraftValues {
  const s = product.service;
  return {
    title: product.title,
    description: product.description,
    categorySlug: product.categorySlug ?? '',
    format: s?.format ?? 'files',
    meetingNote: s?.meetingNote ?? '',
    area: s?.area ?? '',
    packages: s?.packages.length
      ? s.packages.map((p) => ({
          key: p.id,
          id: p.id,
          name: p.name,
          priceText: koboToNairaInput(p.price.amountKobo),
          daysText: String(p.deliveryDays),
          revisions: p.revisions,
          includesText: p.includes.join('\n'),
          retainer: p.retainer,
        }))
      : [blankPackage(0)],
    questions: (s?.requirements ?? []).map((q) => ({
      key: q.id,
      id: q.id,
      kind: q.kind,
      prompt: q.prompt,
      required: q.required,
      options: q.options,
      multiple: q.multiple,
    })),
    originalWork: !!product.originalWork?.acceptedAt,
  };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * What changed AND is complete enough to send. A half-written package or question stays on
 * the phone until the seller finishes it, so autosave never fails on something mid-typing.
 */
export function toServicePatch(
  values: ServiceDraftValues,
  product: OwnProduct,
  minKobo: number,
): ProductUpdate {
  const patch: ProductUpdate = {};
  const service: ServiceUpdate = {};
  const title = values.title.trim();
  if (title !== product.title && title.length <= PRODUCT_TITLE_MAX) patch.title = title;
  const description = values.description.trim();
  if (description !== product.description && description.length <= PRODUCT_DESCRIPTION_MAX) {
    patch.description = description;
  }
  if (values.categorySlug && values.categorySlug !== product.categorySlug) {
    patch.categorySlug = values.categorySlug;
  }
  const saved = valuesFromService(product);
  if (values.format !== saved.format) service.format = values.format;
  const note = values.meetingNote.trim();
  if (
    values.format === 'live_online' &&
    note !== saved.meetingNote &&
    note.length <= SERVICE_MEETING_NOTE_MAX
  ) {
    service.meetingNote = note || null;
  }
  const area = values.area.trim();
  if (values.format === 'in_person' && area !== saved.area && area.length <= SERVICE_AREA_MAX) {
    service.area = area || null;
  }
  const complete =
    values.packages.length > 0 &&
    values.packages.every((p) => Object.keys(packageErrors(p, minKobo)).length === 0);
  const savedPackages = product.service?.packages.length ? saved.packages.map(packageBody) : [];
  if (complete && !same(values.packages.map(packageBody), savedPackages)) {
    service.packages = values.packages.map(packageBody);
  }
  if (
    values.questions.every(questionReady) &&
    !same(values.questions.map(questionBody), saved.questions.map(questionBody))
  ) {
    service.requirements = values.questions.map(questionBody);
  }
  if (Object.keys(service).length > 0) patch.service = service;
  if (product.originalWork && values.originalWork !== saved.originalWork) {
    patch.originalWorkAccepted = values.originalWork;
  }
  return patch;
}

/** Everything on the phone is what the server has (row keys don't matter). */
function matches(values: ServiceDraftValues, product: OwnProduct) {
  const strip = (v: ServiceDraftValues) => ({
    ...v,
    packages: v.packages.map((p) => ({ ...p, key: '' })),
    questions: v.questions.map((q) => ({ ...q, key: '' })),
  });
  return same(strip(values), strip(valuesFromService(product)));
}

/** Gives rows the ids the server just made, so the next save updates them instead of adding. */
function withIds<T extends { key: string; id: string | null }>(
  rows: T[],
  sentKeys: string[] | null,
  saved: { id: string }[],
): T[] {
  if (!sentKeys) return rows;
  return rows.map((row) => {
    const id = saved[sentKeys.indexOf(row.key)]?.id;
    return id && row.id !== id ? { ...row, id } : row;
  });
}

type LocalDraft = {
  productId: string;
  values: ServiceDraftValues;
  savedAt: number;
  synced: boolean;
};

const draftFile = (productId: string) =>
  new File(Paths.document, `nexa-service-draft-${productId.replace(/[^\w-]/g, '')}.json`);

export function readServiceDraft(productId: string): LocalDraft | null {
  try {
    const file = draftFile(productId);
    return file.exists ? (JSON.parse(file.textSync()) as LocalDraft) : null;
  } catch {
    return null;
  }
}

function writeServiceDraft(draft: LocalDraft) {
  try {
    const file = draftFile(draft.productId);
    if (!file.exists) file.create();
    file.write(JSON.stringify(draft));
  } catch (error) {
    logger.warn('Could not save the service draft on this phone', error);
  }
}

export function clearServiceDraft(productId: string) {
  try {
    const file = draftFile(productId);
    if (file.exists) file.delete();
  } catch {
    // Nothing to clear.
  }
}

/**
 * Autosave for a service listing, the F4 way: every change goes to a file on the phone at
 * once and to the API 1.5 s after typing stops; offline or failed saves keep the phone copy.
 */
export function useServiceDraft(product: OwnProduct, online: boolean, minKobo: number) {
  const [initial] = useState(() => {
    const local = readServiceDraft(product.id);
    return local && !local.synced ? local : null;
  });
  const [values, setValues] = useState<ServiceDraftValues>(
    () => initial?.values ?? valuesFromService(product),
  );
  const [status, setStatus] = useState<SaveStatus>(initial ? 'offline' : 'idle');
  const [error, setError] = useState<string | null>(null);
  const latest = useRef({ values, product });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef<Promise<boolean> | null>(null);

  useEffect(() => {
    latest.current.product = product;
  }, [product]);

  function remember(next: ServiceDraftValues, synced: boolean) {
    latest.current.values = next;
    writeServiceDraft({ productId: product.id, values: next, savedAt: Date.now(), synced });
  }

  async function sendNow(): Promise<boolean> {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const { values: sent, product: base } = latest.current;
    const patch = toServicePatch(sent, base, minKobo);
    if (Object.keys(patch).length === 0) {
      // Unfinished rows stay "not synced", so reopening brings them back from this phone.
      remember(sent, matches(sent, base));
      setError(null);
      setStatus('saved');
      return true;
    }
    setStatus('saving');
    try {
      const saved = await api.updateProduct(base.id, patch);
      latest.current.product = saved;
      const merge = (v: ServiceDraftValues): ServiceDraftValues => ({
        ...v,
        packages: withIds(
          v.packages,
          patch.service?.packages ? sent.packages.map((p) => p.key) : null,
          saved.service?.packages ?? [],
        ),
        questions: withIds(
          v.questions,
          patch.service?.requirements ? sent.questions.map((q) => q.key) : null,
          saved.service?.requirements ?? [],
        ),
      });
      const next = merge(latest.current.values);
      remember(next, matches(next, saved));
      setValues(next);
      applyOwnProduct(saved);
      setError(null);
      setStatus('saved');
      return true;
    } catch (e) {
      if (isOfflineError(e)) {
        setStatus('offline');
      } else {
        setError(errorMessage(e));
        setStatus('error');
      }
      return false;
    }
  }

  /** Send what's pending now (before the next step, a preview, publishing or leaving). */
  async function flush(): Promise<boolean> {
    if (inFlight.current) await inFlight.current;
    inFlight.current = sendNow().finally(() => {
      inFlight.current = null;
    });
    return inFlight.current;
  }

  function update(patch: Partial<ServiceDraftValues>) {
    const next = { ...latest.current.values, ...patch };
    remember(next, false);
    setValues(next);
    setStatus('saving');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SERVER_SAVE_DELAY_MS);
  }

  // Back online with unsent changes: send them.
  useEffect(() => {
    if (online && (status === 'offline' || status === 'error') && !timer.current) {
      const t = setTimeout(() => void flush(), 500);
      return () => clearTimeout(t);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [online]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  return { values, update, status, error, flush };
}
