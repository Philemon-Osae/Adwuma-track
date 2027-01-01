import AsyncStorage from '@react-native-async-storage/async-storage';

const CUSTOMERS_KEY = '@adwuma_track_customers_v1';

export async function getLocalCustomers() {
  try {
    const raw = await AsyncStorage.getItem(CUSTOMERS_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export async function saveLocalCustomer(input) {
  const name = String(input.name || '').trim();
  const phone = String(input.phone || '').trim();
  if (!name) throw new Error('Customer name is required.');
  const customers = await getLocalCustomers();
  const duplicate = customers.find(item => item.phone && phone && item.phone.replace(/\\D/g, '') === phone.replace(/\\D/g, ''));
  if (duplicate) throw new Error('A customer with this phone number already exists.');
  const record = {
    id: `customer-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name, phone,
    email: String(input.email || '').trim(),
    address: String(input.address || '').trim(),
    note: String(input.note || '').trim(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    syncStatus: 'pending'
  };
  const updated = [record, ...customers];
  await AsyncStorage.setItem(CUSTOMERS_KEY, JSON.stringify(updated));
  return updated;
}

export async function updateLocalCustomer(id, input) {
  const name = String(input.name || '').trim();
  const phone = String(input.phone || '').trim();
  if (!name) throw new Error('Customer name is required.');
  const customers = await getLocalCustomers();
  const duplicate = customers.find(item => item.id !== id && item.phone && phone && item.phone.replace(/\\D/g, '') === phone.replace(/\\D/g, ''));
  if (duplicate) throw new Error('Another customer already uses this phone number.');
  const updated = customers.map(item => item.id === id ? {
    ...item, name, phone, email: String(input.email || '').trim(),
    address: String(input.address || '').trim(), note: String(input.note || '').trim(),
    updatedAt: new Date().toISOString(), syncStatus: 'pending'
  } : item);
  await AsyncStorage.setItem(CUSTOMERS_KEY, JSON.stringify(updated));
  return updated;
}


export async function updateLocalCustomerPatch(id, patch) {
  const customers = await getLocalCustomers();
  const updated = customers.map(item => item.id === id ? { ...item, ...patch } : item);
  await AsyncStorage.setItem(CUSTOMERS_KEY, JSON.stringify(updated));
  return updated.find(item => item.id === id) || null;
}
