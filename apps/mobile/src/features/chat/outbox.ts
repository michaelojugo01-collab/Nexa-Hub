import { isApiError } from '@nexa/api-contract';
import { create } from 'zustand';

import type { PreparedImage } from '@/features/stores/images/prepare-image';
import { api } from '@/lib/api/client';
import { errorMessage } from '@/lib/api/error-message';
import { onSignOut } from '@/lib/auth/sign-out';

import { uploadChatPhoto } from './chat-photos';
import { refreshChat } from './use-chat';

/**
 * Messages on their way. Each has a clientMessageId, so a retry (after a dropped connection
 * or a crash) returns the same message from the server, never a second one. Messages that
 * failed for lack of network are sent again when the phone is back online.
 */
export type Pending = {
  clientMessageId: string;
  conversationId: string;
  text: string | null;
  photos: { image: PreparedImage; uploadId: string | null }[];
  productId: string | null;
  orderId: string | null;
  status: 'sending' | 'failed';
  /** Why it failed (the server's words), and whether trying again can help. */
  error: string | null;
  offline: boolean;
  createdAt: string;
};

type Outbox = { items: Pending[] };

export const useOutbox = create<Outbox>(() => ({ items: [] }));

const patch = (id: string, change: Partial<Pending>) =>
  useOutbox.setState((s) => ({
    items: s.items.map((p) => (p.clientMessageId === id ? { ...p, ...change } : p)),
  }));

export function newClientMessageId() {
  const r = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0');
  return `cm-${Date.now().toString(36)}-${r()}${r()}`;
}

async function deliver(p: Pending) {
  patch(p.clientMessageId, { status: 'sending', error: null, offline: false });
  try {
    const attachmentIds: string[] = [];
    for (const [i, photo] of p.photos.entries()) {
      const uploadId = photo.uploadId ?? (await uploadChatPhoto(photo.image));
      attachmentIds.push(uploadId);
      if (!photo.uploadId) {
        const photos = [...p.photos];
        photos[i] = { ...photo, uploadId };
        p = { ...p, photos };
        patch(p.clientMessageId, { photos });
      }
    }
    await api.sendMessage(p.conversationId, {
      clientMessageId: p.clientMessageId,
      text: p.text ?? undefined,
      attachmentIds: attachmentIds.length ? attachmentIds : undefined,
      productId: p.productId ?? undefined,
      orderId: p.orderId ?? undefined,
    });
    useOutbox.setState((s) => ({
      items: s.items.filter((x) => x.clientMessageId !== p.clientMessageId),
    }));
    refreshChat(p.conversationId);
  } catch (error) {
    const offline = isApiError(error) && (error.isNetworkError || error.code === 'UPLOAD_FAILED');
    patch(p.clientMessageId, { status: 'failed', error: errorMessage(error), offline });
  }
}

export function sendMessage(
  draft: Omit<Pending, 'clientMessageId' | 'status' | 'error' | 'offline' | 'createdAt'>,
) {
  const p: Pending = {
    ...draft,
    clientMessageId: newClientMessageId(),
    status: 'sending',
    error: null,
    offline: false,
    createdAt: new Date().toISOString(),
  };
  useOutbox.setState((s) => ({ items: [...s.items, p] }));
  return deliver(p);
}

export function retry(clientMessageId: string) {
  const p = useOutbox.getState().items.find((x) => x.clientMessageId === clientMessageId);
  if (p) return deliver(p);
}

/** Back online: send what failed for lack of network, in order. */
export async function retryOffline() {
  for (const p of useOutbox.getState().items.filter((x) => x.status === 'failed' && x.offline)) {
    await deliver(p);
  }
}

export function discard(clientMessageId: string) {
  useOutbox.setState((s) => ({
    items: s.items.filter((x) => x.clientMessageId !== clientMessageId),
  }));
}

onSignOut(() => useOutbox.setState({ items: [] }));
