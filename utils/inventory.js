import AsyncStorage from '@react-native-async-storage/async-storage';
import { saveLocalStockMovement } from './stockMovements';
import { refreshLowStockReminder } from './lowStockNotifications';

export const INVENTORY_KEY = '@adwuma_track_inventory_v1';

export async function getLocalProducts() {
  try {
    const raw = await AsyncStorage.getItem(INVENTORY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export async function saveLocalProduct(product) {
  const products = await getLocalProducts();
  const barcode = String(product.barcode || '').trim();
  if (barcode && products.some(item => String(item.barcode || '').trim() === barcode)) {
    throw new Error('This barcode is already assigned to another product on this device.');
  }
  const updated = [{ ...product, barcode: barcode || null }, ...products];
  await AsyncStorage.setItem(INVENTORY_KEY, JSON.stringify(updated));
  if (Number(product.quantity || 0) > 0) {
    await saveLocalStockMovement({
      id: `opening-${product.id}`,
      productId: product.id,
      productName: product.name,
      type: 'opening_stock',
      quantityDelta: Number(product.quantity),
      quantityBefore: 0,
      quantityAfter: Number(product.quantity),
      note: 'Opening stock',
      createdAt: product.createdAt || new Date().toISOString()
    });
  }
  await refreshLowStockReminder().catch(() => {});
  return updated;
}

export async function adjustLocalStock(productId, difference, reason = 'Manual adjustment') {
  const products = await getLocalProducts();
  const product = products.find(item => item.id === productId);
  if (!product) throw new Error('Product not found.');
  const before = Number(product.quantity || 0);
  const requested = Number(difference || 0);
  const after = Math.max(0, Number((before + requested).toFixed(3)));
  const actualDelta = Number((after - before).toFixed(3));
  if (actualDelta === 0) return products;

  const updated = products.map(item => item.id === productId
    ? { ...item, quantity: after, updatedAt: new Date().toISOString() }
    : item
  );
  await AsyncStorage.setItem(INVENTORY_KEY, JSON.stringify(updated));
  try {
    await saveLocalStockMovement({
      id: `adjust-${Date.now()}-${productId}`,
      productId,
      productName: product.name,
      type: actualDelta > 0 ? 'adjustment_increase' : 'adjustment_decrease',
      quantityDelta: actualDelta,
      quantityBefore: before,
      quantityAfter: after,
      note: reason,
      createdAt: new Date().toISOString()
    });
  } catch (error) {
    await AsyncStorage.setItem(INVENTORY_KEY, JSON.stringify(products));
    throw error;
  }
  await refreshLowStockReminder().catch(() => {});
  return updated;
}
