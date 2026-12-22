import type { CampusRef } from '@nexa/api-contract';
import { useState } from 'react';
import { View } from 'react-native';

import { Chip, Input, Text } from '@/components';
import { useCampuses } from '@/features/campus/use-campus';
import { useDebouncedValue } from '@/lib/use-debounced-value';

import { ownerCopy } from './owner-copy';

const MOST = 5;
const SHOWN = 6;

/** R7 + R14: only verified students of these campuses can join. The search is the server's. */
export function CampusChoice({
  value,
  onChange,
}: {
  value: CampusRef[];
  onChange: (value: CampusRef[]) => void;
}) {
  const w = ownerCopy.editor.people;
  const [text, setText] = useState('');
  const q = useDebouncedValue(text, 300).trim();
  const found = useCampuses(q, null);
  const chosen = new Set(value.map((c) => c.id));
  const results = (found.data?.pages[0]?.data ?? [])
    .filter((c) => !chosen.has(c.id))
    .slice(0, SHOWN);
  return (
    <View className="gap-3">
      <Input
        label={w.campuses}
        value={text}
        onChangeText={setText}
        placeholder={w.campusSearch}
        testID="editor-campus-search"
      />
      <Text className="text-body-sm text-text-muted">{w.campusesBody}</Text>
      <View className="flex-row flex-wrap gap-2">
        {value.map((c) => (
          <Chip
            key={c.id}
            label={c.shortName}
            selected
            onPress={() => onChange(value.filter((x) => x.id !== c.id))}
            accessibilityLabel={w.campusRemove(c.shortName)}
            testID={`editor-campus-${c.id}`}
          />
        ))}
        {value.length < MOST
          ? results.map((c) => (
              <Chip
                key={c.id}
                label={c.shortName}
                onPress={() => onChange([...value, { id: c.id, shortName: c.shortName }])}
                accessibilityLabel={w.campusAdd(c.name)}
                testID={`editor-campus-${c.id}`}
              />
            ))
          : null}
      </View>
      {q && found.data && !results.length ? (
        <Text className="text-body-sm text-text-muted" testID="editor-campus-none">
          {w.campusNone}
        </Text>
      ) : null}
      {found.isError ? (
        <Text className="text-body-sm text-error" testID="editor-campus-error">
          {w.campusError}
        </Text>
      ) : null}
    </View>
  );
}
