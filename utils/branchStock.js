import AsyncStorage from '@react-native-async-storage/async-storage';

export const BRANCH_STOCK_KEY = '@adwuma_track_branch_stock_v1';
const DEFAULT_BRANCH = '__local_default_branch__';
const keyFor = (productId, branchId) => String(branchId || DEFAULT_BRANCH) + ':' + String(productId);

export async function getBranchStockMap() {
  try { return JSON.parse((await AsyncStorage.getItem(BRANCH_STOCK_KEY)) || '{}'); }
  catch { return {}; }
}

export async function getBranchStockQuantity(productId, branchId, legacyQuantity = 0) {
  const map = await getBranchStockMap();
  const key = keyFor(productId, branchId);
  if (Object.prototype.hasOwnProperty.call(map, key)) return Number(map[key] || 0);
  const defaultKey = keyFor(productId, null);
  const hasCloudBranchBalance = Object.keys(map).some(item => item.endsWith(':' + String(productId)) && item !== defaultKey);
  const hasLegacyBalance = Object.prototype.hasOwnProperty.call(map, defaultKey);
  const initial = branchId && hasLegacyBalance && !hasCloudBranchBalance
    ? Number(map[defaultKey] || 0)
    : (Object.keys(map).some(item => item.endsWith(':' + String(productId))) ? 0 : Number(legacyQuantity || 0));
  if (branchId && hasLegacyBalance && !hasCloudBranchBalance) delete map[defaultKey];
  map[key] = initial;
  await AsyncStorage.setItem(BRANCH_STOCK_KEY, JSON.stringify(map));
  return initial;
}

export async function setBranchStockQuantity(productId, branchId, quantity) {
  const value = Number(quantity);
  if (!Number.isFinite(value) || value < 0) throw new Error('Branch stock quantity cannot be negative.');
  const map = await getBranchStockMap();
  map[keyFor(productId, branchId)] = Number(value.toFixed(3));
  await AsyncStorage.setItem(BRANCH_STOCK_KEY, JSON.stringify(map));
  return map[keyFor(productId, branchId)];
}

export async function setBranchStockQuantities(updates) {
  const map = await getBranchStockMap();
  for (const item of updates || []) {
    const value = Number(item.quantity);
    if (!Number.isFinite(value) || value < 0) throw new Error('Branch stock quantity cannot be negative.');
    map[keyFor(item.productId, item.branchId)] = Number(value.toFixed(3));
  }
  await AsyncStorage.setItem(BRANCH_STOCK_KEY, JSON.stringify(map));
  return map;
}
