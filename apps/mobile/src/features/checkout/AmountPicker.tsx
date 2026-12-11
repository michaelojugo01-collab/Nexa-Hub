import type { Money } from '@nexa/api-contract';
import { formatKobo, parseNairaToKobo } from '@nexa/ui';
import { useState } from 'react';
import { View } from 'react-native';

import { Chip, Input, Text } from '@/components';

/**
 * Pick an amount (R1: tips and pay what you want). Quick picks are the server's; "Other amount"
 * takes naira and sends kobo. The minimum and maximum are the server's, shown as a hint while
 * typing: the server checks the amount again when the order is created.
 */
export type AmountChoice = { amountKobo: number | null; valid: boolean };

export function AmountPicker({
  picks,
  initialKobo,
  minimum,
  maximum,
  label,
  onChange,
  testID,
}: {
  picks: Money[];
  initialKobo: number | null;
  minimum: Money | null;
  maximum?: Money | null;
  /** Accessible name of the group, e.g. "Tip amount" */
  label: string;
  onChange: (choice: AmountChoice) => void;
  testID: string;
}) {
  const [picked, setPicked] = useState<number | null>(initialKobo);
  const [other, setOther] = useState(false);
  const [text, setText] = useState('');
  const [touched, setTouched] = useState(false);

  const otherKobo = parseNairaToKobo(text);
  const otherError = !touched
    ? undefined
    : otherKobo === null
      ? 'Enter an amount in naira, like 1500'
      : minimum && otherKobo < minimum.amountKobo
        ? `The minimum is ${formatKobo(minimum.amountKobo)}`
        : maximum && otherKobo > maximum.amountKobo
          ? `The most you can pay here is ${formatKobo(maximum.amountKobo)}`
          : undefined;

  function pick(kobo: number) {
    setOther(false);
    setPicked(kobo);
    onChange({ amountKobo: kobo, valid: true });
  }

  function typeOther(value: string) {
    setText(value);
    setTouched(true);
    const kobo = parseNairaToKobo(value);
    const valid =
      kobo !== null &&
      (!minimum || kobo >= minimum.amountKobo) &&
      (!maximum || kobo <= maximum.amountKobo);
    onChange({ amountKobo: kobo, valid });
  }

  return (
    <View className="gap-3" testID={testID}>
      <View
        className="flex-row flex-wrap gap-2"
        accessibilityRole="radiogroup"
        accessibilityLabel={label}>
        {picks.map((p) => (
          <Chip
            key={p.amountKobo}
            label={formatKobo(p.amountKobo)}
            selected={!other && picked === p.amountKobo}
            onPress={() => pick(p.amountKobo)}
            testID={`${testID}-pick-${p.amountKobo}`}
          />
        ))}
        <Chip
          label="Other amount"
          selected={other}
          onPress={() => {
            setOther(true);
            setPicked(null);
            onChange({ amountKobo: otherKobo, valid: false });
            if (text) typeOther(text);
          }}
          testID={`${testID}-other`}
        />
      </View>
      {other ? (
        <Input
          label="Amount"
          prefix="₦"
          kind="amount"
          value={text}
          onChangeText={typeOther}
          error={otherError}
          helper={minimum ? `At least ${formatKobo(minimum.amountKobo)}` : undefined}
          autoFocus
          testID={`${testID}-input`}
        />
      ) : minimum ? (
        <Text className="text-caption text-text-muted" testID={`${testID}-minimum`}>
          At least {formatKobo(minimum.amountKobo)}
        </Text>
      ) : null}
    </View>
  );
}
