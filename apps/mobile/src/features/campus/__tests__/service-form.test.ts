import type { ServiceDetails } from '@nexa/api-contract';

import {
  emptyPackage,
  serviceFormFrom,
  servicePackagesProblem,
  servicePatch,
} from '../service-form';

const saved: ServiceDetails = {
  format: 'either',
  packages: [
    {
      id: 'pkg_1',
      name: 'Basic',
      price: { amountKobo: 300_000, currency: 'NGN' },
      includes: ['One hour'],
      deliveryDays: 0,
    },
  ],
};

describe('service form (R7)', () => {
  it('starts with one empty package and sends nothing until something changes', () => {
    expect(serviceFormFrom({ format: 'either', packages: [] }).packages).toHaveLength(1);
    expect(servicePatch(serviceFormFrom(saved), saved)).toBeNull();
  });

  it('keeps an unfinished package on the phone and names what to fix', () => {
    const form = serviceFormFrom(saved);
    form.packages.push({ ...emptyPackage(), name: 'Exam prep', priceText: '50' });
    expect(servicePackagesProblem(form)).toBe('Package 2: add a price of ₦100 or more.');
    expect(servicePatch(form, saved)).toBeNull();
    expect(servicePatch({ ...form, format: 'online' }, saved)).toEqual({ format: 'online' });
  });

  it('sends every package in kobo, keeps ids, and never uses an id twice', () => {
    const form = serviceFormFrom(saved);
    const extra = {
      name: 'Basic',
      priceText: '1,500.50',
      includesText: ' Notes \n\nSlides',
      daysText: '3',
    };
    form.packages.push({ ...emptyPackage(), ...extra });
    const patch = servicePatch(form, saved)!;
    expect(patch.packages).toEqual([
      saved.packages[0],
      {
        name: 'Basic',
        price: { amountKobo: 150_050, currency: 'NGN' },
        includes: ['Notes', 'Slides'],
        deliveryDays: 3,
      },
    ]);
  });
});
