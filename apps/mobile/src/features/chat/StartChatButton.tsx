import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import type { ComponentProps } from 'react';

import { Button } from '@/components';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/error-message';
import { toast } from '@/stores/toast-store';

type Props = {
  to: { userId?: string; username?: string; storeSlug?: string };
  context?: { productId?: string; orderId?: string };
  label: string;
  testID: string;
} & Pick<ComponentProps<typeof Button>, 'variant' | 'size' | 'className'>;

/**
 * Opens the chat with a person or a store (the server creates it the first time, or says
 * why not) and attaches a product or order card to the next message.
 */
export function StartChatButton({
  to,
  context,
  label,
  testID,
  variant = 'secondary',
  size,
  className,
}: Props) {
  const open = useMutation({
    mutationFn: () => api.openConversation({ to, context }),
    onSuccess: (c) =>
      router.push({
        pathname: '/chat/[id]',
        params: {
          id: c.id,
          ...(context?.productId ? { productId: context.productId } : {}),
          ...(context?.orderId ? { orderId: context.orderId } : {}),
        },
      }),
    onError: (e) => toast.show(errorMessage(e), 'error'),
  });
  return (
    <Button
      label={label}
      variant={variant}
      size={size}
      className={className}
      onPress={() => open.mutate()}
      loading={open.isPending}
      testID={testID}
    />
  );
}
