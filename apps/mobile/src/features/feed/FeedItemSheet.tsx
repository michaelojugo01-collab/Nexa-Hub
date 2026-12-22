import type { FeedFeedbackAction, FeedItem } from '@nexa/api-contract';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, ListItem, Sheet, Text } from '@/components';
import { ExplainerSheet } from '@/features/guidance/ExplainerSheet';

import { feedCopy as copy } from './copy';
import { useFeedFeedback } from './use-feed-feedback';

const ACTIONS: {
  action: FeedFeedbackAction;
  title: string;
  icon: 'eye-off-outline' | 'storefront-outline' | 'remove-circle-outline';
}[] = [
  { action: 'not_interested', title: copy.notInterested, icon: 'eye-off-outline' },
  { action: 'fewer_from_seller', title: copy.fewerSeller, icon: 'storefront-outline' },
  { action: 'fewer_like_this', title: copy.fewerLikeThis, icon: 'remove-circle-outline' },
];

/**
 * The ⋯ sheet on a For You card: only the feedback the server offers for this item (its
 * `actions`), plus "Why am I seeing this?" with the server's reason, how the feed works and
 * the Privacy switch. Guests and featured items get "Why" only.
 */
export function FeedItemSheet({ item, onClose }: { item: FeedItem | null; onClose: () => void }) {
  const [why, setWhy] = useState(false);
  const [explainer, setExplainer] = useState(false);
  const feedback = useFeedFeedback();
  const close = () => {
    setWhy(false);
    onClose();
  };

  const send = (action: FeedFeedbackAction) => {
    if (!item) return;
    feedback.mutate({ item, action });
    close();
  };

  return (
    <>
      <Sheet
        visible={!!item}
        onClose={close}
        title={why ? copy.whyTitle : copy.sheetTitle}
        testID="feed-sheet">
        {item && !why ? (
          <View className="pb-2">
            {ACTIONS.filter((a) => item.actions.includes(a.action)).map((a) => (
              <ListItem
                key={a.action}
                title={a.title}
                icon={a.icon}
                // These act at once: no arrow, which would promise another screen.
                right={<View />}
                onPress={() => send(a.action)}
                testID={`feed-sheet-${a.action}`}
              />
            ))}
            <ListItem
              title={copy.why}
              icon="help-circle-outline"
              onPress={() => setWhy(true)}
              last
              testID="feed-sheet-why"
            />
          </View>
        ) : null}
        {item && why ? (
          <View className="gap-3 pb-2" testID="feed-sheet-why-body">
            <Text variant="body" className="text-text" testID="feed-sheet-reason">
              {item.reason.text}
            </Text>
            {item.featured ? (
              <Text variant="bodySm" className="text-text-muted">
                {copy.featuredWhy}
              </Text>
            ) : null}
            <Button
              label={copy.howItWorks}
              variant="secondary"
              onPress={() => {
                close();
                setExplainer(true);
              }}
              testID="feed-sheet-how"
            />
            <Button
              label={copy.privacyLink}
              variant="ghost"
              onPress={() => {
                close();
                router.push('/account/consents');
              }}
              testID="feed-sheet-privacy"
            />
            <Text variant="caption" className="text-text-muted">
              {copy.privacyHint}
            </Text>
          </View>
        ) : null}
      </Sheet>
      <ExplainerSheet
        id={explainer ? 'feed' : null}
        onClose={() => setExplainer(false)}
        testID="feed-explainer"
      />
    </>
  );
}
