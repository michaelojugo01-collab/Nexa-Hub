import { API_MODULES, type ApiMode, type ApiModule } from '@nexa/api-contract';
import { Redirect } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, ChipRow, Screen, Text } from '@/components';
import { serverUrl, useModuleModes, type ApiServer } from '@/lib/api/module-modes';
import { queryClient } from '@/lib/api/query-client';
import { signOutLocally } from '@/lib/auth/sign-out';
import { config } from '@/lib/config';
import { useAuthStore } from '@/stores/auth-store';
import { toast } from '@/stores/toast-store';

import { Toggle } from './Toggle';

const SERVERS: { key: ApiServer; label: string }[] = [
  { key: 'local', label: 'This computer' },
  { key: 'staging', label: 'Staging' },
];

/** Dev settings → Mock or real: which parts of the app the real API answers, while it is being built. */
export function ApiModesScreen() {
  const { server, modes, setServer, setMode, setAll } = useModuleModes();
  const [checking, setChecking] = useState(false);
  if (!config.devTools) return <Redirect href="/" />;
  if (!config.useMocks)
    return (
      <Screen edges={[]} testID="api-modes-real">
        <Text variant="body" className="pt-4 text-text">
          This build has no mocks: the real API answers everything.
        </Text>
      </Screen>
    );

  /** Nobody stays signed in on the wrong side, and no old answers stay on screen. */
  const afterChange = async (accountsMoved: boolean) => {
    if (accountsMoved && useAuthStore.getState().status === 'signedIn') await signOutLocally(null);
    else await queryClient.resetQueries();
  };
  const change = (module: ApiModule, mode: ApiMode) => {
    setMode(module, mode);
    void afterChange(module === 'accounts');
  };
  const check = async () => {
    setChecking(true);
    try {
      const res = await fetch(`${serverUrl(server)}/ready`);
      if (!res.ok) throw new Error();
      toast.show('The API answers and is ready', 'success');
    } catch {
      toast.show('No answer. Is the API running?', 'error');
    } finally {
      setChecking(false);
    }
  };

  return (
    <Screen scroll edges={[]} testID="api-modes">
      <View className="gap-4 pt-4">
        <Text variant="body" className="text-text-muted">
          On means the real API answers. Off means the mock. A part that isn’t built yet says so.
        </Text>
        <View className="gap-3">
          <Text variant="subheading" accessibilityRole="header" className="text-text">
            Real API
          </Text>
          <ChipRow
            label="Which real API"
            options={SERVERS}
            value={server}
            onChange={(next) => {
              setServer(next);
              void afterChange(modes.accounts === 'real');
            }}
            className="-mx-5 grow-0"
            testID="api-server"
          />
          <Text variant="bodySm" className="text-text-muted" testID="api-server-url">
            {serverUrl(server)}
          </Text>
          <Button
            label="Check the connection"
            variant="secondary"
            loading={checking}
            onPress={() => void check()}
            testID="api-check"
          />
        </View>
        <Card flush className="px-4">
          {API_MODULES.map((m) => (
            <Toggle
              key={m.key}
              title={m.name}
              subtitle={modes[m.key] === 'real' ? 'Real API' : 'Mock'}
              value={modes[m.key] === 'real'}
              onChange={(on) => change(m.key, on ? 'real' : 'mock')}
              testID={`api-mode-${m.key}`}
            />
          ))}
        </Card>
        <Button
          label="Everything back to mock"
          variant="ghost"
          onPress={() => {
            setAll('mock');
            void afterChange(modes.accounts === 'real');
          }}
          testID="api-all-mock"
        />
      </View>
    </Screen>
  );
}
