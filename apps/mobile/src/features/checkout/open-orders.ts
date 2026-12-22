import { isApiError, type Order } from '@nexa/api-contract';
import { create } from 'zustand';

import { api } from '@/lib/api/client';
import { queryClient } from '@/lib/api/query-client';
import { queryKeys } from '@/lib/api/query-keys';
import { secureStorage } from '@/lib/auth/secure-storage';
import { logger } from '@/lib/logger';
import { toast } from '@/stores/toast-store';

import { FINAL, isPaid, orderLine } from './order-ui';

/**
 * "Never lose an order" (spec F6: a payment made while the app is closed still grants access
 * on reopening). The ids of orders whose payment isn't settled are kept on the phone from the
 * moment Pay is tapped. They are re-checked on start, when the app comes back to the
 * foreground, and every 30 s while it is open. When one is paid the library refreshes and a
 * toast says so. Ids only: nothing else about the order is stored.
 */

type OpenOrdersState = {
  ids: string[];
  loaded: boolean;
  /** Orders that just became ready (the toast and tests read this). */
  readyIds: string[];
  /** Orders whose status screen is open: that screen asks, the watcher leaves them alone. */
  watching: string[];
};

export const useOpenOrders = create<OpenOrdersState>(() => ({
  ids: [],
  loaded: false,
  readyIds: [],
  watching: [],
}));

async function load() {
  if (useOpenOrders.getState().loaded) return;
  let ids: string[] = [];
  try {
    const json = await secureStorage.getOpenOrders();
    ids = json ? (JSON.parse(json) as string[]) : [];
  } catch {
    ids = [];
  }
  useOpenOrders.setState((s) => ({ ids: [...new Set([...ids, ...s.ids])], loaded: true }));
}

async function save() {
  await secureStorage.setOpenOrders(JSON.stringify(useOpenOrders.getState().ids));
}

export async function addOpenOrder(orderId: string) {
  await load();
  if (!useOpenOrders.getState().ids.includes(orderId)) {
    useOpenOrders.setState((s) => ({ ids: [...s.ids, orderId] }));
    await save();
  }
}

export async function removeOpenOrder(orderId: string) {
  await load();
  useOpenOrders.setState((s) => ({ ids: s.ids.filter((id) => id !== orderId) }));
  await save();
}

/** The library, the product page (viewer) and order lists change once an order is paid. */
export function refreshAfterPaid(order: Order) {
  queryClient.setQueryData(queryKeys.order(order.id), order);
  void queryClient.invalidateQueries({ queryKey: queryKeys.library });
  void queryClient.invalidateQueries({ queryKey: queryKeys.publicProducts });
  void queryClient.invalidateQueries({ queryKey: queryKeys.orders });
  // R3: a membership payment changes the membership, its banners and the creator page.
  if (order.type === 'subscription') {
    void queryClient.invalidateQueries({ queryKey: queryKeys.memberships });
  }
  // R14: the campaign goes live once its budget is paid.
  if (order.type === 'campaign') {
    void queryClient.invalidateQueries({ queryKey: queryKeys.campaignsAll });
  }
  // R5: the server empties the cart once the order is paid; ask for it again.
  if (order.type === 'physical') {
    void queryClient.invalidateQueries({ queryKey: queryKeys.cart });
  }
}

/**
 * Asks the server about one order and acts on the answer. This is also the hook push
 * notifications (F9) will call with the order id from the notification.
 * `quiet`: the buyer is looking at this order's screen, so no toast.
 */
export async function handleOrderUpdate(orderId: string, { quiet = false } = {}) {
  try {
    const order = await api.getOrder(orderId);
    queryClient.setQueryData(queryKeys.order(order.id), order);
    if (isPaid(order)) {
      await removeOpenOrder(orderId);
      refreshAfterPaid(order);
      if (!quiet) {
        useOpenOrders.setState((s) => ({ readyIds: [...s.readyIds, orderId] }));
        toast.show(`Your purchase is ready: ${orderLine(order).title}`, 'success');
      }
    } else if (
      order.status !== 'pending' ||
      (order.payment && FINAL.includes(order.payment.status))
    ) {
      // Failed, cancelled, expired, refunded…: nothing more will happen by itself.
      await removeOpenOrder(orderId);
    }
    return order;
  } catch (error) {
    if (isApiError(error) && error.status === 404) await removeOpenOrder(orderId);
    else logger.info(`[orders] couldn’t check ${orderId} now`);
    return null;
  }
}

let checking: Promise<void> | null = null;

/** Re-checks every open order (start, foreground, every 30 s). */
export function checkOpenOrders() {
  checking ??= (async () => {
    await load();
    const { ids: all, watching } = useOpenOrders.getState();
    const ids = all.filter((id) => !watching.includes(id));
    await Promise.all(ids.map((id) => handleOrderUpdate(id)));
  })().finally(() => {
    checking = null;
  });
  return checking;
}

/** The status screen of an order is open (it polls itself). Returns the undo. */
export function watchOrder(orderId: string) {
  useOpenOrders.setState((s) => ({ watching: [...s.watching, orderId] }));
  return () =>
    useOpenOrders.setState((s) => ({ watching: s.watching.filter((id) => id !== orderId) }));
}

/** Tests and sign-out. */
export function resetOpenOrders() {
  useOpenOrders.setState({ ids: [], loaded: false, readyIds: [], watching: [] });
}
