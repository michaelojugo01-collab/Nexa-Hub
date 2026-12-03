import { zodResolver } from '@hookform/resolvers/zod';
import { ADMIN_REASON_MAX, ADMIN_REASON_MIN } from '@nexa/api-contract';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';

import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input, Textarea } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { errorCode, errorMessage } from '@/lib/errors';

export type ReasonDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  /** The most serious actions: type this exactly to enable the button. */
  typedConfirmation?: string;
  /** Throws the server's ApiError on failure (shown in the dialog). */
  onConfirm: (reason: string) => Promise<unknown>;
  /** STALE_VERSION: reload the record (the dialog offers it). */
  onStale?: () => void;
  testId: string;
};

const schema = z.object({
  reason: z
    .string()
    .trim()
    .min(ADMIN_REASON_MIN, `Add a reason of at least ${ADMIN_REASON_MIN} characters.`)
    .max(ADMIN_REASON_MAX, `Keep the reason under ${ADMIN_REASON_MAX} characters.`),
  typed: z.string(),
});

/**
 * Every changing action goes through here: a required reason (it goes in the audit log) and,
 * for the most serious ones, typing a name to confirm. The server checks both again.
 */
export function ReasonDialog(props: ReasonDialogProps) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent title={props.title} description={props.description} testId={props.testId}>
        {/* Mounted only while open, so every opening starts empty. */}
        <ReasonForm {...props} />
      </DialogContent>
    </Dialog>
  );
}

function ReasonForm(props: ReasonDialogProps) {
  const { onOpenChange, typedConfirmation, testId } = props;
  const [serverError, setServerError] = useState<unknown>(null);
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { reason: '', typed: '' },
  });
  const typed = useWatch({ control: form.control, name: 'typed' });

  const typedOk = !typedConfirmation || typed.trim() === typedConfirmation;
  const stale = errorCode(serverError) === 'STALE_VERSION';

  const submit = form.handleSubmit(async ({ reason }) => {
    setServerError(null);
    try {
      await props.onConfirm(reason.trim());
      onOpenChange(false);
    } catch (e) {
      setServerError(e);
    }
  });

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <div className="flex flex-col gap-2">
        <Label htmlFor={`${testId}-reason`}>Reason (goes in the audit log)</Label>
        <Textarea
          id={`${testId}-reason`}
          data-testid={`${testId}-reason`}
          aria-invalid={!!form.formState.errors.reason}
          placeholder="What happened, and why this action?"
          {...form.register('reason')}
        />
        {form.formState.errors.reason ? (
          <p className="text-sm text-error" data-testid={`${testId}-reason-error`}>
            {form.formState.errors.reason.message}
          </p>
        ) : null}
      </div>
      {typedConfirmation ? (
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${testId}-typed`}>
            Type <span className="font-semibold">{typedConfirmation}</span> to confirm
          </Label>
          <Input
            id={`${testId}-typed`}
            data-testid={`${testId}-typed`}
            autoComplete="off"
            {...form.register('typed')}
          />
        </div>
      ) : null}
      {serverError ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-md bg-error-bg p-3 text-sm text-error"
          data-testid={`${testId}-error`}>
          <span>{errorMessage(serverError)}</span>
          {stale && props.onStale ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                props.onStale?.();
                onOpenChange(false);
              }}
              data-testid={`${testId}-reload`}>
              Reload
            </Button>
          ) : null}
        </div>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button
          type="submit"
          variant={props.destructive ? 'destructive' : 'primary'}
          disabled={!typedOk || form.formState.isSubmitting}
          data-testid={`${testId}-confirm`}>
          {form.formState.isSubmitting ? 'Saving…' : props.confirmLabel}
        </Button>
      </div>
    </form>
  );
}
