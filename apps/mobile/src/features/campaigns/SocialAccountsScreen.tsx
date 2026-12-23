import type { CampaignPlatform, SocialAccount, SocialAccountStatus } from '@nexa/api-contract';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useState, type ComponentProps } from 'react';
import { View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  Chip,
  CopyButton,
  EmptyState,
  Input,
  Screen,
  Sheet,
  Text,
} from '@/components';
import { GuestGate } from '@/features/guest/GuestGate';
import { ItemHeader } from '@/features/library/ItemHeader';
import { errorMessage } from '@/lib/api/error-message';
import { useFeatureFlag } from '@/lib/flags';
import { timeLeftWords, useCountdown } from '@/lib/use-countdown';
import { openExternal } from '@/lib/open-external';
import { toast } from '@/stores/toast-store';
import { useTheme } from '@/theme/ThemeProvider';

import { Loaded, platformIcon } from './campaign-ui';
import { copy } from './copy';
import {
  useAddSocialAccount,
  useCampaignOptions,
  useSignedIn,
  useSocialAccountAction,
  useSocialAccounts,
} from './use-campaigns';

const words = copy.accounts;

const STATUS: Record<SocialAccountStatus, ComponentProps<typeof Badge>['variant']> = {
  code_pending: 'info',
  checking: 'warning',
  verified: 'success',
  failed: 'error',
  expired: 'neutral',
};

function Code({ account: a }: { account: SocialAccount }) {
  const seconds = useCountdown(a.codeExpiresAt);
  if (!a.code || !a.can.check) return null;
  return (
    <View className="flex-row items-center justify-between rounded-md bg-surface-muted p-4">
      <View>
        <Text className="text-caption text-text-muted">{words.code}</Text>
        <Text selectable className="font-display text-heading text-text" testID={`code-${a.id}`}>
          {a.code}
        </Text>
        {seconds > 0 ? (
          <Text className="text-caption text-text-muted">
            {words.timeLeft(timeLeftWords(seconds))}
          </Text>
        ) : null}
      </View>
      <CopyButton
        value={a.code}
        label={words.copyCode}
        onCopied={() => toast.show(words.copied, 'success')}
        testID={`code-copy-${a.id}`}
      />
    </View>
  );
}

function AccountCard({ account: a }: { account: SocialAccount }) {
  const { colors } = useTheme();
  const act = useSocialAccountAction(a);
  const [removing, setRemoving] = useState(false);
  const testID = `account-${a.id}`;
  const run = (action: 'check' | 'code' | 'remove') =>
    act.mutate(action, {
      onError: (e) => toast.show(errorMessage(e), 'error'),
      onSettled: () => setRemoving(false),
    });
  return (
    <Card className="gap-3" testID={testID}>
      <View className="flex-row items-center gap-3">
        <Ionicons name={platformIcon[a.platform]} size={22} color={colors.text} />
        <View className="flex-1">
          <Text className="text-body text-text" numberOfLines={1}>
            @{a.handle}
          </Text>
          <Text className="text-caption text-text-muted">
            {a.followers === null
              ? a.platformLabel
              : `${a.platformLabel} · ${words.followers(a.followers.toLocaleString('en-NG'))}`}
          </Text>
        </View>
        <Badge label={a.statusLabel} variant={STATUS[a.status]} testID={`${testID}-status`} />
      </View>
      <Text className="text-body-sm text-text-muted">{a.statusLine}</Text>
      <Code account={a} />
      {a.can.check ? (
        <View className="gap-2">
          <Button
            label={words.inBio}
            fullWidth
            loading={act.isPending && act.variables === 'check'}
            onPress={() => run('check')}
            testID={`${testID}-check`}
          />
          <Button
            label={words.openProfile}
            variant="secondary"
            fullWidth
            onPress={() => void openExternal(a.profileUrl)}
            testID={`${testID}-profile`}
          />
        </View>
      ) : null}
      {a.can.newCode ? (
        <Button
          label={words.newCode}
          variant="secondary"
          fullWidth
          loading={act.isPending && act.variables === 'code'}
          onPress={() => run('code')}
          testID={`${testID}-new-code`}
        />
      ) : null}
      {a.can.remove ? (
        <Button
          label={words.remove}
          variant="ghost"
          size="sm"
          accessibilityLabel={`${words.remove} @${a.handle}`}
          onPress={() => setRemoving(true)}
          testID={`${testID}-remove`}
        />
      ) : null}
      <Sheet
        visible={removing}
        onClose={() => setRemoving(false)}
        title={words.removeTitle}
        testID={`${testID}-remove-sheet`}>
        <View className="gap-3 pb-2">
          <Text className="text-body text-text-muted">{words.removeBody}</Text>
          <Button
            label={words.remove}
            variant="destructive"
            fullWidth
            loading={act.isPending}
            onPress={() => run('remove')}
            testID={`${testID}-remove-confirm`}
          />
        </View>
      </Sheet>
    </Card>
  );
}

function AddForm({ onDone }: { onDone: () => void }) {
  const options = useCampaignOptions().data;
  const add = useAddSocialAccount();
  const [platform, setPlatform] = useState<CampaignPlatform>('tiktok');
  const [handle, setHandle] = useState('');
  return (
    <View className="gap-4 pb-2">
      <View className="gap-2">
        <Text variant="label" className="text-text">
          {words.platform}
        </Text>
        <View className="flex-row flex-wrap gap-2">
          {(options?.platforms ?? []).map((p) => (
            <Chip
              key={p.platform}
              label={p.label}
              selected={platform === p.platform}
              onPress={() => setPlatform(p.platform)}
              testID={`add-account-${p.platform}`}
            />
          ))}
        </View>
      </View>
      <Input
        label={words.handle}
        value={handle}
        onChangeText={(t) => {
          setHandle(t);
          add.reset();
        }}
        helper={words.handleHelper}
        error={add.isError ? errorMessage(add.error) : undefined}
        autoCapitalize="none"
        autoCorrect={false}
        testID="add-account-handle"
      />
      <Button
        label={words.getCode}
        fullWidth
        disabled={!handle.trim()}
        loading={add.isPending}
        onPress={() => add.mutate({ platform, handle: handle.trim() }, { onSuccess: onDone })}
        testID="add-account-confirm"
      />
    </View>
  );
}

/** /campaigns/accounts (R14): the accounts I post from, verified by a code in the bio. */
export function SocialAccountsScreen() {
  const on = useFeatureFlag('campaigns');
  const signedIn = useSignedIn();
  const accounts = useSocialAccounts();
  const [adding, setAdding] = useState(false);
  if (on && !signedIn) {
    return <GuestGate reason="campaign" returnTo="/campaigns/accounts" testID="guest-accounts" />;
  }
  return (
    <Screen
      scroll
      padded={false}
      edges={['top', 'bottom']}
      footer={
        on && accounts.data ? (
          <Button
            label={words.add}
            fullWidth
            onPress={() => setAdding(true)}
            testID="accounts-add"
          />
        ) : undefined
      }
      testID="accounts-screen">
      <ItemHeader title={words.title} testID="accounts-header" />
      <View className="px-5">
        {!on ? (
          <EmptyState icon="megaphone-outline" title={copy.off} testID="accounts-off" />
        ) : (
          <Loaded query={accounts} testID="accounts">
            {({ data }) =>
              data.length ? (
                <View className="gap-4 py-5">
                  <Text className="text-body text-text-muted">{words.body}</Text>
                  {data.map((a) => (
                    <AccountCard key={a.id} account={a} />
                  ))}
                </View>
              ) : (
                <EmptyState
                  icon="at-outline"
                  title={words.emptyTitle}
                  description={`${words.emptyBody} ${words.body}`}
                  testID="accounts-empty"
                />
              )
            }
          </Loaded>
        )}
      </View>
      <Sheet
        visible={adding}
        onClose={() => setAdding(false)}
        title={words.add}
        testID="add-account">
        {adding ? <AddForm onDone={() => setAdding(false)} /> : null}
      </Sheet>
    </Screen>
  );
}
