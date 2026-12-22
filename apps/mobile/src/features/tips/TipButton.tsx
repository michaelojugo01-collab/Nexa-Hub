import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState } from 'react';

import { Button } from '@/components';
import { useReturnTo } from '@/features/stores/return-to';
import { useAuthStore } from '@/stores/auth-store';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { TipSheet } from './TipSheet';
import { useStoreTipSettings } from './use-tips';

/**
 * Tip button for a store page or a creator's profile (R1). Shown only while the `tips` flag is
 * on and the server says tips are on for this store and it isn't the viewer's own.
 */
export function TipButton({
  storeSlug,
  storeName,
  testID = 'tip-button',
}: {
  storeSlug: string;
  storeName: string;
  testID?: string;
}) {
  const { colors } = useTheme();
  const settings = useStoreTipSettings(storeSlug);
  const signedIn = useAuthStore((s) => s.status === 'signedIn' && !s.onboarding);
  const [open, setOpen] = useState(false);
  const s = settings.data;
  if (!s || !s.enabled || s.isOwnStore) return null;

  function onPress() {
    if (!signedIn) {
      useReturnTo.getState().set(`/store/${storeSlug}`);
      router.push('/welcome');
      return;
    }
    setOpen(true);
  }

  return (
    <>
      <Button
        label={copy.button}
        size="sm"
        variant="secondary"
        icon={<Ionicons name="heart-outline" size={16} color={colors.text} />}
        onPress={onPress}
        accessibilityLabel={copy.buttonLabel(storeName)}
        testID={testID}
      />
      {signedIn ? (
        <TipSheet
          visible={open}
          onClose={() => setOpen(false)}
          storeSlug={storeSlug}
          storeName={storeName}
          settings={s}
          testID="tip-sheet"
        />
      ) : null}
    </>
  );
}
