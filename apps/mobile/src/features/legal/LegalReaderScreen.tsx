import type { LegalDocumentId } from '@nexa/api-contract';
import { Stack, useLocalSearchParams } from 'expo-router';

import { Screen } from '@/components';

import { copy } from './copy';
import { LegalDocumentView } from './LegalDocumentView';

const IDS: LegalDocumentId[] = ['terms', 'privacy', 'seller_agreement', 'prohibited_items'];

/** /legal/[id] (?version=): open signed out too (sign-up shows the documents first). */
export function LegalReaderScreen() {
  const params = useLocalSearchParams<{ id: string; version?: string }>();
  const id = (IDS as string[]).includes(params.id ?? '') ? (params.id as LegalDocumentId) : 'terms';
  const version = params.version ? Number(params.version) || null : null;
  return (
    <Screen scroll edges={['bottom']} testID="legal-reader-screen">
      <Stack.Screen
        options={{ headerShown: true, title: copy.list.title, headerBackTitle: 'Back' }}
      />
      <LegalDocumentView id={id} version={version} testID="legal-reader" />
    </Screen>
  );
}
