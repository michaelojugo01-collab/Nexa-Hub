import type { AdminServiceOrderDetail } from '@nexa/api-contract';
import { ExternalLink } from 'lucide-react';
import { useState } from 'react';

import { ReasonDialog } from '@/components/ReasonDialog';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { adminApi } from '@/lib/api';
import { formatDateTime } from '@/lib/format';

type Answer = AdminServiceOrderDetail['brief']['answers'][number];
type File = NonNullable<Answer['files']>[number];

/** Opening a file asks for a reason (audited), then opens its short-lived private link. */
function FileLink({ orderId, file, canOpen }: { orderId: string; file: File; canOpen: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="flex items-center justify-between gap-2 py-1 text-sm">
      <span className="break-all text-text">{file.fileName}</span>
      {canOpen ? (
        <Button
          size="sm"
          variant="ghost"
          onClick={() => setOpen(true)}
          aria-label={`Open ${file.fileName}`}
          data-testid={`service-file-${file.id}`}>
          <ExternalLink aria-hidden className="h-4 w-4" /> Open
        </Button>
      ) : null}
      <ReasonDialog
        open={open}
        onOpenChange={setOpen}
        title="Open this file"
        description="It opens in a new tab with a private link that lasts 10 minutes. This is logged with your reason."
        confirmLabel="Open"
        testId="service-file-dialog"
        onConfirm={async (reason) => {
          const link = await adminApi.openServiceFile(orderId, file.id, { reason });
          window.open(link.url, '_blank', 'noopener,noreferrer');
        }}
      />
    </li>
  );
}

/** What the buyer asked for and what the seller delivered, side by side (R9 Part B). */
export function ServiceWork({ order }: { order: AdminServiceOrderDetail }) {
  const { brief } = order;
  const files = (list: File[] | undefined) =>
    list?.length ? (
      <ul className="divide-y divide-border">
        {list.map((f) => (
          <FileLink key={f.id} orderId={order.id} file={f} canOpen={order.can.openFiles} />
        ))}
      </ul>
    ) : null;
  return (
    <div className="grid grid-cols-2 gap-4" data-testid="service-work">
      <Card data-testid="service-brief">
        <h2 className="mb-2 font-medium text-text">What the buyer asked for</h2>
        {brief.questions.length === 0 ? (
          <p className="text-sm text-text-muted">This service doesn’t need a brief.</p>
        ) : !brief.submittedAt ? (
          <p className="text-sm text-text-muted">The buyer hasn’t sent the brief yet.</p>
        ) : (
          <dl className="flex flex-col gap-3 text-sm">
            {brief.questions.map((q) => {
              const a = brief.answers.find((x) => x.questionId === q.id);
              return (
                <div key={q.id} className="flex flex-col gap-0.5">
                  <dt className="text-text-muted">{q.prompt}</dt>
                  <dd className="whitespace-pre-wrap text-text">
                    {a?.text || a?.choices?.join(', ') || (a?.files?.length ? null : '—')}
                    {files(a?.files)}
                  </dd>
                </div>
              );
            })}
          </dl>
        )}
      </Card>
      <Card data-testid="service-deliveries">
        <h2 className="mb-2 font-medium text-text">What the seller delivered</h2>
        {order.deliveries.length === 0 ? (
          <p className="text-sm text-text-muted">Nothing delivered yet.</p>
        ) : (
          <ol className="flex flex-col gap-4 text-sm">
            {[...order.deliveries].reverse().map((d) => (
              <li key={d.id} className="flex flex-col gap-1">
                <span className="text-text-muted">
                  Delivery {d.number} · {formatDateTime(d.at)}
                </span>
                <span className="whitespace-pre-wrap text-text">{d.message}</span>
                {files(d.files)}
                {d.links.map((l) => (
                  <a
                    key={l.url}
                    href={l.url}
                    target="_blank"
                    rel="noreferrer"
                    className="break-all text-accent">
                    {l.label ?? l.url}
                  </a>
                ))}
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  );
}
