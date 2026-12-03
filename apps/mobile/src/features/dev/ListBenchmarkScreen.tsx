import type { ProductSummary } from '@nexa/api-contract';
import { useBenchmark, type FlashListRef } from '@shopify/flash-list';
import { Redirect } from 'expo-router';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { Platform, View } from 'react-native';

import { Button, Text } from '@/components';
import { ProductGrid } from '@/features/discover/ProductGrid';
import { api } from '@/lib/api/client';
import { config } from '@/lib/config';
import { useMockControl } from '@/mocks/mock-control';

const TARGET = 500;
const PAGE = 50;

/**
 * Dev only (F10, Part 8 budget "60 fps with 500 items"): loads 500 products through the API at
 * the current mock speed, times the first page and the whole list, then runs FlashList's
 * auto-scroll benchmark on the real product grid. Run it on a mid-range Android phone with a
 * release-like build (development builds are slower); turn on the Perf Monitor for UI fps.
 */
export function ListBenchmarkScreen() {
  const network = useMockControl((s) => s.network);
  const [items, setItems] = useState<ProductSummary[]>([]);
  const [firstPageMs, setFirstPageMs] = useState<number | null>(null);
  const [allMs, setAllMs] = useState<number | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<FlashListRef<ProductSummary>>(null);
  const { startBenchmark, isBenchmarkRunning } = useBenchmark(
    // FlashList's hook types the ref as never null; it is set once the grid mounts.
    ref as RefObject<FlashListRef<ProductSummary>>,
    (r) => setResult(r.formattedString ?? JSON.stringify(r.js)),
    { startManually: true, repeatCount: 2 },
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const start = Date.now();
      const all: ProductSummary[] = [];
      let cursor: string | undefined;
      try {
        do {
          const page = await api.listProducts({ cursor, limit: PAGE });
          if (cancelled) return;
          if (!all.length) setFirstPageMs(Date.now() - start);
          all.push(...page.data);
          setItems([...all]);
          cursor = page.nextCursor ?? undefined;
        } while (cursor && all.length < TARGET);
        setAllMs(Date.now() - start);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!__DEV__ && !config.useMocks) return <Redirect href="/" />;

  return (
    <View className="flex-1 bg-bg" testID="dev-list-benchmark">
      <View className="gap-1 border-b border-border px-4 py-3">
        <Text className="text-sm text-text" testID="dev-benchmark-load">
          {Platform.OS} · mock speed: {network} · items: {items.length}/{TARGET} · first page:{' '}
          {firstPageMs ?? '…'} ms · all: {allMs ?? '…'} ms
        </Text>
        {error ? <Text className="text-sm text-error">{error}</Text> : null}
        <Text className="text-xs text-text-muted" selectable testID="dev-benchmark-result">
          {result ?? 'Scroll result appears here (JS fps, avg and min).'}
        </Text>
        <Button
          label={isBenchmarkRunning ? 'Scrolling…' : 'Run scroll benchmark'}
          size="sm"
          disabled={isBenchmarkRunning || allMs === null}
          onPress={() => {
            setResult(null);
            startBenchmark();
          }}
          testID="dev-benchmark-run"
        />
      </View>
      <ProductGrid listRef={ref} products={items} onPress={() => {}} testID="dev-benchmark-grid" />
    </View>
  );
}
