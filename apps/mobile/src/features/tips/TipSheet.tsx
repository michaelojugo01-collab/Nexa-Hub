import type { TipSettings, TipVisibility } from '@nexa/api-contract';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Input, SegmentedControl, Sheet, Text } from '@/components';
import { AmountPicker, type AmountChoice } from '@/features/checkout/AmountPicker';
import { CheckoutPanel, type OrderRequest } from '@/features/checkout/BuySheet';
import { newIdempotencyKey } from '@/features/checkout/keys';

import { copy } from './copy';

/**
 * Tip sheet (R1). Step 1: the server's preset amounts or another amount, an optional message
 * and Public/Private. Step 2: the same payment panel as buying (a tip is an order): the server
 * confirms the amount before Pay, and the status screen decides success.
 */
export function TipSheet({
  visible,
  onClose,
  storeSlug,
  storeName,
  settings,
  testID = 'tip-sheet',
}: {
  visible: boolean;
  onClose: () => void;
  storeSlug: string;
  storeName: string;
  settings: TipSettings;
  testID?: string;
}) {
  const presets = settings.presets;
  const firstPick = presets[1] ?? presets[0] ?? null;
  const [choice, setChoice] = useState<AmountChoice>({
    amountKobo: firstPick?.amountKobo ?? null,
    valid: !!firstPick,
  });
  const [message, setMessage] = useState('');
  const [visibility, setVisibility] = useState<TipVisibility>('public');
  const [request, setRequest] = useState<OrderRequest | null>(null);
  // One tip attempt per opening of the sheet: retries reuse its key, a new tip gets a new one.
  const [session, setSession] = useState(() => newIdempotencyKey('tip'));

  function close() {
    setRequest(null);
    setMessage('');
    setSession(newIdempotencyKey('tip'));
    onClose();
  }

  function next() {
    if (!choice.valid || choice.amountKobo === null) return;
    const trimmed = message.trim();
    setRequest({
      body: {
        type: 'tip',
        amount: { amountKobo: choice.amountKobo, currency: 'NGN' },
        tip: { storeSlug, message: trimmed || null, visibility },
      },
      slot: `${session}:${choice.amountKobo}:${visibility}:${trimmed}`,
    });
  }

  return (
    <Sheet visible={visible} onClose={close} title={copy.sheet.title(storeName)} testID={testID}>
      <View className="gap-4 pb-2">
        {!visible ? null : request ? (
          <CheckoutPanel
            request={request}
            onClose={close}
            onBack={() => setRequest(null)}
            trackId={`tip:${storeSlug}`}
            priceLabel={copy.sheet.yourTip}
            testID={testID}
          />
        ) : (
          <View className="gap-4" testID={`${testID}-form`}>
            <AmountPicker
              picks={presets}
              initialKobo={choice.amountKobo}
              minimum={settings.minimum}
              maximum={settings.maximum}
              label={copy.sheet.amount}
              onChange={setChoice}
              testID={`${testID}-amount`}
            />
            <Input
              label={copy.sheet.message}
              helper={`${message.length}/${settings.messageMaxLength}`}
              value={message}
              onChangeText={setMessage}
              maxLength={settings.messageMaxLength}
              multiline
              placeholder={copy.sheet.messagePlaceholder}
              testID={`${testID}-message`}
            />
            <View className="gap-2">
              <SegmentedControl
                options={[
                  { value: 'public', label: copy.sheet.public },
                  { value: 'private', label: copy.sheet.private },
                ]}
                value={visibility}
                onChange={(v) => setVisibility(v as TipVisibility)}
                accessibilityLabel={copy.sheet.visibility}
                testID={`${testID}-visibility`}
              />
              <Text className="text-caption text-text-muted" testID={`${testID}-visibility-help`}>
                {settings.visibilityHelp[visibility]}
              </Text>
            </View>
            <Button
              label={copy.sheet.continue}
              onPress={next}
              disabled={!choice.valid || choice.amountKobo === null}
              fullWidth
              testID={`${testID}-continue`}
            />
          </View>
        )}
      </View>
    </Sheet>
  );
}
