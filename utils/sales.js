import AsyncStorage from '@react-native-async-storage/async-storage';

const SALES_KEY = '@adwuma_track_sales_v1';
const INVENTORY_KEY = '@adwuma_track_inventory_v1';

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

// Validates every line against the latest local stock before saving either record.
export async function recordSaleWithStock(sale) {
  const [salesRaw, inventoryRaw] = await Promise.all([
    AsyncStorage.getItem(SALES_KEY),
    AsyncStorage.getItem(INVENTORY_KEY)
  ]);
  const sales = salesRaw ? JSON.parse(salesRaw) : [];
  const products = inventoryRaw ? JSON.parse(inventoryRaw) : [];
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

  const updatedProducts = products.map(product => {
    const qty = required.get(product.id) || 0;
    return qty ? {
      ...product,
      quantity: Number((Number(product.quantity || 0) - qty).toFixed(3)),
      updatedAt: new Date().toISOString()
    } : product;
  });
  const updatedSales = [sale, ...sales];

  // AsyncStorage has no multi-key transaction. Restore the inventory snapshot if saving sales fails.
  await AsyncStorage.setItem(INVENTORY_KEY, JSON.stringify(updatedProducts));
  try {
    await AsyncStorage.setItem(SALES_KEY, JSON.stringify(updatedSales));
  } catch (error) {
    if (inventoryRaw == null) await AsyncStorage.removeItem(INVENTORY_KEY);
    else await AsyncStorage.setItem(INVENTORY_KEY, inventoryRaw);
    throw error;
  }

  return { sales: updatedSales, products: updatedProducts };
}
