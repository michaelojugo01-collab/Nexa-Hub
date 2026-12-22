import type { AmbassadorSignup } from '@nexa/api-contract';

import { Badge, ListItem } from '@/components';
import { shortDate } from '@/features/earnings/earnings-ui';

import { copy } from './copy';

/** Someone who joined with the ambassador's code, and what is still missing (server's words). */
export function SignupRow({ signup: s, last }: { signup: AmbassadorSignup; last?: boolean }) {
  return (
    <ListItem
      title={s.displayName}
      subtitle={s.missing ?? copy.people.joined(shortDate(s.joinedAt))}
      right={s.verified ? <Badge label={copy.ambassador.verified} variant="success" /> : undefined}
      testID={`ambassador-signup-${s.id}`}
      last={last}
    />
  );
}
