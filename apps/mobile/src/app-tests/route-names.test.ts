import { reservedSlugs } from '@nexa/mocks';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { mapIncomingLink } from '@/lib/incoming-link';

/** Audit B-05 and B-06: a store's link is /{slug}, so every route name must be known and kept. */
const strip = (name: string) => name.replace(/\.tsx?$/, '');
const isPage = (name: string) =>
  !/^[_+[]|\.(css|ico|png)$|__tests__/.test(name) && name !== 'index.tsx';

function routes(dir: string): string[] {
  return readdirSync(dir)
    .filter(isPage)
    .flatMap((name) => (name.startsWith('(') ? routes(join(dir, name)) : [strip(name)]));
}

const app = [...new Set(routes(join(__dirname, '..', 'app')))];

it('reads the routes', () => {
  expect(app).toEqual(expect.arrayContaining(['cart', 'legal', 'phone', 'messages', 'store']));
});

it.each(app.filter((r) => r !== 'dev'))('a link to /%s opens that page, not a store', (route) => {
  expect(mapIncomingLink(`nexahub://${route}/x`)).toBe(`/${route}/x`);
});

it.each(app)('no store can be called "%s"', (route) => {
  expect(reservedSlugs).toContain(route);
});

it('no store can take a public web page’s name', () => {
  const web = join(__dirname, '../../../web/src/app');
  expect(existsSync(web)).toBe(true);
  const pages = readdirSync(web, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !/^[[_]/.test(d.name))
    .map((d) => d.name)
    .filter((name) => name.length >= 3); // shorter names aren't valid store links
  for (const page of pages) expect(reservedSlugs).toContain(page);
});
