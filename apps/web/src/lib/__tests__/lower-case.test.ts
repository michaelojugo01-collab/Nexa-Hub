import { describe, expect, it } from 'vitest';

import { lowerCasePath } from '../lower-case';

describe('addresses in capitals (audit W-01)', () => {
  it.each([
    ['/ADAEZEPRINTS', '/adaezeprints'],
    ['/AdaezePrints/Ankara-Pack', '/adaezeprints/ankara-pack'],
    ['/@Ada_Prints', '/@ada_prints'],
    ['/c/Back-To-School', '/c/back-to-school'],
  ])('%s goes to %s', (from, to) => expect(lowerCasePath(from)).toBe(to));

  it.each(['/', '/adaezeprints', '/logo.PNG', '/caf%C3%A9'])('%s stays', (path) =>
    expect(lowerCasePath(path)).toBeNull(),
  );
});
