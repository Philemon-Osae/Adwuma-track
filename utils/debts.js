import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocalBranchContext } from './branchContext';
import { appendAuditEvent } from './auditLog';
import { getLocalSales } from './sales';

export const DEBT_PAYMENTS_KEY = '@adwuma_track_debt_payments_v1';

function customerKey(name) {
  return String(name || 'Unnamed customer').trim().toLowerCase();
}

export async function getLocalDebtPayments() {
  try {
    const raw = await AsyncStorage.getItem(DEBT_PAYMENTS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export async function updateLocalDebtPayment(id, patch) {
  const payments = await getLocalDebtPayments();
  const updated = payments.map(item => item.id === id ? { ...item, ...patch } : item);
  await AsyncStorage.setItem(DEBT_PAYMENTS_KEY, JSON.stringify(updated));
  return updated.find(item => item.id === id) || null;
}

export async function recordDebtPayment(payment) {
  const customerName = String(payment.customerName || '').trim();
  const amount = Number(payment.amount);
  if (!customerName) throw new Error('Enter the customer name.');
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Payment amount must be greater than zero.');
  if (Math.abs(amount * 100 - Math.round(amount * 100)) > 0.000001) throw new Error('Payments can have up to 2 decimal places.');
  const paymentMethod = payment.paymentMethod || 'Cash';
  if (!['Cash', 'MoMo'].includes(paymentMethod)) throw new Error('Choose Cash or MoMo as the repayment method.');
  const [payments, sales] = await Promise.all([getLocalDebtPayments(), getLocalSales()]);
  const debtorKey = payment.customerId || customerKey(customerName);
  const debtor = getDebtorBalances(sales, payments).find(item => item.key === debtorKey);
  if (!debtor || debtor.balance <= 0) throw new Error('This customer has no outstanding balance on this device. Refresh the debtor list.');
  if (amount > debtor.balance + 0.001) throw new Error('The repayment is higher than the latest outstanding balance of GH₵ ' + debtor.balance.toFixed(2) + '. Refresh the debtor list and try again.');
  const branchContext = await getLocalBranchContext();
  const record = {
    ...branchContext,
    id: `debt-payment-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    customerName,
    customerKey: customerKey(customerName),
    customerId: payment.customerId || null,
    amount: Number(amount.toFixed(2)),
    paymentMethod,
    note: String(payment.note || '').trim().slice(0, 240),
    createdAt: new Date().toISOString(),
    syncStatus: 'pending'
  };
  const updated = [record, ...payments];
  await AsyncStorage.setItem(DEBT_PAYMENTS_KEY, JSON.stringify(updated));
  await appendAuditEvent({ action: 'debt_repayment', entityType: 'debt_payment', entityId: record.id, summary: 'Recorded a debtor repayment of GH₵ ' + record.amount.toFixed(2), metadata: { amount: record.amount, paymentMethod: record.paymentMethod, customerId: record.customerId }, occurredAt: record.createdAt });
  return updated;
}


export function getSaleSettlement(targetSale, sales = [], payments = []) {
  const total = Number(targetSale?.total ?? targetSale?.amount ?? 0);
  const returned = (targetSale?.returns || []).reduce((sum, item) => sum + Number(item.refundAmount || 0), 0);
  const netTotal = Math.max(0, Number((total - returned).toFixed(2)));
  if (targetSale?.paymentMethod !== 'Credit') {
    return { amountPaid: total, balanceDue: 0, netTotal, returnedTotal: returned };
  }

  const key = targetSale.customerId || customerKey(targetSale.customerName);
  const relatedSales = sales
    .filter(item => item.paymentMethod === 'Credit' &&
      (item.customerId || customerKey(item.customerName)) === key)
    .sort((a, b) => new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime());
  let remainingPayments = payments
    .filter(item => (item.customerId || item.customerKey || customerKey(item.customerName)) === key)
    .reduce((sum, item) => sum + Number(item.amount || 0), 0);

  for (const sale of relatedSales) {
    const saleTotal = Number(sale.total ?? sale.amount ?? 0);
    const saleReturns = (sale.returns || []).reduce((sum, item) => sum + Number(item.refundAmount || 0), 0);
    const saleNet = Math.max(0, Number((saleTotal - saleReturns).toFixed(2)));
    const amountPaid = Math.min(saleNet, remainingPayments);
    const balanceDue = Math.max(0, Number((saleNet - amountPaid).toFixed(2)));
    remainingPayments = Math.max(0, Number((remainingPayments - amountPaid).toFixed(2)));
    if (String(sale.id) === String(targetSale.id)) {
      return { amountPaid, balanceDue, netTotal, returnedTotal: returned };
    }
  }
  return { amountPaid: 0, balanceDue: netTotal, netTotal, returnedTotal: returned };
}

export function getDebtorBalances(sales = [], payments = []) {
  const grouped = new Map();
  for (const sale of sales) {
    if (sale.paymentMethod !== 'Credit') continue;
    const name = String(sale.customerName || 'Unnamed customer').trim() || 'Unnamed customer';
    const key = sale.customerId || customerKey(name);
    const current = grouped.get(key) || { key, name, customerId: sale.customerId || null, creditTotal: 0, paidTotal: 0, count: 0, latest: sale.createdAt };
    current.creditTotal += Number(sale.total ?? sale.amount ?? 0);
    current.returnedTotal = (current.returnedTotal || 0) + (sale.returns || []).reduce((sum, item) => sum + Number(item.refundAmount || 0), 0);
    current.count += 1;
    if (!current.latest || new Date(sale.createdAt) > new Date(current.latest)) current.latest = sale.createdAt;
    grouped.set(key, current);
  }
  for (const payment of payments) {
    const key = payment.customerId || payment.customerKey || customerKey(payment.customerName);
    const current = grouped.get(key);
    if (current) current.paidTotal += Number(payment.amount || 0);
  }
  return Array.from(grouped.values()).map(item => ({
    ...item,
    balance: Math.max(0, Number((item.creditTotal - (item.returnedTotal || 0) - item.paidTotal).toFixed(2)))
  })).sort((a, b) => b.balance - a.balance);
}
