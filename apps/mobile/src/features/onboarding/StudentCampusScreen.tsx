import type { Campus } from '@nexa/api-contract';
import { router } from 'expo-router';
import { View } from 'react-native';

import { Button, Screen, Text } from '@/components';
import { CampusList } from '@/features/campus/CampusPickerScreen';
import { campusCopy } from '@/features/campus/copy';
import { useChooseCampus, useMyCampus } from '@/features/campus/use-campus';
import { errorMessage } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';

/**
 * After "I'm a student" (R7): the campus the student marketplace opens on. One tap, or skip;
 * the same list lives in Profile. Picking a campus isn't verification.
 */
export function StudentCampusScreen() {
  const mine = useMyCampus();
  const choose = useChooseCampus();
  const next = () => router.replace('/username');
  const pick = (campus: Campus) =>
    choose.mutate(campus, {
      onSuccess: next,
      onError: (e) => toast.show(errorMessage(e), 'error'),
    });
  return (
    <Screen
      padded={false}
      edges={['top', 'bottom']}
      testID="student-campus-screen"
      footer={
        <Button
          label={campusCopy.onboarding.skip}
          variant="ghost"
          fullWidth
          disabled={choose.isPending}
          onPress={next}
          testID="student-campus-skip"
        />
      }>
      <View className="px-5 pb-3 pt-6">
        <Text accessibilityRole="header" className="font-display text-title text-text">
          {campusCopy.onboarding.title}
        </Text>
      </View>
      <CampusList
        note={campusCopy.onboarding.note}
        selectedId={mine.campus?.id ?? null}
        busy={choose.isPending}
        onPick={pick}
      />
    </Screen>
  );
}
