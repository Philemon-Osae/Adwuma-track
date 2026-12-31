import AsyncStorage from '@react-native-async-storage/async-storage';

const SALES_KEY = '@adwuma_track_sales_v1';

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
