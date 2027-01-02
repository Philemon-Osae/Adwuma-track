import { useCallback, useRef, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { getBusinessProfile } from '../../utils/business';
import { buildReceiptHtml } from '../../utils/receipt';
import { getLocalSales, recordSaleWithStock, recordSaleReturn } from '../../utils/sales';
import { getLocalProducts } from '../../utils/inventory';
import { getLocalCustomers } from '../../utils/customers';
import { getLocalDebtPayments, getSaleSettlement } from '../../utils/debts';
import { syncLocalSales } from '../../utils/cloud';
import BarcodeScannerModal from '../../components/BarcodeScannerModal';

const GREEN = '#00A651';
const DARK = '#0A4D2E';
const METHODS = ['Cash', 'MoMo', 'Credit'];

function money(value) {
  return Number(value || 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function TransactionsScreen() {
  const [sales, setSales] = useState([]);
  const [products, setProducts] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [debtPayments, setDebtPayments] = useState([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [cart, setCart] = useState([]);
  const [selectedId, setSelectedId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [method, setMethod] = useState('Cash');
  const [customer, setCustomer] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const saleSubmitLock = useRef(false);
  const returnSubmitLock = useRef(false);
  const [syncing, setSyncing] = useState(false);
  const [scannerVisible, setScannerVisible] = useState(false);
  const [businessProfile, setBusinessProfile] = useState(null);
  const [receiptBusyId, setReceiptBusyId] = useState(null);
  const [returnSale, setReturnSale] = useState(null);
  const [returnLineIndex, setReturnLineIndex] = useState(0);
  const [returnQuantity, setReturnQuantity] = useState('1');
  const [returnReason, setReturnReason] = useState('');
  const [returning, setReturning] = useState(false);
  const [transactionQuery, setTransactionQuery] = useState('');
  const [transactionFilter, setTransactionFilter] = useState('All');

  const loadData = useCallback(async () => {
    const [savedSales, savedProducts, savedCustomers, profile, savedDebtPayments] = await Promise.all([getLocalSales(), getLocalProducts(), getLocalCustomers(), getBusinessProfile(), getLocalDebtPayments()]);
    setBusinessProfile(profile);
    setSales(savedSales);
    setProducts(savedProducts);
    setCustomers(savedCustomers);
    setDebtPayments(savedDebtPayments);
  }, []);
  useFocusEffect(useCallback(() => { loadData(); }, [loadData]));

  const handleBarcodeScanned = value => {
    const code = String(value || '').trim();
    const product = products.find(item => String(item.barcode || '').trim() === code);
    setScannerVisible(false);
    if (!product) return Alert.alert('Product not found', 'No product on this device matches that barcode. Add the product in Stock and save its barcode first.');
    setSelectedId(product.id);
    setQuantity('1');
    Alert.alert('Product found', product.name + ' selected. Set the quantity, then tap Add item.');
  };

  const addItem = () => {
    const product = products.find(item => item.id === selectedId);
    const qty = Number(quantity);
    if (!product) return Alert.alert('Select a product', 'Add products in Stock before recording a product sale.');
    if (!Number.isFinite(qty) || qty <= 0) return Alert.alert('Invalid quantity', 'Enter a quantity greater than zero.');
    if (Math.abs(qty * 1000 - Math.round(qty * 1000)) > 0.000001) return Alert.alert('Too many decimal places', 'Stock quantities can have up to 3 decimal places.');
    const unitPrice = Number(product.sellingPrice);
    if (!Number.isFinite(unitPrice) || unitPrice < 0) return Alert.alert('Invalid product price', 'Update this product selling price in Stock before recording a sale.');
    const alreadyInCart = cart.filter(line => line.productId === product.id).reduce((sum, line) => sum + line.quantity, 0);
    if (alreadyInCart + qty > Number(product.quantity || 0)) {
      return Alert.alert('Not enough stock', `Only ${product.quantity} ${product.unit || ''} of ${product.name} are available.`);
    }
    setCart(current => [...current, {
      productId: product.id,
      productName: product.name,
      unit: product.unit || 'piece',
      quantity: qty,
      unitPrice,
      lineTotal: Number((qty * unitPrice).toFixed(2))
    }]);
    setQuantity('1');
  };

  const removeItem = index => setCart(current => current.filter((_, i) => i !== index));
  const total = cart.reduce((sum, line) => sum + line.lineTotal, 0);

  const submitSale = async () => {
    if (saleSubmitLock.current) return;
    if (cart.length === 0) return Alert.alert('Cart is empty', 'Select a product and add it to this sale.');
    if (!METHODS.includes(method)) return Alert.alert('Invalid payment method', 'Choose Cash, MoMo or Credit.');
    if (method === 'Credit' && !customer.trim()) return Alert.alert('Customer name required', 'Add the name of the customer who is buying on credit.');
    saleSubmitLock.current = true;
    setSaving(true);
    try {
      const sale = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
        amount: Number(total.toFixed(2)),
        total: Number(total.toFixed(2)),
        items: cart,
        paymentMethod: method,
        customerName: method === 'Credit' ? (customers.find(item => item.id === selectedCustomerId)?.name || customer.trim()) : '',
        customerId: method === 'Credit' ? selectedCustomerId || null : null,
        note: note.trim(),
        createdAt: new Date().toISOString(),
        syncStatus: 'pending'
      };
      const result = await recordSaleWithStock(sale);
      setSales(result.sales);
      setProducts(result.products);
      setCart([]);
      setCustomer('');
      setSelectedCustomerId('');
      setNote('');
      setMethod('Cash');
      Alert.alert('Sale saved', `GH₵ ${money(total)} recorded. Stock has been deducted on this device.`);
    } catch (error) {
      Alert.alert('Sale not saved', error.message || 'Please try again. No sale was confirmed.');
      await loadData();
    } finally {
      saleSubmitLock.current = false;
      setSaving(false);
    }
  };

  const recordedTotal = sales.reduce((sum, sale) => sum + Number(sale.total ?? sale.amount ?? 0) - (sale.returns || []).reduce((returned, item) => returned + Number(item.refundAmount || 0), 0), 0);
  const filteredSales = sales.filter(sale => {
    const matchesMethod = transactionFilter === 'All' || sale.paymentMethod === transactionFilter;
    const query = transactionQuery.trim().toLowerCase();
    const searchable = [sale.paymentMethod, sale.customerName, sale.note, ...(sale.items || []).map(item => item.productName)].join(' ').toLowerCase();
    return matchesMethod && (!query || searchable.includes(query));
  });

  const openReturn = sale => { setReturnSale(sale); setReturnLineIndex(0); setReturnQuantity('1'); setReturnReason(''); };

  const submitReturn = async () => {
    if (!returnSale || returnSubmitLock.current) return;
    returnSubmitLock.current = true;
    setReturning(true);
    try {
      const result = await recordSaleReturn(returnSale.id, returnLineIndex, returnQuantity, returnReason);
      setSales(current => current.map(item => String(item.id) === String(returnSale.id) ? result.sale : item));
      setProducts(result.products);
      setReturnSale(null);
      Alert.alert('Return recorded', 'GH₵ ' + money(result.returnRecord.refundAmount) + (result.returnRecord.refundMethod === 'credit_adjustment' ? ' deducted from the customer debt.' : ' recorded as a refund due.') + ' Stock has been restored.');
    } catch (error) { Alert.alert('Return not recorded', error.message || 'Please try again.'); }
    finally { returnSubmitLock.current = false; setReturning(false); }
  };

  const handleReceipt = async (sale, action) => {
    setReceiptBusyId(String(sale.id));
    try {
      const settlement = getSaleSettlement(sale, sales, debtPayments);
      const html = buildReceiptHtml({ ...sale, ...settlement }, businessProfile || {});
      if (action === 'print') await Print.printAsync({ html });
      else {
        const file = await Print.printToFileAsync({ html });
        if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this device. You can use Print instead.');
        await Sharing.shareAsync(file.uri, { mimeType: 'application/pdf', dialogTitle: 'Share Adwuma Track receipt', UTI: 'com.adobe.pdf' });
      }
    } catch (error) { Alert.alert('Receipt not ready', error.message || 'Please try again.'); }
    finally { setReceiptBusyId(null); }
  };

  const syncSales = async () => {
    setSyncing(true);
    try {
      const result = await syncLocalSales();
      await loadData();
      Alert.alert('Sales sync complete', `${result.syncedCount} sales uploaded for ${result.businessName}.`);
    } catch (error) {
      Alert.alert('Sales not fully synced', error.message || 'Check your connection and cloud business setup, then try again.');
      await loadData();
    } finally { setSyncing(false); }
  };

  return (
    <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <Modal visible={!!returnSale} transparent animationType="slide" onRequestClose={() => setReturnSale(null)}>
          <KeyboardAvoidingView style={styles.modalShade} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}><ScrollView style={styles.returnModal} contentContainerStyle={styles.returnModalContent} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
            <Text style={styles.cardTitle}>Record a sales return</Text>
            <Text style={styles.returnHint}>Choose the item and quantity being returned. Stock is restored on this device; see the note below for refund and cloud-sync limits.</Text>
            {returnSale?.items?.map((line, index) => {
              const already = (returnSale.returns || []).filter(item => Number(item.lineIndex) === index).reduce((sum, item) => sum + Number(item.quantity || 0), 0);
              const remaining = Math.max(0, Number(line.quantity || 0) - already);
              return <Pressable key={index} disabled={remaining <= 0} onPress={() => { setReturnLineIndex(index); setReturnQuantity('1'); }} style={[styles.returnChoice, returnLineIndex === index && styles.returnChoiceActive, remaining <= 0 && styles.returnChoiceDisabled]}>
                <View style={{ flex: 1 }}><Text style={styles.returnChoiceName}>{line.productName || 'Item'}</Text><Text style={styles.returnHint}>{remaining} {line.unit || ''} eligible · GH₵ {money(line.unitPrice)} each</Text></View>
                <Ionicons name={returnLineIndex === index ? 'radio-button-on' : 'radio-button-off'} size={19} color={GREEN} />
              </Pressable>;
            })}
            <Text style={styles.label}>QUANTITY TO RETURN</Text>
            <TextInput value={returnQuantity} onChangeText={setReturnQuantity} keyboardType="decimal-pad" style={styles.input} placeholder="1" />
            <Text style={styles.label}>REASON (OPTIONAL)</Text>
            <TextInput value={returnReason} onChangeText={setReturnReason} style={styles.input} placeholder="e.g. Damaged item" />
            <View style={styles.returnActions}>
              <Pressable style={styles.cancelReturn} onPress={() => setReturnSale(null)}><Text style={styles.cancelReturnText}>Cancel</Text></Pressable>
              <Pressable disabled={returning} style={[styles.confirmReturn, returning && styles.disabled]} onPress={submitReturn}><Text style={styles.confirmReturnText}>{returning ? 'Recording…' : 'Confirm return'}</Text></Pressable>
            </View>
            <Text style={styles.returnFoot}>Cash/MoMo returns are recorded as refunds due; credit returns reduce the customer's outstanding debt. Cloud return syncing is not enabled yet.</Text>
          </ScrollView></KeyboardAvoidingView>
        </Modal>
        <BarcodeScannerModal visible={scannerVisible} onClose={() => setScannerVisible(false)} onScanned={handleBarcodeScanned} title="Scan product for sale" />
        <View style={styles.header}>
          <View><Text style={styles.eyebrow}>DAILY RECORDS</Text><Text style={styles.title}>Sales & transactions</Text><Text style={styles.subtitle}>Choose products. Stock reduces when a sale is saved.</Text></View>
          <View style={styles.headerIcon}><Ionicons name="receipt-outline" size={24} color={GREEN} /></View>
        </View>

        <View style={styles.summary}>
          <Text style={styles.summaryLabel}>Recorded sales on this device</Text>
          <Text style={styles.summaryValue}>GH₵ {money(recordedTotal)}</Text>
          <Text style={styles.summaryFoot}>{sales.length} transactions · Local records</Text>
        </View>

        <Pressable disabled={syncing} onPress={syncSales} style={[styles.syncButton, syncing && styles.disabled]}><Ionicons name="cloud-upload-outline" size={18} color={DARK} /><Text style={styles.syncButtonText}>{syncing ? 'Syncing sales…' : 'Sync sales to cloud'}</Text></Pressable>

        <View style={styles.formCard}>
          <Text style={styles.cardTitle}>Build your sale</Text>
          <View style={styles.productPickerHeader}>
            <Text style={styles.label}>SELECT PRODUCT</Text>
            <Pressable onPress={() => setScannerVisible(true)} style={styles.scanButton}><Ionicons name="barcode-outline" size={18} color={DARK} /><Text style={styles.scanButtonText}>Scan barcode</Text></Pressable>
          </View>
          {products.length === 0 ? <Text style={styles.emptyHint}>No products yet. Add products in the Stock tab first.</Text> : (
            <View style={styles.productChoices}>
              {products.map(product => {
                const active = selectedId === product.id;
                const unavailable = Number(product.quantity || 0) <= 0;
                return <Pressable key={product.id} disabled={unavailable} onPress={() => setSelectedId(product.id)} style={[styles.productChoice, active && styles.productChoiceActive, unavailable && styles.productUnavailable]}>
                  <Text style={[styles.choiceName, active && styles.choiceNameActive]}>{product.name}</Text>
                  <Text style={styles.choiceMeta}>GH₵ {money(product.sellingPrice)} · {product.quantity} {product.unit || 'piece'}</Text>
                </Pressable>;
              })}
            </View>
          )}
          <View style={styles.addRow}>
            <View style={{ flex: 1 }}><Text style={styles.label}>QUANTITY</Text><TextInput value={quantity} onChangeText={setQuantity} keyboardType="decimal-pad" style={styles.input} placeholder="1" /></View>
            <Pressable onPress={addItem} style={styles.addItemButton}><Ionicons name="add" size={19} color="#FFFFFF" /><Text style={styles.addItemText}>Add item</Text></Pressable>
          </View>

          <Text style={styles.label}>SALE ITEMS</Text>
          {cart.length === 0 ? <Text style={styles.emptyHint}>Your selected products will appear here.</Text> : cart.map((line, index) => <View key={index} style={styles.cartLine}>
            <View style={{ flex: 1 }}><Text style={styles.cartName}>{line.productName}</Text><Text style={styles.cartMeta}>{line.quantity} {line.unit} × GH₵ {money(line.unitPrice)}</Text></View>
            <Text style={styles.cartPrice}>GH₵ {money(line.lineTotal)}</Text>
            <Pressable onPress={() => removeItem(index)} style={styles.removeButton}><Ionicons name="close" size={17} color="#A43D3D" /></Pressable>
          </View>)}
          <View style={styles.totalRow}><Text style={styles.totalLabel}>TOTAL</Text><Text style={styles.totalValue}>GH₵ {money(total)}</Text></View>

          <Text style={styles.label}>PAYMENT METHOD</Text>
          <View style={styles.methods}>{METHODS.map(item => <Pressable key={item} onPress={() => setMethod(item)} style={[styles.method, method === item && styles.methodActive]}><Text style={[styles.methodText, method === item && styles.methodTextActive]}>{item}</Text></Pressable>)}</View>
          {method === 'Credit' && <><Text style={styles.label}>REGISTERED CUSTOMER (OPTIONAL)</Text>{customers.length > 0 && <View style={styles.productChoices}>{customers.map(item => <Pressable key={item.id} onPress={() => { setSelectedCustomerId(item.id); setCustomer(item.name); }} style={[styles.productChoice, selectedCustomerId === item.id && styles.productChoiceActive]}><Text style={[styles.choiceName, selectedCustomerId === item.id && styles.choiceNameActive]}>{item.name}</Text><Text style={styles.choiceMeta}>{item.phone || 'No phone number'}</Text></Pressable>)}</View>}<Text style={styles.label}>CUSTOMER NAME</Text><TextInput value={customer} onChangeText={value => { setCustomer(value); if (customers.find(item => item.id === selectedCustomerId)?.name !== value) setSelectedCustomerId(''); }} placeholder="Who owes this amount?" style={styles.input} placeholderTextColor="#A0AAA4" /></>}
          <Text style={styles.label}>NOTE (OPTIONAL)</Text><TextInput value={note} onChangeText={setNote} placeholder="Add a short description" maxLength={240} style={styles.input} placeholderTextColor="#A0AAA4" />
          <Pressable disabled={saving || cart.length === 0} onPress={submitSale} style={[styles.saveButton, (saving || cart.length === 0) && styles.disabled]}><Ionicons name="checkmark-circle-outline" size={19} color="#FFFFFF" /><Text style={styles.saveText}>{saving ? 'Saving...' : 'Save sale & update stock'}</Text></Pressable>
          <Text style={styles.offlineHint}><Ionicons name="cloud-offline-outline" size={13} color={DARK} /> Sales are saved locally first. Sync when you are online.</Text>
        </View>

        <View style={styles.transactionHeading}><View><Text style={[styles.cardTitle, { marginTop: 24 }]}>Recent transactions</Text><Text style={styles.transactionCount}>{filteredSales.length} of {sales.length} records</Text></View></View>
        {sales.length > 0 && <>
          <View style={styles.searchWrap}><Ionicons name="search-outline" size={18} color="#849188" /><TextInput value={transactionQuery} onChangeText={setTransactionQuery} placeholder="Search customer, product or note" placeholderTextColor="#9AA69E" style={styles.searchInput} /><Pressable accessibilityRole="button" accessibilityLabel="Clear transaction search" onPress={() => setTransactionQuery('')}><Ionicons name="close-circle" size={17} color="#9AA69E" /></Pressable></View>
          <View style={styles.filterRow}>{['All', ...METHODS].map(item => <Pressable key={item} onPress={() => setTransactionFilter(item)} style={[styles.filterChip, transactionFilter === item && styles.filterChipActive]}><Text style={[styles.filterText, transactionFilter === item && styles.filterTextActive]}>{item}</Text></Pressable>)}</View>
        </>}
        {sales.length === 0 ? <View style={styles.empty}><Ionicons name="file-tray-outline" size={28} color="#8AA194" /><Text style={styles.emptyTitle}>No sales recorded yet</Text><Text style={styles.emptyText}>Your saved sales will appear here.</Text></View> : filteredSales.length === 0 ? <View style={styles.empty}><Ionicons name="search-outline" size={25} color="#8AA194" /><Text style={styles.emptyTitle}>No matching transactions</Text><Text style={styles.emptyText}>Try another search or payment filter.</Text><Pressable onPress={() => { setTransactionQuery(''); setTransactionFilter('All'); }} style={styles.clearFilters}><Text style={styles.clearFiltersText}>Clear filters</Text></Pressable></View> : filteredSales.map(sale => <View key={sale.id} style={styles.saleRow}>
          <View style={styles.saleIcon}><Ionicons name={sale.paymentMethod === 'Credit' ? 'time-outline' : sale.paymentMethod === 'MoMo' ? 'phone-portrait-outline' : 'cash-outline'} size={19} color={GREEN} /></View>
          <View style={styles.saleInfo}><Text style={styles.saleMethod}>{sale.paymentMethod}{sale.customerName ? ' · ' + sale.customerName : ''}</Text><Text style={styles.saleDate}>{new Date(sale.createdAt).toLocaleString()}</Text><Text style={styles.pending}>{sale.items?.length || 0} product lines · {sale.cloudSynced ? 'Synced to cloud' : 'Pending cloud sync'}</Text>
            <View style={styles.receiptActions}>
              <Pressable onPress={() => openReturn(sale)} style={styles.receiptButton}><Ionicons name="return-down-back-outline" size={13} color={DARK} /><Text style={styles.receiptButtonText}>Return items</Text></Pressable>
              <Pressable disabled={receiptBusyId === String(sale.id)} onPress={() => handleReceipt(sale, 'share')} style={styles.receiptButton}><Ionicons name="share-outline" size={13} color={DARK} /><Text style={styles.receiptButtonText}>{receiptBusyId === String(sale.id) ? 'Preparing…' : 'Share PDF'}</Text></Pressable>
              <Pressable disabled={receiptBusyId === String(sale.id)} onPress={() => handleReceipt(sale, 'print')} style={styles.receiptButton}><Ionicons name="print-outline" size={13} color={DARK} /><Text style={styles.receiptButtonText}>Print</Text></Pressable>
            </View>
          </View>
          <Text style={styles.saleAmount}>GH₵ {money(Number(sale.total ?? sale.amount) - (sale.returns || []).reduce((sum, item) => sum + Number(item.refundAmount || 0), 0))}</Text>
        </View>)}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F7FAF7' }, content: { padding: 18, paddingBottom: 36 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 },
  eyebrow: { color: GREEN, fontSize: 10, fontWeight: '800', letterSpacing: 1 }, title: { color: DARK, fontSize: 23, fontWeight: '800', marginTop: 5 }, subtitle: { color: '#718078', fontSize: 12, marginTop: 5, maxWidth: 245 },
  headerIcon: { width: 46, height: 46, borderRadius: 15, backgroundColor: '#E8F5E9', alignItems: 'center', justifyContent: 'center' },
  summary: { backgroundColor: DARK, borderRadius: 17, padding: 18, marginBottom: 12 },
  syncButton: { backgroundColor: '#E8F5E9', borderWidth: 1, borderColor: '#CBE7D2', borderRadius: 12, padding: 13, marginBottom: 15, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8 },
  syncButtonText: { color: DARK, fontSize: 12, fontWeight: '800' }, summaryLabel: { color: '#C4E8D1', fontSize: 11, fontWeight: '600' }, summaryValue: { color: '#FFFFFF', fontSize: 26, fontWeight: '800', marginTop: 7 }, summaryFoot: { color: '#C4E8D1', fontSize: 11, marginTop: 5 },
  formCard: { backgroundColor: '#FFFFFF', borderRadius: 17, padding: 16, borderWidth: 1, borderColor: '#E6EEE8' }, cardTitle: { color: DARK, fontSize: 16, fontWeight: '800' },
  label: { color: '#68766E', fontSize: 10, fontWeight: '800', letterSpacing: 0.6, marginTop: 17, marginBottom: 8 },
  productPickerHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  scanButton: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#E8F5E9', borderRadius: 10, paddingHorizontal: 11, paddingVertical: 9 }, scanButtonText: { color: DARK, fontSize: 10, fontWeight: '800' },
  productChoices: { gap: 8 }, productChoice: { borderWidth: 1, borderColor: '#DCE8DF', borderRadius: 11, padding: 11 }, productChoiceActive: { borderColor: GREEN, backgroundColor: '#E8F5E9' }, productUnavailable: { opacity: 0.4 }, choiceName: { color: DARK, fontSize: 12, fontWeight: '800' }, choiceNameActive: { color: DARK }, choiceMeta: { color: '#718078', fontSize: 10, marginTop: 4 },
  addRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 }, input: { borderWidth: 1, borderColor: '#DCE8DF', borderRadius: 12, padding: 13, color: DARK, fontSize: 14 }, addItemButton: { backgroundColor: DARK, borderRadius: 11, paddingHorizontal: 15, paddingVertical: 14, flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 1 }, addItemText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  emptyHint: { color: '#89958D', fontSize: 11, paddingVertical: 8 }, cartLine: { flexDirection: 'row', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderColor: '#EEF2EF', gap: 8 }, cartName: { color: DARK, fontSize: 12, fontWeight: '800' }, cartMeta: { color: '#849188', fontSize: 10, marginTop: 3 }, cartPrice: { color: DARK, fontSize: 11, fontWeight: '800' }, removeButton: { padding: 6 }, totalRow: { flexDirection: 'row', justifyContent: 'space-between', paddingTop: 14 }, totalLabel: { color: '#68766E', fontSize: 11, fontWeight: '800' }, totalValue: { color: DARK, fontSize: 18, fontWeight: '900' },
  methods: { flexDirection: 'row', gap: 8 }, method: { flex: 1, borderWidth: 1, borderColor: '#DCE8DF', borderRadius: 11, paddingVertical: 12, alignItems: 'center' }, methodActive: { backgroundColor: '#E8F5E9', borderColor: GREEN }, methodText: { color: '#66746B', fontWeight: '700', fontSize: 12 }, methodTextActive: { color: DARK },
  saveButton: { backgroundColor: GREEN, borderRadius: 12, padding: 15, marginTop: 20, flexDirection: 'row', gap: 8, justifyContent: 'center', alignItems: 'center' }, saveText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' }, disabled: { opacity: 0.5 }, offlineHint: { color: '#63766A', fontSize: 10, textAlign: 'center', marginTop: 12 },
  empty: { backgroundColor: '#FFFFFF', borderRadius: 15, padding: 24, alignItems: 'center', borderWidth: 1, borderColor: '#E6EEE8' }, emptyTitle: { color: DARK, fontSize: 14, fontWeight: '800', marginTop: 10 }, emptyText: { color: '#849188', fontSize: 11, marginTop: 5 },
  transactionHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 10 }, transactionCount: { color: '#849188', fontSize: 10, marginTop: 4 }, searchWrap: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E1EAE3', borderRadius: 12, paddingHorizontal: 12, marginBottom: 10 }, searchInput: { flex: 1, minHeight: 44, color: DARK, fontSize: 12 }, filterRow: { flexDirection: 'row', gap: 7, marginBottom: 12 }, filterChip: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: '#DCE8DF', backgroundColor: '#FFFFFF' }, filterChipActive: { backgroundColor: '#E8F5E9', borderColor: GREEN }, filterText: { color: '#68766E', fontSize: 10, fontWeight: '700' }, filterTextActive: { color: DARK }, clearFilters: { marginTop: 12, padding: 9 }, clearFiltersText: { color: GREEN, fontSize: 11, fontWeight: '800' },
  saleRow: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 13, marginBottom: 9, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#E6EEE8' }, saleIcon: { width: 39, height: 39, borderRadius: 12, backgroundColor: '#E8F5E9', alignItems: 'center', justifyContent: 'center', marginRight: 10 }, modalShade: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' }, returnModal: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 22, borderTopRightRadius: 22, maxHeight: '88%', width: '100%' }, returnModalContent: { padding: 20 }, returnHint: { color: '#718078', fontSize: 10, marginTop: 5, lineHeight: 15 }, returnChoice: { flexDirection: 'row', alignItems: 'center', padding: 11, borderWidth: 1, borderColor: '#DCE8DF', borderRadius: 10, marginTop: 8 }, returnChoiceActive: { borderColor: GREEN, backgroundColor: '#E8F5E9' }, returnChoiceDisabled: { opacity: 0.4 }, returnChoiceName: { color: DARK, fontSize: 12, fontWeight: '800' }, returnActions: { flexDirection: 'row', gap: 9, marginTop: 17 }, cancelReturn: { flex: 1, padding: 13, borderRadius: 10, backgroundColor: '#EDF2EE', alignItems: 'center' }, cancelReturnText: { color: DARK, fontWeight: '800', fontSize: 12 }, confirmReturn: { flex: 1, padding: 13, borderRadius: 10, backgroundColor: GREEN, alignItems: 'center' }, confirmReturnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 12 }, returnFoot: { color: '#9A762B', fontSize: 9, marginTop: 12, lineHeight: 14 }, saleInfo: { flex: 1 }, receiptActions: { flexDirection: 'row', gap: 7, marginTop: 7, flexWrap: 'wrap' }, receiptButton: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#E8F5E9', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6 }, receiptButtonText: { color: DARK, fontSize: 9, fontWeight: '800' }, saleMethod: { color: DARK, fontSize: 12, fontWeight: '800' }, saleDate: { color: '#849188', fontSize: 10, marginTop: 3 }, pending: { color: '#A07820', fontSize: 9, marginTop: 3 }, saleAmount: { color: DARK, fontSize: 13, fontWeight: '800', marginLeft: 6 }
});
