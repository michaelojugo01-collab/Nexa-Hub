import type { InventoryItem, StockAdjustRequest } from '@nexa/api-contract';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Chip, Input, SegmentedControl, Sheet, Text } from '@/components';
import { InlineNotice } from '@/features/auth/InlineNotice';
import { newIdempotencyKey } from '@/features/checkout/keys';
import { errorCode, errorMessage, isOfflineError } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';
import { useAdjustStock } from './use-physical';

type Mode = 'add' | 'remove' | 'set';
type Reason = StockAdjustRequest['reason'];
const REASONS: Reason[] = [
  'restock',
  'correction',
  'damaged',
  'sold_elsewhere',
  'returned',
  'other',
];
const words = copy.adjust;

/**
 * Change one stock row. The app sends what the seller asked (add, remove or set) with the count
 * it showed (expectedStock); the server works out the new count and refuses if stock moved.
 */
export function AdjustStockSheet({
  item,
  visible,
  onClose,
  testID = 'adjust-sheet',
}: {
  item: InventoryItem;
  visible: boolean;
  onClose: () => void;
  testID?: string;
}) {
  const adjust = useAdjustStock(item.id);
  const [mode, setMode] = useState<Mode>('add');
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState<Reason>('restock');
  const [note, setNote] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  // The count the seller is looking at (the server's; refreshed when it says stock moved).
  const [changedTo, setChangedTo] = useState<number | null>(null);
  const expected = changedTo ?? item.stock;
  // One key per attempt: a retry of the same tap can't change stock twice.
  const [key, setKey] = useState(() => newIdempotencyKey('stock'));

  function close() {
    setQuantity('');
    setNote('');
    setNotice(null);
    setChangedTo(null);
    setKey(newIdempotencyKey('stock'));
    onClose();
  }

  function onSave() {
    setNotice(null);
    if (!/^\d+$/.test(quantity)) {
      setNotice(words.invalid);
      return;
    }
    const n = Number(quantity);
    const body: StockAdjustRequest = {
      mode: mode === 'set' ? 'set' : 'delta',
      quantity: mode === 'remove' ? -n : n,
      reason,
      expectedStock: expected,
      ...(note.trim() ? { note: note.trim().slice(0, 140) } : {}),
    };
    adjust.mutate(
      { body, key },
      {
        onSuccess: () => {
          toast.show(words.saved, 'success');
          close();
        },
        onError: (error) => {
          if (errorCode(error) === 'STOCK_CHANGED') {
            const current = (error as { details?: { currentStock?: number } | null }).details
              ?.currentStock;
            if (typeof current === 'number') setChangedTo(current);
            // The request changed (a new expectedStock), so it gets a new key.
            setKey(newIdempotencyKey('stock'));
            setNotice(words.changed);
            return;
          }
          setNotice(isOfflineError(error) ? copy.editor.offline : errorMessage(error));
        },
      },
    );
  }

  return (
    <Sheet visible={visible} onClose={close} title={words.title} testID={testID}>
      <View className="gap-4 pb-2">
        <Text className="text-body text-text" testID={`${testID}-current`}>
          {item.variantLabel ? `${item.title}, ${item.variantLabel}` : item.title}
        </Text>
        <Text
          className="font-display text-subheading uppercase text-text"
          testID={`${testID}-expected`}>
          {words.current(expected)}
        </Text>
        {notice ? <InlineNotice tone="error" message={notice} testID={`${testID}-notice`} /> : null}
        <SegmentedControl
          options={(['add', 'remove', 'set'] as Mode[]).map((m) => ({
            value: m,
            label: words.modes[m],
          }))}
          value={mode}
          onChange={setMode}
          accessibilityLabel={words.title}
          testID={`${testID}-mode`}
        />
        <Input
          label={words.quantity[mode]}
          keyboardType="number-pad"
          value={quantity}
          onChangeText={(t) => setQuantity(t.replace(/\D/g, '').slice(0, 5))}
          testID={`${testID}-quantity`}
        />
        <View className="gap-2">
          <Text className="font-display text-label uppercase text-text-muted">{words.reason}</Text>
          <View className="flex-row flex-wrap gap-2">
            {REASONS.map((r) => (
              <Chip
                key={r}
                label={copy.reasons[r]}
                selected={reason === r}
                onPress={() => setReason(r)}
                testID={`${testID}-reason-${r}`}
              />
            ))}
          </View>
        </View>
        <Input
          label={words.note}
          value={note}
          onChangeText={(t) => setNote(t.slice(0, 140))}
          testID={`${testID}-note`}
        />
        <Button
          label={words.save}
          onPress={onSave}
          loading={adjust.isPending}
          testID={`${testID}-save`}
        />
      </View>
    </Sheet>
  );
}
