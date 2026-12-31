import AsyncStorage from '@react-native-async-storage/async-storage';

const MOVEMENTS_KEY = '@adwuma_track_stock_movements_v1';

export async function getLocalStockMovements() {
  try {
    const raw = await AsyncStorage.getItem(MOVEMENTS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export async function saveLocalStockMovement(movement) {
  const movements = await getLocalStockMovements();
  const updated = [movement, ...movements];
  await AsyncStorage.setItem(MOVEMENTS_KEY, JSON.stringify(updated));
  return updated;
}

export { MOVEMENTS_KEY };
