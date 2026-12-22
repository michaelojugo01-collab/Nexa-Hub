import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Text } from '@/components';
import { longDate } from '@/features/earnings/earnings-ui';
import { errorMessage } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';
import { ReferralCodeField } from './ReferralCodeField';
import { useAttachReferral } from './use-referrals';

/** Refer and earn: add the code of whoever told you about Nexa, while the server allows it. */
export function AttachCard({ closesAt }: { closesAt: string }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const attach = useAttachReferral();
  return (
    <Card className="gap-3" testID="refer-attach">
      <View className="gap-1">
        <Text variant="subheading">{copy.attach.title}</Text>
        <Text className="text-body-sm text-text-muted" testID="refer-attach-open">
          {copy.attach.body(longDate(closesAt))}
        </Text>
      </View>
      {open ? (
        <ReferralCodeField
          label={copy.attach.label}
          value={code}
          onChange={(next) => {
            setCode(next);
            attach.reset();
          }}
          error={attach.isError ? errorMessage(attach.error) : undefined}
          testID="refer-attach-code"
        />
      ) : null}
      <View className="flex-row">
        <Button
          label={copy.attach.add}
          variant="secondary"
          size="sm"
          loading={attach.isPending}
          disabled={open && !code}
          onPress={() => {
            if (!open) setOpen(true);
            else
              attach.mutate(code, { onSuccess: (result) => toast.show(result.message, 'success') });
          }}
          testID="refer-attach-add"
        />
      </View>
    </Card>
  );
}
