import type { EventOptions } from '@nexa/api-contract';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { Card, ListItem, Sheet, Text } from '@/components';

import { ownerCopy } from './owner-copy';

const words = ownerCopy.editor.place;

/** The state a place is in, from the server's list. */
export function StateField({
  states,
  value,
  onChange,
  error,
  testID,
}: {
  states: EventOptions['states'];
  value: string;
  onChange: (slug: string) => void;
  error?: string;
  testID: string;
}) {
  const [open, setOpen] = useState(false);
  const chosen = states.find((s) => s.key === value);
  return (
    <View className="gap-1">
      <Card flush className="px-4">
        <ListItem
          title={words.state}
          subtitle={chosen?.label ?? words.choose}
          onPress={() => setOpen(true)}
          last
          testID={testID}
        />
      </Card>
      {error ? <Text className="text-caption text-error">{error}</Text> : null}
      <Sheet
        visible={open}
        onClose={() => setOpen(false)}
        title={words.state}
        testID={`${testID}s`}>
        <ScrollView className="max-h-sheet-list">
          {states.map((s) => (
            <ListItem
              key={s.key}
              title={s.label}
              onPress={() => {
                onChange(s.key);
                setOpen(false);
              }}
              testID={`${testID}-${s.key}`}
            />
          ))}
        </ScrollView>
      </Sheet>
    </View>
  );
}
