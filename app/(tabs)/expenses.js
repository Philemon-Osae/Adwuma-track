import { useCallback, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { getLocalExpenses, saveLocalExpense } from '../../utils/expenses';
import { syncLocalExpenses } from '../../utils/cloud';

const GREEN = '#00A651';
const DARK = '#0A4D2E';
const CATEGORIES = ['Rent', 'Transport', 'Utilities', 'Wages', 'Supplies', 'Other'];
const METHODS = ['Cash', 'MoMo'];

function money(value) {
  return Number(value || 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function ExpensesScreen() {
  const [expenses, setExpenses] = useState([]);
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('Other');
  const [method, setMethod] = useState('Cash');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [expenseQuery, setExpenseQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');

  const load = useCallback(async () => setExpenses(await getLocalExpenses()), []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const pendingExpenses = expenses.filter(item => !item.cloudSynced).length;

  const syncExpenses = async () => {
    setSyncing(true);
    try {
      const result = await syncLocalExpenses();
      await load();
      Alert.alert('Expenses synced', `${result.syncedCount} expense(s) synced to ${result.businessName}.`);
    } catch (error) {
      Alert.alert('Expense sync failed', error.message || 'Check your connection and try again.');
    } finally {
      setSyncing(false);
    }
  };

  const today = new Date().toDateString();
  const todayExpenses = expenses.filter(item => new Date(item.createdAt).toDateString() === today);
  const todayTotal = todayExpenses.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const filteredExpenses = expenses.filter(item => {
    const query = expenseQuery.trim().toLowerCase();
    const searchable = [item.description, item.category, item.paymentMethod, item.note].join(' ').toLowerCase();
    return (categoryFilter === 'All' || item.category === categoryFilter) && (!query || searchable.includes(query));
  });
  const allTimeTotal = expenses.reduce((sum, item) => sum + Number(item.amount || 0), 0);

  const submit = async () => {
    const value = Number(amount);
    if (!description.trim()) return Alert.alert('Description required', 'Enter what the expense was for.');
    if (!amount.trim() || !Number.isFinite(value) || value <= 0) return Alert.alert('Invalid amount', 'Enter an amount greater than zero.');
    setSaving(true);
    try {
      const updated = await saveLocalExpense({ description, amount: value, category, paymentMethod: method, note });
      setExpenses(updated);
      setDescription(''); setAmount(''); setCategory('Other'); setMethod('Cash'); setNote('');
      Alert.alert('Expense recorded', 'The expense has been saved on this device.');
    } catch (error) {
      Alert.alert('Could not save expense', error.message || 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <View style={styles.header}>
          <View><Text style={styles.eyebrow}>BUSINESS COSTS</Text><Text style={styles.title}>Expenses</Text><Text style={styles.subtitle}>Record the money your shop spends.</Text></View>
          <View style={styles.headerIcon}><Ionicons name="wallet-outline" size={25} color={GREEN} /></View>
        </View>
        <Pressable disabled={syncing} onPress={syncExpenses} style={[styles.syncButton, syncing && { opacity: 0.6 }]}><Ionicons name="cloud-upload-outline" size={17} color="#FFFFFF" /><Text style={styles.syncText}>{syncing ? 'Syncing expenses…' : `Sync expenses to cloud · ${pendingExpenses} pending`}</Text></Pressable>
        <View style={styles.summary}>
          <Text style={styles.summaryLabel}>Expenses recorded today</Text>
          <Text style={styles.summaryValue}>GH₵ {money(todayTotal)}</Text>
          <Text style={styles.summaryFoot}>{todayExpenses.length} expense records</Text>
        </View>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Record an expense</Text>
          <Text style={styles.label}>WHAT WAS IT FOR? *</Text>
          <TextInput value={description} onChangeText={setDescription} placeholder="e.g. Shop electricity bill" style={styles.input} placeholderTextColor="#9AA69E" />
          <Text style={styles.label}>AMOUNT (GH₵) *</Text>
          <TextInput value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" style={styles.input} placeholderTextColor="#9AA69E" />
          <Text style={styles.label}>CATEGORY</Text>
          <View style={styles.choices}>{CATEGORIES.map(item => <Pressable key={item} onPress={() => setCategory(item)} style={[styles.choice, category === item && styles.choiceActive]}><Text style={[styles.choiceText, category === item && styles.choiceTextActive]}>{item}</Text></Pressable>)}</View>
          <Text style={styles.label}>PAYMENT METHOD</Text>
          <View style={styles.choices}>{METHODS.map(item => <Pressable key={item} onPress={() => setMethod(item)} style={[styles.choice, method === item && styles.choiceActive]}><Text style={[styles.choiceText, method === item && styles.choiceTextActive]}>{item}</Text></Pressable>)}</View>
          <Text style={styles.label}>NOTE (OPTIONAL)</Text>
          <TextInput value={note} onChangeText={setNote} placeholder="Extra details or reference" style={styles.input} placeholderTextColor="#9AA69E" />
          <Pressable disabled={saving} onPress={submit} style={[styles.saveButton, saving && { opacity: 0.6 }]}><Ionicons name="checkmark-circle-outline" size={19} color="#FFFFFF" /><Text style={styles.saveText}>{saving ? 'Saving...' : 'Save expense'}</Text></Pressable>
          <Text style={styles.hint}>Expenses are saved on this device first. Sync them to your active cloud business when you are online.</Text>
        </View>
        <View style={styles.historyHeader}><View><Text style={styles.cardTitle}>Expense history</Text><Text style={styles.historyTotal}>All-time recorded · GH₵ {money(allTimeTotal)}</Text></View><Text style={styles.count}>{filteredExpenses.length} of {expenses.length}</Text></View>
        {expenses.length > 0 && <>
          <View style={styles.searchWrap}><Ionicons name="search-outline" size={17} color="#849188" /><TextInput value={expenseQuery} onChangeText={setExpenseQuery} placeholder="Search description, note or method" placeholderTextColor="#9AA69E" style={styles.searchInput} /><Pressable accessibilityRole="button" accessibilityLabel="Clear expense search" onPress={() => setExpenseQuery('')}><Ionicons name="close-circle" size={17} color="#9AA69E" /></Pressable></View>
          <View style={styles.filterRow}>{['All', ...CATEGORIES].map(item => <Pressable key={item} onPress={() => setCategoryFilter(item)} style={[styles.filterChip, categoryFilter === item && styles.filterChipActive]}><Text style={[styles.filterText, categoryFilter === item && styles.filterTextActive]}>{item === 'All' ? 'All categories' : item}</Text></Pressable>)}</View>
        </>}
        {expenses.length === 0 ? <View style={styles.empty}><Ionicons name="receipt-outline" size={25} color={GREEN} /><Text style={styles.emptyTitle}>No expenses recorded</Text><Text style={styles.emptyText}>Add costs such as rent, transport, electricity, wages or supplies.</Text></View> : filteredExpenses.length === 0 ? <View style={styles.empty}><Ionicons name="search-outline" size={24} color={GREEN} /><Text style={styles.emptyTitle}>No matching expenses</Text><Text style={styles.emptyText}>Try another search or category.</Text><Pressable onPress={() => { setExpenseQuery(''); setCategoryFilter('All'); }} style={styles.clearFilters}><Text style={styles.clearFiltersText}>Clear filters</Text></Pressable></View> : filteredExpenses.map(item => (
          <View key={item.id} style={styles.expenseRow}>
            <View style={styles.expenseIcon}><Ionicons name="wallet-outline" size={18} color={GREEN} /></View>
            <View style={styles.expenseInfo}><Text style={styles.expenseName}>{item.description}</Text><Text style={styles.expenseMeta}>{item.category} · {item.paymentMethod} · {new Date(item.createdAt).toLocaleString()}</Text>{item.note ? <Text style={styles.expenseNote}>{item.note}</Text> : null}</View>
            <Text style={styles.expenseAmount}>GH₵ {money(item.amount)}</Text>
          </View>
        ))}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F7FAF7' }, content: { padding: 18, paddingBottom: 38 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 },
  eyebrow: { color: GREEN, fontSize: 10, fontWeight: '800', letterSpacing: 1 }, title: { color: DARK, fontSize: 24, fontWeight: '800', marginTop: 5 }, subtitle: { color: '#718078', fontSize: 12, marginTop: 5 },
  headerIcon: { width: 46, height: 46, borderRadius: 15, backgroundColor: '#E8F5E9', alignItems: 'center', justifyContent: 'center' },
  syncButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: GREEN, borderRadius: 11, paddingVertical: 12, paddingHorizontal: 13, marginBottom: 15 }, syncText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  summary: { backgroundColor: DARK, borderRadius: 16, padding: 18, marginBottom: 16 }, summaryLabel: { color: '#C4E8D1', fontSize: 11 }, summaryValue: { color: '#FFFFFF', fontSize: 25, fontWeight: '900', marginTop: 7 }, summaryFoot: { color: '#C4E8D1', fontSize: 10, marginTop: 5 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 15, borderWidth: 1, borderColor: '#E6EEE8' }, cardTitle: { color: DARK, fontSize: 16, fontWeight: '800' },
  label: { color: '#68766E', fontSize: 9, fontWeight: '800', letterSpacing: 0.5, marginTop: 15, marginBottom: 7 },
  input: { borderWidth: 1, borderColor: '#DCE8DF', borderRadius: 10, padding: 12, color: DARK, fontSize: 13 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 }, choice: { borderWidth: 1, borderColor: '#DCE8DF', borderRadius: 9, paddingHorizontal: 12, paddingVertical: 9 }, choiceActive: { borderColor: GREEN, backgroundColor: '#E8F5E9' }, choiceText: { color: '#68766E', fontSize: 10, fontWeight: '700' }, choiceTextActive: { color: DARK },
  saveButton: { backgroundColor: GREEN, borderRadius: 11, padding: 14, marginTop: 19, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 7 }, saveText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' }, hint: { color: '#718078', fontSize: 10, lineHeight: 15, textAlign: 'center', marginTop: 10 },
  historyHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 24, marginBottom: 12 }, count: { color: GREEN, fontSize: 11, fontWeight: '800' },
  empty: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E6EEE8', borderRadius: 14, padding: 23, alignItems: 'center' }, emptyTitle: { color: DARK, fontSize: 13, fontWeight: '800', marginTop: 9 }, emptyText: { color: '#849188', fontSize: 10, lineHeight: 15, textAlign: 'center', marginTop: 5 },
  historyTotal: { color: '#849188', fontSize: 9, marginTop: 4 }, searchWrap: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E1EAE3', borderRadius: 12, paddingHorizontal: 12, marginBottom: 9 }, searchInput: { flex: 1, minHeight: 43, color: DARK, fontSize: 11 }, filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 12 }, filterChip: { paddingHorizontal: 11, paddingVertical: 8, borderRadius: 18, borderWidth: 1, borderColor: '#DCE8DF', backgroundColor: '#FFFFFF' }, filterChipActive: { backgroundColor: '#E8F5E9', borderColor: GREEN }, filterText: { color: '#68766E', fontSize: 9, fontWeight: '700' }, filterTextActive: { color: DARK }, clearFilters: { padding: 9, marginTop: 8 }, clearFiltersText: { color: GREEN, fontSize: 11, fontWeight: '800' },
  expenseRow: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E6EEE8', borderRadius: 13, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 8 }, expenseIcon: { width: 35, height: 35, borderRadius: 11, backgroundColor: '#E8F5E9', alignItems: 'center', justifyContent: 'center' }, expenseInfo: { flex: 1 }, expenseName: { color: DARK, fontSize: 11, fontWeight: '800' }, expenseMeta: { color: '#849188', fontSize: 9, marginTop: 4 }, expenseNote: { color: '#718078', fontSize: 9, marginTop: 3 }, expenseAmount: { color: DARK, fontSize: 11, fontWeight: '900' }
});
