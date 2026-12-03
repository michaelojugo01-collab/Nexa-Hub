import { Text } from 'react-native';

import { Button, Card } from '@/components';
import { mockCompliance } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { toast } from '@/stores/toast-store';

/**
 * Legal (F13): publish a new version of documents on the in-process mock, so the
 * re-acceptance screen appears. The text stays a placeholder until the lawyer delivers.
 */
export function LegalDevTools() {
  if (!mockCompliance) return null;
  const publish = async (ids: ('terms' | 'privacy' | 'seller_agreement')[], label: string) => {
    await mockCompliance!.publishNewVersion(ids);
    await queryClient.invalidateQueries({ queryKey: queryKeys.legal });
    toast.show(`Published a new version: ${label}.`, 'success');
  };
  return (
    <Card className="gap-3" testID="dev-legal">
      <Text className="text-sm font-semibold text-text">Legal (F13)</Text>
      <Button
        label="Publish v2: Terms and Privacy"
        variant="secondary"
        onPress={() => void publish(['terms', 'privacy'], 'Terms and Privacy policy')}
        testID="dev-legal-publish"
      />
      <Button
        label="Publish a new Seller agreement"
        variant="secondary"
        onPress={() => void publish(['seller_agreement'], 'Seller agreement')}
        testID="dev-legal-publish-seller"
      />
    </Card>
  );
}
