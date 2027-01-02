function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}
function money(value) {
  return Number(value || 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
export function buildReceiptHtml(sale, business = {}) {
  const items = Array.isArray(sale?.items) ? sale.items : [];
  const total = Number(sale?.total ?? sale?.amount ?? 0);
  const returns = Array.isArray(sale?.returns) ? sale.returns : [];
  const returnedTotal = Number(returns.reduce((sum, item) => sum + Number(item.refundAmount || 0), 0).toFixed(2));
  const netTotal = Math.max(0, Number((total - returnedTotal).toFixed(2)));
  const date = sale?.createdAt ? new Date(sale.createdAt) : new Date();
  const receiptNo = String(sale?.receiptNumber || sale?.cloudSaleId || sale?.id || date.getTime());
  const rows = items.map(item => {
    const quantity = Number(item.quantity || 0);
    const unitPrice = Number(item.unitPrice || 0);
    const lineTotal = Number(item.lineTotal ?? quantity * unitPrice);
    return `<tr><td class="item">${escapeHtml(item.productName || 'Item')}<small>${money(unitPrice)} × ${money(quantity)} ${escapeHtml(item.unit || '')}</small></td><td class="amount">${money(lineTotal)}</td></tr>`;
  }).join('');
  const payment = String(sale?.paymentMethod || 'Not specified');
  const isCredit = payment.toLowerCase() === 'credit';
  const amountPaid = isCredit ? Number(sale?.amountPaid || 0) : total;
  const balanceDue = isCredit ? Math.max(0, Number(sale?.balanceDue ?? (netTotal - amountPaid))) : 0;
  const returnRows = returns.map(item => {
    const unit = item.unit || items[Number(item.lineIndex)]?.unit || '';
    return `<div class="adjustment"><span>Return · ${escapeHtml(item.productName || 'Item')} (${money(item.quantity)} ${escapeHtml(unit)})</span><strong>− GH₵ ${money(item.refundAmount)}</strong></div>`;
  }).join('');
  const status = isCredit
    ? (balanceDue <= 0.001 ? 'CREDIT SALE · PAID IN FULL' : amountPaid > 0.001 ? 'PARTIALLY PAID · BALANCE DUE' : 'CREDIT SALE · PAYMENT OUTSTANDING')
    : (returnedTotal > 0 ? 'REFUND DUE · NOT YET PAID' : 'PAYMENT METHOD · ' + payment.toUpperCase());
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Receipt ${escapeHtml(receiptNo)}</title>
<style>
*{box-sizing:border-box}body{font-family:Arial,Helvetica,sans-serif;color:#163b29;margin:0;padding:20px;background:#fff}.receipt{max-width:380px;margin:0 auto;border:1px solid #dce8df;border-radius:12px;padding:22px}
.brand{text-align:center;border-bottom:1px dashed #b8cbbd;padding-bottom:16px}.mark{display:inline-block;background:#00a651;color:#fff;font-weight:900;border-radius:9px;padding:8px 11px;font-size:13px;letter-spacing:1px}
h1{font-size:20px;margin:10px 0 4px;color:#0a4d2e}.muted{color:#718078;font-size:11px;line-height:1.5}.meta{padding:14px 0;border-bottom:1px dashed #b8cbbd;font-size:11px;line-height:1.8}.meta div{display:flex;justify-content:space-between;gap:10px}.meta strong{text-align:right}
table{width:100%;border-collapse:collapse;margin:14px 0;font-size:11px}td{padding:9px 0;border-bottom:1px solid #edf2ee;vertical-align:top}.item{font-weight:700}.item small{display:block;color:#718078;font-weight:400;margin-top:4px}.amount{text-align:right;white-space:nowrap}
.total{display:flex;justify-content:space-between;align-items:center;border-top:1px solid #cbdacf;padding-top:13px;font-weight:800}.total strong{font-size:20px;color:#00a651}.summary{margin-top:12px;font-size:11px}.summary div{display:flex;justify-content:space-between;gap:12px;padding:5px 0}.summary .adjustment{color:#8a5a18}.summary .net{border-top:1px solid #dce8df;margin-top:4px;padding-top:9px;font-weight:800}.status{margin-top:14px;padding:10px;border-radius:8px;background:${isCredit?'#fff4dc':'#e8f5e9'};color:${isCredit?'#7a5a16':'#0a4d2e'};font-size:11px;font-weight:700;text-align:center}
.note{margin-top:12px;font-size:10px;color:#718078;line-height:1.5}.footer{text-align:center;border-top:1px dashed #b8cbbd;margin-top:18px;padding-top:14px;font-size:10px;color:#718078}@media print{body{padding:0}.receipt{border:0;border-radius:0;max-width:none}}
</style></head><body><main class="receipt"><header class="brand"><span class="mark">ADWUMA TRACK</span><h1>${escapeHtml(business.name || 'Your Business')}</h1>
<div class="muted">${escapeHtml(business.type || '')}</div><div class="muted">${escapeHtml(business.location || '')}</div><div class="muted">${escapeHtml(business.phone || '')}</div></header>
<section class="meta"><div><span>Receipt no.</span><strong>${escapeHtml(receiptNo)}</strong></div><div><span>Date</span><strong>${escapeHtml(date.toLocaleString('en-GH'))}</strong></div>${sale?.customerName?`<div><span>Customer</span><strong>${escapeHtml(sale.customerName)}</strong></div>`:''}</section>
<table><tbody>${rows || '<tr><td>No item details</td><td class="amount">—</td></tr>'}</tbody></table><div class="summary"><div><span>Original sale total</span><strong>GH₵ ${money(total)}</strong></div>${returnRows}<div class="net"><span>Net sale value</span><strong>GH₵ ${money(netTotal)}</strong></div>${isCredit ? `<div><span>Paid so far</span><strong>GH₵ ${money(amountPaid)}</strong></div><div><span>Outstanding balance</span><strong>GH₵ ${money(balanceDue)}</strong></div>` : `<div><span>Payment received</span><strong>GH₵ ${money(amountPaid)}</strong></div>${returnedTotal > 0 ? `<div><span>Refund still due</span><strong>GH₵ ${money(returnedTotal)}</strong></div>` : ''}`}</div>
<div class="status">${escapeHtml(status)}</div>${sale?.note?`<p class="note">Note: ${escapeHtml(sale.note)}</p>`:''}
<footer class="footer">Thank you for your business.<br>Generated with Adwuma Track</footer></main></body></html>`;
}
