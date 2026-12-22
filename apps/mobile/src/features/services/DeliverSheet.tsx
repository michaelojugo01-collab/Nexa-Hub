import {
  SERVICE_DELIVERY_FILES_MAX,
  SERVICE_DELIVERY_LINKS_MAX,
  SERVICE_DELIVERY_MESSAGE_MAX,
  type SellerServiceOrder,
  type ServiceFile,
} from '@nexa/api-contract';
import { useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { Button, IconButton, Input, PriceText, Sheet, Text } from '@/components';
import { InlineNotice } from '@/features/auth/InlineNotice';
import { newIdempotencyKey } from '@/features/checkout/keys';
import { errorMessage, isOfflineError } from '@/lib/api/error-message';
import { haptics } from '@/lib/haptics';
import { toast } from '@/stores/toast-store';

import { copy } from './copy';
import { FilePickerField } from './OrderFiles';
import { useSellerServiceAction } from './use-services';

const words = copy.deliver;

/** The server checks links again; this only catches typing mistakes. */
const looksLikeLink = (text: string) => /^https:\/\/[^\s/]+\.[^\s]+$/.test(text);

/**
 * Deliver the work: a message, files and links, with when the money is released in the
 * server's words. One Idempotency-Key per delivery: a retry after a lost connection can't
 * deliver twice.
 */
export function DeliverSheet({
  sale,
  visible,
  onClose,
}: {
  sale: SellerServiceOrder;
  visible: boolean;
  onClose: () => void;
}) {
  const [message, setMessage] = useState('');
  const [files, setFiles] = useState<ServiceFile[]>([]);
  const [links, setLinks] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [checked, setChecked] = useState(false);
  const key = useRef<string | null>(null);
  const action = useSellerServiceAction(sale.id);

  function send() {
    setChecked(true);
    const urls = links.map((l) => l.trim()).filter(Boolean);
    if (!message.trim() || uploading || !urls.every(looksLikeLink)) return;
    key.current ??= newIdempotencyKey('deliver');
    action.mutate(
      {
        type: 'deliver',
        key: key.current,
        body: {
          message: message.trim(),
          fileIds: files.map((f) => f.id),
          links: urls.map((url) => ({ url, label: null })),
        },
      },
      {
        onSuccess: () => {
          onClose();
          haptics.success();
          toast.show(words.done, 'success');
        },
        onError: (error) => {
          haptics.error();
          // Refused by the server: what is sent next is a new attempt.
          if (!isOfflineError(error)) key.current = null;
        },
      },
    );
  }

  const problem = !checked
    ? null
    : !message.trim()
      ? words.needMessage
      : uploading
        ? words.stillUploading
        : null;
  const notice = problem ?? (action.error ? errorMessage(action.error) : null);

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={words.title}
      snapPoints={[0.9]}
      testID="service-deliver">
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-5 pb-4"
        keyboardShouldPersistTaps="handled">
        <Input
          label={words.message}
          placeholder={words.messagePlaceholder}
          multiline
          textAlignVertical="top"
          maxLength={SERVICE_DELIVERY_MESSAGE_MAX}
          value={message}
          onChangeText={setMessage}
          testID="service-deliver-message"
        />
        <View className="gap-2">
          <Text className="font-display text-label uppercase text-text-muted">{words.files}</Text>
          <FilePickerField
            orderId={sale.id}
            purpose="delivery"
            files={files}
            max={SERVICE_DELIVERY_FILES_MAX}
            onChange={setFiles}
            onBusy={setUploading}
            testID="service-deliver-files"
          />
        </View>
        <View className="gap-2">
          <Text className="font-display text-label uppercase text-text-muted">{words.links}</Text>
          {links.map((link, i) => (
            <View key={i} className="flex-row items-start gap-1">
              <Input
                label={words.link(i + 1)}
                placeholder={words.linkPlaceholder}
                keyboardType="url"
                autoCapitalize="none"
                autoCorrect={false}
                value={link}
                onChangeText={(text) => setLinks(links.map((l, n) => (n === i ? text : l)))}
                error={
                  checked && link.trim() && !looksLikeLink(link.trim())
                    ? words.linkError
                    : undefined
                }
                className="flex-1"
                testID={`service-deliver-link-${i}`}
              />
              <IconButton
                icon="close"
                accessibilityLabel={words.removeLink(i + 1)}
                onPress={() => setLinks(links.filter((_, n) => n !== i))}
                testID={`service-deliver-link-${i}-remove`}
              />
            </View>
          ))}
          {links.length < SERVICE_DELIVERY_LINKS_MAX ? (
            <Button
              label={words.addLink}
              variant="secondary"
              size="sm"
              onPress={() => setLinks([...links, ''])}
              className="self-start"
              testID="service-deliver-add-link"
            />
          ) : null}
        </View>
        <View className="gap-1 rounded-lg bg-surface-muted p-4" testID="service-deliver-money">
          <Text className="font-display text-label uppercase text-text-muted">
            {words.moneyTitle}
          </Text>
          <PriceText
            amountKobo={sale.service.money.amount.amountKobo}
            size="lg"
            testID="service-deliver-amount"
          />
          <Text className="text-body-sm text-text">{sale.service.money.label}</Text>
        </View>
        {notice ? (
          <InlineNotice tone="error" message={notice} testID="service-deliver-notice" />
        ) : null}
        <Button
          label={words.send}
          onPress={send}
          loading={action.isPending}
          fullWidth
          testID="service-deliver-send"
        />
      </ScrollView>
    </Sheet>
  );
}
