import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocalBranchContext } from './branchContext';
import { appendAuditEvent } from './auditLog';

export const SUPPLIERS_KEY = '@adwuma_track_suppliers_v1';
export const SUPPLIER_PAYMENTS_KEY = '@adwuma_track_supplier_payments_v1';

export async function getLocalSuppliers() {
  try { const raw = await AsyncStorage.getItem(SUPPLIERS_KEY); return raw ? JSON.parse(raw) : []; }
  catch { return []; }
}
export async function saveLocalSupplier(input) {
  const name = String(input.name || '').trim();
  if (name.length < 2) throw new Error('Supplier name must contain at least 2 characters.');
  const suppliers = await getLocalSuppliers();
  if (suppliers.some(s => s.name.toLowerCase() === name.toLowerCase())) throw new Error('A supplier with this name already exists.');
  const now = new Date().toISOString();
  const supplier = { id: 'supplier-' + Date.now() + '-' + Math.random().toString(36).slice(2,7), name,
    phone: String(input.phone || '').trim(), location: String(input.location || '').trim(),
    note: String(input.note || '').trim(), createdAt: now, updatedAt: now };
  const updated = [supplier, ...suppliers];
  await AsyncStorage.setItem(SUPPLIERS_KEY, JSON.stringify(updated));
  return updated;
}
export async function findOrCreateLocalSupplier(name) {
  const clean = String(name || '').trim();
  if (!clean) return null;
  const suppliers = await getLocalSuppliers();
  const existing = suppliers.find(s => s.name.toLowerCase() === clean.toLowerCase());
  if (existing) return existing;
  const now = new Date().toISOString();
  const supplier = { id: 'supplier-' + Date.now() + '-' + Math.random().toString(36).slice(2,7), name: clean, phone: '', location: '', note: '', createdAt: now, updatedAt: now };
  await AsyncStorage.setItem(SUPPLIERS_KEY, JSON.stringify([supplier, ...suppliers]));
  return supplier;
}
export async function getLocalSupplierPayments() {
  try { const raw = await AsyncStorage.getItem(SUPPLIER_PAYMENTS_KEY); return raw ? JSON.parse(raw) : []; }
  catch { return []; }
}
export async function recordLocalSupplierPayment({ supplierId, amount, method = 'Cash', note = '' }) {
  const value = Number(amount);
  if (!supplierId) throw new Error('Choose a supplier.');
  if (!Number.isFinite(value) || value <= 0) throw new Error('Payment amount must be greater than zero.');
  if (!['Cash','MoMo'].includes(method)) throw new Error('Choose Cash or MoMo.');
  const suppliers = await getLocalSuppliers();
  const supplier = suppliers.find(s => s.id === supplierId);
  if (!supplier) throw new Error('Supplier not found.');
  const [purchases, payments] = await Promise.all([
    AsyncStorage.getItem('@adwuma_track_purchases_v1').then(raw => raw ? JSON.parse(raw) : []),
    getLocalSupplierPayments()
  ]);
  const totalPurchases = purchases.filter(p => p.supplierId === supplierId).reduce((sum,p) => sum + Number(p.totalCost || 0), 0);
  const totalPaid = purchases.filter(p => p.supplierId === supplierId).reduce((sum,p) => sum + Number(p.amountPaid ?? p.totalCost ?? 0), 0)
    + payments.filter(p => p.supplierId === supplierId).reduce((sum,p) => sum + Number(p.amount || 0), 0);
  const due = Math.max(0, Number((totalPurchases - totalPaid).toFixed(2)));
  if (value > due + 0.001) throw new Error('Payment exceeds the outstanding supplier balance of GH₵ ' + due.toFixed(2) + '.');
  const branchContext = await getLocalBranchContext();
  const record = { ...branchContext, id: 'supplier-payment-' + Date.now() + '-' + Math.random().toString(36).slice(2,7), supplierId, supplierName: supplier.name, amount: Number(value.toFixed(2)), method, note: String(note || '').trim(), createdAt: new Date().toISOString() };
  const updated = [record, ...payments];
  await AsyncStorage.setItem(SUPPLIER_PAYMENTS_KEY, JSON.stringify(updated));
  await appendAuditEvent({ action: 'supplier_payment', entityType: 'supplier_payment', entityId: record.id, summary: 'Paid GH₵ ' + record.amount.toFixed(2) + ' to ' + supplier.name, metadata: { amount: record.amount, paymentMethod: record.method, supplierId }, occurredAt: record.createdAt });
  return { payment: record, payments: updated };
}
export function getSupplierBalances(suppliers, purchases, payments) {
  return suppliers.map(supplier => {
    const supplierPurchases = purchases.filter(p => p.supplierId === supplier.id);
    const purchased = supplierPurchases.reduce((sum,p) => sum + Number(p.totalCost || 0), 0);
    const paidOnPurchase = supplierPurchases.reduce((sum,p) => sum + Number(p.amountPaid ?? p.totalCost ?? 0), 0);
    const laterPayments = payments.filter(p => p.supplierId === supplier.id).reduce((sum,p) => sum + Number(p.amount || 0), 0);
    return { ...supplier, totalPurchases: purchased, totalPaid: paidOnPurchase + laterPayments, balance: Math.max(0, Number((purchased - paidOnPurchase - laterPayments).toFixed(2))) };
  });
}

export async function updateLocalSupplierPatch(id, patch) {
  const all = await getLocalSuppliers();
  const updated = all.map(item => item.id === id ? { ...item, ...patch, updatedAt: new Date().toISOString() } : item);
  await AsyncStorage.setItem(SUPPLIERS_KEY, JSON.stringify(updated));
  return updated.find(item => item.id === id) || null;
}
export async function updateLocalSupplierPaymentPatch(id, patch) {
  const all = await getLocalSupplierPayments();
  const updated = all.map(item => item.id === id ? { ...item, ...patch } : item);
  await AsyncStorage.setItem(SUPPLIER_PAYMENTS_KEY, JSON.stringify(updated));
  return updated.find(item => item.id === id) || null;
}
