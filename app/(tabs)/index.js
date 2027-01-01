import { useCallback, useState } from 'react';
import { ScrollView, View, Text, StyleSheet, Pressable, Image } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { getLocalSales } from '../../utils/sales';
import { getLocalProducts } from '../../utils/inventory';
import { getLocalExpenses } from '../../utils/expenses';
import { getLocalDebtPayments, getDebtorBalances } from '../../utils/debts';
import { getBusinessProfile } from '../../utils/business';
import { getLocalSuppliers, getLocalSupplierPayments, getSupplierBalances } from '../../utils/suppliers';
import { getLocalPurchases } from '../../utils/purchases';

const GREEN = '#00A651';
const DARK = '#0A4D2E';
function money(value) { return Number(value || 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
function Metric({ label, value, note, icon }) {
  return <View style={styles.metric}><View style={styles.metricTop}><Text style={styles.metricLabel}>{label}</Text><Ionicons name={icon} size={18} color={GREEN} /></View><Text style={styles.metricValue}>{value}</Text><Text style={styles.metricNote}>{note}</Text></View>;
}
function Action({ label, icon, onPress }) {
  return <Pressable style={styles.action} onPress={onPress}><View style={styles.actionIcon}><Ionicons name={icon} size={21} color={GREEN} /></View><Text style={styles.actionText}>{label}</Text></Pressable>;
}
export default function HomeScreen() {
  const router = useRouter();
  const [sales, setSales] = useState([]);
  const [products, setProducts] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [debtPayments, setDebtPayments] = useState([]);
  const [business, setBusiness] = useState({ name: 'My Business', type: '', location: '' });
  const [supplierDue, setSupplierDue] = useState(0);
  useFocusEffect(useCallback(() => {
    getLocalSales().then(setSales);
    getLocalProducts().then(setProducts);
    getLocalExpenses().then(setExpenses);
    getLocalDebtPayments().then(setDebtPayments);
    getBusinessProfile().then(setBusiness);
    Promise.all([getLocalSuppliers(), getLocalPurchases(), getLocalSupplierPayments()]).then(([suppliers, purchases, supplierPayments]) => {
      setSupplierDue(getSupplierBalances(suppliers, purchases, supplierPayments).reduce((sum, item) => sum + item.balance, 0));
    });
  }, []));
  const today = new Date().toDateString();
  const todaysSales = sales.filter(sale => new Date(sale.createdAt).toDateString() === today);
  const todayTotal = todaysSales.reduce((sum, sale) => sum + Number(sale.total ?? sale.amount ?? 0) - (sale.returns || []).reduce((returned, item) => returned + Number(item.refundAmount || 0), 0), 0);
  const outstandingTotal = getDebtorBalances(sales, debtPayments).reduce((sum, debtor) => sum + debtor.balance, 0);
  const todayExpenses = expenses.filter(item => new Date(item.createdAt).toDateString() === today);
  const expenseTotal = todayExpenses.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const todayCostOfGoods = todaysSales.reduce((sum, sale) => {
    const soldCost = (sale.items || []).reduce((lineSum, line) => lineSum + Number(line.costTotal ?? (Number(line.quantity || 0) * Number(line.unitCost || 0))), 0);
    const returnedCost = (sale.returns || []).reduce((sumReturned, item) => sumReturned + Number(item.quantity || 0) * Number(sale.items?.[Number(item.lineIndex)]?.unitCost || 0), 0);
    return sum + Math.max(0, soldCost - returnedCost);
  }, 0);
  const estimatedProfit = todayTotal - todayCostOfGoods - expenseTotal;
  const lowStock = products.filter(p => Number(p.quantity || 0) <= Number(p.lowStockThreshold || 0)).length;
  return <ScrollView style={styles.page} contentContainerStyle={styles.content}>
    <View style={styles.header}><View><Text style={styles.eyebrow}>YOUR BUSINESS. YOUR MONEY.</Text><Text style={styles.heading}>Good day 👋</Text><Text style={styles.subheading}>Here is your business overview.</Text></View><Pressable style={styles.avatar}><Ionicons name="notifications-outline" size={22} color={DARK} /></Pressable></View>
    <View style={styles.businessCard}><View><Text style={styles.businessCaption}>CURRENT BUSINESS</Text><Text style={styles.businessName}>{business.name || 'My Business'}</Text><Text style={styles.businessHint}>{business.type || business.location || 'Your business overview'}</Text></View><View style={styles.businessMark}><Ionicons name="storefront-outline" size={25} color="#FFFFFF" /></View></View>
    <View style={styles.marketBanner}>
      <Image
        source={{ uri: 'https://images.unsplash.com/photo-1768734831381-39336657aae9?auto=format&fit=crop&fm=jpg&ixid=NHwxMjA3fDA%3D&ixlib=rb-4.1.0&q=60&w=3000' }}
        style={StyleSheet.absoluteFillObject}
        resizeMode="cover"
        accessibilityLabel="Market scene representing Ghanaian traders"
      />
      <View style={styles.marketOverlay}><Text style={styles.marketEyebrow}>BUILT FOR GHANAIAN TRADERS</Text><Text style={styles.marketTitle}>A clearer view of your shop.</Text><Text style={styles.marketCopy}>Keep sales, stock and customer debts in one place.</Text></View>
    </View>
    <View style={styles.sectionHeading}><Text style={styles.sectionTitle}>Business overview</Text><Text style={styles.period}>Today</Text></View>
    <View style={styles.metrics}>
      <Metric label="Sales" value={`GH₵ ${money(todayTotal)}`} note={`${todaysSales.length} transactions`} icon="trending-up-outline" />
      <Metric label="Expenses" value={`GH₵ ${money(expenseTotal)}`} note={`${todayExpenses.length} records today`} icon="wallet-outline" />
      <Metric label="Estimated profit" value={`GH₵ ${money(estimatedProfit)}`} note="Net sales − returned stock cost − expenses" icon="analytics-outline" />
      <Metric label="Outstanding debts" value={`GH₵ ${money(outstandingTotal)}`} note="Credit sales less repayments" icon="people-outline" />
      <Metric label="Supplier payables" value={`GH₵ ${money(supplierDue)}`} note="What your business still owes suppliers" icon="business-outline" />
      <Metric label="Low-stock products" value={String(lowStock)} note={`${products.length} products recorded`} icon="cube-outline" />
    </View>
    <Text style={styles.sectionTitle}>Quick actions</Text><View style={styles.actions}>
      <Action label="Record a sale" icon="add-circle-outline" onPress={() => router.push('/(tabs)/transactions')} />
      <Action label="Add product" icon="cube-outline" onPress={() => router.push('/(tabs)/inventory')} />
      <Action label="Record expense" icon="wallet-outline" onPress={() => router.push('/(tabs)/expenses')} />
      <Action label="View debtors" icon="people-outline" onPress={() => router.push('/(tabs)/debtors')} />
      <Action label="Customers" icon="person-add-outline" onPress={() => router.push('/(tabs)/customers')} />
      <Action label="Suppliers & payables" icon="business-outline" onPress={() => router.push('/(tabs)/suppliers')} />
      <Action label="Manage branches" icon="git-branch-outline" onPress={() => router.push('/(tabs)/branches')} />
      <Action label="Transfer stock" icon="swap-horizontal-outline" onPress={() => router.push('/(tabs)/transfers')} />
      <Action label="Sync Center" icon="cloud-upload-outline" onPress={() => router.push('/(tabs)/sync')} />
      <Action label="System health" icon="pulse-outline" onPress={() => router.push('/(tabs)/health')} />
      <Action label="Acceptance testing" icon="clipboard-check-outline" onPress={() => router.push('/(tabs)/acceptance')} />
      <Action label="Business profile" icon="storefront-outline" onPress={() => router.push('/(tabs)/profile')} />
      <Action label="Reports & analytics" icon="bar-chart-outline" onPress={() => router.push('/(tabs)/reports')} />
      <Action label="Activity log" icon="time-outline" onPress={() => router.push('/(tabs)/activity')} />
      <Action label="Team management" icon="people-circle-outline" onPress={() => router.push('/(tabs)/team')} />
    </View>
    <View style={styles.emptyCard}><View style={styles.emptyIcon}><Ionicons name="bar-chart-outline" size={26} color={GREEN} /></View><Text style={styles.emptyTitle}>Build a clearer picture of your business</Text><Text style={styles.emptyText}>Record sales and expenses consistently. Estimated profit uses saved product costs where available; it is not yet a full accounting statement.</Text><Text style={styles.offlineNote}><Ionicons name="cloud-offline-outline" size={14} color={DARK} /> Sales and stock are stored on this device for now</Text></View>
    <Text style={styles.footer}>Adwuma Track · Your Business. Your Money. Your Growth.</Text>
  </ScrollView>;
}
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F7FAF7' }, content: { padding: 20, paddingTop: 24, paddingBottom: 32 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 22 }, eyebrow: { color: GREEN, fontSize: 10, fontWeight: '800', letterSpacing: 1 }, heading: { color: DARK, fontSize: 27, fontWeight: '800', marginTop: 5 }, subheading: { color: '#718078', fontSize: 13, marginTop: 4 }, avatar: { width: 44, height: 44, borderRadius: 15, backgroundColor: '#E8F5E9', alignItems: 'center', justifyContent: 'center' },
  businessCard: { backgroundColor: DARK, borderRadius: 18, padding: 19, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 25 }, businessCaption: { color: '#BDE8CE', fontSize: 10, fontWeight: '700', letterSpacing: 1 }, businessName: { color: '#FFFFFF', fontSize: 21, fontWeight: '800', marginTop: 5 }, businessHint: { color: '#D1E9DA', fontSize: 11, marginTop: 5 }, businessMark: { width: 48, height: 48, borderRadius: 15, backgroundColor: '#167A49', alignItems: 'center', justifyContent: 'center' },
  marketBanner: { height: 142, borderRadius: 18, overflow: 'hidden', marginBottom: 23, justifyContent: 'flex-end', backgroundColor: DARK }, marketOverlay: { flex: 1, justifyContent: 'flex-end', padding: 16, backgroundColor: 'rgba(5, 42, 24, 0.56)' }, marketEyebrow: { color: '#D3F2DE', fontSize: 9, fontWeight: '900', letterSpacing: 1 }, marketTitle: { color: '#FFFFFF', fontSize: 20, fontWeight: '900', marginTop: 5 }, marketCopy: { color: '#F0F8F2', fontSize: 11, marginTop: 4 },
  sectionHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }, sectionTitle: { color: DARK, fontSize: 16, fontWeight: '800', marginBottom: 12 }, period: { color: GREEN, fontSize: 12, fontWeight: '700', marginBottom: 12 }, metrics: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 23 },
  metric: { width: '48.2%', backgroundColor: '#FFFFFF', borderRadius: 16, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: '#E8EFE9' }, metricTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }, metricLabel: { color: '#68766E', fontSize: 11, fontWeight: '600' }, metricValue: { color: DARK, fontSize: 19, fontWeight: '800', marginTop: 12 }, metricNote: { color: '#8A968F', fontSize: 10, marginTop: 5 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 22 }, action: { width: '48.2%', backgroundColor: '#FFFFFF', borderRadius: 14, padding: 13, flexDirection: 'row', alignItems: 'center', marginBottom: 10, borderWidth: 1, borderColor: '#E8EFE9' }, actionIcon: { width: 36, height: 36, borderRadius: 11, backgroundColor: '#E8F5E9', alignItems: 'center', justifyContent: 'center', marginRight: 9 }, actionText: { color: DARK, fontSize: 12, fontWeight: '700', flexShrink: 1 },
  emptyCard: { backgroundColor: '#E8F5E9', borderRadius: 18, padding: 19, alignItems: 'center' }, emptyIcon: { width: 48, height: 48, borderRadius: 15, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', marginBottom: 11 }, emptyTitle: { color: DARK, fontSize: 15, fontWeight: '800', textAlign: 'center' }, emptyText: { color: '#4F6959', fontSize: 12, lineHeight: 19, textAlign: 'center', marginTop: 8 }, offlineNote: { color: DARK, fontSize: 11, fontWeight: '700', marginTop: 13 }, footer: { color: '#9AA69E', textAlign: 'center', fontSize: 10, marginTop: 20 }
});
