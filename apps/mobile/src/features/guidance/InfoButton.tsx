import type { ExplainerId } from '@nexa/api-contract';
import { useState } from 'react';

import { IconButton } from '@/components';

import { guidanceCopy as copy } from './copy';
import { ExplainerSheet } from './ExplainerSheet';
import { useExplainer } from './use-explainers';

/**
 * The "i" next to a concept (fee, pending, payouts, refunds, tiers, Estimated, visibility,
 * watermarks). Opens the server's explainer in a sheet. 48-point touch area.
 */
export function InfoButton({
  explainer,
  className,
  testID,
}: {
  explainer: ExplainerId;
  className?: string;
  testID?: string;
}) {
  const [open, setOpen] = useState(false);
  const { explainer: e } = useExplainer(explainer);
  return (
    <>
      <IconButton
        icon="information-circle-outline"
        accessibilityLabel={e ? copy.info(e.title) : copy.infoFallback}
        onPress={() => setOpen(true)}
        className={className}
        testID={testID ?? `info-${explainer}`}
      />
      <ExplainerSheet
        id={open ? explainer : null}
        onClose={() => setOpen(false)}
        testID={`${testID ?? `info-${explainer}`}-sheet`}
      />
    </>
  );
}
