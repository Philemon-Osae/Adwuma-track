import { useCallback, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, TextInput, Pressable, Alert } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { getLocalSales } from '../../utils/sales';
import { getLocalDebtPayments, getDebtorBalances, recordDebtPayment } from '../../utils/debts';
import { syncLocalDebtPayments } from '../../utils/cloud';

const GREEN = '#00A651';
const DARK = '#0A4D2E';
function money(value) {
  return Number(value || 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function DebtorsScreen() {
  const [debtors, setDebtors] = useState([]);
  const [payments, setPayments] = useState([]);
  const [selected, setSelected] = useState(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('Cash');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const paymentSubmitLock = useRef(false);
  const [syncing, setSyncing] = useState(false);
  const [debtorQuery, setDebtorQuery] = useState('');
  const [balanceFilter, setBalanceFilter] = useState('Owing');

  const refresh = useCallback(async () => {
    const [sales, savedPayments] = await Promise.all([getLocalSales(), getLocalDebtPayments()]);
    setPayments(savedPayments);
    setDebtors(getDebtorBalances(sales, savedPayments));
  }, []);

  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  async function syncRepayments() {
    setSyncing(true);
    try {
      const result = await syncLocalDebtPayments();
      await refresh();
      Alert.alert('Repayments synced', `${result.syncedCount} repayment(s) synced to ${result.businessName}.`);
    } catch (error) {
      Alert.alert('Repayment sync failed', error.message || 'Check your connection and try again.');
    } finally {
      setSyncing(false);
    }
  }

  const pendingPayments = payments.filter(item => !item.cloudSynced).length;
  const totalOwed = debtors.reduce((sum, debtor) => sum + debtor.balance, 0);
  const totalCollected = payments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  const filteredDebtors = debtors.filter(debtor => {
    const query = debtorQuery.trim().toLowerCase();
    const matchesQuery = !query || debtor.name.toLowerCase().includes(query);
    const matchesBalance = balanceFilter === 'All' || debtor.balance > 0;
    return matchesQuery && matchesBalance;
  });

  async function submitPayment() {
    if (!selected || paymentSubmitLock.current) return;
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      Alert.alert('Invalid amount', 'Enter a payment amount greater than zero.');
      return;
    }
    if (!['Cash', 'MoMo'].includes(method)) {
      Alert.alert('Invalid payment method', 'Choose Cash or MoMo.');
      return;
    }
    if (Math.abs(value * 100 - Math.round(value * 100)) > 0.000001) {
      Alert.alert('Invalid amount', 'Payments can have up to 2 decimal places.');
      return;
    }
    if (value > selected.balance + 0.001) {
      Alert.alert('Amount is too high', 'The payment cannot be greater than the customer’s outstanding balance.');
      return;
    }
    paymentSubmitLock.current = true;
    setSaving(true);
    try {
      await recordDebtPayment({ customerName: selected.name, customerId: selected.customerId || null, amount: value, paymentMethod: method, note });
      setAmount('');
      setNote('');
      setSelected(null);
      await refresh();
      Alert.alert('Payment recorded', 'The customer’s outstanding balance has been updated.');
    } catch (error) {
      Alert.alert('Could not save payment', error.message || 'Please try again.');
    } finally {
      paymentSubmitLock.current = false;
      setSaving(false);
    }
  }

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
      <Text style={styles.eyebrow}>CREDIT MANAGEMENT</Text>
      <Text style={styles.title}>Customer debts</Text>
      <Text style={styles.subtitle}>Track outstanding balances and record partial or full repayments.</Text>
      <Pressable disabled={syncing} style={[styles.syncButton, syncing && { opacity: 0.6 }]} onPress={syncRepayments}>
        <Ionicons name="cloud-upload-outline" size={17} color="#FFFFFF" />
        <Text style={styles.syncButtonText}>{syncing ? 'Syncing repayments…' : `Sync repayments to cloud · ${pendingPayments} pending`}</Text>
      </Pressable>

      <View style={styles.summary}>
        <Text style={styles.summaryLabel}>Total outstanding</Text>
        <Text style={styles.summaryValue}>GH₵ {money(totalOwed)}</Text>
        <Text style={styles.summaryFoot}>{debtors.filter(item => item.balance > 0).length} customers with an unpaid balance</Text>
        <View style={styles.summaryDivider} />
        <View style={styles.summaryBottom}>
          <Text style={styles.summarySmall}>Payments recorded</Text>
          <Text style={styles.summarySmallValue}>GH₵ {money(totalCollected)}</Text>
        </View>
      </View>

      <View style={styles.debtorHeading}><View><Text style={styles.sectionTitle}>Customers owing</Text><Text style={styles.resultCount}>{filteredDebtors.length} of {debtors.length} customers</Text></View></View>
      {debtors.length > 0 && <>
        <View style={styles.searchWrap}><Ionicons name="search-outline" size={17} color="#849188" /><TextInput value={debtorQuery} onChangeText={setDebtorQuery} placeholder="Find a customer" placeholderTextColor="#9AA69E" style={styles.searchInput} /><Pressable accessibilityRole="button" accessibilityLabel="Clear customer search" onPress={() => setDebtorQuery('')}><Ionicons name="close-circle" size={17} color="#9AA69E" /></Pressable></View>
        <View style={styles.filterRow}>{['Owing', 'All'].map(option => <Pressable key={option} onPress={() => setBalanceFilter(option)} style={[styles.filterChip, balanceFilter === option && styles.filterChipActive]}><Text style={[styles.filterText, balanceFilter === option && styles.filterTextActive]}>{option === 'Owing' ? 'Outstanding only' : 'All customers'}</Text></Pressable>)}</View>
      </>}
      {debtors.length === 0 ? (
        <View style={styles.empty}>
          <View style={styles.emptyIcon}><Ionicons name="people-outline" size={25} color={GREEN} /></View>
          <Text style={styles.emptyTitle}>No credit sales yet</Text>
          <Text style={styles.emptyText}>When you record a sale and select Credit, the customer's balance will appear here.</Text>
        </View>
      ) : filteredDebtors.length === 0 ? <View style={styles.empty}><Text style={styles.emptyTitle}>No matching customers</Text><Text style={styles.emptyText}>Try another name or show all customers.</Text><Pressable onPress={() => { setDebtorQuery(''); setBalanceFilter('All'); }} style={styles.clearFilters}><Text style={styles.clearFiltersText}>Clear filters</Text></Pressable></View> : filteredDebtors.map(debtor => (
        <View key={debtor.key} style={styles.debtorCard}>
          <View style={styles.row}>
            <View style={styles.personIcon}><Ionicons name="person-outline" size={19} color={GREEN} /></View>
            <View style={styles.personInfo}>
              <Text style={styles.name}>{debtor.name}</Text>
              <Text style={styles.meta}>{debtor.count} credit {debtor.count === 1 ? 'sale' : 'sales'} · Latest {debtor.latest ? new Date(debtor.latest).toLocaleDateString() : '—'}</Text>
              <Text style={styles.breakdown}>Credit GH₵ {money(debtor.creditTotal)} · Paid GH₵ {money(debtor.paidTotal)}</Text>
            </View>
            <View style={styles.amountWrap}>
              <Text style={styles.amount}>GH₵ {money(debtor.balance)}</Text>
              <Text style={styles.balanceLabel}>{debtor.balance <= 0 ? 'PAID' : 'OWING'}</Text>
            </View>
          </View>
          {debtor.balance > 0 && (
            <Pressable style={styles.payButton} onPress={() => { setSelected(debtor); setAmount(String(debtor.balance.toFixed(2))); setMethod('Cash'); setNote(''); }}>
              <Ionicons name="wallet-outline" size={16} color="#FFFFFF" />
              <Text style={styles.payButtonText}>Record payment</Text>
            </Pressable>
          )}
          {selected?.key === debtor.key && (
            <View style={styles.paymentForm}>
              <Text style={styles.formTitle}>Payment from {debtor.name}</Text>
              <Text style={styles.fieldLabel}>Amount (GH₵)</Text>
              <TextInput value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" accessibilityLabel="Repayment amount in Ghana cedis" style={styles.input} />
              <Text style={styles.fieldLabel}>Payment method</Text>
              <View style={styles.methodRow}>
                {['Cash', 'MoMo'].map(option => (
                  <Pressable key={option} onPress={() => setMethod(option)} style={[styles.methodButton, method === option && styles.methodSelected]}>
                    <Text style={[styles.methodText, method === option && styles.methodTextSelected]}>{option}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.fieldLabel}>Note (optional)</Text>
              <TextInput value={note} onChangeText={setNote} placeholder="e.g. Part payment" maxLength={240} style={styles.input} />
              <View style={styles.formActions}>
                <Pressable style={styles.cancelButton} onPress={() => setSelected(null)}><Text style={styles.cancelText}>Cancel</Text></Pressable>
                <Pressable disabled={saving} style={[styles.saveButton, saving && { opacity: 0.6 }]} onPress={submitPayment}><Text style={styles.saveText}>{saving ? 'Saving…' : 'Save payment'}</Text></Pressable>
              </View>
            </View>
          )}
        </View>
      ))}

      <Text style={styles.sectionTitle}>Recent repayments</Text>
      {payments.length === 0 ? <Text style={styles.noPayments}>No repayments have been recorded yet.</Text> : payments.slice(0, 10).map(payment => (
        <View key={payment.id} style={styles.paymentRow}>
          <View style={styles.paymentIcon}><Ionicons name="checkmark-circle-outline" size={19} color={GREEN} /></View>
          <View style={styles.personInfo}>
            <Text style={styles.name}>{payment.customerName}</Text>
            <Text style={styles.meta}>{payment.paymentMethod} · {new Date(payment.createdAt).toLocaleString()}</Text>
            {!!payment.note && <Text style={styles.meta}>{payment.note}</Text>}
          </View>
          <Text style={styles.paidAmount}>+ GH₵ {money(payment.amount)}</Text>
        </View>
      ))}
      <View style={styles.notice}>
        <Ionicons name="information-circle-outline" size={17} color="#8A6518" />
        <Text style={styles.noticeText}>Repayments are saved on this device first. Use Sync repayments to cloud when online; each repayment is allocated to the customer’s oldest outstanding cloud sales and protected against duplicate uploads.</Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F7FAF7' },
  content: { padding: 19, paddingBottom: 35 },
  eyebrow: { color: GREEN, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  title: { color: DARK, fontSize: 24, fontWeight: '800', marginTop: 5 },
  subtitle: { color: '#718078', fontSize: 12, marginTop: 5, lineHeight: 18 },
  syncButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: GREEN, borderRadius: 11, paddingVertical: 12, paddingHorizontal: 13, marginTop: 15 },
  syncButtonText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  summary: { backgroundColor: DARK, borderRadius: 17, padding: 18, marginTop: 20, marginBottom: 24 },
  summaryLabel: { color: '#C4E8D1', fontSize: 11, fontWeight: '600' },
  summaryValue: { color: '#FFFFFF', fontSize: 26, fontWeight: '800', marginTop: 7 },
  summaryFoot: { color: '#C4E8D1', fontSize: 11, marginTop: 5 },
  summaryDivider: { height: 1, backgroundColor: '#397354', marginVertical: 13 },
  summaryBottom: { flexDirection: 'row', justifyContent: 'space-between' },
  summarySmall: { color: '#C4E8D1', fontSize: 11 },
  summarySmallValue: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  sectionTitle: { color: DARK, fontSize: 16, fontWeight: '800', marginBottom: 12, marginTop: 5 },
  empty: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 24, alignItems: 'center', borderWidth: 1, borderColor: '#E6EEE8' },
  emptyIcon: { width: 48, height: 48, borderRadius: 15, backgroundColor: '#E8F5E9', alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { color: DARK, fontSize: 14, fontWeight: '800', marginTop: 11 },
  emptyText: { color: '#7B8980', fontSize: 11, lineHeight: 18, textAlign: 'center', marginTop: 6 },
  debtorHeading: { marginBottom: 5 }, resultCount: { color: '#849188', fontSize: 10, marginTop: -7, marginBottom: 10 }, searchWrap: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E1EAE3', borderRadius: 12, paddingHorizontal: 12, marginBottom: 9 }, searchInput: { flex: 1, minHeight: 43, color: DARK, fontSize: 12 }, filterRow: { flexDirection: 'row', gap: 8, marginBottom: 12 }, filterChip: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: '#DCE8DF', backgroundColor: '#FFFFFF' }, filterChipActive: { backgroundColor: '#E8F5E9', borderColor: GREEN }, filterText: { color: '#68766E', fontSize: 10, fontWeight: '700' }, filterTextActive: { color: DARK }, clearFilters: { padding: 9, marginTop: 8 }, clearFiltersText: { color: GREEN, fontSize: 11, fontWeight: '800' },
  debtorCard: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 13, marginBottom: 10, borderWidth: 1, borderColor: '#E6EEE8' },
  row: { flexDirection: 'row', alignItems: 'center' },
  personIcon: { width: 39, height: 39, borderRadius: 12, backgroundColor: '#E8F5E9', alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  personInfo: { flex: 1 },
  name: { color: DARK, fontSize: 13, fontWeight: '800' },
  meta: { color: '#849188', fontSize: 10, marginTop: 4 },
  breakdown: { color: '#68766E', fontSize: 9, marginTop: 5 },
  amountWrap: { alignItems: 'flex-end', marginLeft: 4 },
  amount: { color: DARK, fontSize: 12, fontWeight: '800' },
  balanceLabel: { color: GREEN, fontSize: 8, fontWeight: '900', marginTop: 4 },
  payButton: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 7, backgroundColor: GREEN, borderRadius: 10, paddingVertical: 10, marginTop: 12 },
  payButtonText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  paymentForm: { backgroundColor: '#F3F8F4', borderRadius: 12, padding: 12, marginTop: 12 },
  formTitle: { color: DARK, fontSize: 12, fontWeight: '800', marginBottom: 10 },
  fieldLabel: { color: '#53675A', fontSize: 10, fontWeight: '700', marginTop: 8, marginBottom: 5 },
  input: { backgroundColor: '#FFFFFF', borderRadius: 9, borderWidth: 1, borderColor: '#DCE8DF', paddingHorizontal: 11, paddingVertical: 10, fontSize: 13, color: DARK },
  methodRow: { flexDirection: 'row', gap: 8 },
  methodButton: { flex: 1, borderRadius: 9, borderWidth: 1, borderColor: '#DCE8DF', backgroundColor: '#FFFFFF', padding: 10, alignItems: 'center' },
  methodSelected: { backgroundColor: '#E0F3E6', borderColor: GREEN },
  methodText: { color: '#607267', fontSize: 11, fontWeight: '700' },
  methodTextSelected: { color: DARK },
  formActions: { flexDirection: 'row', gap: 8, marginTop: 13 },
  cancelButton: { flex: 1, padding: 11, borderRadius: 9, alignItems: 'center', backgroundColor: '#E7EEE9' },
  cancelText: { color: '#52665A', fontSize: 11, fontWeight: '800' },
  saveButton: { flex: 1, padding: 11, borderRadius: 9, alignItems: 'center', backgroundColor: DARK },
  saveText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  paymentRow: { backgroundColor: '#FFFFFF', borderRadius: 13, padding: 12, marginBottom: 8, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#E6EEE8' },
  paymentIcon: { width: 35, height: 35, borderRadius: 11, backgroundColor: '#E8F5E9', alignItems: 'center', justifyContent: 'center', marginRight: 9 },
  paidAmount: { color: GREEN, fontSize: 11, fontWeight: '800' },
  noPayments: { color: '#849188', fontSize: 11, marginBottom: 12 },
  notice: { flexDirection: 'row', gap: 7, backgroundColor: '#FFF7E6', borderRadius: 12, padding: 12, marginTop: 16, alignItems: 'flex-start' },
  noticeText: { color: '#7D642D', fontSize: 10, lineHeight: 16, flex: 1 }
});
