import Ionicons from '@expo/vector-icons/Ionicons';
import { fontFamily, typeScale } from '@nexa/ui';
import { router, Tabs } from 'expo-router';
import { useEffect, type ComponentProps } from 'react';
import type { ColorValue } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { useChatUnread } from '@/features/chat/use-chat';
import { useNeedsAttention } from '@/features/disputes/use-disputes';
import { isSeller } from '@/features/profile/is-seller';
import { useReturnTo } from '@/features/stores/return-to';
import { haptics } from '@/lib/haptics';
import { useMotion } from '@/lib/motion/use-motion';
import { useAuthStore } from '@/stores/auth-store';
import { useTheme } from '@/theme/ThemeProvider';

type IconName = ComponentProps<typeof Ionicons>['name'];

function tabIcon(active: IconName, inactive: IconName) {
  function TabIcon({
    color,
    focused,
    size,
  }: {
    color: ColorValue;
    focused: boolean;
    size: number;
  }) {
    return (
      <AnimatedTabIcon
        name={focused ? active : inactive}
        focused={focused}
        size={size}
        color={String(color)}
      />
    );
  }
  return TabIcon;
}

/** The selected tab's icon fills in and grows a little (Reduce Motion: fills only). */
function AnimatedTabIcon({
  name,
  focused,
  size,
  color,
}: {
  name: IconName;
  focused: boolean;
  size: number;
  color: string;
}) {
  const m = useMotion();
  const scale = useSharedValue(1);
  useEffect(() => {
    scale.set(m.reduced ? 1 : withSpring(focused ? 1.1 : 1, m.spring('snappy')));
  }, [focused, m, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return (
    <Animated.View style={style}>
      <Ionicons name={name} size={size} color={color} />
    </Animated.View>
  );
}

export default function TabsLayout() {
  const { colors } = useTheme();
  const seller = isSeller(useAuthStore((s) => s.user));
  // Refund requests and bank disputes waiting for the seller (counted by the server).
  const attention = useNeedsAttention(seller).data ?? 0;
  // Unread chats plus message requests (server count).
  const chats = useChatUnread(useAuthStore((s) => s.status === 'signedIn')).data ?? 0;

  // A new account that signed up from a store page goes back there after onboarding.
  useEffect(() => {
    const path = useReturnTo.getState().path;
    if (!path) return;
    useReturnTo.getState().set(null);
    // After this navigator's first render: the router isn't ready during it.
    const timer = setTimeout(() => router.push(path as never), 0);
    return () => clearTimeout(timer);
  }, []);

  return (
    <Tabs
      screenListeners={{ tabPress: () => haptics.selection() }}
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textSubtle,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        sceneStyle: { backgroundColor: colors.bg },
        // Counts are information, not alarms: primary contrast, not red (status colour).
        tabBarBadgeStyle: {
          backgroundColor: colors.primary,
          color: colors.textInverse,
          fontFamily: fontFamily.display,
          fontSize: typeScale.overline.size,
        },
        tabBarLabelStyle: {
          fontFamily: fontFamily.display,
          fontSize: typeScale.overline.size,
          letterSpacing: typeScale.overline.letterSpacing,
        },
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarButtonTestID: 'tab-home',
          tabBarIcon: tabIcon('home', 'home-outline'),
        }}
      />
      <Tabs.Screen
        name="discover"
        options={{
          title: 'Discover',
          tabBarButtonTestID: 'tab-discover',
          tabBarIcon: tabIcon('compass', 'compass-outline'),
        }}
      />
      <Tabs.Screen
        name="store"
        options={{
          title: 'Store',
          tabBarAccessibilityLabel: 'Create and manage your store',
          tabBarButtonTestID: 'tab-store',
          tabBarBadge: seller && attention > 0 ? attention : undefined,
          tabBarIcon: tabIcon('storefront', 'storefront-outline'),
        }}
      />
      <Tabs.Screen
        name="messages"
        options={{
          title: 'Messages',
          tabBarButtonTestID: 'tab-messages',
          tabBarBadge: chats > 0 ? chats : undefined,
          tabBarIcon: tabIcon('chatbubbles', 'chatbubbles-outline'),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          tabBarButtonTestID: 'tab-profile',
          tabBarIcon: tabIcon('person-circle', 'person-circle-outline'),
        }}
      />
    </Tabs>
  );
}
