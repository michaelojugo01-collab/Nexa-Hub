import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import {
  Avatar,
  Badge,
  Button,
  Card,
  ErrorState,
  ListGroup,
  ListItem,
  Screen,
  Sheet,
  Skeleton,
  Text,
  Toggle,
} from '@/components';
import { copy as eventCopy } from '@/features/events/copy';
import { copy as campaignCopy } from '@/features/campaigns/copy';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { logout } from '@/lib/auth/session';
import { config } from '@/lib/config';
import { formatNigerianPhone } from '@/lib/phone';
import { useAuthStore } from '@/stores/auth-store';
import { toast } from '@/stores/toast-store';
import { useThemePreference } from '@/theme/theme-preference';
import { useHapticsPreference } from '@/lib/haptics';
import { copy as earningsCopy } from '@/features/earnings/copy';
import { usePayAccess, usePayoutGuard } from '@/features/earnings/use-earnings';
import { copy as chatCopy } from '@/features/chat/copy';
import { copy as disputeCopy } from '@/features/disputes/copy';
import { copy as notificationCopy } from '@/features/notifications/copy';
import { copy as legalCopy } from '@/features/legal/copy';
import { copy as privacyCopy } from '@/features/privacy/copy';
import { copy as verificationCopy } from '@/features/verification/copy';
import { onboardingCopy } from '@/features/onboarding/copy';
import { IntentSheet } from '@/features/onboarding/IntentSheet';
import { useOnboarding, useUpdateOnboarding } from '@/features/onboarding/use-onboarding';
import { EarnerSummary } from '@/features/earner/EarnerSummary';
import { launchCopy } from '@/features/launch/copy';
import { campusCopy } from '@/features/campus/copy';
import { useMyCampus } from '@/features/campus/use-campus';
import { useFeatureFlag } from '@/lib/flags';
import { guidanceCopy } from '@/features/guidance/copy';
import { copy as referralCopy } from '@/features/referrals/copy';
import { AnnouncementCard } from '@/features/guidance/AnnouncementCard';
import { useIsAmbassador } from '@/features/referrals/use-referrals';
import { copy as reviewCopy } from '@/features/reviews/copy';

import { AppearanceSheet, appearanceLabels } from './AppearanceSheet';
import { isSeller } from './is-seller';
import { useMe } from './use-me';

function ProfileSkeleton() {
  return (
    <View className="items-center gap-3 pt-8" testID="profile-loading">
      <Skeleton className="h-24 w-24 rounded-full" />
      <Skeleton className="h-5 w-40" />
      <Skeleton className="h-4 w-24" />
    </View>
  );
}

export function ProfileScreen() {
  const me = useMe();
  const localAvatarUri = useAuthStore((s) => s.localAvatarUri);
  const [logoutSheet, setLogoutSheet] = useState(false);
  const [appearanceSheet, setAppearanceSheet] = useState(false);
  const [intentSheet, setIntentSheet] = useState(false);
  const onboarding = useOnboarding();
  const intent = onboarding.data?.intent;
  const restore = useUpdateOnboarding();
  const referrals = useFeatureFlag('referrals');
  const leaderboard = useFeatureFlag('affiliateLeaderboard');
  const ambassador = useIsAmbassador();
  const payAccess = usePayAccess();
  // R7: under 18, identity checks unlock nothing yet (the server's payoutGuard says so).
  const { guard } = usePayoutGuard(payAccess === 'yes');
  // The setup guide was hidden: offer it back (the server still decides whether it shows).
  const guideHidden =
    !!onboarding.data?.checklist && onboarding.data.dismissed.includes('card:checklist');
  const themePreference = useThemePreference((s) => s.preference);
  const hapticsOn = useHapticsPreference((s) => s.enabled);
  const setHapticsOn = useHapticsPreference((s) => s.setEnabled);
  const [loggingOut, setLoggingOut] = useState(false);
  const studentOn = useFeatureFlag('studentMarketplace');
  const myCampus = useMyCampus();
  const reviewsOn = useFeatureFlag('reviews');
  const eventsOn = useFeatureFlag('events');
  const campaignsOn = useFeatureFlag('campaigns');
  const user = me.data;

  if (!user) {
    return (
      <Screen testID="profile-screen">
        {me.isError ? (
          <ErrorState
            testID="profile-error"
            error={me.error}
            onRetry={() => void me.refetch()}
            retrying={me.isRefetching}
          />
        ) : (
          <ProfileSkeleton />
        )}
      </Screen>
    );
  }

  const seller = isSeller(user);
  const needsEmail = !user.email || !user.emailVerified;

  return (
    <Screen scroll testID="profile-screen">
      <View className="items-center gap-2 pb-6 pt-8">
        <Avatar
          name={user.displayName ?? user.username ?? 'You'}
          uri={localAvatarUri ?? user.avatarUrl}
          size="xl"
          ring={seller}
        />
        <Text
          accessibilityRole="header"
          className="text-xl font-display text-text"
          testID="profile-name">
          {user.displayName ?? 'Your name'}
        </Text>
        {user.username ? <Text className="text-sm text-text-muted">@{user.username}</Text> : null}
        <View className="flex-row gap-2">
          {seller ? (
            <Badge label="Seller" variant="inverse" testID="profile-role-seller" />
          ) : (
            <Badge label="Buyer" testID="profile-role-buyer" />
          )}
        </View>
        {user.bio ? <Text className="text-center text-sm text-text">{user.bio}</Text> : null}
      </View>

      {me.isError ? (
        <Text className="pb-3 text-center text-xs text-text-subtle" testID="profile-stale">
          {isOfflineError(me.error)
            ? 'Offline — showing your saved profile.'
            : 'Couldn’t refresh your profile.'}
        </Text>
      ) : null}

      <AnnouncementCard screen="profile" className="mb-4" />

      {needsEmail ? (
        <Card
          className="mb-4 bg-accent-muted"
          testID="profile-email-reminder"
          onPress={() => router.push('/account/email')}
          accessibilityLabel="Add and verify your email">
          <Text className="text-sm font-display text-text">
            {user.email ? 'Verify your email' : 'Add your email'}
          </Text>
          <Text className="text-sm text-text-muted">
            {user.email
              ? `We sent a link to ${user.email}. Verify it to secure your account.`
              : 'Get receipts and recover your account if you lose your phone.'}
          </Text>
        </Card>
      ) : null}

      {seller ? <EarnerSummary className="mb-4" testID="profile-earner" /> : null}

      <View className="gap-6">
        <ListGroup title="Buying">
          <ListItem
            icon="library-outline"
            title="Library"
            subtitle="Everything you’ve bought"
            onPress={() => router.push('/library')}
            testID="profile-library"
          />
          {eventsOn ? (
            <ListItem
              icon="ticket-outline"
              title={eventCopy.tickets.title}
              subtitle={eventCopy.tickets.profileBody}
              onPress={() => router.push('/tickets')}
              testID="profile-tickets"
            />
          ) : null}
          <ListItem
            icon="receipt-outline"
            title="Orders"
            subtitle="Payments and receipts"
            onPress={() => router.push('/orders')}
            testID="profile-orders"
          />
          <ListItem
            icon="flag-outline"
            title={disputeCopy.myRequests.title}
            subtitle={disputeCopy.myRequests.profileSubtitle}
            onPress={() => router.push('/disputes')}
            testID="profile-requests"
          />
          {reviewsOn ? (
            <ListItem
              icon="star-outline"
              title={reviewCopy.mine.title}
              subtitle="Reviews you wrote and orders to review"
              onPress={() => router.push('/account/reviews' as Href)}
              testID="profile-reviews"
            />
          ) : null}
        </ListGroup>
        <ListGroup title="Earning">
          <ListItem
            icon="storefront-outline"
            title={seller ? 'Your store' : 'Start selling'}
            subtitle={
              seller ? 'Products, sales and payouts' : 'Your store and first product in 5 minutes'
            }
            onPress={() => router.push(seller ? '/store' : '/seller/launch')}
            testID="profile-seller-row"
          />
          {payAccess === 'yes' ? (
            // Sellers, and buyers with referral or ambassador pay (R8).
            <ListItem
              icon="cash-outline"
              title={earningsCopy.dashboard.title}
              subtitle={seller ? earningsCopy.dashboard.body : earningsCopy.dashboard.payeeBody}
              onPress={() => router.push('/seller/earnings')}
              testID="profile-earnings"
            />
          ) : null}
          {referrals ? (
            <ListItem
              icon="gift-outline"
              title={referralCopy.profileRow}
              subtitle={referralCopy.profileRowBody}
              onPress={() => router.push('/account/refer')}
              testID="profile-refer"
            />
          ) : null}
          {ambassador ? (
            <ListItem
              icon="school-outline"
              title={referralCopy.ambassador.title}
              subtitle={referralCopy.ambassador.profileRowBody}
              onPress={() => router.push('/account/ambassador')}
              testID="profile-ambassador"
            />
          ) : null}
          {campaignsOn ? (
            <ListItem
              icon="megaphone-outline"
              title={campaignCopy.profileRow}
              subtitle={campaignCopy.profileBody}
              onPress={() => router.push('/campaigns')}
              testID="profile-earn"
            />
          ) : null}
          {leaderboard && !referrals ? (
            // With Refer and earn on, the list is reached from there.
            <ListItem
              icon="trophy-outline"
              title={referralCopy.board.title}
              subtitle={referralCopy.board.rowBody}
              onPress={() => router.push('/leaderboards?tab=referrers')}
              testID="profile-leaderboard"
            />
          ) : null}
        </ListGroup>
        <ListGroup title="You">
          <ListItem
            icon="create-outline"
            title="Edit profile"
            onPress={() => router.push('/account/edit-profile')}
            testID="profile-edit"
          />
          <ListItem
            icon="mail-outline"
            title="Email"
            subtitle={
              user.email
                ? `${user.email}${user.emailVerified ? '' : ' · not verified'}`
                : 'Not added'
            }
            onPress={() => router.push('/account/email')}
            testID="profile-email"
          />
          {user.phone ? (
            <ListItem
              icon="call-outline"
              title="Phone"
              subtitle={formatNigerianPhone(user.phone)}
            />
          ) : null}
          {payAccess === 'yes' && !guard ? (
            <ListItem
              icon="shield-checkmark-outline"
              title={verificationCopy.hub.title}
              subtitle={verificationCopy.hub.profileSubtitle}
              onPress={() => router.push('/seller/verification')}
              testID="profile-verification"
            />
          ) : null}
          {studentOn ? (
            <ListItem
              icon="school-outline"
              title={campusCopy.verify.title}
              subtitle={campusCopy.verify.profileBody}
              onPress={() => router.push('/account/student-verification')}
              testID="profile-student-verification"
            />
          ) : null}
          {studentOn ? (
            <ListItem
              icon="map-outline"
              title={campusCopy.settings.title}
              subtitle={myCampus.campus?.name ?? campusCopy.settings.none}
              onPress={() => router.push('/student-marketplace/campus')}
              testID="profile-campus"
            />
          ) : null}
          <ListItem
            icon="compass-outline"
            title={onboardingCopy.profileRow}
            subtitle={intent ? onboardingCopy.intentWords[intent] : 'Not chosen'}
            onPress={() => setIntentSheet(true)}
            testID="profile-intent"
          />
        </ListGroup>
        <ListGroup title="Settings">
          <ListItem
            icon="notifications-outline"
            title={notificationCopy.prefs.title}
            subtitle={notificationCopy.prefs.profileSubtitle}
            onPress={() => router.push('/account/notifications')}
            testID="profile-notifications"
          />
          <ListItem
            icon="eye-off-outline"
            title={chatCopy.privacy.title}
            subtitle={chatCopy.privacy.profileSubtitle}
            onPress={() => router.push('/account/privacy')}
            testID="profile-privacy"
          />
          <ListItem
            icon="contrast-outline"
            title="Appearance"
            subtitle={appearanceLabels[themePreference]}
            onPress={() => setAppearanceSheet(true)}
            testID="profile-appearance"
          />
          <ListItem
            icon="phone-portrait-outline"
            title="Vibration"
            subtitle="A light buzz for taps that matter"
            right={
              <Toggle
                value={hapticsOn}
                onValueChange={setHapticsOn}
                accessibilityLabel="Vibration"
                testID="profile-haptics-switch"
              />
            }
            testID="profile-haptics"
          />
          <ListItem
            icon="lock-closed-outline"
            title="App lock"
            onPress={() => router.push('/account/app-lock')}
            testID="profile-app-lock"
          />
        </ListGroup>
        <ListGroup title="Help and legal">
          <ListItem
            icon="help-buoy-outline"
            title={guidanceCopy.help.profileRow}
            subtitle={guidanceCopy.help.profileRowBody}
            onPress={() => router.push('/account/help')}
            testID="profile-help"
          />
          {guideHidden ? (
            <ListItem
              icon="list-outline"
              title={launchCopy.checklist.profileRow}
              subtitle={launchCopy.checklist.profileRowBody}
              onPress={() =>
                restore.mutate(
                  { restore: ['card:checklist'] },
                  {
                    onSuccess: () => router.navigate('/'),
                    onError: (error) => toast.show(errorMessage(error), 'error'),
                  },
                )
              }
              testID="profile-setup-guide"
            />
          ) : null}
          <ListItem
            icon="document-text-outline"
            title={legalCopy.list.title}
            subtitle={legalCopy.list.profileSubtitle}
            onPress={() => router.push('/account/legal')}
            testID="profile-legal"
          />
          <ListItem
            icon="options-outline"
            title={privacyCopy.consents.title}
            subtitle={privacyCopy.consents.profileSubtitle}
            onPress={() => router.push('/account/consents')}
            testID="profile-consents"
          />
          <ListItem
            icon="download-outline"
            title="Export my data"
            onPress={() => router.push('/account/data-export')}
            testID="profile-export"
          />
          <ListItem
            icon="trash-outline"
            title="Delete account"
            onPress={() => router.push('/account/delete')}
            testID="profile-delete"
          />
        </ListGroup>
        <ListGroup>
          <ListItem
            icon="log-out-outline"
            title="Log out"
            onPress={() => setLogoutSheet(true)}
            testID="profile-logout"
          />
        </ListGroup>
      </View>

      {config.devTools ? (
        <Card flush className="mt-4 px-5">
          <ListItem
            icon="construct-outline"
            title="Components"
            subtitle="Developer gallery"
            onPress={() => router.push('/dev/components')}
            testID="profile-dev-components"
          />
          <ListItem
            icon="bug-outline"
            title="Dev settings"
            subtitle="Mock failures and session tools"
            onPress={() => router.push('/dev/settings')}
            testID="profile-dev-settings"
            last
          />
        </Card>
      ) : null}

      <AppearanceSheet visible={appearanceSheet} onClose={() => setAppearanceSheet(false)} />
      <IntentSheet visible={intentSheet} onClose={() => setIntentSheet(false)} />

      <Sheet
        visible={logoutSheet}
        onClose={() => setLogoutSheet(false)}
        title="Log out?"
        testID="logout-sheet">
        <View className="gap-3">
          <Text className="text-sm text-text-muted">
            You’ll need a code sent to your phone or email to sign back in.
          </Text>
          <Button
            label="Log out"
            loading={loggingOut}
            onPress={async () => {
              setLoggingOut(true);
              await logout();
            }}
            testID="logout-confirm"
          />
          <Button label="Cancel" variant="ghost" onPress={() => setLogoutSheet(false)} />
        </View>
      </Sheet>
    </Screen>
  );
}
