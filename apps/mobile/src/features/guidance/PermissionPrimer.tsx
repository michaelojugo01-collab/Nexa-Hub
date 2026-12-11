import { Linking, View } from 'react-native';

import { Button, Sheet, Text } from '@/components';

import type { PermissionStanding } from './permissions';

export type PrimerWords = {
  title: string;
  body: string;
  blockedTitle: string;
  blockedBody: string;
  /** A way to carry on without the permission (e.g. "Choose a file instead"). */
  instead?: string;
};

/**
 * Our short card before an OS permission prompt. `ask`: Continue → the OS prompt.
 * `blocked`: the OS won't ask again, so Open Settings (or the other way, if there is one).
 */
export function PermissionPrimer({
  standing,
  words,
  onContinue,
  onInstead,
  onClose,
  testID,
}: {
  standing: Exclude<PermissionStanding, 'granted'> | null;
  words: PrimerWords;
  onContinue: () => void;
  onInstead?: () => void;
  onClose: () => void;
  testID: string;
}) {
  const blocked = standing === 'blocked';
  return (
    <Sheet
      visible={standing !== null}
      onClose={onClose}
      title={blocked ? words.blockedTitle : words.title}
      testID={testID}>
      <View className="gap-3 pb-2">
        <Text className="text-sm text-text" testID={`${testID}-body`}>
          {blocked ? words.blockedBody : words.body}
        </Text>
        {blocked ? (
          <Button
            label={primerCopy.settings}
            onPress={() => {
              onClose();
              void Linking.openSettings();
            }}
            testID={`${testID}-settings`}
          />
        ) : (
          <Button
            label={primerCopy.continue}
            onPress={() => {
              onClose();
              onContinue();
            }}
            testID={`${testID}-continue`}
          />
        )}
        {blocked && onInstead && words.instead ? (
          <Button
            label={words.instead}
            variant="secondary"
            onPress={() => {
              onClose();
              onInstead();
            }}
            testID={`${testID}-instead`}
          />
        ) : null}
        <Button
          label={primerCopy.notNow}
          variant="ghost"
          onPress={onClose}
          testID={`${testID}-not-now`}
        />
      </View>
    </Sheet>
  );
}

const primerCopy = {
  continue: 'Continue',
  settings: 'Open Settings',
  notNow: 'Not now',
} as const;
