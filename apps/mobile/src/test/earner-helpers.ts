import { router as appRouter } from 'expo-router';
import { act, renderRouter, waitFor } from 'expo-router/testing-library';

import { mockServer } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFlagOverrides, type FlagKey } from '@/lib/flags';
import { jsonFile } from '@/lib/json-file';
import { useAuthStore } from '@/stores/auth-store';
import { useToastStore } from '@/stores/toast-store';

import { resetAppState } from './session-helpers';

/** R12 test helpers. Amaka: a seller with a store and no sales. */
export const AMAKA = '+2348077770000';
export const amaka = 'usr_amaka';
export const T = { timeout: 10_000 };

const flags = () => useFlagOverrides.setState({ overrides: {} });

export const resetEarnerTest = Object.assign(
  async () => {
    await resetAppState();
    await mockServer!.reset();
    queryClient.clear();
    jsonFile('earner-moments.json').remove();
    useToastStore.setState({ current: null });
    flags();
  },
  { flags },
);

export function turnOn(...more: FlagKey[]) {
  for (const f of ['earnerLevels', ...more] as FlagKey[])
    useFlagOverrides.getState().setOverride(f, true);
}

export const openApp = Object.assign(
  async (url: string) => {
    const rendered = await renderRouter('./src/app', { initialUrl: '/' });
    await waitFor(() => expect(useAuthStore.getState().status).not.toBe('restoring'));
    await act(async () => appRouter.push(url as never));
    return rendered;
  },
  { go: (url: string) => act(async () => appRouter.push(url as never)) },
);

export async function elapse(ms: number) {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });
}

type Node = { props?: Record<string, unknown>; children?: unknown } | string | null | Node[];

/** Every string on screen, including text drawn inside an SVG. */
export function allText(node: unknown): string {
  const n = node as Node;
  if (typeof n === 'string') return n;
  if (!n) return '';
  if (Array.isArray(n)) return n.map(allText).join(' ');
  const drawn = typeof n.props?.content === 'string' ? n.props.content : '';
  return `${drawn} ${allText(n.children)}`;
}
