import type { AdminUserStatus } from '@nexa/api-contract';

import { Badge } from '@/components/ui/badge';

const VARIANT = { active: 'success', restricted: 'warning', suspended: 'error' } as const;
const LABEL = { active: 'Active', restricted: 'Restricted', suspended: 'Suspended' } as const;

export function StatusBadge({ status, testId }: { status: AdminUserStatus; testId?: string }) {
  return (
    <Badge variant={VARIANT[status]} data-testid={testId}>
      {LABEL[status]}
    </Badge>
  );
}
