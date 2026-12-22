import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { Text } from '@/components';
import { useFeatureFlag } from '@/lib/flags';
import { useAuthStore } from '@/stores/auth-store';
import { useTheme } from '@/theme/ThemeProvider';

import { cartCopy as words } from './copy';
import { useCart } from './use-cart';

/**
 * The way into the cart (R5): a bag with the server's item count. Only for signed-in buyers
 * while `physicalOrders` is on; renders nothing otherwise.
 */
export function CartButton({ testID = 'cart-button' }: { testID?: string }) {
  const { colors } = useTheme();
  const on = useFeatureFlag('physicalOrders');
  const signedIn = useAuthStore((s) => s.status === 'signedIn');
  const count = useCart().data?.itemCount ?? 0;
  if (!on || !signedIn) return null;
  return (
    <Pressable
      onPress={() => router.push('/cart')}
      accessibilityRole="button"
      accessibilityLabel={count > 0 ? words.openWithCount(count) : words.open}
      hitSlop={12}
      testID={testID}
      className="h-10 w-10 items-center justify-center rounded-full active:opacity-70">
      <Ionicons name={count > 0 ? 'bag' : 'bag-outline'} size={24} color={colors.text} />
      {count > 0 ? (
        <View
          className="absolute right-0.5 top-0.5 min-w-4 items-center rounded-full bg-primary px-1"
          testID={`${testID}-badge`}>
          <Text className="font-display text-caption text-text-inverse">
            {count > 99 ? '99+' : count}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}
