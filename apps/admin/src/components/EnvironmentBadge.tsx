import { lazy, Suspense, useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { config } from '@/lib/config';
import { useRealCount } from '@/lib/module-modes';

const LABEL = { mock: 'MOCK', staging: 'STAGING', production: 'PRODUCTION' } as const;
const VARIANT = { mock: 'outline', staging: 'warning', production: 'error' } as const;

/** Development only: `import.meta.env.DEV` is false in every build, so the switch isn't in it. */
const ModuleModes = import.meta.env.DEV
  ? lazy(async () => ({
      default: (await import('@/components/ModuleModesDialog')).ModuleModesDialog,
    }))
  : null;

const useReal = import.meta.env.DEV ? useRealCount : () => 0;

/**
 * Which backend this panel changes. PRODUCTION is red on purpose. In development, pressing MOCK
 * opens the mock/real switches.
 */
export function EnvironmentBadge() {
  const [open, setOpen] = useState(false);
  const real = useReal();
  const badge = (
    <Badge variant={VARIANT[config.environment]} data-testid="env-badge">
      {LABEL[config.environment]}
      {real ? ` + ${real} REAL` : ''}
    </Badge>
  );
  if (!ModuleModes || config.environment !== 'mock') return badge;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={real ? `Mock or real API, ${real} real` : 'Mock or real API'}
        className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        data-testid="open-module-modes">
        {badge}
      </button>
      {open ? (
        <Suspense fallback={null}>
          <ModuleModes onClose={() => setOpen(false)} />
        </Suspense>
      ) : null}
    </>
  );
}
