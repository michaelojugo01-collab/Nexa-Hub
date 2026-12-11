import type { Order } from '@nexa/api-contract';
import { formatKobo, lightColors as c } from '@nexa/ui';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

import { dateTime, methodWords, orderLine } from './order-ui';

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!,
  );

/**
 * The receipt as a small HTML page, turned into a PDF by expo-print and handed to the share
 * sheet. Every amount and fact is the server's (formatted only). Colours come from the design
 * tokens; no images, so it prints well.
 */
export function receiptHtml(order: Order): string {
  const r = order.receipt!;
  const p = order.payment;
  const rows: [string, string][] = [
    ['Receipt', r.number],
    ['Date', dateTime(r.issuedAt)],
    ['Item', orderLine(order).title],
    ['Seller', r.sellerName],
    ['Buyer', `${r.buyerName}${r.buyerContact ? ` (${r.buyerContact})` : ''}`],
    ['Paid with', p ? methodWords[p.method].label : '—'],
    ['Payment reference', p?.reference ?? '—'],
    ['Order', order.id],
  ];
  return `<!doctype html><html><head><meta charset="utf-8"/><style>
    body{font-family:-apple-system,Roboto,Helvetica,Arial,sans-serif;color:${c.text};padding:32px}
    h1{font-size:22px;margin:0 0 4px} .muted{color:${c.textMuted};font-size:12px}
    table{width:100%;border-collapse:collapse;margin-top:24px;font-size:14px}
    td{padding:8px 0;border-bottom:1px solid ${c.border};vertical-align:top} td:last-child{text-align:right}
    .total{font-size:20px;font-weight:700;margin-top:24px;display:flex;justify-content:space-between}
  </style></head><body>
    <h1>Nexa Hub</h1><div class="muted">Receipt for a digital purchase</div>
    <table>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</table>
    <div class="total"><span>Total paid</span><span>${esc(formatKobo(order.price.amountKobo))}</span></div>
    <p class="muted">Prices are in Nigerian naira and include everything you paid.</p>
  </body></html>`;
}

export async function shareReceiptPdf(order: Order) {
  const { uri } = await Print.printToFileAsync({ html: receiptHtml(order) });
  await Sharing.shareAsync(uri, {
    mimeType: 'application/pdf',
    dialogTitle: `Receipt ${order.receipt?.number ?? ''}`,
    UTI: 'com.adobe.pdf',
  });
}
