import type { CampaignType } from '@nexa/api-contract';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Button, EmptyState, Screen, SelectionMark, StepProgress, Text } from '@/components';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorMessage } from '@/lib/api/error-message';
import { cn } from '@/lib/cn';
import { useFeatureFlag } from '@/lib/flags';

import { Loaded, Notice } from './campaign-ui';
import { ownerCopy as copy } from './owner-copy';
import { useCampaignOptions } from './use-campaigns';
import { useCreateCampaign } from './use-my-campaigns';

/** /seller/campaigns/new (R14), step 1: clipping, UGC by views, or UGC at a fixed fee. */
export function NewCampaignScreen() {
  const on = useFeatureFlag('campaigns');
  const options = useCampaignOptions();
  const create = useCreateCampaign();
  const [type, setType] = useState<CampaignType | null>(null);
  const o = options.data;
  return (
    <Screen
      scroll
      padded={false}
      edges={['top', 'bottom']}
      footer={
        on && o?.canCreate ? (
          <Button
            label={copy.type.next}
            fullWidth
            disabled={!type}
            loading={create.isPending}
            onPress={() =>
              type &&
              create.mutate(type, {
                onSuccess: (c) =>
                  router.replace({ pathname: '/seller/campaigns/[id]/edit', params: { id: c.id } }),
              })
            }
            testID="new-campaign-next"
          />
        ) : undefined
      }
      testID="new-campaign-screen">
      <ItemHeader title={copy.editor.title} testID="new-campaign-header" />
      <View className="gap-6 px-5 py-5">
        {!on ? (
          <EmptyState icon="megaphone-outline" title={copy.off} />
        ) : (
          <Loaded query={options} testID="new-campaign">
            {({ types, createBlock }) =>
              createBlock ? (
                <Notice body={createBlock.message} testID="new-campaign-block" />
              ) : (
                <>
                  <StepProgress step={1} total={copy.steps.length} label={copy.steps[0]} />
                  <Text accessibilityRole="header" className="font-display text-title text-text">
                    {copy.type.title}
                  </Text>
                  <View accessibilityRole="radiogroup" className="gap-3">
                    {types.map((t) => (
                      <Pressable
                        key={t.type}
                        onPress={() => setType(t.type)}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: type === t.type }}
                        accessibilityLabel={`${t.label}. ${t.description}`}
                        className={cn(
                          'min-h-12 flex-row items-center gap-3 rounded-lg border bg-surface p-4',
                          type === t.type ? 'border-text' : 'border-border',
                        )}
                        testID={`new-campaign-${t.type}`}>
                        <View className="flex-1 gap-1">
                          <Text variant="subheading" className="text-text">
                            {t.label}
                          </Text>
                          <Text className="text-body-sm text-text-muted">{t.description}</Text>
                        </View>
                        <SelectionMark kind="radio" selected={type === t.type} />
                      </Pressable>
                    ))}
                  </View>
                  {create.isError ? (
                    <Notice body={errorMessage(create.error)} testID="new-campaign-error" />
                  ) : null}
                </>
              )
            }
          </Loaded>
        )}
      </View>
    </Screen>
  );
}
