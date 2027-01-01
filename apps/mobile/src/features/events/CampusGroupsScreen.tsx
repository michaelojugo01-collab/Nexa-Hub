import { useState } from 'react';
import { View } from 'react-native';

import {
  Badge,
  Button,
  Card,
  EmptyState,
  Input,
  Screen,
  ScreenHeader,
  Sheet,
  Text,
} from '@/components';
import { Loaded, Notice } from '@/features/common/query-ui';
import { errorMessage } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';

import { ownerCopy } from './owner-copy';
import { useCampusGroups, useCreateCampusGroup } from './use-my-events';

const words = ownerCopy.groups;
const LOOK = {
  new: { variant: 'warning' },
  approved: { variant: 'success' },
  rejected: { variant: 'error' },
} as const;

/** /seller/events/groups (R15 + R7): a club or department that hosts events, checked by Nexa. */
export function CampusGroupsScreen() {
  const groups = useCampusGroups();
  const create = useCreateCampusGroup();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [about, setAbout] = useState('');
  return (
    <Screen
      scroll
      padded={false}
      edges={['top', 'bottom']}
      testID="groups-screen"
      footer={
        <Button label={words.new} fullWidth onPress={() => setOpen(true)} testID="groups-new" />
      }>
      <ScreenHeader title={words.title} fallback="/seller/events" testID="groups-header" />
      <View className="gap-4 px-5 py-4">
        <Text className="text-body text-text-muted">{words.body}</Text>
        <Loaded query={groups} testID="groups">
          {({ data }) =>
            data.length ? (
              data.map((g) => (
                <Card key={g.id} className="items-start gap-2" testID={`group-${g.id}`}>
                  <Badge label={g.stateLabel} {...LOOK[g.state]} testID={`group-${g.id}-state`} />
                  <Text variant="label" className="text-text">
                    {g.name}
                  </Text>
                  <Text className="text-body-sm text-text-muted">{g.campus.shortName}</Text>
                  <Text className="text-body-sm text-text">{g.about}</Text>
                </Card>
              ))
            ) : (
              <EmptyState
                icon="school-outline"
                title={words.emptyTitle}
                description={words.emptyBody}
                testID="groups-empty"
              />
            )
          }
        </Loaded>
      </View>
      <Sheet visible={open} onClose={() => setOpen(false)} title={words.new} testID="group-sheet">
        <View className="gap-4">
          <Input
            label={words.name}
            value={name}
            onChangeText={setName}
            maxLength={60}
            testID="group-name"
          />
          <Input
            label={words.about}
            value={about}
            onChangeText={setAbout}
            multiline
            maxLength={300}
            testID="group-about"
          />
          {create.isError ? (
            <Notice body={errorMessage(create.error)} testID="group-error" />
          ) : null}
          <Button
            label={words.save}
            fullWidth
            disabled={!name.trim() || !about.trim()}
            loading={create.isPending}
            onPress={() =>
              create.mutate(
                { name: name.trim(), about: about.trim() },
                {
                  onSuccess: () => {
                    setOpen(false);
                    setName('');
                    setAbout('');
                    toast.show(words.saved, 'success');
                  },
                },
              )
            }
            testID="group-save"
          />
        </View>
      </Sheet>
    </Screen>
  );
}
