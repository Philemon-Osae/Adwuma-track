import AsyncStorage from '@react-native-async-storage/async-storage';

const INVENTORY_KEY = '@adwuma_track_inventory_v1';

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
  const updated = [product, ...products];
  await AsyncStorage.setItem(INVENTORY_KEY, JSON.stringify(updated));
  return updated;
}

export async function adjustLocalStock(productId, difference) {
  const products = await getLocalProducts();
  const updated = products.map(product => product.id === productId
    ? { ...product, quantity: Math.max(0, Number(product.quantity || 0) + Number(difference || 0)), updatedAt: new Date().toISOString() }
    : product
  );
  await AsyncStorage.setItem(INVENTORY_KEY, JSON.stringify(updated));
  return updated;
}
