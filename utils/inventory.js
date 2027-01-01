import AsyncStorage from '@react-native-async-storage/async-storage';
import { saveLocalStockMovement } from './stockMovements';
import { refreshLowStockReminder } from './lowStockNotifications';
import { getLocalBranchContext } from './branchContext';
import { getBranchStockQuantity, setBranchStockQuantity } from './branchStock';
import { appendAuditEvent } from './auditLog';

export const INVENTORY_KEY = '@adwuma_track_inventory_v1';

export async function getLocalProducts() {
  try {
    const raw = await AsyncStorage.getItem(INVENTORY_KEY);
    const products = raw ? JSON.parse(raw) : [];
    const { branchId } = await getLocalBranchContext();
    return Promise.all(products.map(async product => ({
      ...product,
      quantity: await getBranchStockQuantity(product.id, branchId, product.quantity),
    })));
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
  const context = await getLocalBranchContext();
  const updated = [{ ...product, barcode: barcode || null }, ...products];
  await setBranchStockQuantity(product.id, context.branchId, Number(product.quantity || 0));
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
  await appendAuditEvent({ action: 'product_created', entityType: 'product', entityId: product.id, summary: 'Added product ' + product.name + ' with opening stock of ' + Number(product.quantity || 0), metadata: { quantity: Number(product.quantity || 0), unit: product.unit || 'piece' }, occurredAt: product.createdAt });
  await appendAuditEvent({ action: 'stock_adjusted', entityType: 'product', entityId: productId, summary: 'Adjusted ' + product.name + ' stock by ' + actualDelta + ' ' + (product.unit || 'units'), metadata: { quantityBefore: before, quantityAfter: after, quantityDelta: actualDelta, reason: String(reason || '').slice(0, 100) } });
  await refreshLowStockReminder().catch(() => {});
  return updated;
}

export async function adjustLocalStock(productId, difference, reason = 'Manual adjustment') {
  const products = await getLocalProducts();
  const context = await getLocalBranchContext();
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
    await setBranchStockQuantity(productId, context.branchId, after);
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
    await setBranchStockQuantity(productId, context.branchId, before);
    throw error;
  }
  await refreshLowStockReminder().catch(() => {});
  return updated;
}
