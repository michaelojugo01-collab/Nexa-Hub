import type { LegalDocumentId } from '@nexa/api-contract';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { Button, ErrorState, Sheet, Skeleton, Text } from '@/components';
import { isOfflineError } from '@/lib/api/error-message';
import { copy as legalCopy } from '@/features/legal/copy';
import { DraftBanner } from '@/features/legal/DraftBanner';
import { LegalDocumentView } from '@/features/legal/LegalDocumentView';
import { TickBox } from '@/features/legal/TickBox';
import { useLegalDocuments } from '@/features/legal/use-legal';

import { useProductPricing } from '@/features/products/use-product-types';

import { useBecomeSeller } from './use-become-seller';

type Props = {
  visible: boolean;
  onClose: () => void;
  /** After the server made them a seller (the fast path carries on from here). */
  onBecameSeller?: () => void;
};

const SELLER_DOCS: { id: LegalDocumentId; tick: string }[] = [
  { id: 'seller_agreement', tick: legalCopy.seller.tickAgreement },
  { id: 'prohibited_items', tick: legalCopy.seller.tickProhibited },
];

/** F13: two unticked boxes (Seller agreement, Prohibited items policy), versions from the server. */
export function BecomeSellerSheet({ visible, onClose, onBecameSeller }: Props) {
  const upgrade = useBecomeSeller();
  // D6: the fee comes from the server; the line waits for it rather than guessing.
  const feeLabel = useProductPricing().data?.feeLabel;
  const docs = useLegalDocuments();
  const [tickState, setTickState] = useState<{
    key: string;
    ticks: Partial<Record<LegalDocumentId, boolean>>;
  }>({ key: '', ticks: {} });
  const [reading, setReading] = useState<LegalDocumentId | null>(null);
  const versions = SELLER_DOCS.map((s) => docs.data?.data.find((d) => d.id === s.id));
  const versionKey = versions.map((v) => v?.version).join(',');
  // Ticks belong to the versions shown: a new version means a new decision (unticked).
  const ticked = tickState.key === versionKey ? tickState.ticks : {};
  const setTicked = (id: LegalDocumentId, value: boolean) =>
    setTickState({ key: versionKey, ticks: { ...ticked, [id]: value } });
  const close = () => {
    setReading(null);
    onClose();
  };

  const ready = versions.every(Boolean);
  const allTicked = SELLER_DOCS.every((s) => ticked[s.id]);

  return (
    <Sheet visible={visible} onClose={close} title="Become a seller" testID="become-seller-sheet">
      {reading ? (
        <View className="gap-2">
          <Button
            label={legalCopy.gate.back}
            variant="ghost"
            onPress={() => setReading(null)}
            testID="become-seller-reader-back"
          />
          <ScrollView className="max-h-sheet-list">
            <LegalDocumentView id={reading} testID="become-seller-reader" />
          </ScrollView>
        </View>
      ) : (
        <View className="gap-4">
          <Text className="text-sm text-text-muted">
            Open a store and sell digital products, services or physical items. It’s free, needs no
            approval, and you can keep buying as usual.
            {feeLabel ? ` Nexa charges ${feeLabel}.` : ''}
          </Text>
          {!ready ? (
            docs.isError ? (
              <ErrorState
                variant={isOfflineError(docs.error) ? 'offline' : 'error'}
                message={isOfflineError(docs.error) ? undefined : legalCopy.seller.error}
                onRetry={() => void docs.refetch()}
                retrying={docs.isRefetching}
                testID="become-seller-docs-error"
              />
            ) : (
              <View className="gap-2" testID="become-seller-docs-loading">
                <Skeleton className="h-6 w-full" />
                <Skeleton className="h-6 w-full" />
              </View>
            )
          ) : (
            <View className="gap-2">
              {versions.some((v) => v!.draft) ? <DraftBanner testID="become-seller-draft" /> : null}
              {SELLER_DOCS.map((s, i) => (
                <View key={s.id} className="gap-1">
                  <TickBox
                    checked={!!ticked[s.id]}
                    onChange={(v) => setTicked(s.id, v)}
                    label={s.tick}
                    testID={`become-seller-tick-${s.id}`}
                  />
                  <Button
                    label={`${legalCopy.read}: ${versions[i]!.title} (version ${versions[i]!.version})`}
                    variant="ghost"
                    onPress={() => setReading(s.id)}
                    testID={`become-seller-read-${s.id}`}
                  />
                </View>
              ))}
            </View>
          )}
          <Button
            label="Yes, make me a seller"
            loading={upgrade.isPending}
            disabled={!ready || !allTicked || upgrade.isPending}
            onPress={() =>
              upgrade.mutate(
                versions.map((v) => ({ documentId: v!.id, version: v!.version })),
                {
                  onSuccess: () => {
                    close();
                    onBecameSeller?.();
                  },
                },
              )
            }
            testID="become-seller-confirm"
          />
          <Button label="Not now" variant="ghost" onPress={close} />
        </View>
      )}
    </Sheet>
  );
}
