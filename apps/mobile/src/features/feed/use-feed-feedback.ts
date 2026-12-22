import type { FeedFeedbackAction, FeedItem } from '@nexa/api-contract';
import { useMutation } from '@tanstack/react-query';
import { create } from 'zustand';

import { api } from '@/lib/api/client';
import { haptics } from '@/lib/haptics';
import { toast } from '@/stores/toast-store';

import { feedCopy as copy } from './copy';

/**
 * Cards the person dismissed with "Not interested", after the server confirmed it. Only that
 * one card leaves the list now; the server leaves it out of every later page. Undo puts it
 * back. "Show fewer" changes nothing on screen: the server's next refresh decides.
 */
type Hidden = {
  hidden: Record<string, true>;
  hide: (id: string) => void;
  show: (id: string) => void;
};

export const useHiddenFeedItems = create<Hidden>((set) => ({
  hidden: {},
  hide: (id) => set((s) => ({ hidden: { ...s.hidden, [id]: true } })),
  show: (id) =>
    set((s) => {
      const next = { ...s.hidden };
      delete next[id];
      return { hidden: next };
    }),
}));

export function useFeedFeedback() {
  const hide = useHiddenFeedItems((s) => s.hide);
  const show = useHiddenFeedItems((s) => s.show);
  const undo = useMutation({
    mutationFn: (id: string) => api.undoFeedFeedback(id),
  });
  return useMutation({
    mutationFn: ({ item, action }: { item: FeedItem; action: FeedFeedbackAction }) =>
      api.sendFeedFeedback({ itemId: item.id, action }),
    onSuccess: (result, { item, action }) => {
      haptics.selection();
      if (action === 'not_interested') hide(item.id);
      toast.show(`${result.message} ${copy.undo}`, 'info', () => {
        undo.mutate(result.id, {
          onSuccess: () => {
            if (action === 'not_interested') show(item.id);
            toast.show(copy.undone, 'success');
          },
          onError: (e) => toast.show(e.message, 'error'),
        });
      });
    },
    onError: (e) => toast.show(e.message, 'error'),
  });
}
