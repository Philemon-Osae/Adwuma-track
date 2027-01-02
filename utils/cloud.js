import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireSupabase } from './supabase';
import { getLocalProducts, INVENTORY_KEY } from './inventory';
import { setBranchStockQuantities, BRANCH_STOCK_KEY } from './branchStock';
import { getLocalStockMovements, MOVEMENTS_KEY } from './stockMovements';
import { getLocalSales, SALES_KEY } from './sales';
import { getLocalCustomers, updateLocalCustomerPatch } from './customers';
import { getLocalDebtPayments, updateLocalDebtPayment } from './debts';
import { getLocalExpenses, updateLocalExpense } from './expenses';
import { getLocalSuppliers, getLocalSupplierPayments, updateLocalSupplierPatch, updateLocalSupplierPaymentPatch } from './suppliers';
import { getLocalPurchases, updateLocalPurchasePatch } from './purchases';
import { AUDIT_LOGS_KEY, getLocalAuditLogs, updateLocalAuditEvent } from './auditLog';

export const ACTIVE_BUSINESS_KEY = '@adwuma_track_active_business_v1';
export const ACTIVE_BRANCH_KEY_PREFIX = '@adwuma_track_active_branch_v1:';
const BRANCH_WORKSPACE_CACHE_PREFIX = '@adwuma_track_branch_workspace_cache_v1:';

export async function getCachedBranchWorkspace() {
  const businessId = await getActiveBusinessId();
  if (!businessId) return null;
  const raw = await AsyncStorage.getItem(BRANCH_WORKSPACE_CACHE_PREFIX + businessId);
  if (!raw) return null;
  try {
    const cached = JSON.parse(raw);
    const branchId = await getActiveBranchId(businessId);
    const branches = cached.branches || [];
    const branch = branches.find(item => item.id === branchId && item.is_active) || branches.find(item => item.is_main && item.is_active) || branches.find(item => item.is_active) || null;
    return { businesses: [cached.business], business: cached.business, branches, branch, offline: true };
  } catch { return null; }
}

export async function getActiveBranchId(businessId) {
  if (!businessId) return null;
  return AsyncStorage.getItem(ACTIVE_BRANCH_KEY_PREFIX + businessId);
}

export async function setActiveBranchId(businessId, branchId) {
  if (!businessId || !branchId) throw new Error('Choose a business and branch first.');
  const client = requireSupabase();
  const { data, error } = await client.from('branches')
    .select('id').eq('id', branchId).eq('business_id', businessId).eq('is_active', true).maybeSingle();
  if (error) {
    const cachedRaw = await AsyncStorage.getItem(BRANCH_WORKSPACE_CACHE_PREFIX + businessId);
    const cached = cachedRaw ? JSON.parse(cachedRaw) : null;
    if (!(cached?.branches || []).some(item => item.id === branchId && item.is_active)) throw error;
  } else if (!data) throw new Error('That branch is unavailable for the selected business.');
  await AsyncStorage.setItem(ACTIVE_BRANCH_KEY_PREFIX + businessId, branchId);
  return branchId;
}

export async function createCloudBranch({ businessId, name, code = '', address = '', phone = '' }) {
  const client = requireSupabase();
  const user = await getSignedInUser();
  if (!user) throw new Error('Sign in before adding a branch.');
  if (!businessId) throw new Error('Connect a cloud business first.');
  const cleanName = String(name || '').trim();
  if (!cleanName) throw new Error('Enter a branch name.');
  const { data, error } = await client.from('branches').insert({
    business_id: businessId, name: cleanName,
    code: String(code || '').trim() || null,
    address: String(address || '').trim() || null,
    phone: String(phone || '').trim() || null,
    is_main: false, is_active: true
  }).select('id, business_id, name, code, address, phone, is_main, is_active, created_at').single();
  if (error) throw error;
  return data;
}

export async function updateCloudBranch(branchId, businessId, patch) {
  const client = requireSupabase();
  const allowed = {};
  if (patch.name !== undefined) allowed.name = String(patch.name).trim();
  if (patch.code !== undefined) allowed.code = String(patch.code).trim() || null;
  if (patch.address !== undefined) allowed.address = String(patch.address).trim() || null;
  if (patch.phone !== undefined) allowed.phone = String(patch.phone).trim() || null;
  if (patch.is_active !== undefined) allowed.is_active = Boolean(patch.is_active);
  const { data, error } = await client.from('branches').update(allowed)
    .eq('id', branchId).eq('business_id', businessId)
    .select('id, business_id, name, code, address, phone, is_main, is_active, created_at').single();
  if (error) throw error;
  return data;
}
const LOCAL_WORKSPACE_KEYS = [
  INVENTORY_KEY, MOVEMENTS_KEY, SALES_KEY,
  '@adwuma_track_expenses_v1',
  '@adwuma_track_debt_payments_v1',
  '@adwuma_track_customers_v1',
  '@adwuma_track_suppliers_v1',
  '@adwuma_track_supplier_payments_v1',
  '@adwuma_track_purchases_v1',
  '@adwuma_track_business_profile_v1',
  BRANCH_STOCK_KEY,
  AUDIT_LOGS_KEY,
];
const LOCAL_WORKSPACE_SNAPSHOT_PREFIX = '@adwuma_track_workspace_snapshot_v1:';

async function readLocalWorkspaceSnapshot() {
  const entries = await AsyncStorage.multiGet(LOCAL_WORKSPACE_KEYS);
  return Object.fromEntries(entries.map(([key, value]) => [key, value]));
}

async function writeLocalWorkspaceSnapshot(workspaceId, snapshot) {
  await AsyncStorage.setItem(LOCAL_WORKSPACE_SNAPSHOT_PREFIX + workspaceId, JSON.stringify(snapshot));
}

async function restoreLocalWorkspaceSnapshot(snapshot) {
  const values = snapshot || {};
  const writes = LOCAL_WORKSPACE_KEYS.map(key => [key, values[key] ?? null]);
  const present = writes.filter(([, value]) => value !== null);
  const absent = writes.filter(([, value]) => value === null).map(([key]) => key);
  if (present.length) await AsyncStorage.multiSet(present);
  if (absent.length) await AsyncStorage.multiRemove(absent);
}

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
  const previousId = await AsyncStorage.getItem(ACTIVE_BUSINESS_KEY);
  if (previousId === id) return;

  const currentSnapshot = await readLocalWorkspaceSnapshot();
  const targetRaw = await AsyncStorage.getItem(LOCAL_WORKSPACE_SNAPSHOT_PREFIX + id);
  const targetSnapshot = targetRaw ? JSON.parse(targetRaw) : null;

  // First cloud connection adopts existing offline records into that business.
  // Later switches save the outgoing workspace and load only the selected business.
  if (previousId) {
    await writeLocalWorkspaceSnapshot(previousId, currentSnapshot);
  } else if (!targetSnapshot) {
    await writeLocalWorkspaceSnapshot(id, currentSnapshot);
  } else {
    const hasUnassignedLocalData = Object.values(currentSnapshot).some(value => value !== null);
    if (hasUnassignedLocalData) {
      await writeLocalWorkspaceSnapshot('__unassigned_local_data__', currentSnapshot);
    }
  }

  if (targetSnapshot) {
    await restoreLocalWorkspaceSnapshot(targetSnapshot);
  } else if (previousId) {
    await restoreLocalWorkspaceSnapshot(null);
  }

  await AsyncStorage.setItem(ACTIVE_BUSINESS_KEY, id);
}

export async function createBusinessForCurrentUser(input) {
  const client = requireSupabase();
  const user = await getSignedInUser();
  if (!user) throw new Error('Sign in before creating a business.');
  const name = String(input?.name || '').trim();
  if (name.length < 2) throw new Error('Enter a business name with at least 2 characters.');
  // Reuse an owner-created business with the same name if a previous request
  // succeeded at the database but the phone lost the response before completion.
  const { data: existing, error: lookupError } = await client.from('businesses')
    .select('id, name, business_type, currency, timezone, plan, owner_id, created_at')
    .eq('owner_id', user.id).eq('name', name)
    .order('created_at', { ascending: true }).limit(1).maybeSingle();
  if (lookupError) throw lookupError;

  let data = existing;
  if (!data) {
    const { data: created, error } = await client.from('businesses').insert({
      owner_id: user.id,
      name,
      business_type: String(input?.type || '').trim() || null,
      currency: 'GHS',
      timezone: 'Africa/Accra',
    }).select('id, name, business_type, currency, timezone, plan, owner_id, created_at').single();
    if (error) throw error;
    data = created;
  }

  // Verify the database bootstrap completed before treating onboarding as done.
  const [{ data: membership, error: memberError }, { data: mainBranch, error: branchError }] = await Promise.all([
    client.from('business_members').select('id, role, status')
      .eq('business_id', data.id).eq('user_id', user.id).maybeSingle(),
    client.from('branches').select('id, name, is_main, is_active')
      .eq('business_id', data.id).eq('is_main', true).eq('is_active', true).maybeSingle()
  ]);
  if (memberError) throw memberError;
  if (branchError) throw branchError;
  if (!membership || membership.role !== 'owner' || membership.status !== 'active') {
    throw new Error('Your business was created, but its owner access was not prepared. Please contact support before adding business records.');
  }
  if (!mainBranch) {
    throw new Error('Your business was created, but its main branch is missing. Please contact support before adding stock or recording sales.');
  }

  await setActiveBusinessId(data.id);
  await AsyncStorage.setItem(ACTIVE_BRANCH_KEY_PREFIX + data.id, mainBranch.id);
  return { ...data, main_branch: mainBranch };
}

export async function getCloudWorkspace() {
  const client = requireSupabase();
  const businesses = await getMyBusinesses();
  if (!businesses.length) return { businesses, business: null, branch: null };
  const activeId = await getActiveBusinessId();
  const business = businesses.find(item => item.id === activeId) || businesses[0];
  if (business.id !== activeId) await setActiveBusinessId(business.id);
  const { data: branches, error } = await client.from('branches')
    .select('id, business_id, name, code, address, phone, is_main, is_active')
    .eq('business_id', business.id)
    .eq('is_active', true)
    .order('is_main', { ascending: false }).order('name', { ascending: true });
  if (error) throw error;
  const available = branches || [];
  const savedBranchId = await getActiveBranchId(business.id);
  const branch = available.find(item => item.id === savedBranchId) || available[0] || null;
  if (branch && branch.id !== savedBranchId) {
    await AsyncStorage.setItem(ACTIVE_BRANCH_KEY_PREFIX + business.id, branch.id);
  }
  await AsyncStorage.setItem(BRANCH_WORKSPACE_CACHE_PREFIX + business.id, JSON.stringify({ business, branches: available }));
  return { businesses, business, branches: available, branch };
}


async function resolveRecordBranchId(client, record, workspace) {
  if (record?.businessId && record.businessId !== workspace.business.id) {
    throw new Error('This offline record belongs to a different cloud business. Switch to its original business before syncing.');
  }
  if (!record?.branchId) return workspace.branch.id;
  const { data, error } = await client.from('branches').select('id')
    .eq('id', record.branchId).eq('business_id', workspace.business.id).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('The branch originally assigned to an offline record is no longer available in this business. The record was not moved to another branch.');
  return record.branchId;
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
      barcode: local.barcode ? String(local.barcode).trim() : null,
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
    // Sales are uploaded through the sales workflow. Completing a cloud sale
    // creates its own stock movement; uploading this local mirror would double-deduct stock.
    if (original.type === 'sale' || original.cloudSynced) continue;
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
      branch_id: await resolveRecordBranchId(client, original, workspace),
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
    if (error?.code === '23505') {
      // A duplicate is only safe to accept when the exact idempotency key exists.
      const { data: existing, error: verifyError } = await client.from('stock_movements')
        .select('id').eq('business_id', workspace.business.id)
        .eq('idempotency_key', key).maybeSingle();
      if (verifyError) throw verifyError;
      if (!existing) throw error;
    }
    const current = await getLocalStockMovements();
    const marked = current.map(item => item.id === original.id
      ? { ...item, cloudIdempotencyKey: key, cloudSynced: true }
      : item);
    await AsyncStorage.setItem(MOVEMENTS_KEY, JSON.stringify(marked));
    if (!error) movementCount += 1;
  }
  return { productCount, movementCount, totalProducts: products.length, totalMovements: ordered.filter(item => item.type !== 'sale').length, businessName: workspace.business.name };
}



export async function syncLocalCustomers() {
  const client = requireSupabase();
  const user = await getSignedInUser();
  if (!user) throw new Error('Sign in before syncing customers.');
  const workspace = await getCloudWorkspace();
  if (!workspace.business) throw new Error('Create a cloud business before syncing customers.');

  const customers = await getLocalCustomers();
  const pending = customers.filter(item => !item.cloudSynced || item.syncStatus === 'pending');
  let syncedCount = 0;
  let matchedCount = 0;

  const normalizePhone = value => String(value || '').replace(/\D/g, '');
  for (const local of pending) {
    if (local.cloudId && local.cloudBusinessId !== workspace.business.id) {
      throw new Error('A customer is linked to another cloud business. Switch back to its original business before syncing.');
    }

    const payload = {
      business_id: workspace.business.id,
      client_ref: String(local.id),
      full_name: String(local.name || '').trim(),
      phone: String(local.phone || '').trim() || null,
      notes: String(local.note || '').trim() || null,
      is_active: true,
    };
    if (!payload.full_name) throw new Error('A customer without a name cannot be synced.');

    let remoteId = local.cloudId || null;
    if (remoteId) {
      const { data: existing, error: lookupError } = await client.from('customers')
        .select('id').eq('id', remoteId).eq('business_id', workspace.business.id).maybeSingle();
      if (lookupError) throw lookupError;
      if (!existing) throw new Error('A linked cloud customer could not be found. The local record was left unchanged.');
    } else if (payload.phone) {
      // Older credit-sale syncs may have created this customer before client_ref existed.
      // Match by normalized phone to attach the existing row rather than duplicate it.
      const { data: byPhone, error: phoneError } = await client.from('customers')
        .select('id,phone').eq('business_id', workspace.business.id).not('phone', 'is', null);
      if (phoneError) throw phoneError;
      const match = (byPhone || []).find(item => normalizePhone(item.phone) === normalizePhone(payload.phone));
      if (match) {
        remoteId = match.id;
        matchedCount += 1;
      }
    }

    if (remoteId) {
      const { data, error } = await client.from('customers')
        .update({ ...payload, client_ref: String(local.id) })
        .eq('id', remoteId).eq('business_id', workspace.business.id)
        .select('id').single();
      if (error) throw error;
      remoteId = data.id;
    } else {
      const { data, error } = await client.from('customers')
        .upsert(payload, { onConflict: 'business_id,client_ref' })
        .select('id').single();
      if (error) throw error;
      remoteId = data.id;
    }

    await updateLocalCustomerPatch(local.id, {
      cloudId: remoteId,
      cloudBusinessId: workspace.business.id,
      cloudSynced: true,
      syncStatus: 'synced',
    });
    syncedCount += 1;
  }

  return {
    syncedCount,
    matchedCount,
    totalPending: pending.length,
    businessName: workspace.business.name,
  };
}

async function persistLocalSalePatch(localId, patch) {
  const current = await getLocalSales();
  const updated = current.map(item => item.id === localId ? { ...item, ...patch } : item);
  await AsyncStorage.setItem(SALES_KEY, JSON.stringify(updated));
  return updated.find(item => item.id === localId);
}

async function syncSaleReturns(saleInput, cloudSaleId, workspace, productIds, client, user) {
  let sale = (await getLocalSales()).find(item => String(item.id) === String(saleInput.id)) || saleInput;
  if (sale.cloudBusinessId && sale.cloudBusinessId !== workspace.business.id) {
    throw new Error('This sale return belongs to another cloud business. Switch to its original business before syncing.');
  }
  const itemIds = Array.isArray(sale.cloudItemIds) ? sale.cloudItemIds : [];
  const returns = [...(sale.returns || [])];
  for (let index = 0; index < returns.length; index += 1) {
    let record = returns[index];
    if (record.cloudSynced && record.cloudBusinessId === workspace.business.id) continue;
    if (record.cloudBusinessId && record.cloudBusinessId !== workspace.business.id) {
      throw new Error('A return is linked to another cloud business. Switch to that business before syncing.');
    }
    const lineIndex = Number(record.lineIndex);
    const saleItemId = itemIds[lineIndex];
    const productId = productIds.get(record.productId);
    if (!saleItemId || !productId) {
      throw new Error('A returned sale item is not linked to its cloud sale item and product. Sync the original sale and inventory first.');
    }
    let idempotencyKey = record.cloudIdempotencyKey;
    if (!idempotencyKey) {
      idempotencyKey = makeUuid();
      returns[index] = { ...record, cloudIdempotencyKey: idempotencyKey };
      sale = await persistLocalSalePatch(sale.id, { returns });
      record = returns[index];
    }
    const branchId = await resolveRecordBranchId(client, sale, workspace);
    const payload = {
      business_id: workspace.business.id,
      branch_id: branchId,
      sale_id: cloudSaleId,
      sale_item_id: saleItemId,
      line_index: lineIndex,
      product_id: productId,
      quantity: Number(record.quantity),
      unit_price: Number(record.unitPrice),
      refund_amount: Number(record.refundAmount),
      reason: String(record.reason || '').slice(0, 240),
      refund_method: record.refundMethod === 'credit_adjustment' ? 'credit_adjustment' :
        (record.refundMethod === 'MoMo' || record.refundMethod === 'momo' ? 'momo' : 'cash'),
      refund_status: record.refundStatus === 'debt_adjusted_locally' ? 'debt_adjusted_locally' : 'refund_due',
      created_by: user.id,
      idempotency_key: idempotencyKey,
      occurred_at: record.createdAt || new Date().toISOString(),
    };
    let remote;
    const { data, error } = await client.from('sale_returns').insert(payload).select('id').single();
    if (error && error.code !== '23505') throw error;
    if (error?.code === '23505') {
      const { data: existing, error: verifyError } = await client.from('sale_returns')
        .select('id,sale_id,sale_item_id,line_index,quantity,refund_amount')
        .eq('business_id', workspace.business.id).eq('idempotency_key', idempotencyKey).maybeSingle();
      if (verifyError) throw verifyError;
      if (!existing || existing.sale_id !== cloudSaleId || existing.sale_item_id !== saleItemId ||
          Number(existing.line_index) !== lineIndex ||
          Math.abs(Number(existing.quantity) - Number(record.quantity)) > 0.001 ||
          Math.abs(Number(existing.refund_amount) - Number(record.refundAmount)) > 0.01) {
        throw new Error('A duplicate return key exists but does not match this return. The return was left pending for review.');
      }
      remote = existing;
    } else {
      remote = data;
    }
    returns[index] = {
      ...record, cloudId: remote.id, cloudBusinessId: workspace.business.id,
      cloudIdempotencyKey: idempotencyKey, cloudSynced: true,
    };
    sale = await persistLocalSalePatch(sale.id, { returns: [...returns] });
  }
  await persistLocalSalePatch(sale.id, {
    returns: [...returns],
    returnSyncStatus: returns.every(item => item.cloudSynced && item.cloudBusinessId === workspace.business.id) ? 'synced' : 'pending',
  });
}

async function ensureCloudCustomer(client, businessId, localSale, localCustomers) {
  if (localSale.cloudCustomerId) {
    if (localSale.cloudCustomerBusinessId !== businessId) throw new Error('This credit sale is linked to a customer in another cloud business. Switch to its original business before syncing.');
    return localSale.cloudCustomerId;
  }
  const localCustomer = localCustomers.find(item => item.id === localSale.customerId);
  if (localCustomer?.cloudId) {
    if (localCustomer.cloudBusinessId !== businessId) throw new Error('This customer is linked to another cloud business. Switch to that business before syncing.');
    await persistLocalSalePatch(localSale.id, { cloudCustomerId: localCustomer.cloudId, cloudCustomerBusinessId: businessId });
    return localCustomer.cloudId;
  }
  const name = String(localCustomer?.name || localSale.customerName || '').trim();
  if (!name) throw new Error('Credit sale needs a customer name before it can sync.');
  const phone = String(localCustomer?.phone || '').trim() || null;
  if (phone) {
    const { data, error } = await client.from('customers')
      .select('id').eq('business_id', businessId).eq('phone', phone).limit(1);
    if (error) throw error;
    if (data?.[0]?.id) {
      await persistLocalSalePatch(localSale.id, { cloudCustomerId: data[0].id, cloudCustomerBusinessId: businessId });
      return data[0].id;
    }
  }
  const { data: sameName, error: nameError } = await client.from('customers')
    .select('id').eq('business_id', businessId).eq('full_name', name).limit(1);
  if (nameError) throw nameError;
  if (sameName?.[0]?.id) {
    await persistLocalSalePatch(localSale.id, { cloudCustomerId: sameName[0].id, cloudCustomerBusinessId: businessId });
    return sameName[0].id;
  }
  const { data, error } = await client.from('customers').insert({
    business_id: businessId,
    full_name: name,
    phone,
    notes: localCustomer?.note || null,
  }).select('id').single();
  if (error) throw error;
  if (localCustomer) {
    const customers = await getLocalCustomers();
    const updated = customers.map(item => item.id === localCustomer.id
      ? { ...item, cloudId: data.id, cloudBusinessId: businessId }
      : item);
    await AsyncStorage.setItem('@adwuma_track_customers_v1', JSON.stringify(updated));
  }
  await persistLocalSalePatch(localSale.id, { cloudCustomerId: data.id, cloudCustomerBusinessId: businessId });
  return data.id;
}

export async function syncLocalSales() {
  const client = requireSupabase();
  const user = await getSignedInUser();
  if (!user) throw new Error('Sign in before syncing sales.');

  // Ensure products and non-sale stock movements exist first. Sale movements
  // are deliberately skipped here because the database creates them on completion.
  const inventoryResult = await syncLocalInventory();
  await syncLocalCustomers();
  const workspace = await getCloudWorkspace();
  if (!workspace.business || !workspace.branch) {
    throw new Error('Create a cloud business and main branch before syncing sales.');
  }
  const localCustomers = await getLocalCustomers();
  const localProducts = await getLocalProducts();
  const productIds = new Map(localProducts.filter(item => item.cloudId && item.cloudBusinessId === workspace.business.id)
    .map(item => [item.id, item.cloudId]));
  const localSales = [...await getLocalSales()].sort((a, b) =>
    new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime()
  );
  let syncedCount = 0;
  let skippedCount = 0;

  for (const original of localSales) {
    if (original.cloudBusinessId && original.cloudBusinessId !== workspace.business.id) {
      throw new Error('Some saved sales are linked to a different cloud business. Switch to that business before syncing.');
    }
    if (original.cloudSynced) {
      if (Array.isArray(original.returns) && original.returns.length) {
        if (!original.cloudSaleId) throw new Error('A returned sale is marked synced but has no cloud sale ID. Restore or reconcile this sale before syncing returns.');
        await syncSaleReturns(original, original.cloudSaleId, workspace, productIds, client, user);
      }
      skippedCount += 1;
      continue;
    }
    if (!Array.isArray(original.items) || original.items.length === 0) {
      throw new Error('A saved sale has no item lines and cannot be uploaded.');
    }
    let sale = original;
    let idempotencyKey = sale.cloudIdempotencyKey;
    if (!idempotencyKey) {
      idempotencyKey = makeUuid();
      sale = await persistLocalSalePatch(sale.id, { cloudIdempotencyKey: idempotencyKey });
    }

    let customerId = null;
    if (sale.paymentMethod === 'Credit') {
      customerId = await ensureCloudCustomer(client, workspace.business.id, sale, localCustomers);
      sale = (await getLocalSales()).find(item => item.id === sale.id) || sale;
    }

    let cloudSaleId = sale.cloudSaleId;
    let cloudStatus = null;
    if (cloudSaleId) {
      const { data, error } = await client.from('sales')
        .select('id,status').eq('id', cloudSaleId).eq('business_id', workspace.business.id).maybeSingle();
      if (error) throw error;
      if (data) cloudStatus = data.status;
      else throw new Error('A previously linked cloud sale could not be found. The local sale was left unchanged; contact support before retrying.');
    } else {
      const { data, error } = await client.from('sales')
        .select('id,status').eq('business_id', workspace.business.id)
        .eq('idempotency_key', idempotencyKey).maybeSingle();
      if (error) throw error;
      if (data) { cloudSaleId = data.id; cloudStatus = data.status; }
    }

    if (!cloudSaleId) {
      const salePayload = {
        business_id: workspace.business.id,
        branch_id: await resolveRecordBranchId(client, sale, workspace),
        customer_id: customerId,
        created_by: user.id,
        idempotency_key: idempotencyKey,
        status: 'draft',
        currency: 'GHS',
        discount_amount: 0,
        tax_amount: 0,
        notes: sale.note || null,
        client_created_at: sale.createdAt || null,
        occurred_at: sale.createdAt || new Date().toISOString(),
      };
      const { data, error } = await client.from('sales').insert(salePayload).select('id,status').single();
      if (error && error.code !== '23505') throw error;
      if (error?.code === '23505') {
        // Another device may have created this same offline sale moments earlier.
        const { data: existing, error: verifyError } = await client.from('sales')
          .select('id,status').eq('business_id', workspace.business.id)
          .eq('idempotency_key', idempotencyKey).maybeSingle();
        if (verifyError) throw verifyError;
        if (!existing) throw error;
        cloudSaleId = existing.id;
        cloudStatus = existing.status;
      } else {
        cloudSaleId = data.id;
        cloudStatus = data.status;
      }
    }
    sale = await persistLocalSalePatch(sale.id, { cloudSaleId, cloudBusinessId: workspace.business.id });

    if (cloudStatus !== 'completed') {
      const itemIds = Array.isArray(sale.cloudItemIds) && sale.cloudItemIds.length === sale.items.length
        ? sale.cloudItemIds
        : sale.items.map(() => makeUuid());
      if (!sale.cloudItemIds || sale.cloudItemIds.length !== sale.items.length) {
        sale = await persistLocalSalePatch(sale.id, { cloudItemIds: itemIds });
      }
      for (let i = 0; i < sale.items.length; i += 1) {
        const line = sale.items[i];
        const productId = productIds.get(line.productId);
        if (!productId) throw new Error('A product in this sale is not linked to the active cloud business. Sync stock and try again.');
        const itemPayload = {
          id: itemIds[i],
          business_id: workspace.business.id,
          sale_id: cloudSaleId,
          line_index: i,
          product_id: productId,
          product_unit_id: null,
          quantity: Number(line.quantity),
          unit_price: Number(line.unitPrice),
          unit_cost: Number(line.unitCost || 0),
          discount_amount: 0,
        };
        const { error } = await client.from('sale_items').insert(itemPayload);
        if (error) {
          if (error.code !== '23505') throw error;
          const { data: existing, error: verifyError } = await client.from('sale_items')
            .select('id').eq('id', itemPayload.id).eq('business_id', workspace.business.id)
            .eq('sale_id', cloudSaleId).maybeSingle();
          if (verifyError) throw verifyError;
          if (!existing) throw error;
        }
      }

      if (sale.paymentMethod !== 'Credit') {
        let paymentKey = sale.cloudPaymentIdempotencyKey;
        if (!paymentKey) {
          paymentKey = makeUuid();
          sale = await persistLocalSalePatch(sale.id, { cloudPaymentIdempotencyKey: paymentKey });
        }
        const method = sale.paymentMethod === 'MoMo' ? 'momo' : 'cash';
        const { error } = await client.from('payments').insert({
          business_id: workspace.business.id,
          sale_id: cloudSaleId,
          amount: Number(sale.total ?? sale.amount),
          payment_method: method,
          status: 'completed',
          received_by: user.id,
          idempotency_key: paymentKey,
          paid_at: sale.createdAt || new Date().toISOString(),
        });
        if (error && error.code !== '23505') throw error;
        if (error?.code === '23505') {
          const { data: existing, error: verifyError } = await client.from('payments')
            .select('id,sale_id,amount').eq('business_id', workspace.business.id)
            .eq('idempotency_key', paymentKey).maybeSingle();
          if (verifyError) throw verifyError;
          if (!existing || existing.sale_id !== cloudSaleId ||
              Math.abs(Number(existing.amount) - Number(sale.total ?? sale.amount)) > 0.001) {
            throw new Error('A duplicate payment key exists but does not match this sale. The sale was not marked as synced.');
          }
        }
      }

      const { data: completed, error: completeError } = await client.from('sales')
        .update({ status: 'completed' })
        .eq('id', cloudSaleId).eq('business_id', workspace.business.id).eq('status', 'draft')
        .select('id,status').maybeSingle();
      if (completeError) throw completeError;
      if (!completed) {
        // A second device may have completed this same draft. Confirm the final
        // state before marking local data synced; never assume a zero-row update succeeded.
        const { data: confirmed, error: confirmError } = await client.from('sales')
          .select('id,status').eq('id', cloudSaleId)
          .eq('business_id', workspace.business.id).maybeSingle();
        if (confirmError) throw confirmError;
        if (confirmed?.status !== 'completed') {
          throw new Error('The cloud sale was not completed. It remains pending on this device; sync again after refreshing.');
        }
      }
    }

    if (Array.isArray(sale.returns) && sale.returns.length) {
      await syncSaleReturns(sale, cloudSaleId, workspace, productIds, client, user);
    }
    await persistLocalSalePatch(sale.id, {
      cloudSaleId,
      cloudBusinessId: workspace.business.id,
      cloudSynced: true,
      syncStatus: 'synced',
    });
    syncedCount += 1;
  }
  return { syncedCount, skippedCount, totalSales: localSales.length, businessName: workspace.business.name, inventory: inventoryResult };
}

export async function syncLocalAuditLogs() {
  const client = requireSupabase();
  const user = await getSignedInUser();
  if (!user) throw new Error('Sign in before syncing the activity log.');
  const workspace = await getCloudWorkspace();
  if (!workspace.business) throw new Error('Create a cloud business before syncing the activity log.');
  const rows = (await getLocalAuditLogs()).filter(item => !item.cloudSynced && item.businessId === workspace.business.id);
  let syncedCount = 0;
  for (const original of rows) {
    if (!original.actorId || original.actorId !== user.id) {
      throw new Error('An offline activity event was created by a different or unavailable signed-in user. Sign in with the original account before syncing it.');
    }
    if (original.branchId) {
      const { data: branch, error: branchError } = await client.from('branches').select('id')
        .eq('id', original.branchId).eq('business_id', workspace.business.id).maybeSingle();
      if (branchError) throw branchError;
      if (!branch) throw new Error('An activity event references a branch that is not part of this business.');
    }
    const payload = {
      business_id: workspace.business.id,
      branch_id: original.branchId || null,
      actor_id: original.actorId,
      client_event_id: original.clientEventId,
      action: original.action,
      entity_type: original.entityType,
      entity_id: original.entityId,
      summary: original.summary,
      metadata: original.metadata || {},
      occurred_at: original.occurredAt,
    };
    const { data: existing, error: lookupError } = await client.from('audit_logs')
      .select('id,actor_id,action,entity_type,entity_id').eq('business_id', workspace.business.id)
      .eq('client_event_id', original.clientEventId).maybeSingle();
    if (lookupError) throw lookupError;
    if (!existing) {
      const { error: insertError } = await client.from('audit_logs').insert(payload);
      if (insertError && insertError.code !== '23505') throw insertError;
      if (insertError?.code === '23505') {
        const { data: verified, error: verifyError } = await client.from('audit_logs')
          .select('id,actor_id,action,entity_type,entity_id').eq('business_id', workspace.business.id)
          .eq('client_event_id', original.clientEventId).maybeSingle();
        if (verifyError) throw verifyError;
        if (!verified || verified.actor_id !== payload.actor_id || verified.action !== payload.action ||
            verified.entity_type !== payload.entity_type || verified.entity_id !== payload.entity_id) throw insertError;
      }
    } else if (existing.actor_id !== payload.actor_id || existing.action !== payload.action ||
        existing.entity_type !== payload.entity_type || existing.entity_id !== payload.entity_id) {
      throw new Error('An activity event ID already exists with different details. It was not marked as synced.');
    }
    await updateLocalAuditEvent(original.id, { cloudSynced: true, cloudBusinessId: workspace.business.id });
    syncedCount += 1;
  }
  return { syncedCount, totalPending: rows.length, businessName: workspace.business.name };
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


export async function syncLocalDebtPayments() {
  const client = requireSupabase();
  const user = await getSignedInUser();
  if (!user) throw new Error('Sign in before syncing debtor repayments.');

  // Credit sales must exist in the cloud before repayments can be allocated.
  await syncLocalSales();
  const workspace = await getCloudWorkspace();
  if (!workspace.business) throw new Error('Create a cloud business before syncing repayments.');

  const [payments, customers, sales] = await Promise.all([
    getLocalDebtPayments(),
    getLocalCustomers(),
    getLocalSales(),
  ]);
  const pending = payments.filter(item => !item.cloudSynced);
  let syncedCount = 0;
  let skippedCount = 0;

  for (const original of pending) {
    if (original.cloudBusinessId && original.cloudBusinessId !== workspace.business.id) {
      throw new Error('A repayment is linked to another cloud business. Switch to its original business before syncing.');
    }

    let customerId = original.cloudCustomerId || null;
    if (customerId && original.cloudBusinessId !== workspace.business.id) {
      throw new Error('This repayment customer belongs to another cloud business.');
    }
    if (!customerId) {
      const localCustomer = customers.find(item => item.id === original.customerId);
      if (localCustomer?.cloudId) {
        if (localCustomer.cloudBusinessId !== workspace.business.id) {
          throw new Error('This customer is linked to another cloud business.');
        }
        customerId = localCustomer.cloudId;
      }
      if (!customerId) {
        const linkedSale = sales.find(item =>
          item.paymentMethod === 'Credit' &&
          (original.customerId
            ? item.customerId === original.customerId
            : String(item.customerName || '').trim().toLowerCase() === String(original.customerName || '').trim().toLowerCase()) &&
          item.cloudCustomerId &&
          item.cloudBusinessId === workspace.business.id
        );
        customerId = linkedSale?.cloudCustomerId || null;
      }
    }
    if (!customerId) {
      throw new Error(`Could not find a cloud customer for ${original.customerName}. Sync the customer's credit sale first.`);
    }

    let repayment = original;
    let allocations = repayment.cloudAllocations;
    if (!Array.isArray(allocations)) {
      const { data: outstanding, error } = await client.from('sales')
        .select('id,balance_due,occurred_at')
        .eq('business_id', workspace.business.id)
        .eq('customer_id', customerId)
        .eq('status', 'completed')
        .gt('balance_due', 0)
        .order('occurred_at', { ascending: true });
      if (error) throw error;

      let remaining = Number(repayment.amount || 0);
      allocations = [];
      for (const sale of outstanding || []) {
        if (remaining <= 0.001) break;
        const available = Number(sale.balance_due || 0);
        const amount = Number(Math.min(remaining, available).toFixed(2));
        if (amount <= 0) continue;
        allocations.push({ saleId: sale.id, amount, idempotencyKey: makeUuid(), synced: false });
        remaining = Number((remaining - amount).toFixed(2));
      }
      if (remaining > 0.001) {
        throw new Error(`The cloud balance for ${repayment.customerName} is lower than this repayment by GH₵ ${remaining.toFixed(2)}. Refresh the debtor records before syncing.`);
      }
      if (!allocations.length) {
        throw new Error(`No outstanding cloud sale was found for ${repayment.customerName}.`);
      }
      repayment = await updateLocalDebtPayment(repayment.id, {
        cloudAllocations: allocations,
        cloudBusinessId: workspace.business.id,
        cloudCustomerId: customerId,
      });
    }

    for (let index = 0; index < allocations.length; index += 1) {
      const allocation = allocations[index];
      if (allocation.synced) { skippedCount += 1; continue; }
      const { data: existing, error: lookupError } = await client.from('payments')
        .select('id').eq('business_id', workspace.business.id)
        .eq('idempotency_key', allocation.idempotencyKey).maybeSingle();
      if (lookupError) throw lookupError;

      if (!existing) {
        const { error: insertError } = await client.from('payments').insert({
          business_id: workspace.business.id,
          sale_id: allocation.saleId,
          amount: Number(allocation.amount),
          payment_method: repayment.paymentMethod === 'MoMo' ? 'momo' : 'cash',
          status: 'completed',
          received_by: user.id,
          idempotency_key: allocation.idempotencyKey,
          reference: repayment.note || null,
          paid_at: repayment.createdAt || new Date().toISOString(),
        });
        if (insertError && insertError.code !== '23505') throw insertError;
        if (insertError?.code === '23505') {
          const { data: verified, error: verifyError } = await client.from('payments')
            .select('id').eq('business_id', workspace.business.id)
            .eq('idempotency_key', allocation.idempotencyKey).maybeSingle();
          if (verifyError) throw verifyError;
          if (!verified) throw insertError;
        }
      }

      allocations = allocations.map((item, i) => i === index ? { ...item, synced: true } : item);
      repayment = await updateLocalDebtPayment(repayment.id, { cloudAllocations: allocations });
    }

    await updateLocalDebtPayment(repayment.id, {
      cloudSynced: true,
      cloudBusinessId: workspace.business.id,
      cloudCustomerId: customerId,
      syncStatus: 'synced',
    });
    syncedCount += 1;
  }

  return {
    syncedCount,
    skippedCount,
    totalPending: pending.length,
    businessName: workspace.business.name,
  };
}


export async function syncLocalExpenses() {
  const client = requireSupabase();
  const user = await getSignedInUser();
  if (!user) throw new Error('Sign in before syncing expenses.');
  const workspace = await getCloudWorkspace();
  if (!workspace.business || !workspace.branch) {
    throw new Error('Create a cloud business first. Its main branch must be available before expenses can sync.');
  }

  const expenses = await getLocalExpenses();
  const pending = expenses.filter(item => !item.cloudSynced);
  let syncedCount = 0;
  let alreadySyncedCount = 0;

  for (const original of pending) {
    if (original.cloudBusinessId && original.cloudBusinessId !== workspace.business.id) {
      throw new Error('An expense is linked to another cloud business. Switch back to its original business before syncing.');
    }

    let key = original.cloudIdempotencyKey;
    if (!key) {
      key = makeUuid();
      await updateLocalExpense(original.id, {
        cloudIdempotencyKey: key,
        cloudBusinessId: workspace.business.id,
        syncStatus: 'pending',
      });
    }

    const { data: existing, error: lookupError } = await client.from('expenses')
      .select('id')
      .eq('business_id', workspace.business.id)
      .eq('idempotency_key', key)
      .maybeSingle();
    if (lookupError) throw lookupError;

    if (!existing) {
      const payload = {
        business_id: workspace.business.id,
        branch_id: await resolveRecordBranchId(client, original, workspace),
        description: String(original.description || '').trim(),
        category: String(original.category || 'Other').trim() || 'Other',
        amount: Number(original.amount),
        payment_method: original.paymentMethod === 'MoMo' ? 'momo' : 'cash',
        note: original.note || null,
        created_by: user.id,
        idempotency_key: key,
        occurred_at: original.createdAt || new Date().toISOString(),
      };
      const { error: insertError } = await client.from('expenses').insert(payload);
      if (insertError && insertError.code !== '23505') throw insertError;
      if (insertError?.code === '23505') {
        const { data: verified, error: verifyError } = await client.from('expenses')
          .select('id')
          .eq('business_id', workspace.business.id)
          .eq('idempotency_key', key)
          .maybeSingle();
        if (verifyError) throw verifyError;
        if (!verified) throw insertError;
      }
    } else {
      alreadySyncedCount += 1;
    }

    await updateLocalExpense(original.id, {
      cloudSynced: true,
      cloudBusinessId: workspace.business.id,
      cloudIdempotencyKey: key,
      syncStatus: 'synced',
    });
    syncedCount += 1;
  }

  return {
    syncedCount,
    alreadySyncedCount,
    totalPending: pending.length,
    businessName: workspace.business.name,
  };
}


export async function syncLocalSuppliers() {
  const client = requireSupabase();
  const user = await getSignedInUser();
  if (!user) throw new Error('Sign in before syncing suppliers.');
  const inventoryResult = await syncLocalInventory();
  const workspace = await getCloudWorkspace();
  if (!workspace.business || !workspace.branch) throw new Error('Create a cloud business before syncing supplier accounts.');

  let suppliers = await getLocalSuppliers();
  const purchases = await getLocalPurchases();
  let payments = await getLocalSupplierPayments();
  let supplierCount = 0;
  let purchaseCount = 0;
  let paymentCount = 0;
  const supplierIds = new Map();

  for (const original of suppliers) {
    if (original.cloudBusinessId && original.cloudBusinessId !== workspace.business.id) {
      throw new Error('A supplier is linked to another cloud business. Switch to its original business before syncing.');
    }
    let clientRef = original.cloudClientRef;
    if (!clientRef) {
      clientRef = makeUuid();
      await updateLocalSupplierPatch(original.id, { cloudClientRef: clientRef, cloudBusinessId: workspace.business.id, syncStatus: 'pending' });
    }
    let remoteId = original.cloudId || null;
    if (remoteId) {
      const { data: existing, error } = await client.from('suppliers').select('id')
        .eq('id', remoteId).eq('business_id', workspace.business.id).maybeSingle();
      if (error) throw error;
      if (!existing) throw new Error('A linked cloud supplier could not be found. Check the active business before retrying.');
    } else {
      const { data: existing, error } = await client.from('suppliers').select('id')
        .eq('business_id', workspace.business.id).eq('client_ref', clientRef).maybeSingle();
      if (error) throw error;
      if (existing) remoteId = existing.id;
      else {
        const { data, error: insertError } = await client.from('suppliers').insert({
          business_id: workspace.business.id, client_ref: clientRef,
          name: String(original.name || '').trim(),
          phone: original.phone || null, location: original.location || null,
          note: original.note || null, created_by: user.id,
        }).select('id').single();
        if (insertError && insertError.code !== '23505') throw insertError;
        if (insertError?.code === '23505') {
          const { data: verified, error: verifyError } = await client.from('suppliers').select('id')
            .eq('business_id', workspace.business.id).eq('client_ref', clientRef).maybeSingle();
          if (verifyError) throw verifyError;
          if (!verified) throw insertError;
          remoteId = verified.id;
        } else remoteId = data.id;
      }
    }
    await updateLocalSupplierPatch(original.id, {
      cloudId: remoteId, cloudClientRef: clientRef,
      cloudBusinessId: workspace.business.id, cloudSynced: true, syncStatus: 'synced',
    });
    supplierIds.set(original.id, remoteId);
    supplierCount += 1;
  }

  const localProducts = await getLocalProducts();
  for (const original of purchases) {
    if (!original.supplierId || original.cloudSynced) continue;
    if (original.cloudBusinessId && original.cloudBusinessId !== workspace.business.id) {
      throw new Error('A purchase is linked to another cloud business. Switch to its original business before syncing.');
    }
    const supplier = suppliers.find(item => item.id === original.supplierId);
    const supplierId = supplierIds.get(original.supplierId) || supplier?.cloudId;
    if (!supplierId) throw new Error('Sync the supplier directory before syncing its purchases.');
    const product = localProducts.find(item => item.id === original.productId);
    if (product?.cloudBusinessId && product.cloudBusinessId !== workspace.business.id) {
      throw new Error('A purchase product belongs to another cloud business.');
    }
    let key = original.cloudIdempotencyKey;
    if (!key) {
      key = makeUuid();
      await updateLocalPurchasePatch(original.id, { cloudIdempotencyKey: key, cloudBusinessId: workspace.business.id, syncStatus: 'pending' });
    }
    const { data: existing, error: lookupError } = await client.from('supplier_purchases').select('id')
      .eq('business_id', workspace.business.id).eq('idempotency_key', key).maybeSingle();
    if (lookupError) throw lookupError;
    if (!existing) {
      const total = Number(original.totalCost || 0);
      const paid = Number(original.amountPaid ?? total);
      const payload = {
        business_id: workspace.business.id, branch_id: await resolveRecordBranchId(client, original, workspace),
        supplier_id: supplierId, product_id: product?.cloudId || null,
        product_name: String(original.productName || product?.name || 'Stock purchase'),
        quantity: Number(original.quantity), unit: String(original.unit || 'piece'),
        unit_cost: Number(original.unitCost || 0), total_cost: total,
        amount_paid: paid, balance_due: Number(original.balanceDue ?? Math.max(0, total - paid)),
        payment_status: original.paymentStatus || (paid >= total ? 'paid' : paid > 0 ? 'part_paid' : 'unpaid'),
        note: original.note || null, idempotency_key: key, created_by: user.id,
        occurred_at: original.createdAt || new Date().toISOString(),
      };
      const { error: insertError } = await client.from('supplier_purchases').insert(payload);
      if (insertError && insertError.code !== '23505') throw insertError;
      if (insertError?.code === '23505') {
        const { data: verified, error: verifyError } = await client.from('supplier_purchases').select('id')
          .eq('business_id', workspace.business.id).eq('idempotency_key', key).maybeSingle();
        if (verifyError) throw verifyError;
        if (!verified) throw insertError;
      }
    }
    await updateLocalPurchasePatch(original.id, { cloudSynced: true, cloudBusinessId: workspace.business.id, cloudIdempotencyKey: key, syncStatus: 'synced' });
    purchaseCount += 1;
  }

  payments = await getLocalSupplierPayments();
  for (const original of payments) {
    if (original.cloudSynced) continue;
    if (original.cloudBusinessId && original.cloudBusinessId !== workspace.business.id) {
      throw new Error('A supplier payment is linked to another cloud business. Switch to its original business before syncing.');
    }
    const supplierId = supplierIds.get(original.supplierId) || suppliers.find(item => item.id === original.supplierId)?.cloudId;
    if (!supplierId) throw new Error('Sync the supplier directory before syncing its payments.');
    let key = original.cloudIdempotencyKey;
    if (!key) {
      key = makeUuid();
      await updateLocalSupplierPaymentPatch(original.id, { cloudIdempotencyKey: key, cloudBusinessId: workspace.business.id, syncStatus: 'pending' });
    }
    const { data: existing, error: lookupError } = await client.from('supplier_payments').select('id')
      .eq('business_id', workspace.business.id).eq('idempotency_key', key).maybeSingle();
    if (lookupError) throw lookupError;
    if (!existing) {
      const { error: insertError } = await client.from('supplier_payments').insert({
        business_id: workspace.business.id, branch_id: await resolveRecordBranchId(client, original, workspace),
        supplier_id: supplierId, amount: Number(original.amount),
        payment_method: original.method === 'MoMo' ? 'momo' : 'cash',
        note: original.note || null, idempotency_key: key, created_by: user.id,
        paid_at: original.createdAt || new Date().toISOString(),
      });
      if (insertError && insertError.code !== '23505') throw insertError;
      if (insertError?.code === '23505') {
        const { data: verified, error: verifyError } = await client.from('supplier_payments').select('id')
          .eq('business_id', workspace.business.id).eq('idempotency_key', key).maybeSingle();
        if (verifyError) throw verifyError;
        if (!verified) throw insertError;
      }
    }
    await updateLocalSupplierPaymentPatch(original.id, { cloudSynced: true, cloudBusinessId: workspace.business.id, cloudIdempotencyKey: key, syncStatus: 'synced' });
    paymentCount += 1;
  }

  return { supplierCount, purchaseCount, paymentCount, businessName: workspace.business.name, inventory: inventoryResult };
}


// Pull cloud records into this device without deleting or replacing local-only work.
// Restored records carry cloud IDs so later syncs do not upload duplicates.
async function fetchAllBusinessRows(client, table, businessId, orderColumn = 'created_at') {
  const rows = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    let query = client.from(table).select('*').eq('business_id', businessId);
    if (table === 'stock_balances') {
      query = query.order('branch_id', { ascending: true }).order('product_id', { ascending: true });
    } else {
      query = query.order(orderColumn, { ascending: true }).order('id', { ascending: true });
    }
    const { data, error } = await query.range(offset, offset + pageSize - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }
  return rows;
}

function mergeSaleReturnRecords(localReturns = [], cloudReturns = []) {
  const merged = [...localReturns];
  for (const incoming of cloudReturns) {
    const index = merged.findIndex(item =>
      (incoming.cloudId && item.cloudId === incoming.cloudId) ||
      (incoming.cloudIdempotencyKey && item.cloudIdempotencyKey === incoming.cloudIdempotencyKey) ||
      (incoming.id && item.id === incoming.id)
    );
    if (index >= 0) {
      merged[index] = { ...merged[index], ...incoming, id: merged[index].id || incoming.id };
    } else {
      merged.push(incoming);
    }
  }
  return merged;
}

function mergeCloudRecords(localRows, incomingRows) {
  const result = [...localRows];
  let added = 0;
  let updated = 0;
  for (const incoming of incomingRows) {
    const index = result.findIndex(item => {
      // Cloud UUIDs identify one remote row. Idempotency keys are only unique per business.
      const sameBusiness = !item.cloudBusinessId || !incoming.cloudBusinessId ||
        String(item.cloudBusinessId) === String(incoming.cloudBusinessId);
      const sameCloudId = Boolean(incoming.cloudId && item.cloudId === incoming.cloudId && sameBusiness);
      const sameCloudSaleId = Boolean(incoming.cloudSaleId && item.cloudSaleId === incoming.cloudSaleId && sameBusiness);
      const sameIdempotencyKey = Boolean(
        incoming.cloudIdempotencyKey && item.cloudIdempotencyKey === incoming.cloudIdempotencyKey &&
        item.cloudBusinessId && incoming.cloudBusinessId &&
        String(item.cloudBusinessId) === String(incoming.cloudBusinessId)
      );
      return sameCloudId || sameCloudSaleId || sameIdempotencyKey;
    });
    if (index >= 0) {
      const existing = result[index];
      // Never overwrite edits that have not yet been uploaded from this device.
      if (existing.cloudSynced === false || existing.syncStatus === 'pending') {
        result[index] = {
          ...incoming, ...existing, id: existing.id,
          cloudId: existing.cloudId || incoming.cloudId,
          cloudSaleId: existing.cloudSaleId || incoming.cloudSaleId,
          cloudBusinessId: incoming.cloudBusinessId,
          ...(Array.isArray(incoming.returns) ? { returns: mergeSaleReturnRecords(existing.returns || [], incoming.returns) } : {}),
        };
        updated += 1;
        continue;
      }
      // Keep the device's local ID and local-only fields while refreshing cloud-backed values.
      const localProductIsNewer = existing.updatedAt && incoming.updatedAt &&
        new Date(existing.updatedAt).getTime() > new Date(incoming.updatedAt).getTime();
      result[index] = {
        ...existing, ...incoming, id: existing.id,
        ...(Array.isArray(incoming.returns) || Array.isArray(existing.returns)
          ? { returns: mergeSaleReturnRecords(existing.returns || [], incoming.returns || []) } : {}),
        ...(existing.email && !incoming.email ? { email: existing.email } : {}),
        ...(existing.address && !incoming.address ? { address: existing.address } : {}),
        ...(existing.quantityBefore && !incoming.quantityBefore ? { quantityBefore: existing.quantityBefore } : {}),
        ...(existing.quantityAfter && !incoming.quantityAfter ? { quantityAfter: existing.quantityAfter } : {}),
        ...(localProductIsNewer ? {
          name: existing.name, sku: existing.sku, barcode: existing.barcode,
          unit: existing.unit, buyingPrice: existing.buyingPrice,
          sellingPrice: existing.sellingPrice, lowStockThreshold: existing.lowStockThreshold,
        } : {}),
      };
      updated += 1;
    } else {
      result.push(incoming);
      added += 1;
    }
  }
  return { rows: result, added, updated };
}

async function mergeStorageRows(key, incomingRows) {
  const raw = await AsyncStorage.getItem(key);
  const localRows = raw ? JSON.parse(raw) : [];
  const merged = mergeCloudRecords(localRows, incomingRows);
  await AsyncStorage.setItem(key, JSON.stringify(merged.rows));
  return { added: merged.added, updated: merged.updated, total: merged.rows.length };
}

export async function restoreCloudWorkspace() {
  const client = requireSupabase();
  const user = await getSignedInUser();
  if (!user) throw new Error('Sign in before restoring cloud records.');
  const workspace = await getCloudWorkspace();
  if (!workspace.business) throw new Error('No cloud business is available for this account.');
  const businessId = workspace.business.id;

  // Fetch every dataset first. If any request fails, local storage is left untouched.
  const [products, movements, customers, sales, expenses, suppliers, purchases, supplierPayments, saleItems, payments, stockBalances, saleReturns] = await Promise.all([
    fetchAllBusinessRows(client, 'products', businessId),
    fetchAllBusinessRows(client, 'stock_movements', businessId, 'occurred_at'),
    fetchAllBusinessRows(client, 'customers', businessId),
    fetchAllBusinessRows(client, 'sales', businessId, 'occurred_at'),
    fetchAllBusinessRows(client, 'expenses', businessId, 'occurred_at'),
    fetchAllBusinessRows(client, 'suppliers', businessId),
    fetchAllBusinessRows(client, 'supplier_purchases', businessId, 'occurred_at'),
    fetchAllBusinessRows(client, 'supplier_payments', businessId, 'paid_at'),
    fetchAllBusinessRows(client, 'sale_items', businessId),
    fetchAllBusinessRows(client, 'payments', businessId, 'paid_at'),
    fetchAllBusinessRows(client, 'stock_balances', businessId),
    fetchAllBusinessRows(client, 'sale_returns', businessId, 'occurred_at'),
  ]);

  const [localProducts, localCustomers, localSuppliers, localMovements, localSales] = await Promise.all([
    getLocalProducts(), getLocalCustomers(), getLocalSuppliers(), getLocalStockMovements(), getLocalSales()
  ]);
  const productIds = new Map();
  const quantityByBranchProduct = new Map();
  const pendingLocalDelta = new Map();
  const activeBranchId = workspace.branch?.id || null;
  const branchProductKey = (branchId, productId) => String(branchId || activeBranchId || '__legacy__') + ':' + String(productId);
  for (const movement of localMovements) {
    const linkedSale = movement.type === 'sale'
      ? localSales.find(sale => String(sale.id) === String(movement.sourceId || ''))
      : null;
    const alreadyInCloud = movement.cloudSynced || (movement.type === 'sale' && linkedSale?.cloudSynced);
    if (alreadyInCloud) continue;
    const delta = Number(movement.quantityDelta || 0);
    const key = branchProductKey(movement.branchId, movement.productId);
    if (Number.isFinite(delta)) pendingLocalDelta.set(key, (pendingLocalDelta.get(key) || 0) + delta);
  }
  const authoritativeBalanceKeys = new Set();
  for (const balance of stockBalances || []) {
    const key = branchProductKey(balance.branch_id, balance.product_id);
    authoritativeBalanceKeys.add(key);
    quantityByBranchProduct.set(key, Number(balance.quantity_on_hand || 0));
  }
  // Backfill a branch/product balance from its ledger only when no materialized balance row exists.
  for (const movement of movements) {
    const quantity = Number(movement.quantity_in_base ?? movement.quantity ?? 0);
    const positive = ['purchase', 'opening_stock', 'adjustment_increase', 'sale_return', 'transfer_in'].includes(movement.movement_type);
    const negative = ['sale', 'damage', 'adjustment_decrease', 'transfer_out'].includes(movement.movement_type);
    if (!positive && !negative) continue;
    const key = branchProductKey(movement.branch_id, movement.product_id);
    if (authoritativeBalanceKeys.has(key)) continue;
    quantityByBranchProduct.set(key, (quantityByBranchProduct.get(key) || 0) + (positive ? quantity : -quantity));
  }
  const productRows = products.map(row => {
    const existing = localProducts.find(item => item.cloudId === row.id && item.cloudBusinessId === businessId);
    const localId = existing?.id || ('cloud-product-' + row.id);
    productIds.set(row.id, localId);
    return {
      id: existing?.id || localId, cloudId: row.id, cloudBusinessId: businessId,
      name: row.name, sku: row.sku || '', barcode: row.barcode || '',
      unit: row.base_unit || 'piece', buyingPrice: Number(row.buying_price || 0),
      sellingPrice: Number(row.selling_price || 0),
      lowStockThreshold: Number(row.low_stock_threshold || 0),
      quantity: Math.max(0, Number(((quantityByBranchProduct.get(branchProductKey(activeBranchId, row.id)) || 0) +
        (pendingLocalDelta.get(branchProductKey(activeBranchId, localId)) || 0)).toFixed(3))),
      createdAt: row.created_at, updatedAt: row.updated_at,
      syncStatus: 'synced', cloudSynced: true,
    };
  });
  const productMerge = await mergeStorageRows(INVENTORY_KEY, productRows);
  const branchStockUpdates = [];
  for (const row of products) {
    const localId = productIds.get(row.id);
    const branchIds = new Set([activeBranchId, ...((stockBalances || []).filter(item => item.product_id === row.id).map(item => item.branch_id)), ...movements.filter(item => item.product_id === row.id).map(item => item.branch_id)]);
    for (const branchId of branchIds) {
      if (!branchId) continue;
      const key = branchProductKey(branchId, row.id);
      const cloudQty = quantityByBranchProduct.get(key) || 0;
      const pendingQty = pendingLocalDelta.get(branchProductKey(branchId, localId)) || 0;
      branchStockUpdates.push({ productId: localId, branchId, quantity: Math.max(0, Number((cloudQty + pendingQty).toFixed(3))) });
    }
  }
  if (branchStockUpdates.length) await setBranchStockQuantities(branchStockUpdates);

  const customerRows = customers.map(row => ({
    id: localCustomers.find(item => item.cloudId === row.id && item.cloudBusinessId === businessId)?.id || String(row.client_ref || ('cloud-customer-' + row.id)),
    cloudId: row.id, cloudBusinessId: businessId,
    name: row.full_name, phone: row.phone || '', note: row.notes || '',
    email: '', address: '', createdAt: row.created_at, updatedAt: row.updated_at,
    syncStatus: 'synced', cloudSynced: true,
  }));
  const customerMerge = await mergeStorageRows('@adwuma_track_customers_v1', customerRows);
  const customerIds = new Map(customerRows.map(row => [row.cloudId, row.id]));

  const supplierRows = suppliers.map(row => ({
    id: localSuppliers.find(item => item.cloudId === row.id && item.cloudBusinessId === businessId)?.id || ('cloud-supplier-' + row.id), cloudId: row.id, cloudClientRef: row.client_ref,
    cloudBusinessId: businessId, name: row.name, phone: row.phone || '',
    location: row.location || '', note: row.note || '',
    createdAt: row.created_at, updatedAt: row.updated_at,
    syncStatus: 'synced', cloudSynced: true,
  }));
  const supplierMerge = await mergeStorageRows('@adwuma_track_suppliers_v1', supplierRows);
  const supplierIds = new Map(supplierRows.map(row => [row.cloudId, row.id]));

  const expenseRows = expenses.map(row => ({
    id: 'cloud-expense-' + row.id, cloudId: row.id, cloudBusinessId: businessId,
    description: row.description, category: row.category, amount: Number(row.amount), branchId: row.branch_id || null,
    paymentMethod: row.payment_method === 'momo' ? 'MoMo' : 'Cash',
    note: row.note || '', createdAt: row.occurred_at || row.created_at,
    cloudIdempotencyKey: row.idempotency_key, cloudSynced: true, syncStatus: 'synced',
  }));
  const expenseMerge = await mergeStorageRows('@adwuma_track_expenses_v1', expenseRows);

  const purchaseRows = purchases.map(row => ({
    id: 'cloud-purchase-' + row.id, cloudId: row.id, cloudBusinessId: businessId,
    supplierId: supplierIds.get(row.supplier_id) || ('cloud-supplier-' + row.supplier_id),
    supplier: suppliers.find(item => item.id === row.supplier_id)?.name || '',
    productId: productIds.get(row.product_id) || null, productName: row.product_name,
    quantity: Number(row.quantity), unit: row.unit, unitCost: Number(row.unit_cost),
    totalCost: Number(row.total_cost), amountPaid: Number(row.amount_paid),
    balanceDue: Number(row.balance_due), paymentStatus: row.payment_status,
    note: row.note || '', branchId: row.branch_id || null, createdAt: row.occurred_at || row.created_at,
    cloudIdempotencyKey: row.idempotency_key, cloudSynced: true, syncStatus: 'synced',
  }));
  const purchaseMerge = await mergeStorageRows('@adwuma_track_purchases_v1', purchaseRows);

  const supplierPaymentRows = supplierPayments.map(row => ({
    id: 'cloud-supplier-payment-' + row.id, cloudId: row.id, cloudBusinessId: businessId,
    supplierId: supplierIds.get(row.supplier_id) || ('cloud-supplier-' + row.supplier_id),
    supplierName: suppliers.find(item => item.id === row.supplier_id)?.name || '',
    amount: Number(row.amount), method: row.payment_method === 'momo' ? 'MoMo' : 'Cash',
    note: row.note || '', branchId: row.branch_id || null, createdAt: row.paid_at,
    cloudIdempotencyKey: row.idempotency_key, cloudSynced: true, syncStatus: 'synced',
  }));
  const supplierPaymentMerge = await mergeStorageRows('@adwuma_track_supplier_payments_v1', supplierPaymentRows);

  const itemsBySale = new Map();
  for (const item of saleItems) {
    const group = itemsBySale.get(item.sale_id) || [];
    group.push(item);
    itemsBySale.set(item.sale_id, group);
  }
  const paymentsBySale = new Map();
  for (const payment of payments) {
    const group = paymentsBySale.get(payment.sale_id) || [];
    group.push(payment);
    paymentsBySale.set(payment.sale_id, group);
  }
  const returnsBySale = new Map();
  for (const record of saleReturns) {
    const group = returnsBySale.get(record.sale_id) || [];
    group.push(record);
    returnsBySale.set(record.sale_id, group);
  }
  const creditSaleIds = new Set(sales.filter(row => Boolean(row.customer_id) || Number(row.balance_due || 0) > 0.001 || row.payment_status === 'partial' || row.payment_status === 'unpaid').map(row => row.id));
  const orderedItemsBySale = new Map();
  for (const row of sales) {
    const rows = [...(itemsBySale.get(row.id) || [])];
    const returnedLineByItem = new Map((returnsBySale.get(row.id) || []).map(record =>
      [record.sale_item_id, Number(record.line_index)]
    ));
    const ordered = new Array(rows.length);
    const unplaced = [];
    for (const item of rows) {
      const storedIndex = Number.isInteger(item.line_index) ? item.line_index : returnedLineByItem.get(item.id);
      if (Number.isInteger(storedIndex) && storedIndex >= 0 && storedIndex < ordered.length && !ordered[storedIndex]) {
        ordered[storedIndex] = item;
      } else {
        unplaced.push(item);
      }
    }
    let nextFree = 0;
    for (const item of unplaced) {
      while (nextFree < ordered.length && ordered[nextFree]) nextFree += 1;
      if (nextFree < ordered.length) ordered[nextFree] = item;
    }
    orderedItemsBySale.set(row.id, ordered.filter(Boolean));
  }
  const saleRows = sales.filter(row => row.status === 'completed').map(row => {
    const salePayments = paymentsBySale.get(row.id) || [];
    const isCredit = creditSaleIds.has(row.id);
    const method = isCredit ? 'Credit' : (salePayments.some(p => p.payment_method === 'momo') ? 'MoMo' : 'Cash');
    return {
      id: 'cloud-sale-' + row.id, cloudSaleId: row.id, cloudIdempotencyKey: row.idempotency_key,
      cloudBusinessId: businessId, cloudSynced: true, syncStatus: 'synced', branchId: row.branch_id || null,
      amount: Number(row.total_amount), total: Number(row.total_amount),
      paymentMethod: method,
      customerId: customerIds.get(row.customer_id) || null,
      customerName: customers.find(item => item.id === row.customer_id)?.full_name || '',
      note: row.notes || '', createdAt: row.occurred_at || row.created_at,
      items: (orderedItemsBySale.get(row.id) || []).map(item => ({
        productId: productIds.get(item.product_id) || null,
        productName: products.find(p => p.id === item.product_id)?.name || 'Product',
        unit: item.unit_name || 'piece', quantity: Number(item.quantity),
        unitPrice: Number(item.unit_price), unitCost: Number(item.unit_cost),
        lineTotal: Number(item.line_total ?? Number(item.quantity) * Number(item.unit_price)),
        costTotal: Number((Number(item.quantity) * Number(item.unit_cost)).toFixed(2)),
      })),
      returns: (returnsBySale.get(row.id) || []).map(record => ({
        id: 'cloud-return-' + record.id,
        cloudId: record.id,
        cloudBusinessId: businessId,
        cloudIdempotencyKey: record.idempotency_key,
        lineIndex: Number(record.line_index),
        productId: productIds.get(record.product_id) || null,
        productName: products.find(item => item.id === record.product_id)?.name || 'Product',
        quantity: Number(record.quantity),
        unitPrice: Number(record.unit_price),
        refundAmount: Number(record.refund_amount),
        reason: record.reason || '',
        createdAt: record.occurred_at || record.created_at,
        refundMethod: record.refund_method === 'credit_adjustment' ? 'credit_adjustment' :
          (record.refund_method === 'momo' ? 'MoMo' : 'Cash'),
        refundStatus: record.refund_status,
        cloudSynced: true,
      })),
      returnSyncStatus: 'synced',
    };
  });
  const localReturnKeys = new Set(localSales.flatMap(sale =>
    (sale.returns || []).flatMap(record => [record.cloudId, record.cloudIdempotencyKey].filter(Boolean).map(String))
  ));
  const saleReturnAddedCount = saleReturns.filter(record =>
    !localReturnKeys.has(String(record.id)) && !localReturnKeys.has(String(record.idempotency_key))
  ).length;
  const saleReturnUpdatedCount = saleReturns.length - saleReturnAddedCount;
  const saleMerge = await mergeStorageRows(SALES_KEY, saleRows);

  const debtPaymentRows = [];
  for (const payment of payments) {
    if (!creditSaleIds.has(payment.sale_id)) continue;
    const sale = sales.find(row => row.id === payment.sale_id);
    const localCustomerId = customerIds.get(sale?.customer_id) || null;
    const customerName = customers.find(row => row.id === sale?.customer_id)?.full_name || 'Unnamed customer';
    debtPaymentRows.push({
      id: 'cloud-debt-payment-' + payment.id, cloudId: payment.id,
      cloudBusinessId: businessId, cloudSynced: true, syncStatus: 'synced',
      customerName, customerKey: customerName.trim().toLowerCase(), customerId: localCustomerId,
      amount: Number(payment.amount), paymentMethod: payment.payment_method === 'momo' ? 'MoMo' : 'Cash',
      cloudIdempotencyKey: payment.idempotency_key || undefined,
      note: payment.reference || '', createdAt: payment.paid_at,
    });
  }
  const localDebtPayments = await getLocalDebtPayments();
  const alreadyAllocatedKeys = new Set(localDebtPayments.flatMap(item =>
    (item.cloudAllocations || []).map(allocation => allocation.idempotencyKey).filter(Boolean)
  ));
  const debtRowsToMerge = debtPaymentRows.filter(item =>
    !item.cloudIdempotencyKey || !alreadyAllocatedKeys.has(item.cloudIdempotencyKey)
  );
  const debtMerge = await mergeStorageRows('@adwuma_track_debt_payments_v1', debtRowsToMerge);

  // Stock movements are restored as history only; product quantity above is calculated from
  // the cloud ledger, and these rows are marked synced to prevent a second stock deduction.
  const movementRows = movements.map(row => {
    const quantity = Number(row.quantity_in_base ?? row.quantity ?? 0);
    const positive = ['purchase', 'opening_stock', 'adjustment_increase', 'sale_return', 'transfer_in'].includes(row.movement_type);
    const localProductId = productIds.get(row.product_id) || null;
    const matchingLocalMovement = localMovements.find(item =>
      item.productId === localProductId &&
      (item.cloudId === row.id ||
        (row.idempotency_key && item.cloudIdempotencyKey === row.idempotency_key) ||
        (row.movement_type === 'sale' && item.type === 'sale' && row.reference_id &&
          String(item.sourceId) === String(row.reference_id)))
    );
    return {
      id: matchingLocalMovement?.id || ('cloud-movement-' + row.id), cloudId: row.id, cloudBusinessId: businessId,
      branchId: row.branch_id || null, productId: localProductId,
      productName: products.find(p => p.id === row.product_id)?.name || 'Product',
      type: row.movement_type, quantityDelta: positive ? quantity : -quantity,
      quantityBefore: 0, quantityAfter: 0, note: row.note || '',
      createdAt: row.occurred_at || row.created_at,
      cloudSynced: true, cloudIdempotencyKey: row.idempotency_key,
    };
  });
  const movementMerge = await mergeStorageRows(MOVEMENTS_KEY, movementRows);

  return {
    businessName: workspace.business.name,
    restored: {
      products: productMerge.added, customers: customerMerge.added,
      suppliers: supplierMerge.added, sales: saleMerge.added,
      expenses: expenseMerge.added, purchases: purchaseMerge.added,
      supplierPayments: supplierPaymentMerge.added,
      debtorPayments: debtMerge.added, stockMovements: movementMerge.added,
      saleReturns: saleReturnAddedCount,
    },
    refreshed: {
      products: productMerge.updated, customers: customerMerge.updated,
      suppliers: supplierMerge.updated, sales: saleMerge.updated,
      expenses: expenseMerge.updated, purchases: purchaseMerge.updated,
      supplierPayments: supplierPaymentMerge.updated,
      debtorPayments: debtMerge.updated, stockMovements: movementMerge.updated,
      saleReturns: saleReturnUpdatedCount,
    },
    totalCloudRecords: products.length + movements.length + customers.length + sales.length +
      expenses.length + suppliers.length + purchases.length + supplierPayments.length + saleItems.length + payments.length + saleReturns.length,
  };
}
