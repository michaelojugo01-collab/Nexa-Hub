import type { ProductIdea } from '@nexa/api-contract';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { Chip, EmptyState, ErrorState, ListItem, Sheet, Skeleton, Text } from '@/components';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { useCategories } from '@/features/onboarding/use-categories';

import { launchCopy } from './copy';
import { useProductIdeas } from './use-product-ideas';

const copy = launchCopy.ideas;

type Props = {
  visible: boolean;
  onClose: () => void;
  onUse: (idea: ProductIdea) => void;
  testID?: string;
};

/** "Need ideas?": the server's examples per category; tapping one presets the first product. */
export function ProductIdeasSheet({ visible, onClose, onUse, testID = 'ideas-sheet' }: Props) {
  const [category, setCategory] = useState<string | null>(null);
  const categories = useCategories();
  const ideas = useProductIdeas(category, visible);

  let body;
  if (ideas.isPending) {
    body = (
      <View className="gap-3" testID={`${testID}-loading`}>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-14 w-full rounded-md" />
        ))}
      </View>
    );
  } else if (ideas.isError) {
    body = (
      <ErrorState
        variant={isOfflineError(ideas.error) ? 'offline' : 'error'}
        message={errorMessage(ideas.error)}
        onRetry={() => void ideas.refetch()}
        retrying={ideas.isRefetching}
        testID={`${testID}-error`}
      />
    );
  } else if (ideas.data.data.length === 0) {
    body = <EmptyState icon="bulb-outline" title={copy.empty} testID={`${testID}-empty`} />;
  } else {
    body = ideas.data.data.map((idea, i, all) => (
      <ListItem
        key={idea.id}
        icon="bulb-outline"
        title={idea.title}
        subtitle={idea.body}
        accessibilityHint={copy.use}
        onPress={() => onUse(idea)}
        last={i === all.length - 1}
        testID={`${testID}-${idea.id}`}
      />
    ));
  }

  return (
    <Sheet visible={visible} onClose={onClose} title={copy.title} testID={testID}>
      <View className="gap-3">
        <Text className="text-body-sm text-text-muted">{copy.subtitle}</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="gap-2">
          <Chip
            label={copy.all}
            selected={category === null}
            onPress={() => setCategory(null)}
            testID={`${testID}-cat-all`}
          />
          {(categories.data ?? []).map((c) => (
            <Chip
              key={c.id}
              label={c.name}
              selected={category === c.slug}
              onPress={() => setCategory(c.slug)}
              testID={`${testID}-cat-${c.slug}`}
            />
          ))}
        </ScrollView>
        <ScrollView className="max-h-sheet-list">{body}</ScrollView>
      </View>
    </Sheet>
  );
}
