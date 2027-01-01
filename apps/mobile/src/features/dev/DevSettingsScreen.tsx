import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Platform, View } from 'react-native';

import { Button, Card, Input, Screen, Text } from '@/components';
import { SimulatePurchaseButton } from '@/features/library/SimulatePurchaseButton';
import { useTimingStore } from '@/features/library/timing';
import { ChatDevTools } from './ChatDevTools';
import { ImportDevTools } from './ImportDevTools';
import { MembershipDevTools } from './MembershipDevTools';
import { CampusDevTools } from './CampusDevTools';
import { PhysicalOrderDevTools } from './PhysicalOrderDevTools';
import { CampaignDevTools } from './CampaignDevTools';
import { EventDevTools } from './EventDevTools';
import { EarnerDevTools } from './EarnerDevTools';
import { ReviewDevTools } from './ReviewDevTools';
import { ServiceDevTools } from './ServiceDevTools';
import { DisputeDevTools } from './DisputeDevTools';
import { LegalDevTools } from './LegalDevTools';
import { AppStatusDevTools } from './AppStatusDevTools';
import { AnalyticsDevTools } from './AnalyticsDevTools';
import { GuidanceDevTools } from './GuidanceDevTools';
import { ReferralDevTools } from './ReferralDevTools';
import { OnboardingDevTools } from './OnboardingDevTools';
import { SearchDevTools } from './SearchDevTools';
import { Toggle } from './Toggle';
import { mockEarnings, mockLibrary, mockProducts, mockServer } from '@/lib/api/client';
import { resetSharedMock, sharedMockUrl } from '@/lib/api/shared-mock';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { refreshMe } from '@/lib/auth/session';
import { signOutLocally } from '@/lib/auth/sign-out';
import { config } from '@/lib/config';
import { useFeatureFlag, useFlagOverrides } from '@/lib/flags';
import { formatNigerianPhone } from '@/lib/phone';
import { fixtureUsers, MOCK_OTP_CODE, type PayoutRunOutcome } from '@nexa/mocks';
import { useMockControl } from '@/mocks/mock-control';
import { useAuthStore } from '@/stores/auth-store';
import { toast } from '@/stores/toast-store';

import SmsRetriever from '../../../modules/sms-retriever';

/** Dev-only tools for exercising F1 states against the mock backend. */
export function DevSettingsScreen() {
  const control = useMockControl();
  const user = useAuthStore((s) => s.user);
  const physicalProducts = useFeatureFlag('physicalProducts');
  const timings = useTimingStore((s) => s.results);
  const [simulateId, setSimulateId] = useState('prd_006');
  const setFlag = useFlagOverrides((s) => s.setOverride);
  if (!config.devTools) return <Redirect href="/" />;

  /** Swap in a token that the mock server sees as expired: the next request must refresh. */
  const expireAccessToken = async () => {
    if (!user) return;
    useAuthStore.setState({ accessToken: `at.${user.id}.0.expired` });
    const me = await refreshMe();
    toast.show(
      me ? 'Token expired → refreshed silently' : 'Refresh failed → signed out',
      me ? 'success' : 'error',
    );
  };

  return (
    <Screen scroll edges={[]} testID="dev-settings">
      <View className="gap-4 pt-4">
        <Text className="text-sm text-text-muted">
          Mocks: {config.useMocks ? 'on' : 'off'} · Code: {MOCK_OTP_CODE} · Access token TTL:{' '}
          {config.mockAccessTokenTtlSec}s · Lock after: {config.appLockAfterSec}s · Delay:{' '}
          {config.mockDelayMs}ms
        </Text>

        <Button
          label="Mock or real API"
          variant="secondary"
          onPress={() => router.push('/dev/api')}
          testID="dev-open-api-modes"
        />

        <Card flush className="px-4">
          <Toggle
            title="SMS down"
            subtitle="SMS codes fail with SMS_UNAVAILABLE"
            value={control.smsDown}
            onChange={(v) => control.set({ smsDown: v })}
            testID="dev-sms-down"
          />
          <Toggle
            title="Rate limited"
            subtitle="Code requests and checks return RATE_LIMITED"
            value={control.rateLimited}
            onChange={(v) => control.set({ rateLimited: v })}
            testID="dev-rate-limited"
          />
          <Toggle
            title="Network offline"
            subtitle="Every mocked request fails like no connection"
            value={control.offline}
            onChange={(v) => control.set({ offline: v })}
            testID="dev-offline"
          />
          <Toggle
            title="Store uploads fail"
            subtitle="Every store image upload fails (otherwise about 1 in 6)"
            value={control.uploadsFail}
            onChange={(v) => control.set({ uploadsFail: v })}
            testID="dev-uploads-fail"
          />
          <Toggle
            title="Product upload drops"
            subtitle="Every product upload part fails like a dropped connection"
            value={control.networkDrops}
            onChange={(v) => control.set({ networkDrops: v })}
            testID="dev-network-drops"
          />
          <Toggle
            title="Files fail virus scan"
            subtitle="Every finished product file is rejected"
            value={control.filesRejected}
            onChange={(v) => control.set({ filesRejected: v })}
            testID="dev-files-rejected"
          />
        </Card>

        <AppStatusDevTools />

        <Card flush className="px-4">
          <Text className="pt-3 text-sm font-display text-text">Library (F5)</Text>
          <Toggle
            title="4G (throttled)"
            subtitle="170 ms per request and 4 Mbps for files, for the open-time check"
            value={control.throttle4g}
            onChange={(v) => control.set({ throttle4g: v })}
            testID="dev-throttle-4g"
          />
          <Toggle
            title="Signed URLs last 20 s"
            subtitle="Instead of 5 minutes: see players and the reader renew them quietly"
            value={control.shortSignedUrls}
            onChange={(v) => control.set({ shortSignedUrls: v })}
            testID="dev-short-urls"
          />
          <Toggle
            title="Act as a new device"
            subtitle="Opening an item already on 2 devices shows the device limit"
            value={control.actAsNewDevice}
            onChange={(v) => control.set({ actAsNewDevice: v })}
            testID="dev-new-device"
          />
        </Card>

        <Card flush className="px-4">
          <Text className="pt-3 text-sm font-display text-text">Checkout (F6)</Text>
          <Toggle
            title="Checkout kill switch"
            subtitle="Orders and payments answer CHECKOUT_DISABLED"
            value={control.checkoutDisabled}
            onChange={(v) => control.set({ checkoutDisabled: v })}
            testID="dev-checkout-disabled"
          />
          <Toggle
            title="Transfers confirm in 15 s"
            subtitle={`Instead of ${config.mockTransferConfirmSec} s for bank transfer and USSD`}
            value={control.fastTransfers}
            onChange={(v) => control.set({ fastTransfers: v })}
            testID="dev-fast-transfers"
          />
          <View className="gap-2 py-3">
            <Text className="text-sm text-text">Simulate purchase (skips checkout)</Text>
            <Input
              label="Product id"
              value={simulateId}
              onChangeText={setSimulateId}
              autoCapitalize="none"
              placeholder="prd_006"
              testID="dev-simulate-id"
            />
            <SimulatePurchaseButton productId={simulateId.trim()} />
          </View>
        </Card>

        {user ? <EarningsDevTools userId={user.id} /> : null}
        {user ? <MembershipDevTools userId={user.id} /> : null}
        {user ? <EarnerDevTools userId={user.id} /> : null}
        <CampaignDevTools />
        <EventDevTools />
        <PhysicalOrderDevTools />
        {user ? <CampusDevTools userId={user.id} /> : null}
        <ReviewDevTools />
        <ServiceDevTools />
        {user ? <DisputeDevTools /> : null}
        {user ? <LegalDevTools /> : null}
        {user ? <ChatDevTools userId={user.id} /> : null}
        <Button
          label="Notification log (F9)"
          variant="secondary"
          onPress={() => router.push('/dev/notifications')}
          testID="dev-open-notification-log"
        />

        <Card testID="dev-timings">
          <Text className="pb-2 text-sm font-display text-text">Open times (tap → content)</Text>
          {timings.length ? (
            timings.map((t) => (
              <Text key={t.at} className="text-xs text-text-muted">
                {t.label}: {t.ms} ms{control.throttle4g ? '' : ' (not throttled)'}
              </Text>
            ))
          ) : (
            <Text className="text-xs text-text-subtle">
              Use “Simulate purchase (dev)” on a product page, or open a library item.
            </Text>
          )}
        </Card>

        {user ? (
          <Button
            label="Refund my newest purchase"
            variant="secondary"
            onPress={async () => {
              const mine = (await mockLibrary?.entitlementsOf(user.id)) ?? [];
              const newest = [...mine].sort((a, b) =>
                b.purchasedAt.localeCompare(a.purchasedAt),
              )[0];
              if (!newest) return toast.show('Nothing to refund', 'info');
              await mockLibrary?.setState(newest.id, 'revoked');
              await queryClient.invalidateQueries({ queryKey: queryKeys.library });
              toast.show('Refunded (entitlement revoked)', 'success');
            }}
            testID="dev-refund-newest"
          />
        ) : null}

        <SearchDevTools />
        <OnboardingDevTools />
        <GuidanceDevTools />
        <ReferralDevTools />
        <AnalyticsDevTools />
        <ImportDevTools />

        <Card flush className="px-4">
          <Toggle
            title="Flag: Physical items"
            subtitle="Physical listings, sizes and colours, stock and delivery options (R4, off by default)"
            value={physicalProducts}
            onChange={(v) => setFlag('physicalProducts', v)}
            testID="dev-flag-physical"
          />
        </Card>

        <Card>
          <Text className="pb-2 text-sm font-display text-text">Returning accounts</Text>
          {fixtureUsers.map((u) => (
            <Text key={u.id} className="text-sm text-text-muted">
              {u.phone ? formatNigerianPhone(u.phone) : u.email} — @{u.username} (
              {u.roles.join(', ')})
            </Text>
          ))}
          <Text className="pt-2 text-xs text-text-subtle">
            Any other number creates a new user.
          </Text>
        </Card>

        <Button
          label="Approve listings in review"
          variant="secondary"
          onPress={async () => {
            await mockProducts?.approveReview();
            toast.show('Listings in review approved', 'success');
          }}
          testID="dev-approve-review"
        />

        {user ? (
          <Button
            label="Expire access token now"
            variant="secondary"
            onPress={expireAccessToken}
            testID="dev-expire-token"
          />
        ) : null}
        <Button
          label="Reset mock database"
          variant="secondary"
          onPress={async () => {
            try {
              await (sharedMockUrl ? resetSharedMock() : mockServer?.reset());
            } catch {
              toast.show('Couldn’t reach the shared mock server', 'error');
              return;
            }
            await signOutLocally(null);
            toast.show('Mock database reset', 'success');
          }}
          testID="dev-reset"
        />
        {sharedMockUrl ? (
          <Text className="text-xs text-text-subtle" testID="dev-shared-mock">
            Using the shared mock server at {sharedMockUrl}. Reset also resets it for the admin
            panel. Tools that change the in-app mock (payouts, admin decides, advance time, uploads,
            the pretend checkout page) need the in-app mock: unset EXPO_PUBLIC_MOCK_SERVER_URL.
          </Text>
        ) : null}

        {Platform.OS === 'android' ? (
          <Text className="text-xs text-text-subtle">
            SMS Retriever app hash:{' '}
            {SmsRetriever
              ? (SmsRetriever.getAppHash() ?? 'unavailable')
              : 'needs a development build'}
          </Text>
        ) : null}
      </View>
    </Screen>
  );
}

/** Earnings (F7): move the mock clock and run the weekly payout for the signed-in seller. */
function EarningsDevTools({ userId }: { userId: string }) {
  const [days, setDays] = useState('3');
  const [disabled, setDisabled] = useState(false);
  const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.earnings });
  async function run(outcome: PayoutRunOutcome) {
    const res = await mockEarnings!.runPayout(userId, outcome);
    await refresh();
    toast.show(
      res.payout
        ? `Payout ${res.payout.status} (${res.payout.reference})`
        : `No payout: ${res.message ?? res.reason}`,
      res.payout ? 'success' : 'info',
    );
  }
  if (!mockEarnings) return null;
  return (
    <Card className="gap-3" testID="dev-earnings">
      <Text className="text-sm font-display text-text">Earnings (F7)</Text>
      <View className="flex-row items-end gap-2">
        <View className="flex-1">
          <Input
            label="Advance time by N days"
            value={days}
            onChangeText={(v) => setDays(v.replace(/\D/g, ''))}
            keyboardType="number-pad"
            testID="dev-advance-days"
          />
        </View>
        <Button
          label="Advance"
          size="sm"
          variant="secondary"
          onPress={async () => {
            await mockEarnings!.advanceDays(Number(days) || 0);
            await refresh();
            toast.show(`Mock clock moved ${days} days ahead`, 'success');
          }}
          testID="dev-advance"
        />
      </View>
      <Text className="text-xs text-text-muted">Run weekly payout (for you):</Text>
      <Button
        label="Paid"
        size="sm"
        variant="secondary"
        onPress={() => void run('paid')}
        testID="dev-payout-paid"
      />
      <Button
        label="Failed (account closed) → retrying → paid"
        size="sm"
        variant="secondary"
        onPress={() => void run('failed_then_paid')}
        testID="dev-payout-retry"
      />
      <Button
        label="Failed twice → frozen"
        size="sm"
        variant="secondary"
        onPress={() => void run('failed_twice_frozen')}
        testID="dev-payout-frozen"
      />
      <Toggle
        title="Payouts kill switch"
        subtitle="Payouts paused (PAYOUTS_DISABLED)"
        value={disabled}
        onChange={async (v) => {
          setDisabled(v);
          await mockEarnings!.setPayoutsDisabled(v);
          await refresh();
        }}
        testID="dev-payouts-disabled"
      />
    </Card>
  );
}
