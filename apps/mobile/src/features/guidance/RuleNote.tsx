import type { RuleLine } from '@nexa/api-contract';

import { Text } from '@/components';

import { useRule } from './use-explainers';

/** A small line with one of the server's rules. Nothing while it isn't known. */
export function RuleNote({ id, testID }: { id: RuleLine['id']; testID?: string }) {
  const text = useRule(id);
  return text ? (
    <Text className="text-caption text-text-muted" testID={testID ?? `rule-${id}`}>
      {text}
    </Text>
  ) : null;
}
