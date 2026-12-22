import {
  PRODUCT_MIN_PRICE_KOBO,
  type ServiceDetails,
  type ServiceDetailsInput,
  type ServiceFormat,
  type ServicePackageInput,
} from '@nexa/api-contract';
import { formatKobo, koboToNairaInput, parseNairaToKobo } from '@nexa/ui';

import { campusCopy } from './copy';

const words = campusCopy.service;

/** One package as the seller types it. */
export type PackageForm = {
  key: string;
  id?: string;
  name: string;
  priceText: string;
  /** One line per thing included. */
  includesText: string;
  daysText: string;
};
export type ServiceForm = { format: ServiceFormat; packages: PackageForm[] };

export const PACKAGES_MAX = 3;

let nextKey = 0;
export const emptyPackage = (): PackageForm => ({
  key: `new-${nextKey++}`,
  name: '',
  priceText: '',
  includesText: '',
  daysText: '',
});

export function serviceFormFrom(service: ServiceDetails): ServiceForm {
  return {
    format: service.format,
    packages: service.packages.length
      ? service.packages.map((p) => ({
          key: p.id,
          id: p.id,
          name: p.name,
          priceText: koboToNairaInput(p.price.amountKobo),
          includesText: p.includes.join('\n'),
          daysText: String(p.deliveryDays),
        }))
      : [emptyPackage()],
  };
}

const linesOf = (text: string) =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

export type PackageField = 'name' | 'price' | 'includes' | 'days';

/** What the server would refuse, by field (it checks everything again). */
export function packageProblems(p: PackageForm): Partial<Record<PackageField, string>> {
  const out: Partial<Record<PackageField, string>> = {};
  const name = p.name.trim();
  if (name.length < 2 || name.length > 40) out.name = words.problems.name;
  const kobo = parseNairaToKobo(p.priceText);
  if (kobo === null || kobo < PRODUCT_MIN_PRICE_KOBO) {
    out.price = words.problems.price(formatKobo(PRODUCT_MIN_PRICE_KOBO));
  }
  const lines = linesOf(p.includesText);
  if (lines.length < 1 || lines.length > 6 || lines.some((l) => l.length < 2 || l.length > 80)) {
    out.includes = words.problems.includes;
  }
  if (!/^\d{1,2}$/.test(p.daysText) || Number(p.daysText) > 60) out.days = words.problems.days;
  return out;
}

/** The first thing to fix, in words ("Package 2: add a price of ₦100 or more."). */
export function servicePackagesProblem(form: ServiceForm): string | null {
  for (const [i, p] of form.packages.entries()) {
    const first = Object.values(packageProblems(p))[0];
    if (first) return `${words.package(i + 1)}: ${first}`;
  }
  return null;
}

/** What changed, or null. Unfinished packages stay on the phone until they're complete. */
export function servicePatch(form: ServiceForm, saved: ServiceDetails): ServiceDetailsInput | null {
  const patch: ServiceDetailsInput = {};
  if (form.format !== saved.format) patch.format = form.format;
  if (form.packages.length > 0 && !servicePackagesProblem(form)) {
    const taken = new Set(form.packages.map((p) => p.id));
    const packages: ServicePackageInput[] = form.packages.map((p) => {
      const name = p.name.trim();
      // A package saved a moment ago has an id the form doesn't know yet.
      const id = p.id ?? saved.packages.find((s) => s.name === name && !taken.has(s.id))?.id;
      taken.add(id);
      return {
        ...(id ? { id } : {}),
        name,
        price: { amountKobo: parseNairaToKobo(p.priceText)!, currency: 'NGN' },
        includes: linesOf(p.includesText),
        deliveryDays: Number(p.daysText),
      };
    });
    const shape = (list: ServicePackageInput[]) =>
      JSON.stringify(list.map((p) => [p.name, p.price.amountKobo, p.includes, p.deliveryDays]));
    if (shape(packages) !== shape(saved.packages)) patch.packages = packages;
  }
  return Object.keys(patch).length ? patch : null;
}
