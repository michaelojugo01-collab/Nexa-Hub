import { zodResolver } from '@hookform/resolvers/zod';
import type { AdminTwoStepChallenge } from '@nexa/api-contract';
import { useQueryClient } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { z } from 'zod';

import { EnvironmentBadge } from '@/components/EnvironmentBadge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminApi } from '@/lib/api';
import { errorCode, errorMessage, isOffline } from '@/lib/errors';
import { queryKeys } from '@/lib/query-keys';
import { session, useSession } from '@/lib/session';

const passwordSchema = z.object({
  email: z.string().trim().email('Enter your work email.'),
  password: z.string().min(1, 'Enter your password.'),
});
const codeSchema = z.object({
  code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code from your authenticator app.'),
});

const ENDED: Record<string, string> = {
  expired: 'Your session ended. Sign in again to continue.',
  idle: 'You were signed out after 15 minutes without activity.',
};

/** Two steps, always: password, then the authenticator code (mocked: 123456). */
export function SignInPage() {
  const { token, ended } = useSession();
  const [params] = useSearchParams();
  const next = params.get('next') || '/';
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [challenge, setChallenge] = useState<AdminTwoStepChallenge | null>(null);
  const [error, setError] = useState<unknown>(null);

  const passwordForm = useForm<z.infer<typeof passwordSchema>>({
    resolver: zodResolver(passwordSchema),
    defaultValues: { email: '', password: '' },
  });
  const codeForm = useForm<z.infer<typeof codeSchema>>({
    resolver: zodResolver(codeSchema),
    defaultValues: { code: '' },
  });

  if (token) return <Navigate to={next.startsWith('/') ? next : '/'} replace />;

  const submitPassword = passwordForm.handleSubmit(async (values) => {
    setError(null);
    try {
      setChallenge(await adminApi.signIn(values));
      passwordForm.reset({ email: values.email, password: '' });
    } catch (e) {
      setError(e);
    }
  });

  const submitCode = codeForm.handleSubmit(async ({ code }) => {
    if (!challenge) return;
    setError(null);
    try {
      const s = await adminApi.twoStep({ twoStepToken: challenge.twoStepToken, code });
      queryClient.setQueryData(queryKeys.me, s.admin);
      session.start(s.accessToken);
      navigate(next.startsWith('/') ? next : '/', { replace: true });
    } catch (e) {
      if (errorCode(e) === 'TWO_STEP_EXPIRED') setChallenge(null);
      codeForm.reset({ code: '' });
      setError(e);
    }
  });

  const notice = error
    ? isOffline(error)
      ? 'You’re offline. Check your connection and try again.'
      : errorMessage(error)
    : null;

  return (
    <main className="flex min-h-full items-center justify-center bg-surface-muted p-6">
      <Card className="flex w-dialog flex-col gap-6 p-8">
        <div className="flex items-center justify-between">
          <div className="flex flex-col gap-1">
            <h1 className="text-xl font-semibold text-text">Nexa Admin</h1>
            <p className="text-sm text-text-muted">
              For the Nexa team only. Every action is logged.
            </p>
          </div>
          <EnvironmentBadge />
        </div>

        {ended && ENDED[ended] && !challenge ? (
          <p
            className="rounded-md bg-warning-bg p-3 text-sm text-warning"
            data-testid="sign-in-ended">
            {ENDED[ended]}
          </p>
        ) : null}

        {!challenge ? (
          <form onSubmit={submitPassword} className="flex flex-col gap-4" noValidate>
            <div className="flex flex-col gap-2">
              <Label htmlFor="email">Work email</Label>
              <Input
                id="email"
                type="email"
                autoComplete="username"
                data-testid="sign-in-email"
                aria-invalid={!!passwordForm.formState.errors.email}
                {...passwordForm.register('email')}
              />
              {passwordForm.formState.errors.email ? (
                <p className="text-sm text-error">{passwordForm.formState.errors.email.message}</p>
              ) : null}
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                data-testid="sign-in-password"
                aria-invalid={!!passwordForm.formState.errors.password}
                {...passwordForm.register('password')}
              />
              {passwordForm.formState.errors.password ? (
                <p className="text-sm text-error">
                  {passwordForm.formState.errors.password.message}
                </p>
              ) : null}
            </div>
            {notice ? (
              <p role="alert" className="text-sm text-error" data-testid="sign-in-error">
                {notice}
              </p>
            ) : null}
            <Button
              type="submit"
              disabled={passwordForm.formState.isSubmitting}
              data-testid="sign-in-submit">
              {passwordForm.formState.isSubmitting ? 'Checking…' : 'Continue'}
            </Button>
          </form>
        ) : (
          <form onSubmit={submitCode} className="flex flex-col gap-4" noValidate>
            <div className="flex items-start gap-3 rounded-md bg-surface-muted p-3">
              <ShieldCheck aria-hidden className="h-5 w-5 text-text" />
              <p className="text-sm text-text-muted">
                Enter the 6-digit code from your authenticator app.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="code">Code</Label>
              <Input
                id="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                autoFocus
                data-testid="two-step-code"
                aria-invalid={!!codeForm.formState.errors.code}
                {...codeForm.register('code')}
              />
              {codeForm.formState.errors.code ? (
                <p className="text-sm text-error">{codeForm.formState.errors.code.message}</p>
              ) : null}
            </div>
            {notice ? (
              <p role="alert" className="text-sm text-error" data-testid="sign-in-error">
                {notice}
              </p>
            ) : null}
            <div className="flex gap-2">
              <Button
                variant="secondary"
                onClick={() => {
                  setChallenge(null);
                  setError(null);
                }}>
                Back
              </Button>
              <Button
                type="submit"
                className="flex-1"
                disabled={codeForm.formState.isSubmitting}
                data-testid="two-step-submit">
                {codeForm.formState.isSubmitting ? 'Checking…' : 'Sign in'}
              </Button>
            </div>
          </form>
        )}
      </Card>
    </main>
  );
}
