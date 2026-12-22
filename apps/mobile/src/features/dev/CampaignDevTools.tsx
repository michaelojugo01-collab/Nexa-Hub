import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { Button, Card, Input, Text } from '@/components';
import { mockCampaigns } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { useFeatureFlag } from '@/lib/flags';
import { toast } from '@/stores/toast-store';

import { FlagToggle } from './SearchDevTools';

type Act = (work: () => Promise<boolean>, message: string) => void;

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View className="gap-2 border-t border-border py-3">
      <Text className="text-sm text-text">{label}</Text>
      <View className="flex-row flex-wrap gap-2">{children}</View>
    </View>
  );
}

/**
 * R14 tools (Dev settings, mock only): play Nexa until the admin panel's Campaigns section
 * (Part B): review campaigns, check social accounts, decide posts the owner didn't, pause.
 */
export function CampaignDevTools() {
  const on = useFeatureFlag('campaigns');
  const [note, setNote] = useState('Please add one example video.');
  const [followers, setFollowers] = useState('2500');
  const work = useQuery({
    queryKey: ['campaigns', 'dev'],
    queryFn: () => mockCampaigns!.nexaOverview(),
    enabled: !!mockCampaigns && on,
  });
  if (!mockCampaigns) return null;
  const nexa = mockCampaigns;
  const act: Act = (job, message) =>
    void job().then(async (done) => {
      await queryClient.invalidateQueries();
      toast.show(done ? message : 'Nothing changed', done ? 'success' : 'error');
    });
  const button = (label: string, testID: string, job: () => Promise<boolean>, done: string) => (
    <Button
      key={testID}
      label={label}
      size="sm"
      variant="secondary"
      onPress={() => act(job, done)}
      testID={testID}
    />
  );
  const w = work.data;
  return (
    <Card flush className="px-4" testID="dev-campaigns">
      <Text className="pt-3 text-sm font-display text-text">Campaigns (R14): play Nexa</Text>
      <FlagToggle
        flag="campaigns"
        title="Flag: campaigns"
        subtitle="Get paid to post, and a seller’s own campaigns (off by default)"
      />
      {on ? (
        <View className="gap-3 pb-3">
          <Input
            label="Note to the owner"
            value={note}
            onChangeText={setNote}
            testID="dev-campaigns-note"
          />
          <Input
            label="Followers to record"
            value={followers}
            onChangeText={setFollowers}
            keyboardType="number-pad"
            testID="dev-campaigns-followers"
          />
          {w?.reviews.map((c) => (
            <Row key={c.id} label={`Review: ${c.title}`}>
              {button(
                'Approve',
                `dev-review-approve-${c.id}`,
                () => nexa.nexaReview(c.id, 'approve', null),
                'Approved',
              )}
              {button(
                'Ask for changes',
                `dev-review-changes-${c.id}`,
                () => nexa.nexaReview(c.id, 'changes', note),
                'Changes asked',
              )}
              {button(
                'Reject',
                `dev-review-reject-${c.id}`,
                () => nexa.nexaReview(c.id, 'reject', note),
                'Rejected',
              )}
            </Row>
          ))}
          {w?.accounts.map((a) => (
            <Row key={a.id} label={`Code in bio? ${a.label}`}>
              {button(
                'Found',
                `dev-account-ok-${a.id}`,
                () => nexa.nexaCheckAccount(a.id, true, Number(followers) || 0),
                'Verified',
              )}
              {button(
                'Not there',
                `dev-account-no-${a.id}`,
                () => nexa.nexaCheckAccount(a.id, false),
                'Not verified',
              )}
            </Row>
          ))}
          {w?.posts.map((p) => (
            <Row key={p.id} label={`Decide: ${p.label}`}>
              {button(
                'Approve',
                `dev-post-approve-${p.id}`,
                () => nexa.nexaDecide(p.id, true),
                'Post approved',
              )}
              {button(
                'Reject',
                `dev-post-reject-${p.id}`,
                () => nexa.nexaDecide(p.id, false, 'It doesn’t match the brief.'),
                'Post rejected',
              )}
            </Row>
          ))}
          {w?.running.map((c) => (
            <Row key={c.id} label={`${c.title} (${c.state.replace('_', ' ')})`}>
              {button(
                c.state === 'paused' ? 'Unpause' : 'Pause as Nexa',
                `dev-pause-${c.id}`,
                () => nexa.nexaPause(c.id, c.state !== 'paused'),
                'Done',
              )}
            </Row>
          ))}
        </View>
      ) : null}
    </Card>
  );
}
