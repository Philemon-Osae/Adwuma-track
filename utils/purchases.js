import AsyncStorage from '@react-native-async-storage/async-storage';
import { INVENTORY_KEY, getLocalProducts } from './inventory';
import { MOVEMENTS_KEY } from './stockMovements';
import { refreshLowStockReminder } from './lowStockNotifications';
import { findOrCreateLocalSupplier } from './suppliers';
import { getLocalBranchContext } from './branchContext';
import { setBranchStockQuantity } from './branchStock';
import { appendAuditEvent } from './auditLog';

const PURCHASES_KEY = '@adwuma_track_purchases_v1';

export async function getLocalPurchases() {
  try {
    const raw = await AsyncStorage.getItem(PURCHASES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export async function recordLocalPurchase({ productId, quantity, unitCost, supplier = '', amountPaid, note = '' }) {
  const qty = Number(quantity);
  const cost = Number(unitCost);
  if (!Number.isFinite(qty) || qty <= 0) throw new Error('Purchase quantity must be greater than zero.');
  if (Math.abs(qty * 1000 - Math.round(qty * 1000)) > 1e-8) throw new Error('Purchase quantities can have up to 3 decimal places.');
  if (!Number.isFinite(cost) || cost < 0) throw new Error('Enter a valid unit cost.');

  const [products, purchases, movements] = await Promise.all([
    getLocalProducts(),
    getLocalPurchases(),
    (async () => { const raw = await AsyncStorage.getItem(MOVEMENTS_KEY); return raw ? JSON.parse(raw) : []; })()
  ]);
  const product = products.find(item => item.id === productId);
  if (!product) throw new Error('Product not found. Refresh the stock list and try again.');

  const before = Number(product.quantity || 0);
  const after = Number((before + qty).toFixed(3));
  const oldCost = Number(product.buyingPrice || 0);
  const newCost = after > 0 ? Number((((before * oldCost) + (qty * cost)) / after).toFixed(2)) : cost;
  const totalCost = Number((qty * cost).toFixed(2));
  const paid = amountPaid === undefined || amountPaid === null || amountPaid === '' ? totalCost : Number(amountPaid);
  if (!Number.isFinite(paid) || paid < 0 || paid > totalCost + 0.001) throw new Error('Amount paid must be between zero and the total purchase cost.');
  if (paid < totalCost && !String(supplier || '').trim()) throw new Error('Enter a supplier name when recording an unpaid purchase.');
  const supplierRecord = await findOrCreateLocalSupplier(supplier);
  const now = new Date().toISOString();
  const branchContext = await getLocalBranchContext();
  const id = 'purchase-' + Date.now();
  const purchase = {
    ...branchContext,
    id, productId, productName: product.name, quantity: Number(qty.toFixed(3)),
    unit: product.unit || 'piece', unitCost: Number(cost.toFixed(2)),
    totalCost, amountPaid: Number(paid.toFixed(2)), balanceDue: Number((totalCost - paid).toFixed(2)),
    paymentStatus: paid >= totalCost ? 'paid' : paid > 0 ? 'part_paid' : 'unpaid',
    supplier: supplier.trim(), supplierId: supplierRecord?.id || null,
    note: note.trim(), createdAt: now
  };
  const updatedProducts = products.map(item => item.id === productId
    ? { ...item, quantity: after, buyingPrice: newCost, updatedAt: now }
    : item);
  const movement = {
    ...branchContext,
    id, productId, productName: product.name, type: 'purchase',
    quantityDelta: Number(qty.toFixed(3)), quantityBefore: before,
    quantityAfter: after, unitCost: Number(cost.toFixed(2)),
    totalCost: purchase.totalCost, supplier: supplier.trim(),
    note: [supplier.trim() ? 'Supplier: ' + supplier.trim() : '', note.trim()].filter(Boolean).join(' · ') || 'Stock purchase',
    sourceId: id, createdAt: now
  };

  await AsyncStorage.setItem(INVENTORY_KEY, JSON.stringify(updatedProducts));
  try {
    await setBranchStockQuantity(productId, branchContext.branchId, after);
    await AsyncStorage.setItem(PURCHASES_KEY, JSON.stringify([purchase, ...purchases]));
    await AsyncStorage.setItem(MOVEMENTS_KEY, JSON.stringify([movement, ...movements]));
  } catch (error) {
    await Promise.all([
      AsyncStorage.setItem(INVENTORY_KEY, JSON.stringify(products)),
      setBranchStockQuantity(productId, branchContext.branchId, before),
      AsyncStorage.setItem(PURCHASES_KEY, JSON.stringify(purchases)),
      AsyncStorage.setItem(MOVEMENTS_KEY, JSON.stringify(movements))
    ]);
    throw error;
  }
  await appendAuditEvent({ action: 'purchase_recorded', entityType: 'purchase', entityId: id, summary: 'Purchased ' + qty + ' ' + (product.unit || 'units') + ' of ' + product.name + ' for GH₵ ' + totalCost.toFixed(2), metadata: { amount: totalCost, quantity: qty, amountPaid: paid, productId } , occurredAt: now });
  await refreshLowStockReminder().catch(() => {});
  return { products: updatedProducts, purchases: [purchase, ...purchases], movements: [movement, ...movements], purchase };
}

export { PURCHASES_KEY };

export async function updateLocalPurchasePatch(id, patch) {
  const all = await getLocalPurchases();
  const updated = all.map(item => item.id === id ? { ...item, ...patch } : item);
  await AsyncStorage.setItem(PURCHASES_KEY, JSON.stringify(updated));
  return updated.find(item => item.id === id) || null;
}
