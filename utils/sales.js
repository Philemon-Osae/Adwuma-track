import AsyncStorage from '@react-native-async-storage/async-storage';
import { refreshLowStockReminder } from './lowStockNotifications';

export const SALES_KEY = '@adwuma_track_sales_v1';
const INVENTORY_KEY = '@adwuma_track_inventory_v1';
const MOVEMENTS_KEY = '@adwuma_track_stock_movements_v1';

export async function getLocalSales() {
  try {
    const raw = await AsyncStorage.getItem(SALES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export async function saveLocalSale(sale) {
  const sales = await getLocalSales();
  const updated = [sale, ...sales];
  await AsyncStorage.setItem(SALES_KEY, JSON.stringify(updated));
  return updated;
}

export async function recordSaleWithStock(sale) {
  const [salesRaw, inventoryRaw, movementsRaw] = await Promise.all([
    AsyncStorage.getItem(SALES_KEY),
    AsyncStorage.getItem(INVENTORY_KEY),
    AsyncStorage.getItem(MOVEMENTS_KEY)
  ]);
  const sales = salesRaw ? JSON.parse(salesRaw) : [];
  const products = inventoryRaw ? JSON.parse(inventoryRaw) : [];
  const movements = movementsRaw ? JSON.parse(movementsRaw) : [];
  const required = new Map();

  for (const line of sale.items || []) {
    const qty = Number(line.quantity);
    if (!Number.isFinite(qty) || qty <= 0) throw new Error('Each product quantity must be greater than zero.');
    required.set(line.productId, (required.get(line.productId) || 0) + qty);
  }

  for (const [productId, qty] of required) {
    const product = products.find(item => item.id === productId);
    if (!product) throw new Error('A selected product is no longer in your inventory. Refresh and try again.');
    if (Number(product.quantity || 0) < qty) {
      throw new Error(`Not enough stock for ${product.name}. Available: ${product.quantity} ${product.unit || ''}.`);
    }
  }

  const costedSale = {
    ...sale,
    items: (sale.items || []).map(line => {
      const product = products.find(item => item.id === line.productId);
      const unitCost = Number(product?.buyingPrice || 0);
      return { ...line, unitCost, costTotal: Number((Number(line.quantity) * unitCost).toFixed(2)) };
    })
  };
  const movementRows = [];
  const updatedProducts = products.map(product => {
    const qty = required.get(product.id) || 0;
    if (!qty) return product;
    const before = Number(product.quantity || 0);
    const after = Number((before - qty).toFixed(3));
    movementRows.push({
      id: `sale-${sale.id}-${product.id}`,
      productId: product.id,
      productName: product.name,
      type: 'sale',
      quantityDelta: -qty,
      quantityBefore: before,
      quantityAfter: after,
      note: `Sale · ${sale.paymentMethod}`,
      sourceId: sale.id,
      createdAt: sale.createdAt
    });
    return { ...product, quantity: after, updatedAt: sale.createdAt };
  });
  const updatedSales = [costedSale, ...sales];
  const updatedMovements = [...movementRows, ...movements];

  // AsyncStorage has no multi-key transaction; restore prior values if a later write fails.
  await AsyncStorage.setItem(INVENTORY_KEY, JSON.stringify(updatedProducts));
  try {
    await AsyncStorage.setItem(SALES_KEY, JSON.stringify(updatedSales));
    await AsyncStorage.setItem(MOVEMENTS_KEY, JSON.stringify(updatedMovements));
  } catch (error) {
    if (inventoryRaw == null) await AsyncStorage.removeItem(INVENTORY_KEY);
    else await AsyncStorage.setItem(INVENTORY_KEY, inventoryRaw);
    if (salesRaw == null) await AsyncStorage.removeItem(SALES_KEY);
    else await AsyncStorage.setItem(SALES_KEY, salesRaw);
    if (movementsRaw == null) await AsyncStorage.removeItem(MOVEMENTS_KEY);
    else await AsyncStorage.setItem(MOVEMENTS_KEY, movementsRaw);
    throw error;
  }
  await refreshLowStockReminder().catch(() => {});
  return { sales: updatedSales, products: updatedProducts, movements: updatedMovements };
}
