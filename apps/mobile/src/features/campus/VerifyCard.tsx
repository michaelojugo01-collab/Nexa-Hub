import { router } from 'expo-router';
import { View } from 'react-native';

import { Button, Card, Text } from '@/components';
import { cn } from '@/lib/cn';

import { campusCopy } from './copy';
import { useStudentVerification } from './use-student-verification';

/**
 * "Are you a student?" for signed-in people the server would let start a student check. In
 * the student marketplace and where a product is started (`body` says why there).
 */
export function VerifyCard({
  className,
  body = campusCopy.verify.cardBody,
  testID,
}: {
  className?: string;
  body?: string;
  testID: string;
}) {
  const check = useStudentVerification();
  if (!check.data?.can.startEmail || check.data.status === 'verified') return null;
  return (
    <Card className={cn('gap-3', className)} testID={testID}>
      <View className="gap-1">
        <Text accessibilityRole="header" className="font-display text-subheading text-text">
          {campusCopy.verify.cardTitle}
        </Text>
        <Text className="text-body-sm text-text-muted">{body}</Text>
      </View>
      <Button
        label={campusCopy.verify.cardAction}
        variant="secondary"
        onPress={() => router.push('/account/student-verification')}
        testID={`${testID}-start`}
      />
    </Card>
  );
}
