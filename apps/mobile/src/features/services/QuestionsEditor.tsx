import {
  SERVICE_CHOICES_MAX,
  SERVICE_QUESTIONS_MAX,
  type RequirementKind,
} from '@nexa/api-contract';
import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';

import { Button, Card, IconButton, Input, Text, Toggle } from '@/components';
import { useTheme } from '@/theme/ThemeProvider';

import { copy } from './copy';
import { blankQuestion, type QuestionForm } from './use-service-draft';

const words = copy.brief;

export const KIND_ICON = {
  short_text: 'text-outline',
  long_text: 'reader-outline',
  choice: 'list-outline',
  file: 'attach-outline',
} as const satisfies Record<RequirementKind, string>;

/** The seller's questions: add by kind, write, reorder, remove (max 10, the server's limits). */
export function QuestionsEditor({
  questions,
  onChange,
  testID = 'questions',
}: {
  questions: QuestionForm[];
  onChange: (questions: QuestionForm[]) => void;
  testID?: string;
}) {
  const { colors } = useTheme();
  const set = (key: string, patch: Partial<QuestionForm>) =>
    onChange(questions.map((q) => (q.key === key ? { ...q, ...patch } : q)));

  function move(index: number, by: -1 | 1) {
    const next = [...questions];
    [next[index], next[index + by]] = [next[index + by]!, next[index]!];
    onChange(next);
  }

  return (
    <View className="gap-5" testID={testID}>
      <Text className="text-body-sm text-text-muted">{words.intro}</Text>

      {questions.map((q, i) => (
        <Card key={q.key} className="gap-4" testID={`${testID}-${i}`}>
          <View className="flex-row items-center">
            <Ionicons name={KIND_ICON[q.kind]} size={18} color={colors.text} accessible={false} />
            <Text className="flex-1 pl-2 font-display text-label uppercase text-text">
              {words.kinds[q.kind]}
            </Text>
            <IconButton
              icon="arrow-up"
              accessibilityLabel={words.up(i + 1)}
              disabled={i === 0}
              onPress={() => move(i, -1)}
              testID={`${testID}-${i}-up`}
            />
            <IconButton
              icon="arrow-down"
              accessibilityLabel={words.down(i + 1)}
              disabled={i === questions.length - 1}
              onPress={() => move(i, 1)}
              testID={`${testID}-${i}-down`}
            />
            <IconButton
              icon="trash-outline"
              accessibilityLabel={words.remove(i + 1)}
              onPress={() => onChange(questions.filter((x) => x.key !== q.key))}
              className="-mr-3"
              testID={`${testID}-${i}-remove`}
            />
          </View>
          <Input
            label={words.prompt}
            placeholder={words.promptPlaceholders[q.kind]}
            value={q.prompt}
            onChangeText={(prompt) => set(q.key, { prompt })}
            maxLength={200}
            testID={`${testID}-${i}-prompt`}
          />
          {q.kind === 'choice' ? (
            <View className="gap-3">
              {q.options.map((option, n) => (
                <View key={n} className="flex-row items-end gap-1">
                  <Input
                    label={words.option(n + 1)}
                    value={option}
                    onChangeText={(text) =>
                      set(q.key, { options: q.options.map((o, x) => (x === n ? text : o)) })
                    }
                    maxLength={60}
                    className="flex-1"
                    testID={`${testID}-${i}-option-${n}`}
                  />
                  {q.options.length > 2 ? (
                    <IconButton
                      icon="close"
                      accessibilityLabel={words.removeOption(n + 1)}
                      onPress={() => set(q.key, { options: q.options.filter((_, x) => x !== n) })}
                      className="-mr-3"
                      testID={`${testID}-${i}-option-${n}-remove`}
                    />
                  ) : null}
                </View>
              ))}
              {q.options.length < SERVICE_CHOICES_MAX ? (
                <Button
                  label={words.addOption}
                  size="sm"
                  variant="ghost"
                  onPress={() => set(q.key, { options: [...q.options, ''] })}
                  className="self-start"
                  testID={`${testID}-${i}-add-option`}
                />
              ) : null}
              <SwitchRow
                label={words.multiple}
                value={q.multiple}
                onChange={(multiple) => set(q.key, { multiple })}
                testID={`${testID}-${i}-multiple`}
              />
            </View>
          ) : null}
          <SwitchRow
            label={words.required}
            value={q.required}
            onChange={(required) => set(q.key, { required })}
            testID={`${testID}-${i}-required`}
          />
        </Card>
      ))}

      {questions.length < SERVICE_QUESTIONS_MAX ? (
        <View className="gap-3">
          <View className="flex-row items-baseline justify-between">
            <Text className="font-display text-label uppercase text-text-muted">{words.add}</Text>
            <Text className="text-caption text-text-muted" testID={`${testID}-count`}>
              {words.count(questions.length, SERVICE_QUESTIONS_MAX)}
            </Text>
          </View>
          <View className="flex-row flex-wrap gap-2">
            {(Object.keys(KIND_ICON) as RequirementKind[]).map((kind) => (
              <Button
                key={kind}
                label={words.kinds[kind]}
                size="sm"
                variant="secondary"
                icon={<Ionicons name={KIND_ICON[kind]} size={16} color={colors.text} />}
                onPress={() => onChange([...questions, blankQuestion(kind)])}
                accessibilityLabel={`${words.add}: ${words.kinds[kind]}`}
                testID={`${testID}-add-${kind}`}
              />
            ))}
          </View>
        </View>
      ) : (
        <Text className="text-caption text-text-muted">{words.full}</Text>
      )}
      {questions.length === 0 ? (
        <Text className="text-body-sm text-text-muted" testID={`${testID}-none`}>
          {words.none}
        </Text>
      ) : null}
    </View>
  );
}

export function SwitchRow({
  label,
  value,
  onChange,
  testID,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
  testID: string;
}) {
  return (
    <View className="min-h-12 flex-row items-center gap-3">
      <Text className="flex-1 text-body text-text">{label}</Text>
      <Toggle value={value} onValueChange={onChange} accessibilityLabel={label} testID={testID} />
    </View>
  );
}
