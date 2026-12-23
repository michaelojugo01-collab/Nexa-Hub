import { act, renderHook } from '@testing-library/react-native';

import { useWorkTab } from '../use-work-tab';

type Tab = 'new' | 'pack' | 'done';
const ORDER: Tab[] = ['new', 'pack', 'done'];

/** The hook as a screen uses it: the counts arrive with the first page. */
const setup = (counts?: Record<Tab, number>) =>
  renderHook(
    (props: { counts?: Record<Tab, number> }) => {
      const tab = useWorkTab<Tab>('new', ORDER);
      tab.settle(props.counts);
      return tab;
    },
    { initialProps: { counts } },
  );

describe('useWorkTab (U-07)', () => {
  it('opens on the first tab with work', async () => {
    const h = await setup();
    expect(h.result.current.tab).toBe('new');
    await h.rerender({ counts: { new: 0, pack: 2, done: 9 } });
    expect(h.result.current.tab).toBe('pack');
  });

  it('stays put when nothing has work, and never moves again after that', async () => {
    const h = await setup({ new: 0, pack: 0, done: 0 });
    expect(h.result.current.tab).toBe('new');
    await h.rerender({ counts: { new: 0, pack: 3, done: 0 } });
    expect(h.result.current.tab).toBe('new');
  });

  it('keeps the tab the person chose', async () => {
    const h = await setup();
    await act(async () => h.result.current.choose('done'));
    await h.rerender({ counts: { new: 1, pack: 2, done: 0 } });
    expect(h.result.current.tab).toBe('done');
  });
});
