import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocalBranchContext } from './branchContext';
import { getLocalProducts } from './inventory';
import { getLocalStockMovements, MOVEMENTS_KEY } from './stockMovements';
import { getBranchStockQuantity, setBranchStockQuantities } from './branchStock';
import { refreshLowStockReminder } from './lowStockNotifications';
import { appendAuditEvent } from './auditLog';

export async function recordLocalBranchTransfer({ productId, quantity, destinationBranchId, destinationBranchName = '', note = '' }) {
  const qty = Number(quantity);
  if (!Number.isFinite(qty) || qty <= 0) throw new Error('Transfer quantity must be greater than zero.');
  if (Math.abs(qty * 1000 - Math.round(qty * 1000)) > 1e-8) throw new Error('Transfer quantity can have up to 3 decimal places.');
  const normalizedNote = String(note || '').trim().slice(0, 240);
  const context = await getLocalBranchContext();
  if (!context.businessId || !context.branchId) throw new Error('Connect a cloud business and select a source branch before transferring stock.');
  if (!destinationBranchId || destinationBranchId === context.branchId) throw new Error('Choose a different destination branch.');

  const products = await getLocalProducts();
  const product = products.find(item => item.id === productId);
  if (!product) throw new Error('Choose a valid product.');
  const sourceBefore = await getBranchStockQuantity(productId, context.branchId, product.quantity);
  if (sourceBefore < qty) throw new Error('Not enough stock at the source branch. Available: ' + sourceBefore + ' ' + (product.unit || '') + '.');
  const destinationBefore = await getBranchStockQuantity(productId, destinationBranchId, 0);
  const sourceAfter = Number((sourceBefore - qty).toFixed(3));
  const destinationAfter = Number((destinationBefore + qty).toFixed(3));
  const now = new Date().toISOString();
  const transferId = 'transfer-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
  const common = { productId, productName: product.name, quantity: qty, transferId, businessId: context.businessId, note: normalizedNote, createdAt: now };
  const outgoing = { ...common, id: transferId + '-out', branchId: context.branchId, type: 'transfer_out', quantityDelta: -qty, quantityBefore: sourceBefore, quantityAfter: sourceAfter, note: 'Transfer to ' + (destinationBranchName || 'another branch') + (normalizedNote ? ' · ' + normalizedNote : '') };
  const incoming = { ...common, id: transferId + '-in', branchId: destinationBranchId, type: 'transfer_in', quantityDelta: qty, quantityBefore: destinationBefore, quantityAfter: destinationAfter, note: 'Transfer from source branch' + (normalizedNote ? ' · ' + normalizedNote : '') };
  const movements = await getLocalStockMovements();
  await setBranchStockQuantities([
    { productId, branchId: context.branchId, quantity: sourceAfter },
    { productId, branchId: destinationBranchId, quantity: destinationAfter },
  ]);
  try {
    await AsyncStorage.setItem(MOVEMENTS_KEY, JSON.stringify([outgoing, incoming, ...movements]));
  } catch (error) {
    await setBranchStockQuantities([
      { productId, branchId: context.branchId, quantity: sourceBefore },
      { productId, branchId: destinationBranchId, quantity: destinationBefore },
    ]);
    throw error;
  }
  await appendAuditEvent({ action: 'branch_transfer', entityType: 'stock_transfer', entityId: transferId, summary: 'Transferred ' + qty + ' ' + (product.unit || 'units') + ' of ' + product.name + ' to ' + (destinationBranchName || 'another branch'), metadata: { quantity: qty, productId, sourceBranchId: context.branchId, destinationBranchId } , occurredAt: now });
  await refreshLowStockReminder().catch(() => {});
  return { transferId, outgoing, incoming, sourceQuantity: sourceAfter, destinationQuantity: destinationAfter };
}
