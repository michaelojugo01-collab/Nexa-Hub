import { Badge } from '@/components/ui/badge';
import { config } from '@/lib/config';

const LABEL = { mock: 'MOCK', staging: 'STAGING', production: 'PRODUCTION' } as const;
const VARIANT = { mock: 'outline', staging: 'warning', production: 'error' } as const;

/** Which backend this panel changes. PRODUCTION is red on purpose. */
export function EnvironmentBadge() {
  return (
    <Badge variant={VARIANT[config.environment]} data-testid="env-badge">
      {LABEL[config.environment]}
    </Badge>
  );
}
