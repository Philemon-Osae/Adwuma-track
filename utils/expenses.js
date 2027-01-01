import AsyncStorage from '@react-native-async-storage/async-storage';
import { getLocalBranchContext } from './branchContext';
import { appendAuditEvent } from './auditLog';

const EXPENSES_KEY = '@adwuma_track_expenses_v1';

export async function getLocalExpenses() {
  try {
    const raw = await AsyncStorage.getItem(EXPENSES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export async function updateLocalExpense(id, patch) {
  const current = await getLocalExpenses();
  const updated = current.map(item => item.id === id ? { ...item, ...patch } : item);
  await AsyncStorage.setItem(EXPENSES_KEY, JSON.stringify(updated));
  return updated.find(item => item.id === id) || null;
}

export async function saveLocalExpense(expense) {
  const amount = Number(expense.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Expense amount must be greater than zero.');
  if (!expense.description?.trim()) throw new Error('Enter what the expense was for.');
  const current = await getLocalExpenses();
  const branchContext = await getLocalBranchContext();
  const saved = {
    ...branchContext,
    id: String(Date.now()),
    description: expense.description.trim(),
    category: expense.category || 'Other',
    amount: Number(amount.toFixed(2)),
    paymentMethod: expense.paymentMethod || 'Cash',
    note: (expense.note || '').trim(),
    createdAt: new Date().toISOString(),
    syncStatus: 'pending'
  };
  const updated = [saved, ...current];
  await AsyncStorage.setItem(EXPENSES_KEY, JSON.stringify(updated));
  await appendAuditEvent({ action: 'expense_recorded', entityType: 'expense', entityId: saved.id, summary: 'Recorded ' + saved.category + ' expense: ' + saved.description, metadata: { amount: saved.amount, category: saved.category, paymentMethod: saved.paymentMethod }, occurredAt: saved.createdAt });
  return updated;
}

export { EXPENSES_KEY };
