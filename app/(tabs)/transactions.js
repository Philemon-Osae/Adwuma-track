import { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { getLocalSales, saveLocalSale } from '../../utils/sales';

const GREEN = '#00A651';
const DARK = '#0A4D2E';
const METHODS = ['Cash', 'MoMo', 'Credit'];

function money(value) {
  return Number(value || 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function TransactionsScreen() {
  const [sales, setSales] = useState([]);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('Cash');
  const [customer, setCustomer] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  const loadSales = useCallback(async () => {
    setSales(await getLocalSales());
  }, []);

  useFocusEffect(useCallback(() => {
    loadSales();
  }, [loadSales]));

  useEffect(() => {
    loadSales();
  }, [loadSales]);

  const submitSale = async () => {
    const numericAmount = Number(amount);
    if (!amount.trim() || !Number.isFinite(numericAmount) || numericAmount <= 0) {
      Alert.alert('Enter a valid amount', 'The sale amount must be greater than GH₵ 0.00.');
      return;
    }
    if (method === 'Credit' && !customer.trim()) {
      Alert.alert('Customer name required', 'Add the name of the customer who is buying on credit.');
      return;
    }

    setSaving(true);
    try {
      const sale = {
        id: String(Date.now()),
        amount: Number(numericAmount.toFixed(2)),
        paymentMethod: method,
        customerName: method === 'Credit' ? customer.trim() : '',
        note: note.trim(),
        createdAt: new Date().toISOString(),
        syncStatus: 'pending'
      };
      const updated = await saveLocalSale(sale);
      setSales(updated);
      setAmount('');
      setCustomer('');
      setNote('');
      setMethod('Cash');
      Alert.alert('Sale saved', 'This sale is saved on this device and is waiting to sync when online.');
    } catch {
      Alert.alert('Could not save sale', 'Please try again. Your entry has not been confirmed as saved.');
    } finally {
      setSaving(false);
    }
  };

  const total = sales.reduce((sum, sale) => sum + Number(sale.amount || 0), 0);

  return (
    <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <View>
            <Text style={styles.eyebrow}>DAILY RECORDS</Text>
            <Text style={styles.title}>Sales & transactions</Text>
            <Text style={styles.subtitle}>Record every sale, whether paid now or later.</Text>
          </View>
          <View style={styles.headerIcon}><Ionicons name="receipt-outline" size={24} color={GREEN} /></View>
        </View>

        <View style={styles.summary}>
          <Text style={styles.summaryLabel}>Recorded on this device</Text>
          <Text style={styles.summaryValue}>GH₵ {money(total)}</Text>
          <Text style={styles.summaryFoot}>{sales.length} {sales.length === 1 ? 'transaction' : 'transactions'} · Local records</Text>
        </View>

        <View style={styles.formCard}>
          <Text style={styles.cardTitle}>Record a sale</Text>
          <Text style={styles.label}>SALE AMOUNT (GH₵)</Text>
          <TextInput
            value={amount}
            onChangeText={setAmount}
            placeholder="e.g. 150.00"
            keyboardType="decimal-pad"
            style={styles.amountInput}
            placeholderTextColor="#A0AAA4"
          />

          <Text style={styles.label}>PAYMENT METHOD</Text>
          <View style={styles.methods}>
            {METHODS.map(item => (
              <Pressable key={item} onPress={() => setMethod(item)} style={[styles.method, method === item && styles.methodActive]}>
                <Text style={[styles.methodText, method === item && styles.methodTextActive]}>{item}</Text>
              </Pressable>
            ))}
          </View>

          {method === 'Credit' && (
            <>
              <Text style={styles.label}>CUSTOMER NAME</Text>
              <TextInput value={customer} onChangeText={setCustomer} placeholder="Who owes this amount?" style={styles.input} placeholderTextColor="#A0AAA4" />
            </>
          )}

          <Text style={styles.label}>NOTE (OPTIONAL)</Text>
          <TextInput value={note} onChangeText={setNote} placeholder="Add a short description" style={styles.input} placeholderTextColor="#A0AAA4" />

          <Pressable disabled={saving} onPress={submitSale} style={[styles.saveButton, saving && styles.disabled]}>
            <Ionicons name="checkmark-circle-outline" size={19} color="#FFFFFF" />
            <Text style={styles.saveText}>{saving ? 'Saving...' : 'Save sale'}</Text>
          </Pressable>
          <Text style={styles.offlineHint}><Ionicons name="cloud-offline-outline" size={13} color={DARK} /> Works offline on this device. Sync is not connected yet.</Text>
        </View>

        <View style={styles.historyHeader}>
          <Text style={styles.cardTitle}>Recent transactions</Text>
          <Text style={styles.count}>{sales.length}</Text>
        </View>

        {sales.length === 0 ? (
          <View style={styles.empty}>
            <Ionicons name="file-tray-outline" size={28} color="#8AA194" />
            <Text style={styles.emptyTitle}>No sales recorded yet</Text>
            <Text style={styles.emptyText}>Your saved sales will appear here.</Text>
          </View>
        ) : (
          sales.map(sale => (
            <View key={sale.id} style={styles.saleRow}>
              <View style={styles.saleIcon}><Ionicons name={sale.paymentMethod === 'Credit' ? 'time-outline' : sale.paymentMethod === 'MoMo' ? 'phone-portrait-outline' : 'cash-outline'} size={19} color={GREEN} /></View>
              <View style={styles.saleInfo}>
                <Text style={styles.saleMethod}>{sale.paymentMethod}{sale.paymentMethod === 'Credit' && sale.customerName ? ' · ' + sale.customerName : ''}</Text>
                <Text style={styles.saleDate}>{new Date(sale.createdAt).toLocaleString()}</Text>
                <Text style={styles.pending}>Saved on device · Pending sync</Text>
              </View>
              <Text style={styles.saleAmount}>GH₵ {money(sale.amount)}</Text>
            </View>
          ))
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F7FAF7' },
  content: { padding: 18, paddingBottom: 36 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 },
  eyebrow: { color: GREEN, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  title: { color: DARK, fontSize: 23, fontWeight: '800', marginTop: 5 },
  subtitle: { color: '#718078', fontSize: 12, marginTop: 5 },
  headerIcon: { width: 46, height: 46, borderRadius: 15, backgroundColor: '#E8F5E9', alignItems: 'center', justifyContent: 'center' },
  summary: { backgroundColor: DARK, borderRadius: 17, padding: 18, marginBottom: 17 },
  summaryLabel: { color: '#C4E8D1', fontSize: 11, fontWeight: '600' },
  summaryValue: { color: '#FFFFFF', fontSize: 26, fontWeight: '800', marginTop: 7 },
  summaryFoot: { color: '#C4E8D1', fontSize: 11, marginTop: 5 },
  formCard: { backgroundColor: '#FFFFFF', borderRadius: 17, padding: 16, borderWidth: 1, borderColor: '#E6EEE8' },
  cardTitle: { color: DARK, fontSize: 16, fontWeight: '800' },
  label: { color: '#68766E', fontSize: 10, fontWeight: '800', letterSpacing: 0.6, marginTop: 17, marginBottom: 8 },
  amountInput: { borderWidth: 1, borderColor: '#DCE8DF', borderRadius: 12, padding: 14, color: DARK, fontSize: 22, fontWeight: '800' },
  input: { borderWidth: 1, borderColor: '#DCE8DF', borderRadius: 12, padding: 13, color: DARK, fontSize: 14 },
  methods: { flexDirection: 'row', gap: 8 },
  method: { flex: 1, borderWidth: 1, borderColor: '#DCE8DF', borderRadius: 11, paddingVertical: 12, alignItems: 'center' },
  methodActive: { backgroundColor: '#E8F5E9', borderColor: GREEN },
  methodText: { color: '#66746B', fontWeight: '700', fontSize: 12 },
  methodTextActive: { color: DARK },
  saveButton: { backgroundColor: GREEN, borderRadius: 12, padding: 15, marginTop: 20, flexDirection: 'row', gap: 8, justifyContent: 'center', alignItems: 'center' },
  saveText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  disabled: { opacity: 0.6 },
  offlineHint: { color: '#63766A', fontSize: 10, textAlign: 'center', marginTop: 12 },
  historyHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 24, marginBottom: 12 },
  count: { color: GREEN, fontSize: 12, fontWeight: '800' },
  empty: { backgroundColor: '#FFFFFF', borderRadius: 15, padding: 24, alignItems: 'center', borderWidth: 1, borderColor: '#E6EEE8' },
  emptyTitle: { color: DARK, fontSize: 14, fontWeight: '800', marginTop: 10 },
  emptyText: { color: '#849188', fontSize: 11, marginTop: 5 },
  saleRow: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 13, marginBottom: 9, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#E6EEE8' },
  saleIcon: { width: 39, height: 39, borderRadius: 12, backgroundColor: '#E8F5E9', alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  saleInfo: { flex: 1 },
  saleMethod: { color: DARK, fontSize: 12, fontWeight: '800' },
  saleDate: { color: '#849188', fontSize: 10, marginTop: 3 },
  pending: { color: '#A07820', fontSize: 9, marginTop: 3 },
  saleAmount: { color: DARK, fontSize: 13, fontWeight: '800', marginLeft: 6 }
});
