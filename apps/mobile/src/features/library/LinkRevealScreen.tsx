import Ionicons from '@expo/vector-icons/Ionicons';
import type { LibraryItem } from '@nexa/api-contract';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Text, View } from 'react-native';

import { Button, Card, Screen } from '@/components';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { AccessErrorState } from './AccessErrorState';
import { ItemHeader } from './ItemHeader';
import { ReportSheet } from './ReportSheet';
import { forgetContentAccess, useContentAccess } from './use-content-access';

/**
 * LINK items. The link is fetched from the access endpoint only when the buyer taps Reveal,
 * kept in memory while this screen is open, and never written to the phone or logged.
 */
export function LinkRevealScreen({ item }: { item: LibraryItem }) {
  const { colors } = useTheme();
  const [revealed, setRevealed] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const access = useContentAccess(item.id, { enabled: revealed, isLink: true });
  const link = access.data?.link ?? null;

  useEffect(() => () => forgetContentAccess(item.id), [item.id]);

  return (
    <Screen padded={false} edges={['top', 'bottom']} testID="link-screen">
      <ItemHeader
        title={item.product.title}
        subtitle={item.product.store.name}
        onReport={() => setReportOpen(true)}
        testID="link-header"
      />
      <View className="flex-1 gap-4 p-4">
        <View className="items-center gap-2 py-4">
          <View className="h-16 w-16 items-center justify-center rounded-full bg-accent-muted">
            <Ionicons name="link-outline" size={28} color={colors.text} />
          </View>
          <Text className="text-center text-sm text-text-muted">
            {item.product.store.name} shares this as a link (for example a Notion page or a Google
            Drive folder).
          </Text>
        </View>
        {!revealed ? (
          <Button label="Reveal link" onPress={() => setRevealed(true)} testID="link-reveal" />
        ) : access.isPending ? (
          <ActivityIndicator color={colors.text} testID="link-loading" />
        ) : access.isError ? (
          <AccessErrorState
            error={access.error}
            entitlementId={item.id}
            onRetry={() => void access.refetch()}
            retrying={access.isFetching}
            testID="link-error"
          />
        ) : link ? (
          <View className="gap-3">
            <Card>
              <Text selectable className="text-sm text-text" testID="link-value">
                {link}
              </Text>
            </Card>
            <Button
              label="Open link"
              onPress={() => void Linking.openURL(link)}
              testID="link-open"
            />
            <Button
              label="Copy link"
              variant="secondary"
              onPress={async () => {
                await Clipboard.setStringAsync(link);
                toast.show('Link copied', 'success');
              }}
              testID="link-copy"
            />
            <Text className="text-xs text-text-muted">
              Please don’t share it: it’s part of what you paid for. We don’t keep it on your phone.
            </Text>
          </View>
        ) : null}
      </View>
      <ReportSheet
        visible={reportOpen}
        onClose={() => setReportOpen(false)}
        productId={item.product.id}
        entitlementId={item.id}
        existing={item.report}
      />
    </Screen>
  );
}
