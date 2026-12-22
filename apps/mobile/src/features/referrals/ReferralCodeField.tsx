import { View } from 'react-native';

import { Avatar, Input, Text } from '@/components';
import { errorCode, errorMessage } from '@/lib/api/error-message';

import { copy } from './copy';
import { useReferralLookup } from './use-referrals';

/**
 * A referral code with "Referred by <name>" under it once the server knows the code. An
 * unknown code shows the server's sentence; nothing here decides whether it will count.
 */
export function ReferralCodeField({
  value,
  onChange,
  label,
  helper,
  error,
  testID,
}: {
  value: string;
  onChange: (code: string) => void;
  label: string;
  helper?: string;
  /** The server's refusal after sending (wins over the preview). */
  error?: string;
  testID: string;
}) {
  const lookup = useReferralLookup(value);
  const known = value && !error ? lookup.data?.referrer : undefined;
  const unknown =
    value && errorCode(lookup.error) === 'CODE_NOT_FOUND' ? errorMessage(lookup.error) : undefined;
  return (
    <View className="gap-2">
      <Input
        label={label}
        value={value}
        onChangeText={(t) => onChange(t.replace(/\s/g, '').toUpperCase())}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={20}
        helper={known ? undefined : helper}
        error={error ?? unknown}
        testID={testID}
      />
      {known ? (
        <View
          className="flex-row items-center gap-2"
          accessible
          accessibilityLiveRegion="polite"
          accessibilityLabel={copy.refer.referredBy(known.displayName)}
          testID={`${testID}-referrer`}>
          <Avatar name={known.displayName} uri={known.avatarUrl} size="sm" />
          <Text className="flex-1 text-body-sm text-text">
            {copy.refer.referredBy(known.displayName)}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
