import { render, screen } from '@testing-library/react-native';
import fs from 'fs';
import path from 'path';
import { Text } from 'react-native';

import { StoreHeader } from '@/components';
import { chipFor } from '@/features/checkout/order-ui';
import { ORDER_STATUS } from '@/features/orders/status';
import { STAGE } from '@/features/physical-checkout/stage';
import { SERVICE_STAGE } from '@/features/services/stage';

/** Audit D-02 to D-04: one timeline, progress bar, order row, status wording and share path. */

const src = path.join(__dirname, '..');
const sources = (dir: string): string[] =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((f) => {
    const full = path.join(dir, f.name);
    if (f.isDirectory()) return /test/.test(f.name) ? [] : sources(full);
    return /\.tsx?$/.test(f.name) && !/\.test\./.test(f.name) ? [full] : [];
  });
const using = (re: RegExp) =>
  sources(src)
    .filter((f) => re.test(fs.readFileSync(f, 'utf8')))
    .map((f) => path.relative(src, f).replace(/\\/g, '/'))
    .sort();

describe('one of each', () => {
  it('draws progress only in ProgressBar (and StepProgress for steps)', () => {
    expect(using(/accessibilityRole="progressbar"/)).toEqual([
      'components/ProgressBar.tsx',
      'components/StepProgress.tsx',
    ]);
  });

  it('draws Back with one icon, in ScreenHeader (a few screens have their own bar)', () => {
    expect(using(/"arrow-back"|'arrow-back'/)).toEqual([
      'components/ScreenHeader.tsx',
      'features/auth/AuthHeader.tsx',
      'features/chat/ChatScreen.tsx',
      // The editors: a step count, and Back saves the draft.
      'features/physical/PhysicalEditorScreen.tsx',
      'features/products/ProductEditorScreen.tsx',
      'features/search/SearchScreen.tsx',
      'features/services/ServiceEditorScreen.tsx',
    ]);
    // Only the calendar's "previous month", and the ticket before this one.
    expect(using(/"chevron-back"/)).toEqual([
      'features/common/MonthCalendar.tsx',
      'features/events/TicketScreen.tsx',
    ]);
  });

  it('shares links and pictures only through lib/share', () => {
    expect(using(/\bShare\.share\(|wa\.me\/\?text|\.toDataURL\(/)).toEqual(['lib/share.ts']);
  });

  it('gives the same words, colour and icon to the same status everywhere', () => {
    const shared = Object.values(ORDER_STATUS) as unknown[];
    for (const map of [STAGE, SERVICE_STAGE, chipFor]) {
      for (const status of Object.values(map)) expect(shared).toContain(status);
    }
    const labels = Object.values(ORDER_STATUS).map((s) => s.label);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it('shows a store’s badges in a fixed order: checks, level, Top referrer, student', async () => {
    await render(
      <StoreHeader
        name="Adaeze Prints"
        slug="adaezeprints"
        followerCount={1}
        productCount={1}
        verified
        badges={<Text>checks</Text>}
        level={{ key: 'gold', name: 'Gold', rank: 3 } as never}
        badge={<Text>referrer</Text>}
        studentBadge={<Text>student</Text>}
      />,
    );
    const words = JSON.stringify(screen.toJSON());
    const at = ['checks', 'Gold', 'referrer', 'student'].map((w) => words.lastIndexOf(`"${w}"`));
    expect(at.every((n) => n > 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
});
