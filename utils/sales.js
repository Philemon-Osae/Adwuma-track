import AsyncStorage from '@react-native-async-storage/async-storage';
import { refreshLowStockReminder } from './lowStockNotifications';
import { getLocalBranchContext } from './branchContext';
import { getLocalProducts } from './inventory';
import { getBranchStockQuantity, setBranchStockQuantities, setBranchStockQuantity } from './branchStock';
import { appendAuditEvent } from './auditLog';

function getBranchFields(record) { return { businessId: record.businessId || null, branchId: record.branchId || null }; }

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
  const products = await getLocalProducts();
  const movements = movementsRaw ? JSON.parse(movementsRaw) : [];
  if (sales.some(item => String(item.id) === String(sale.id))) throw new Error('This sale has already been saved. Refresh your transactions before trying again.');
  if (!['Cash', 'MoMo', 'Credit'].includes(sale.paymentMethod)) throw new Error('Choose Cash, MoMo or Credit as the payment method.');
  const branchContext = await getLocalBranchContext();
  const required = new Map();

  for (const line of sale.items || []) {
    const qty = Number(line.quantity);
    if (!Number.isFinite(qty) || qty <= 0) throw new Error('Each product quantity must be greater than zero.');
    if (Math.abs(qty * 1000 - Math.round(qty * 1000)) > 0.000001) throw new Error('Product quantities can have up to 3 decimal places.');
    const unitPrice = Number(line.unitPrice);
    if (!Number.isFinite(unitPrice) || unitPrice < 0) throw new Error('Each sale item must have a valid, non-negative unit price.');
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
    ...branchContext,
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
      ...branchContext,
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
  try {
    await AsyncStorage.setItem(INVENTORY_KEY, JSON.stringify(updatedProducts));
    await setBranchStockQuantities(updatedProducts.filter(item => required.has(item.id)).map(item => ({ productId: item.id, branchId: branchContext.branchId, quantity: item.quantity })));
    await AsyncStorage.setItem(SALES_KEY, JSON.stringify(updatedSales));
    await AsyncStorage.setItem(MOVEMENTS_KEY, JSON.stringify(updatedMovements));
  } catch (error) {
    if (inventoryRaw == null) await AsyncStorage.removeItem(INVENTORY_KEY);
    else await AsyncStorage.setItem(INVENTORY_KEY, inventoryRaw);
    await setBranchStockQuantities(products.filter(item => required.has(item.id)).map(item => ({ productId: item.id, branchId: branchContext.branchId, quantity: item.quantity })));
    if (salesRaw == null) await AsyncStorage.removeItem(SALES_KEY);
    else await AsyncStorage.setItem(SALES_KEY, salesRaw);
    if (movementsRaw == null) await AsyncStorage.removeItem(MOVEMENTS_KEY);
    else await AsyncStorage.setItem(MOVEMENTS_KEY, movementsRaw);
    throw error;
  }
  await appendAuditEvent({ action: 'sale_created', entityType: 'sale', entityId: sale.id, summary: 'Recorded a ' + sale.paymentMethod + ' sale for GH₵ ' + Number(sale.total ?? sale.amount ?? 0).toFixed(2), metadata: { amount: Number(sale.total ?? sale.amount ?? 0), paymentMethod: sale.paymentMethod, itemCount: (sale.items || []).length }, occurredAt: sale.createdAt });
  await refreshLowStockReminder().catch(() => {});
  return { sales: updatedSales, products: updatedProducts, movements: updatedMovements };
}


let saleReturnInProgress = false;

export async function recordSaleReturn(saleId, lineIndex, quantity, reason = '') {
  if (saleReturnInProgress) throw new Error('A return is already being saved. Please wait.');
  saleReturnInProgress = true;
  try {
    const qty = Number(quantity);
    if (!Number.isFinite(qty) || qty <= 0) throw new Error('Return quantity must be greater than zero.');
    if (Math.abs(qty * 1000 - Math.round(qty * 1000)) > 0.000001) throw new Error('Return quantities can have up to 3 decimal places.');
    const [salesRaw, inventoryRaw, movementsRaw] = await Promise.all([
      AsyncStorage.getItem(SALES_KEY), AsyncStorage.getItem(INVENTORY_KEY), AsyncStorage.getItem(MOVEMENTS_KEY)
    ]);
    const sales = salesRaw ? JSON.parse(salesRaw) : [];
    const products = inventoryRaw ? JSON.parse(inventoryRaw) : [];
    const movements = movementsRaw ? JSON.parse(movementsRaw) : [];
    const sale = sales.find(item => String(item.id) === String(saleId));
    if (!sale) throw new Error('The original sale could not be found.');
    const line = sale.items?.[lineIndex];
    if (!line) throw new Error('The selected sale item could not be found.');
    if (!line.productId) throw new Error('This sale item is not linked to inventory, so stock cannot be restored safely.');
    const alreadyReturned = (sale.returns || []).filter(item => Number(item.lineIndex) === Number(lineIndex))
      .reduce((sum, item) => sum + Number(item.quantity || 0), 0);
    const remaining = Number((Number(line.quantity) - alreadyReturned).toFixed(3));
    if (qty > remaining) throw new Error('Only ' + remaining + ' ' + (line.unit || '') + ' can still be returned for this sale item.');
    const product = products.find(item => item.id === line.productId);
    if (!product) throw new Error('The original product is missing from this device. Restore it to inventory before recording this return.');
    const unitPrice = Number(line.unitPrice);
    if (!Number.isFinite(unitPrice) || unitPrice < 0) throw new Error('The original sale price is invalid. This return cannot be valued safely.');
    const before = await getBranchStockQuantity(product.id, sale.branchId || null, product.quantity);
    const after = Number((before + qty).toFixed(3));
    const refundAmount = Number((qty * unitPrice).toFixed(2));
    const record = {
      ...getBranchFields(sale),
      id: 'return-' + sale.id + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7),
      lineIndex: Number(lineIndex), productId: line.productId, productName: line.productName || product.name,
      quantity: qty, unitPrice, refundAmount,
      reason: String(reason || '').trim().slice(0, 240), createdAt: new Date().toISOString(),
      refundMethod: sale.paymentMethod === 'Credit' ? 'credit_adjustment' : sale.paymentMethod,
      refundStatus: sale.paymentMethod === 'Credit' ? 'debt_adjusted_locally' : 'refund_due',
      cloudSynced: false
    };
    const updatedSales = sales.map(item => String(item.id) === String(saleId)
      ? { ...item, returns: [...(item.returns || []), record], returnSyncStatus: 'local_only' } : item);
    const updatedProducts = products.map(item => item.id === product.id ? { ...item, updatedAt: record.createdAt } : item);
    const movement = {
      id: record.id, ...getBranchFields(record), productId: product.id, productName: product.name, type: 'sale_return',
      quantityDelta: qty, quantityBefore: before, quantityAfter: after,
      note: record.reason ? 'Sales return · ' + record.reason : 'Sales return', sourceId: sale.id, createdAt: record.createdAt
    };
    try {
      await setBranchStockQuantity(product.id, sale.branchId || null, after);
      await AsyncStorage.setItem(INVENTORY_KEY, JSON.stringify(updatedProducts));
      await AsyncStorage.setItem(SALES_KEY, JSON.stringify(updatedSales));
      await AsyncStorage.setItem(MOVEMENTS_KEY, JSON.stringify([movement, ...movements]));
    } catch (error) {
      if (inventoryRaw == null) await AsyncStorage.removeItem(INVENTORY_KEY); else await AsyncStorage.setItem(INVENTORY_KEY, inventoryRaw);
      await setBranchStockQuantity(product.id, sale.branchId || null, before);
      if (salesRaw == null) await AsyncStorage.removeItem(SALES_KEY); else await AsyncStorage.setItem(SALES_KEY, salesRaw);
      if (movementsRaw == null) await AsyncStorage.removeItem(MOVEMENTS_KEY); else await AsyncStorage.setItem(MOVEMENTS_KEY, movementsRaw);
      throw error;
    }
    await appendAuditEvent({ action: 'sale_returned', entityType: 'sale_return', entityId: record.id, summary: 'Recorded a return of ' + qty + ' ' + (line.unit || 'units') + ' for GH₵ ' + refundAmount.toFixed(2), metadata: { amount: refundAmount, quantity: qty, saleId: String(saleId) }, occurredAt: record.createdAt, businessId: record.businessId, branchId: record.branchId });
    await refreshLowStockReminder().catch(() => {});
    return { sale: updatedSales.find(item => String(item.id) === String(saleId)), products: updatedProducts, returnRecord: record };
  } finally {
    saleReturnInProgress = false;
  }
}
