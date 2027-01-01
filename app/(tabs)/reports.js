import { useCallback, useMemo, useState } from 'react';
import { ScrollView, View, Text, StyleSheet, Pressable, ActivityIndicator } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { getLocalSales } from '../../utils/sales';
import { getLocalExpenses } from '../../utils/expenses';
import { getLocalProducts } from '../../utils/inventory';
import { getLocalDebtPayments, getDebtorBalances } from '../../utils/debts';
import { getLocalSuppliers, getLocalSupplierPayments, getSupplierBalances } from '../../utils/suppliers';
import { getLocalPurchases } from '../../utils/purchases';

const GREEN = '#00A651';
const DARK = '#0A4D2E';
const PERIODS = [
  { key: 'today', label: 'Today' },
  { key: 'week', label: '7 days' },
  { key: 'month', label: '30 days' }
];

function money(value) {
  return Number(value || 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function dateValue(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
function saleAmount(sale) {
  const gross = Number(sale.total ?? sale.amount ?? 0);
  const returned = (sale.returns || []).reduce((sum, item) => sum + Number(item.refundAmount || 0), 0);
  return Math.max(0, gross - returned);
}
function saleCost(sale) {
  const soldCost = (sale.items || []).reduce((sum, line) => {
    const cost = Number(line.costTotal ?? (Number(line.quantity || 0) * Number(line.unitCost || 0)));
    return sum + (Number.isFinite(cost) ? cost : 0);
  }, 0);
  const returnedCost = (sale.returns || []).reduce((sum, item) => {
    const line = sale.items?.[Number(item.lineIndex)];
    return sum + Number(item.quantity || 0) * Number(line?.unitCost || 0);
  }, 0);
  return Math.max(0, soldCost - returnedCost);
}
function SectionTitle({ children, detail }) {
  return <View style={styles.sectionHead}><Text style={styles.sectionTitle}>{children}</Text>{detail ? <Text style={styles.sectionDetail}>{detail}</Text> : null}</View>;
}
function MetricCard({ label, value, note, icon, positive }) {
  return <View style={styles.metric}><View style={styles.metricHead}><Text style={styles.metricLabel}>{label}</Text><Ionicons name={icon} size={18} color={GREEN} /></View><Text style={[styles.metricValue, positive === false && styles.negative]}>{value}</Text><Text style={styles.metricNote}>{note}</Text></View>;
}
function BarRow({ label, amount, max, color = GREEN, suffix }) {
  const width = max > 0 ? Math.max(amount > 0 ? 2 : 0, Math.min(100, amount / max * 100)) : 0;
  return <View style={styles.barRow}><View style={styles.barLabelLine}><Text style={styles.barLabel} numberOfLines={1}>{label}</Text><Text style={styles.barValue}>{suffix || `GH₵ ${money(amount)}`}</Text></View><View style={styles.barTrack}><View style={[styles.barFill, { width: `${width}%`, backgroundColor: color }]} /></View></View>;
}

export default function ReportsScreen() {
  const [period, setPeriod] = useState('today');
  const [sales, setSales] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [products, setProducts] = useState([]);
  const [payments, setPayments] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [supplierPayments, setSupplierPayments] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [nextSales, nextExpenses, nextProducts, nextPayments, nextSuppliers, nextPurchases, nextSupplierPayments] = await Promise.all([
        getLocalSales(), getLocalExpenses(), getLocalProducts(), getLocalDebtPayments(), getLocalSuppliers(), getLocalPurchases(), getLocalSupplierPayments()
      ]);
      setSales(nextSales);
      setExpenses(nextExpenses);
      setProducts(nextProducts);
      setPayments(nextPayments);
      setSuppliers(nextSuppliers);
      setPurchases(nextPurchases);
      setSupplierPayments(nextSupplierPayments);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const report = useMemo(() => {
    const now = new Date();
    const start = new Date(now);
    if (period === 'today') start.setHours(0, 0, 0, 0);
    else {
      start.setHours(0, 0, 0, 0);
      start.setDate(start.getDate() - (period === 'week' ? 6 : 29));
    }
    const inRange = value => {
      const date = dateValue(value);
      return date && date >= start && date <= now;
    };
    const rangeSales = sales.filter(item => inRange(item.createdAt));
    const rangeExpenses = expenses.filter(item => inRange(item.createdAt));
    const rangePurchases = purchases.filter(item => inRange(item.createdAt));
    const rangeSupplierPayments = supplierPayments.filter(item => inRange(item.createdAt));
    const totalSales = rangeSales.reduce((sum, item) => sum + saleAmount(item), 0);
    const costOfGoods = rangeSales.reduce((sum, item) => sum + saleCost(item), 0);
    const totalExpenses = rangeExpenses.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const inventoryPurchases = rangePurchases.reduce((sum, item) => sum + Number(item.totalCost || 0), 0);
    const supplierPaymentsTotal = rangeSupplierPayments.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const supplierOutstanding = getSupplierBalances(suppliers, purchases, supplierPayments).reduce((sum, item) => sum + item.balance, 0);
    const grossProfit = totalSales - costOfGoods;
    const netEstimate = grossProfit - totalExpenses;
    const methods = ['Cash', 'MoMo', 'Credit'].map(method => ({
      label: method,
      amount: rangeSales.filter(item => item.paymentMethod === method).reduce((sum, item) => sum + saleAmount(item), 0)
    }));
    const productTotals = new Map();
    for (const sale of rangeSales) {
      for (const line of sale.items || []) {
        const key = line.productId || line.productName || line.name || 'Unknown product';
        const current = productTotals.get(key) || { name: line.productName || line.name || 'Product', quantity: 0, amount: 0 };
        const lineIndex = (sale.items || []).indexOf(line);
        const returnedLines = (sale.returns || []).filter(item => Number(item.lineIndex) === lineIndex);
        const returnedQty = returnedLines.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
        const returnedAmount = returnedLines.reduce((sum, item) => sum + Number(item.refundAmount || 0), 0);
        current.quantity += Math.max(0, Number(line.quantity || 0) - returnedQty);
        current.amount += Math.max(0, Number(line.lineTotal ?? (Number(line.quantity || 0) * Number(line.unitPrice || line.price || 0))) - returnedAmount);
        productTotals.set(key, current);
      }
    }
    const topProducts = Array.from(productTotals.values()).sort((a, b) => b.amount - a.amount).slice(0, 5);
    const debtors = getDebtorBalances(sales, payments);
    const outstanding = debtors.reduce((sum, item) => sum + item.balance, 0);
    const inventoryValue = products.reduce((sum, item) => sum + Number(item.quantity || 0) * Number(item.buyingPrice || 0), 0);
    const expenseCategories = new Map();
    for (const item of rangeExpenses) {
      const key = item.category || 'Other';
      expenseCategories.set(key, (expenseCategories.get(key) || 0) + Number(item.amount || 0));
    }
    const categoryRows = Array.from(expenseCategories, ([label, amount]) => ({ label, amount })).sort((a, b) => b.amount - a.amount);
    return { rangeSales, rangeExpenses, rangePurchases, rangeSupplierPayments, totalSales, costOfGoods, totalExpenses, inventoryPurchases, supplierPaymentsTotal, supplierOutstanding, grossProfit, netEstimate, methods, topProducts, debtors, outstanding, inventoryValue, categoryRows };
  }, [sales, expenses, products, payments, suppliers, purchases, supplierPayments, period]);

  if (loading) return <View style={styles.loading}><ActivityIndicator size="large" color={GREEN} /><Text style={styles.loadingText}>Preparing your reports…</Text></View>;

  return <ScrollView style={styles.page} contentContainerStyle={styles.content}>
    <View style={styles.header}><View><Text style={styles.eyebrow}>KNOW YOUR NUMBERS</Text><Text style={styles.title}>Reports & analytics</Text><Text style={styles.subtitle}>A simple view of how your business is doing.</Text></View><View style={styles.headerIcon}><Ionicons name="bar-chart-outline" size={23} color={DARK} /></View></View>
    <View style={styles.periodPicker}>{PERIODS.map(item => <Pressable key={item.key} onPress={() => setPeriod(item.key)} style={[styles.periodButton, period === item.key && styles.periodActive]}><Text style={[styles.periodText, period === item.key && styles.periodTextActive]}>{item.label}</Text></Pressable>)}</View>
    <Text style={styles.rangeHint}>{period === 'today' ? 'Today so far' : period === 'week' ? 'Last 7 calendar days' : 'Last 30 calendar days'}</Text>
    <View style={styles.metrics}>
      <MetricCard label="Total sales" value={`GH₵ ${money(report.totalSales)}`} note={`${report.rangeSales.length} transactions`} icon="trending-up-outline" />
      <MetricCard label="Cost of goods" value={`GH₵ ${money(report.costOfGoods)}`} note="Saved product cost snapshots" icon="cube-outline" />
      <MetricCard label="Gross profit" value={`GH₵ ${money(report.grossProfit)}`} note="Sales less product cost" icon="wallet-outline" positive={report.grossProfit >= 0} />
      <MetricCard label="Expenses" value={`GH₵ ${money(report.totalExpenses)}`} note={`${report.rangeExpenses.length} expense records`} icon="receipt-outline" />
      <MetricCard label="Estimated net" value={`GH₵ ${money(report.netEstimate)}`} note="Gross profit less expenses" icon="analytics-outline" positive={report.netEstimate >= 0} />
      <MetricCard label="Outstanding debts" value={`GH₵ ${money(report.outstanding)}`} note="All-time unpaid credit sales" icon="people-outline" />
      <MetricCard label="Inventory purchases" value={`GH₵ ${money(report.inventoryPurchases)}`} note={`${report.rangePurchases.length} stock purchases; not double-counted as expenses` } icon="cart-outline" />
      <MetricCard label="Supplier payments" value={`GH₵ ${money(report.supplierPaymentsTotal)}`} note={`${report.rangeSupplierPayments.length} Cash / MoMo payments in period`} icon="wallet-outline" />
      <MetricCard label="Supplier payables" value={`GH₵ ${money(report.supplierOutstanding)}`} note="All-time balance owed to suppliers" icon="business-outline" />
    </View>

    <View style={styles.panel}>
      <SectionTitle detail="By payment method">Sales breakdown</SectionTitle>
      {report.methods.map(item => <BarRow key={item.label} label={item.label} amount={item.amount} max={Math.max(...report.methods.map(row => row.amount), 1)} />)}
      {report.totalSales === 0 ? <Text style={styles.empty}>No sales recorded in this period.</Text> : null}
    </View>

    <View style={styles.panel}>
      <SectionTitle detail="Highest sales value">Top-selling products</SectionTitle>
      {report.topProducts.length ? report.topProducts.map(item => <View key={item.name} style={styles.productRow}><View style={styles.productInfo}><Text style={styles.productName}>{item.name}</Text><Text style={styles.productQty}>{item.quantity} units sold</Text></View><Text style={styles.productAmount}>GH₵ {money(item.amount)}</Text></View>) : <Text style={styles.empty}>Itemised product sales will appear here.</Text>}
    </View>

    <View style={styles.panel}>
      <SectionTitle detail="Where money went">Expenses by category</SectionTitle>
      {report.categoryRows.length ? report.categoryRows.map(item => <BarRow key={item.label} label={item.label} amount={item.amount} max={Math.max(...report.categoryRows.map(row => row.amount), 1)} color="#D99A16" />) : <Text style={styles.empty}>No expenses recorded in this period.</Text>}
    </View>

    <View style={styles.panel}>
      <SectionTitle detail="Current stock at buying cost">Inventory value</SectionTitle>
      <Text style={styles.bigValue}>GH₵ {money(report.inventoryValue)}</Text>
      <Text style={styles.smallNote}>Based on the quantity and buying price saved for each product.</Text>
    </View>

    <View style={styles.panel}>
      <SectionTitle detail="Largest balances first">Customers with outstanding debts</SectionTitle>
      {report.debtors.filter(item => item.balance > 0).slice(0, 5).map(item => <View key={item.key} style={styles.productRow}><View style={styles.productInfo}><Text style={styles.productName}>{item.name}</Text><Text style={styles.productQty}>{item.count} credit sale(s)</Text></View><Text style={styles.debtAmount}>GH₵ {money(item.balance)}</Text></View>)}
      {!report.debtors.some(item => item.balance > 0) ? <Text style={styles.empty}>There are no outstanding customer balances.</Text> : null}
    </View>

    <View style={styles.notice}><Ionicons name="information-circle-outline" size={19} color={DARK} /><Text style={styles.noticeText}>These are management estimates, not audited accounts. Older sales without saved product-cost details may make cost of goods and profit incomplete. All figures currently come from data stored on this device.</Text></View>
    <Text style={styles.footer}>Adwuma Track · Your Business. Your Money. Your Growth.</Text>
  </ScrollView>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F7FAF7' }, content: { padding: 18, paddingTop: 24, paddingBottom: 36 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F7FAF7' }, loadingText: { color: '#68766E', marginTop: 12, fontSize: 13 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }, eyebrow: { color: GREEN, fontSize: 10, fontWeight: '800', letterSpacing: 1 }, title: { color: DARK, fontSize: 25, fontWeight: '900', marginTop: 5 }, subtitle: { color: '#718078', fontSize: 12, marginTop: 4, maxWidth: 270 }, headerIcon: { width: 46, height: 46, borderRadius: 15, backgroundColor: '#E8F5E9', alignItems: 'center', justifyContent: 'center' },
  periodPicker: { flexDirection: 'row', backgroundColor: '#EAF1EB', borderRadius: 13, padding: 4, marginBottom: 8 }, periodButton: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 10 }, periodActive: { backgroundColor: '#FFFFFF' }, periodText: { color: '#6E7C73', fontSize: 12, fontWeight: '700' }, periodTextActive: { color: DARK }, rangeHint: { color: '#8A968F', fontSize: 11, marginBottom: 13 },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 10 }, metric: { width: '48.3%', backgroundColor: '#FFFFFF', borderRadius: 15, padding: 13, marginBottom: 10, borderWidth: 1, borderColor: '#E8EFE9' }, metricHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, metricLabel: { color: '#68766E', fontSize: 10, fontWeight: '700' }, metricValue: { color: DARK, fontSize: 17, fontWeight: '900', marginTop: 11 }, negative: { color: '#B5473C' }, metricNote: { color: '#8A968F', fontSize: 9, marginTop: 5 },
  panel: { backgroundColor: '#FFFFFF', borderRadius: 17, borderWidth: 1, borderColor: '#E8EFE9', padding: 16, marginBottom: 12 }, sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }, sectionTitle: { color: DARK, fontSize: 14, fontWeight: '800' }, sectionDetail: { color: '#8A968F', fontSize: 9, marginLeft: 8 },
  barRow: { marginBottom: 13 }, barLabelLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }, barLabel: { color: '#53645A', fontSize: 11, fontWeight: '600', flex: 1, marginRight: 8 }, barValue: { color: DARK, fontSize: 11, fontWeight: '700' }, barTrack: { height: 7, backgroundColor: '#EDF2EE', borderRadius: 8, overflow: 'hidden' }, barFill: { height: 7, borderRadius: 8 }, empty: { color: '#8A968F', fontSize: 11, paddingVertical: 5 },
  productRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#F0F3F0' }, productInfo: { flex: 1, paddingRight: 8 }, productName: { color: DARK, fontSize: 12, fontWeight: '700' }, productQty: { color: '#8A968F', fontSize: 10, marginTop: 4 }, productAmount: { color: DARK, fontSize: 12, fontWeight: '800' }, debtAmount: { color: '#B66A12', fontSize: 12, fontWeight: '800' },
  bigValue: { color: DARK, fontSize: 25, fontWeight: '900' }, smallNote: { color: '#849087', fontSize: 10, marginTop: 5 }, notice: { flexDirection: 'row', alignItems: 'flex-start', backgroundColor: '#E8F5E9', padding: 13, borderRadius: 13, marginTop: 3 }, noticeText: { flex: 1, color: '#4F6959', fontSize: 10, lineHeight: 16, marginLeft: 8 }, footer: { color: '#9AA69E', textAlign: 'center', fontSize: 10, marginTop: 18 }
});
