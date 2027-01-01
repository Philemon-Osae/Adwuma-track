import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireSupabase } from './supabase';
import { getLocalProducts, INVENTORY_KEY } from './inventory';
import { getLocalStockMovements, MOVEMENTS_KEY } from './stockMovements';

export const ACTIVE_BUSINESS_KEY = '@adwuma_track_active_business_v1';

export async function getSignedInUser() {
  const client = requireSupabase();
  const { data, error } = await client.auth.getUser();
  if (error) throw error;
  return data.user;
}

export async function getMyBusinesses() {
  const client = requireSupabase();
  const user = await getSignedInUser();
  if (!user) throw new Error('Sign in before loading your businesses.');
  const { data, error } = await client
    .from('businesses')
    .select('id, name, business_type, currency, timezone, plan, owner_id, created_at')
    .order('created_at', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function getActiveBusinessId() {
  return AsyncStorage.getItem(ACTIVE_BUSINESS_KEY);
}

export async function setActiveBusinessId(id) {
  if (!id) throw new Error('Choose a business first.');
  await AsyncStorage.setItem(ACTIVE_BUSINESS_KEY, id);
}

export async function createBusinessForCurrentUser(input) {
  const client = requireSupabase();
  const user = await getSignedInUser();
  if (!user) throw new Error('Sign in before creating a business.');
  const name = String(input?.name || '').trim();
  if (name.length < 2) throw new Error('Enter a business name with at least 2 characters.');
  const { data, error } = await client.from('businesses').insert({
    owner_id: user.id,
    name,
    business_type: String(input?.type || '').trim() || null,
    currency: 'GHS',
    timezone: 'Africa/Accra',
  }).select('id, name, business_type, currency, timezone, plan, owner_id, created_at').single();
  if (error) throw error;
  // The database trigger creates the owner membership and main branch.
  await setActiveBusinessId(data.id);
  return data;
}

export async function getCloudWorkspace() {
  const client = requireSupabase();
  const businesses = await getMyBusinesses();
  if (!businesses.length) return { businesses, business: null, branch: null };
  const activeId = await getActiveBusinessId();
  const business = businesses.find(item => item.id === activeId) || businesses[0];
  if (business.id !== activeId) await setActiveBusinessId(business.id);
  const { data: branches, error } = await client.from('branches')
    .select('id, name, is_main, is_active')
    .eq('business_id', business.id)
    .eq('is_active', true)
    .order('is_main', { ascending: false });
  if (error) throw error;
  return { businesses, business, branch: (branches || [])[0] || null };
}

function makeUuid() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = Math.floor(Math.random() * 16);
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export async function syncLocalInventory() {
  const client = requireSupabase();
  const user = await getSignedInUser();
  if (!user) throw new Error('Sign in before syncing inventory.');
  const workspace = await getCloudWorkspace();
  if (!workspace.business || !workspace.branch) {
    throw new Error('Create a cloud business first. Its main branch must be available before stock can sync.');
  }

  const products = await getLocalProducts();
  const movements = await getLocalStockMovements();
  let productCount = 0;
  let movementCount = 0;
  const productMap = new Map();

  for (const local of products) {
    const payload = {
      business_id: workspace.business.id,
      name: String(local.name || '').trim(),
      sku: local.sku ? String(local.sku).trim() : null,
      base_unit: String(local.unit || 'piece').trim().slice(0, 30) || 'piece',
      buying_price: Number(local.buyingPrice || 0),
      selling_price: Number(local.sellingPrice || 0),
      low_stock_threshold: Number(local.lowStockThreshold || 0),
      track_stock: true,
      is_active: true,
    };
    let remoteId = local.cloudId;
    if (remoteId && local.cloudBusinessId !== workspace.business.id) {
      throw new Error('A locally linked product belongs to another cloud business. Switch back to its original business before syncing.');
    }
    if (remoteId) {
      const { error } = await client.from('products').update(payload)
        .eq('id', remoteId).eq('business_id', workspace.business.id);
      if (error) throw error;
    } else {
      const { data, error } = await client.from('products').insert(payload)
        .select('id').single();
      if (error) throw error;
      remoteId = data.id;
      const current = await getLocalProducts();
      const updated = current.map(item => item.id === local.id
        ? { ...item, cloudId: remoteId, cloudBusinessId: workspace.business.id }
        : item);
      await AsyncStorage.setItem(INVENTORY_KEY, JSON.stringify(updated));
      productCount += 1;
    }
    productMap.set(local.id, remoteId);
  }

  const currentMovements = await getLocalStockMovements();
  const ordered = [...currentMovements].sort((a, b) =>
    new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()
  );
  for (const original of ordered) {
    if (original.cloudSynced) continue;
    const productId = productMap.get(original.productId);
    if (!productId) continue;
    const quantity = Math.abs(Number(original.quantityDelta || 0));
    if (!Number.isFinite(quantity) || quantity <= 0) continue;
    const movementType = original.type;
    const key = original.cloudIdempotencyKey || makeUuid();
    if (!original.cloudIdempotencyKey) {
      const current = await getLocalStockMovements();
      const prepared = current.map(item => item.id === original.id
        ? { ...item, cloudIdempotencyKey: key }
        : item);
      await AsyncStorage.setItem(MOVEMENTS_KEY, JSON.stringify(prepared));
    }
    const movementPayload = {
      business_id: workspace.business.id,
      branch_id: workspace.branch.id,
      product_id: productId,
      movement_type: movementType,
      quantity,
      quantity_in_base: quantity,
      unit_name: String(original.unit || products.find(p => p.id === original.productId)?.unit || 'piece').slice(0, 40),
      idempotency_key: key,
      note: original.note || null,
      created_by: user.id,
      occurred_at: original.createdAt || new Date().toISOString(),
    };
    const { error } = await client.from('stock_movements').insert(movementPayload);
    if (error && error.code !== '23505') throw error;
    const current = await getLocalStockMovements();
    const marked = current.map(item => item.id === original.id
      ? { ...item, cloudIdempotencyKey: key, cloudSynced: true }
      : item);
    await AsyncStorage.setItem(MOVEMENTS_KEY, JSON.stringify(marked));
    if (!error) movementCount += 1;
  }
  return { productCount, movementCount, totalProducts: products.length, totalMovements: ordered.length, businessName: workspace.business.name };
}

export async function checkSupabaseConnection() {
  const client = requireSupabase();
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  return {
    connected: true,
    signedIn: Boolean(data.session?.user),
    userId: data.session?.user?.id || null,
  };
}
