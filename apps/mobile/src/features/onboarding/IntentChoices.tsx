import type { OnboardingIntent } from '@nexa/api-contract';

import { View } from 'react-native';

import { ListItem, SelectionMark } from '@/components';

import { onboardingCopy } from './copy';

type IntentChoicesProps = {
  /** Shows a radio mark on each row (Profile); without it rows continue on tap (onboarding). */
  selected?: OnboardingIntent | null;
  disabled?: boolean;
  onChoose: (intent: OnboardingIntent) => void;
  testID: string;
};

/** Buy / Sell / Both rows, shared by the onboarding question (in a Card) and the Profile sheet. */
export function IntentChoices({ selected, disabled, onChoose, testID }: IntentChoicesProps) {
  const options = onboardingCopy.intent.options;
  const radio = selected !== undefined;
  return (
    <View testID={testID}>
      {options.map((o, i) => (
        <ListItem
          key={o.id}
          title={o.title}
          subtitle={o.body}
          icon={o.icon}
          right={radio ? <SelectionMark kind="radio" selected={selected === o.id} /> : undefined}
          onPress={() => onChoose(o.id)}
          disabled={disabled}
          accessibilityHint={radio && selected === o.id ? 'Selected' : undefined}
          last={i === options.length - 1}
          testID={`${testID}-${o.id}`}
        />
      ))}
    </View>
  );
}
