import { isApiError } from '@nexa/api-contract';
import { useQuery } from '@tanstack/react-query';

import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { adminApi } from '@/lib/api';
import { errorMessage } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';
import { queryKeys } from '@/lib/query-keys';

const STATUS = {
  in_stock: { label: 'In stock', variant: 'success' },
  low_stock: { label: 'Low stock', variant: 'warning' },
  out_of_stock: { label: 'Out of stock', variant: 'error' },
} as const;

const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

/**
 * R4: a physical listing's stock and recent changes, read only (the seller changes stock;
 * orders move it). Digital products have none, so nothing shows.
 */
export function ProductInventory({ productId }: { productId: string }) {
  const inventory = useQuery({
    queryKey: queryKeys.productInventory(productId),
    queryFn: () => adminApi.getProductInventory(productId),
    retry: (count, error) => !(isApiError(error) && error.status === 404) && count < 2,
  });
  if (inventory.isPending) return null;
  if (inventory.error) {
    if (isApiError(inventory.error) && inventory.error.status === 404) return null;
    return (
      <Card data-testid="product-inventory-error">
        <p className="text-sm text-text-muted">{errorMessage(inventory.error)}</p>
      </Card>
    );
  }
  const inv = inventory.data;
  const label = (itemId: string) =>
    inv.items.find((i) => i.id === itemId)?.variantLabel ?? inv.title;
  return (
    <Card data-testid="product-inventory">
      <h2 className="mb-1 font-medium text-text">Stock (read only)</h2>
      <p className="mb-3 text-xs text-text-muted">
        Only the seller changes stock. Orders will move it once ordering is on.
      </p>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-left text-text-muted">
            <th className="py-1 font-normal">Item</th>
            <th className="py-1 font-normal">Stock</th>
            <th className="py-1 font-normal">Held</th>
            <th className="py-1 font-normal">Status</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {inv.items.map((i) => (
            <tr key={i.id} data-testid={`product-inventory-row-${i.id}`}>
              <td className="py-1 text-text">{i.variantLabel ?? i.title}</td>
              <td className="py-1 text-text">{i.stock}</td>
              <td className="py-1 text-text">{i.reserved}</td>
              <td className="py-1">
                <Badge variant={STATUS[i.status].variant}>{STATUS[i.status].label}</Badge>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {inv.movements.length ? (
        <>
          <h3 className="mb-1 mt-4 text-sm font-medium text-text">Recent changes</h3>
          <ul
            className="flex flex-col gap-1 text-xs text-text-muted"
            data-testid="product-inventory-moves">
            {inv.movements.slice(0, 10).map((m) => (
              <li key={m.id}>
                {formatDateTime(m.createdAt)} · {label(m.itemId)} · {signed(m.delta)} →{' '}
                {m.stockAfter} · {m.reason.replace(/_/g, ' ')} · {m.by}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </Card>
  );
}
