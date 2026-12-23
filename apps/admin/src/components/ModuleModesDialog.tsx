import { API_MODULES, type ApiMode, type ApiModule } from '@nexa/api-contract';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Switch } from '@/components/ui/switch';
import { config } from '@/lib/config';
import { moduleModes, useModuleModes } from '@/lib/module-modes';
import { queryKeys } from '@/lib/query-keys';
import { session } from '@/lib/session';

/** Which parts the real API answers, while it is being built. Never in a production build. */
export function ModuleModesDialog({ onClose }: { onClose: () => void }) {
  const modes = useModuleModes();
  const queryClient = useQueryClient();
  const [answer, setAnswer] = useState('');
  const signInIsReal = modes.accounts === 'real';

  const refresh = (accountsMoved: boolean) => {
    if (accountsMoved) session.end('signed_out');
    // Not "who am I": without it the whole panel, and this dialog, would start again.
    void queryClient.resetQueries({
      predicate: (q) => String(q.queryKey) !== String(queryKeys.me),
    });
  };
  const change = (module: ApiModule, mode: ApiMode) => {
    moduleModes.set(module, mode);
    refresh(module === 'accounts');
  };
  const check = async () => {
    setAnswer('Checking…');
    const ok = await fetch(`${config.localApiUrl}/ready`).then(
      (r) => r.ok,
      () => false,
    );
    setAnswer(ok ? 'The API answers and is ready.' : 'No answer. Is the API running?');
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title="Mock or real API"
        description="On means the real API answers. Off means the mock. Only in development."
        testId="module-modes">
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm text-text" data-testid="module-modes-url">
            {config.localApiUrl}
          </span>
          <Button variant="secondary" size="sm" onClick={() => void check()}>
            Check the connection
          </Button>
        </div>
        <p role="status" className="text-sm text-text-muted">
          {answer}
        </p>
        <ul className="flex flex-col divide-y divide-border">
          {API_MODULES.map((m) => {
            const real = modes[m.key] === 'real';
            const locked = signInIsReal && m.key !== 'accounts';
            return (
              <li key={m.key} className="flex items-center justify-between gap-3 py-2">
                <label htmlFor={`mode-${m.key}`} className="text-sm text-text">
                  {m.name}
                </label>
                <span className="flex items-center gap-3">
                  <span className="text-xs text-text-muted">{real ? 'Real API' : 'Mock'}</span>
                  <Switch
                    id={`mode-${m.key}`}
                    checked={real}
                    disabled={locked}
                    onCheckedChange={(on) => change(m.key, on ? 'real' : 'mock')}
                    data-testid={`mode-${m.key}`}
                  />
                </span>
              </li>
            );
          })}
        </ul>
        <p className="text-xs text-text-muted">
          Sign-in moves everything: the mock can’t know a real admin. Switch it last.
        </p>
        <div className="flex justify-between gap-2">
          <Button
            variant="ghost"
            onClick={() => {
              moduleModes.replace({});
              refresh(signInIsReal);
            }}
            data-testid="modes-all-mock">
            Everything back to mock
          </Button>
          <Button onClick={onClose}>Done</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
