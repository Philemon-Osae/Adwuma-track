import AsyncStorage from '@react-native-async-storage/async-storage';
import { INVENTORY_KEY } from './inventory';
import { MOVEMENTS_KEY } from './stockMovements';
import { refreshLowStockReminder } from './lowStockNotifications';

const PURCHASES_KEY = '@adwuma_track_purchases_v1';

export async function getLocalPurchases() {
  try {
    const raw = await AsyncStorage.getItem(PURCHASES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export async function recordLocalPurchase({ productId, quantity, unitCost, supplier = '', note = '' }) {
  const qty = Number(quantity);
  const cost = Number(unitCost);
  if (!Number.isFinite(qty) || qty <= 0) throw new Error('Purchase quantity must be greater than zero.');
  if (!Number.isFinite(cost) || cost < 0) throw new Error('Enter a valid unit cost.');

  const [products, purchases, movements] = await Promise.all([
    (async () => { const raw = await AsyncStorage.getItem(INVENTORY_KEY); return raw ? JSON.parse(raw) : []; })(),
    getLocalPurchases(),
    (async () => { const raw = await AsyncStorage.getItem(MOVEMENTS_KEY); return raw ? JSON.parse(raw) : []; })()
  ]);
  const product = products.find(item => item.id === productId);
  if (!product) throw new Error('Product not found. Refresh the stock list and try again.');

  const before = Number(product.quantity || 0);
  const after = Number((before + qty).toFixed(3));
  const oldCost = Number(product.buyingPrice || 0);
  const newCost = after > 0 ? Number((((before * oldCost) + (qty * cost)) / after).toFixed(2)) : cost;
  const now = new Date().toISOString();
  const id = 'purchase-' + Date.now();
  const purchase = {
    id, productId, productName: product.name, quantity: Number(qty.toFixed(3)),
    unit: product.unit || 'piece', unitCost: Number(cost.toFixed(2)),
    totalCost: Number((qty * cost).toFixed(2)), supplier: supplier.trim(),
    note: note.trim(), createdAt: now
  };
  const updatedProducts = products.map(item => item.id === productId
    ? { ...item, quantity: after, buyingPrice: newCost, updatedAt: now }
    : item);
  const movement = {
    id, productId, productName: product.name, type: 'purchase',
    quantityDelta: Number(qty.toFixed(3)), quantityBefore: before,
    quantityAfter: after, unitCost: Number(cost.toFixed(2)),
    totalCost: purchase.totalCost, supplier: supplier.trim(),
    note: [supplier.trim() ? 'Supplier: ' + supplier.trim() : '', note.trim()].filter(Boolean).join(' · ') || 'Stock purchase',
    sourceId: id, createdAt: now
  };

  await AsyncStorage.setItem(INVENTORY_KEY, JSON.stringify(updatedProducts));
  try {
    await AsyncStorage.setItem(PURCHASES_KEY, JSON.stringify([purchase, ...purchases]));
    await AsyncStorage.setItem(MOVEMENTS_KEY, JSON.stringify([movement, ...movements]));
  } catch (error) {
    await Promise.all([
      AsyncStorage.setItem(INVENTORY_KEY, JSON.stringify(products)),
      AsyncStorage.setItem(PURCHASES_KEY, JSON.stringify(purchases)),
      AsyncStorage.setItem(MOVEMENTS_KEY, JSON.stringify(movements))
    ]);
    throw error;
  }
  await refreshLowStockReminder().catch(() => {});
  return { products: updatedProducts, purchases: [purchase, ...purchases], movements: [movement, ...movements], purchase };
}

export { PURCHASES_KEY };
