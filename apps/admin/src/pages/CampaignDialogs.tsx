import type { AdminBrand, AdminCampaignEscrow, AdminSocialAccount } from '@nexa/api-contract';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { ReasonDialog } from '@/components/ReasonDialog';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { adminApi } from '@/lib/api';
import { money, refreshCampaigns } from '@/lib/campaign-labels';
import { nairaTextToKobo } from '@/lib/naira';

/** Digits only → a whole number, or null when the box is empty. The server checks it. */
export const wholeNumber = (text: string) => {
  const digits = text.replace(/[,\s]/g, '');
  return /^\d+$/.test(digits) ? Number(digits) : null;
};

/** What Nexa's own campaigns may use each month (super-admin). The server checks the amount. */
export function CampaignLimitDialog({
  escrow: e,
  onClose,
}: {
  escrow: AdminCampaignEscrow;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [limit, setLimit] = useState('');
  return (
    <ReasonDialog
      open
      onOpenChange={(o) => !o && onClose()}
      title="Monthly limit for Nexa’s campaigns"
      description={`It is ${money(e.marketingLimit)} now. The new limit starts today. Campaigns already running keep their money.`}
      confirmLabel="Save limit"
      testId="campaign-limit"
      onConfirm={async (reason) => {
        await adminApi.updateCampaignLimit({
          // Not an amount: the server says so in the dialog.
          limitKobo: nairaTextToKobo(limit) ?? NaN,
          reason,
          expectedVersion: e.marketingLimitVersion,
        });
        refreshCampaigns(queryClient);
      }}
      onStale={() => refreshCampaigns(queryClient)}>
      <div className="flex flex-col gap-2">
        <Label htmlFor="campaign-limit-amount">New limit a month (₦)</Label>
        <Input
          id="campaign-limit-amount"
          inputMode="numeric"
          value={limit}
          onChange={(ev) => setLimit(ev.target.value)}
          data-testid="campaign-limit-amount"
        />
      </div>
    </ReasonDialog>
  );
}

/** Is the code in the bio? Yes also records the followers shown on the profile. */
export function AccountCheckDialog({
  account: a,
  onClose,
}: {
  account: AdminSocialAccount;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [decision, setDecision] = useState<'verify' | 'fail' | null>(null);
  const [followers, setFollowers] = useState('');
  if (decision) {
    return (
      <ReasonDialog
        open
        onOpenChange={(o) => !o && onClose()}
        title={decision === 'verify' ? `Verify @${a.handle}` : `@${a.handle} is not verified`}
        description={
          decision === 'verify'
            ? 'They can submit posts from this account.'
            : 'They’re told the code wasn’t in the bio, and can try again.'
        }
        confirmLabel={decision === 'verify' ? 'Verify' : 'Not verified'}
        destructive={decision === 'fail'}
        testId="account-decision"
        onConfirm={async (reason) => {
          await adminApi.decideSocialAccount(a.id, decision, {
            reason,
            expectedVersion: a.version,
            followers: wholeNumber(followers),
          });
          refreshCampaigns(queryClient);
        }}
        onStale={() => refreshCampaigns(queryClient)}>
        {decision === 'verify' ? (
          <div className="flex flex-col gap-2">
            <Label htmlFor="account-followers">Followers on the profile</Label>
            <Input
              id="account-followers"
              inputMode="numeric"
              value={followers}
              onChange={(e) => setFollowers(e.target.value)}
              data-testid="account-followers"
            />
          </div>
        ) : null}
      </ReasonDialog>
    );
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        title={`@${a.handle} on ${a.platformLabel}`}
        description="Open the profile and look for this exact code in the bio."
        testId="account-dialog">
        <div className="flex flex-col gap-4">
          <p className="text-2xl font-semibold text-text" data-testid="account-code">
            {a.code ?? 'No code'}
          </p>
          <a
            href={a.profileUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-accent">
            Open the profile
          </a>
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => setDecision('fail')}
              data-testid="account-fail">
              It’s not there
            </Button>
            <Button onClick={() => setDecision('verify')} data-testid="account-verify">
              It’s there
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** A company without a store (D15): its details, then yes or no. */
export function BrandDialog({
  brand: b,
  canReview,
  onClose,
}: {
  brand: AdminBrand;
  canReview: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [decision, setDecision] = useState<'approve' | 'reject' | null>(null);
  if (decision) {
    return (
      <ReasonDialog
        open
        onOpenChange={(o) => !o && onClose()}
        title={decision === 'approve' ? `Approve ${b.name}` : `Don’t approve ${b.name}`}
        description={
          decision === 'approve'
            ? 'They can send campaigns for review. Each campaign is still checked.'
            : 'They can change their details and send them again.'
        }
        confirmLabel={decision === 'approve' ? 'Approve' : 'Don’t approve'}
        destructive={decision === 'reject'}
        note={
          decision === 'reject'
            ? {
                label: 'What the brand reads',
                placeholder: 'What is missing or doesn’t match?',
                min: 10,
                max: 500,
              }
            : undefined
        }
        testId="brand-decision"
        onConfirm={async (reason, note) => {
          await adminApi.decideBrand(b.id, decision, {
            reason,
            expectedVersion: b.version,
            ownerNote: note || null,
          });
          refreshCampaigns(queryClient);
        }}
        onStale={() => refreshCampaigns(queryClient)}
      />
    );
  }
  const row = (label: string, value: string) => (
    <div className="flex justify-between gap-4 py-2">
      <dt className="text-text-muted">{label}</dt>
      <dd className="text-right text-text">{value}</dd>
    </div>
  );
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={b.name} description={b.about} testId="brand-dialog">
        <div className="flex flex-col gap-4">
          <dl className="divide-y divide-border text-sm">
            {row('Contact', `${b.contactName}, ${b.contactRole}`)}
            {row('Website', b.website ?? 'None')}
            {row('CAC number', b.cacNumber ?? 'None')}
            {row('Contact’s identity', b.identityVerified ? 'Verified' : 'Not verified')}
            {b.note ? row('What we told them', b.note) : null}
          </dl>
          {canReview && b.state === 'pending' ? (
            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => setDecision('reject')}
                data-testid="brand-reject">
                Don’t approve
              </Button>
              <Button onClick={() => setDecision('approve')} data-testid="brand-approve">
                Approve
              </Button>
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
