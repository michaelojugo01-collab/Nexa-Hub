import { useState } from 'react';

import { Button, ListItem, Sheet } from '@/components';
import { mockEvents } from '@/lib/api/client';

type Code = { key: string; label: string; token: string };

/** Mock builds only (R15): codes to "scan" without a second phone: good, used, sent on, fake. */
export function PretendScanner({
  eventId,
  label,
  onScan,
}: {
  eventId: string;
  label: string;
  onScan: (text: string) => void;
}) {
  const [codes, setCodes] = useState<Code[] | null>(null);
  if (!mockEvents) return null;
  return (
    <>
      <Button
        label={label}
        variant="ghost"
        fullWidth
        onPress={() => void mockEvents?.dev.codes(eventId).then(setCodes)}
        testID="pretend-scan"
      />
      <Sheet visible={!!codes} onClose={() => setCodes(null)} title={label} testID="pretend-sheet">
        {codes?.map((c, i) => (
          <ListItem
            key={c.key}
            title={c.label}
            onPress={() => {
              setCodes(null);
              onScan(c.token);
            }}
            last={i === codes.length - 1}
            testID={`pretend-${c.key}`}
          />
        ))}
      </Sheet>
    </>
  );
}
