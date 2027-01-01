import { useCallback, useMemo, useState } from 'react';
import { ScrollView, View, Text, StyleSheet, Pressable, ActivityIndicator } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { getLocalSales } from '../../utils/sales';
import { getLocalExpenses } from '../../utils/expenses';
import { getLocalProducts } from '../../utils/inventory';
import { getLocalDebtPayments, getDebtorBalances } from '../../utils/debts';
import { getCachedBranchWorkspace } from '../../utils/cloud';
import { getBranchStockMap } from '../../utils/branchStock';
import { getLocalSupplierPayments } from '../../utils/suppliers';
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
  const [purchases, setPurchases] = useState([]);
  const [supplierPayments, setSupplierPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [branches, setBranches] = useState([]);
  const [branchFilter, setBranchFilter] = useState('all');
  const [branchStock, setBranchStock] = useState({});
  const [hasCloudBranches, setHasCloudBranches] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [nextSales, nextExpenses, nextProducts, nextPayments, nextPurchases, nextSupplierPayments, nextStock, workspace] = await Promise.all([
        getLocalSales(), getLocalExpenses(), getLocalProducts(), getLocalDebtPayments(), getLocalPurchases(), getLocalSupplierPayments(), getBranchStockMap(), getCachedBranchWorkspace().catch(() => null)
      ]);
      setSales(nextSales);
      setExpenses(nextExpenses);
      setProducts(nextProducts);
      setPayments(nextPayments);
      setPurchases(nextPurchases);
      setSupplierPayments(nextSupplierPayments);
      setBranchStock(nextStock);
      const availableBranches = (workspace?.branches || []).filter(item => item.is_active);
      setBranches(availableBranches);
      setHasCloudBranches(availableBranches.length > 0);
      if (branchFilter !== 'all' && !availableBranches.some(item => item.id === branchFilter)) setBranchFilter('all');
    } finally {
      setLoading(false);
    }
  }, [branchFilter]);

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
    const inBranch = item => branchFilter === 'all' || item.branchId === branchFilter;
    const branchSales = sales.filter(inBranch);
    const branchExpenses = expenses.filter(inBranch);
    const branchPurchases = purchases.filter(inBranch);
    const branchSupplierPayments = supplierPayments.filter(inBranch);
    const rangeSales = branchSales.filter(item => inRange(item.createdAt));
    const rangeExpenses = branchExpenses.filter(item => inRange(item.createdAt));
    const rangePurchases = branchPurchases.filter(item => inRange(item.createdAt));
    const rangeSupplierPayments = branchSupplierPayments.filter(item => inRange(item.createdAt));
    const totalSales = rangeSales.reduce((sum, item) => sum + saleAmount(item), 0);
    const costOfGoods = rangeSales.reduce((sum, item) => sum + saleCost(item), 0);
    const totalExpenses = rangeExpenses.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const inventoryPurchases = rangePurchases.reduce((sum, item) => sum + Number(item.totalCost || 0), 0);
    const supplierPaymentsTotal = rangeSupplierPayments.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const grossProfit = totalSales - costOfGoods;
    const netEstimate = grossProfit - totalExpenses;
    const methods = ['Cash', 'MoMo', 'Credit'].map(method => ({
      label: method,
      amount: rangeSales.filter(item => item.paymentMethod === method).reduce((sum, item) => sum + saleAmount(item), 0)
    }));
    const productTotals = new Map();
    for (const sale of rangeSales) {
      for (let lineIndex = 0; lineIndex < (sale.items || []).length; lineIndex += 1) {
        const line = sale.items[lineIndex];
        const key = line.productId || line.productName || line.name || 'Unknown product';
        const current = productTotals.get(key) || { name: line.productName || line.name || 'Product', quantity: 0, amount: 0 };
        const returnedLines = (sale.returns || []).filter(item => Number(item.lineIndex) === lineIndex);
        const returnedQty = returnedLines.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
        const returnedAmount = returnedLines.reduce((sum, item) => sum + Number(item.refundAmount || 0), 0);
        current.quantity += Math.max(0, Number(line.quantity || 0) - returnedQty);
        current.amount += Math.max(0, Number(line.lineTotal ?? (Number(line.quantity || 0) * Number(line.unitPrice || line.price || 0))) - returnedAmount);
        productTotals.set(key, current);
      }
    }
    const topProducts = Array.from(productTotals.values()).sort((a, b) => b.amount - a.amount).slice(0, 5);

    // Allocate customer repayments to the oldest credit sales first, so a payment
    // reduces the branch that originally generated the debt, not the branch where
    // the customer happened to pay.
    const creditSales = [...sales].filter(item => item.paymentMethod === 'Credit')
      .sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
    const remainingBySale = new Map(creditSales.map(item => [String(item.id),
      Math.max(0, Number(item.total ?? item.amount ?? 0) - (item.returns || []).reduce((sum, ret) => sum + Number(ret.refundAmount || 0), 0))
    ]));
    const allocatedPayments = [];
    const sortedDebtPayments = [...payments].sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
    for (const payment of sortedDebtPayments) {
      let left = Number(payment.amount || 0);
      const paymentCustomerKey = payment.customerId || payment.customerKey || String(payment.customerName || '').trim().toLowerCase();
      const matching = creditSales.filter(sale =>
        (sale.customerId || String(sale.customerName || '').trim().toLowerCase()) === paymentCustomerKey
      );
      for (const sale of matching) {
        if (left <= 0) break;
        const key = String(sale.id);
        const due = remainingBySale.get(key) || 0;
        const applied = Math.min(due, left);
        if (applied > 0) {
          remainingBySale.set(key, due - applied);
          allocatedPayments.push({ ...payment, amount: applied, branchId: sale.branchId || null });
          left -= applied;
        }
      }
    }
    const reportPayments = allocatedPayments.filter(item => branchFilter === 'all' || item.branchId === branchFilter);
    const debtors = getDebtorBalances(branchSales, reportPayments);
    const outstanding = debtors.reduce((sum, item) => sum + item.balance, 0);

    // Allocate later supplier payments to oldest unpaid purchases for branch-level
    // payable balances; an unmatched remainder remains unallocated.
    const supplierPurchasesSorted = [...purchases].sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
    const supplierDueByPurchase = new Map(supplierPurchasesSorted.map(item => [String(item.id),
      Math.max(0, Number(item.totalCost || 0) - Number(item.amountPaid ?? item.totalCost ?? 0))
    ]));
    const orderedSupplierPayments = [...supplierPayments]
      .sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
    for (const payment of orderedSupplierPayments) {
      let left = Number(payment.amount || 0);
      const matching = supplierPurchasesSorted.filter(purchase => purchase.supplierId === payment.supplierId);
      for (const purchase of matching) {
        if (left <= 0) break;
        const key = String(purchase.id);
        const due = supplierDueByPurchase.get(key) || 0;
        const applied = Math.min(due, left);
        supplierDueByPurchase.set(key, due - applied);
        left -= applied;
      }
    }
    const supplierOutstanding = supplierPurchasesSorted.filter(item => branchFilter === 'all' || item.branchId === branchFilter)
      .reduce((sum, item) => sum + (supplierDueByPurchase.get(String(item.id)) || 0), 0);

    const selectedProducts = products;
    const inventoryValue = selectedProducts.reduce((sum, item) => {
      const key = String(branchFilter === 'all' ? (branches[0]?.id || '__local_default_branch__') : branchFilter) + ':' + String(item.id);
      const matchingStock = Object.entries(branchStock).filter(([stockKey]) => stockKey.endsWith(':' + String(item.id)));
      const qty = branchFilter === 'all'
        ? (matchingStock.length ? matchingStock.reduce((total, [, value]) => total + Number(value || 0), 0) : Number(item.quantity || 0))
        : Number(branchStock[key] ?? 0);
      return sum + qty * Number(item.buyingPrice || 0);
    }, 0);
    const expenseCategories = new Map();
    for (const item of rangeExpenses) {
      const key = item.category || 'Other';
      expenseCategories.set(key, (expenseCategories.get(key) || 0) + Number(item.amount || 0));
    }
    const categoryRows = Array.from(expenseCategories, ([label, amount]) => ({ label, amount })).sort((a, b) => b.amount - a.amount);
    const branchBreakdown = branches.map(branch => ({
      id: branch.id, name: branch.name,
      sales: sales.filter(item => item.branchId === branch.id && inRange(item.createdAt)).reduce((sum, item) => sum + saleAmount(item), 0),
      expenses: expenses.filter(item => item.branchId === branch.id && inRange(item.createdAt)).reduce((sum, item) => sum + Number(item.amount || 0), 0),
      costOfGoods: sales.filter(item => item.branchId === branch.id && inRange(item.createdAt)).reduce((sum, item) => sum + saleCost(item), 0),
      transactions: sales.filter(item => item.branchId === branch.id && inRange(item.createdAt)).length
    })).map(item => ({ ...item, estimatedNet: item.sales - item.costOfGoods - item.expenses })).sort((a, b) => b.sales - a.sales);
    const legacyRecords = branchFilter === 'all' ? 0 : [...sales, ...expenses, ...purchases, ...payments, ...supplierPayments].filter(item => !item.branchId).length;
    return { rangeSales, rangeExpenses, rangePurchases, rangeSupplierPayments, totalSales, costOfGoods, totalExpenses, inventoryPurchases, supplierPaymentsTotal, supplierOutstanding, grossProfit, netEstimate, methods, topProducts, debtors, outstanding, inventoryValue, categoryRows, branchBreakdown, legacyRecords };
  }, [sales, expenses, products, payments, purchases, supplierPayments, period, branchFilter, branches, branchStock]);

  if (loading) return <View style={styles.loading}><ActivityIndicator size="large" color={GREEN} /><Text style={styles.loadingText}>Preparing your reports…</Text></View>;

  return <ScrollView style={styles.page} contentContainerStyle={styles.content}>
    <View style={styles.header}><View><Text style={styles.eyebrow}>KNOW YOUR NUMBERS</Text><Text style={styles.title}>Reports & analytics</Text><Text style={styles.subtitle}>A simple view of how your business is doing.</Text></View><View style={styles.headerIcon}><Ionicons name="bar-chart-outline" size={23} color={DARK} /></View></View>
    {hasCloudBranches ? <View style={styles.branchPanel}><Text style={styles.branchLabel}>REPORTING SCOPE</Text><View style={styles.periodPicker}>{[{ id: 'all', name: 'All branches' }, ...branches].map(item => <Pressable key={item.id} onPress={() => setBranchFilter(item.id)} style={[styles.periodButton, branchFilter === item.id && styles.periodActive]}><Text style={[styles.periodText, branchFilter === item.id && styles.periodTextActive]} numberOfLines={1}>{item.name}</Text></Pressable>)}</View><Text style={styles.branchHint}>{branchFilter === 'all' ? 'Combined figures across all active branches.' : `Showing records assigned to ${branches.find(item => item.id === branchFilter)?.name || 'this branch'}.`}</Text></View> : null}
    <View style={styles.periodPicker}>{PERIODS.map(item => <Pressable key={item.key} onPress={() => setPeriod(item.key)} style={[styles.periodButton, period === item.key && styles.periodActive]}><Text style={[styles.periodText, period === item.key && styles.periodTextActive]}>{item.label}</Text></Pressable>)}</View>
    <Text style={styles.rangeHint}>{period === 'today' ? 'Today so far' : period === 'week' ? 'Last 7 calendar days' : 'Last 30 calendar days'}</Text>
    <View style={styles.metrics}>
      <MetricCard label="Total sales" value={`GH₵ ${money(report.totalSales)}`} note={`${report.rangeSales.length} transactions`} icon="trending-up-outline" />
      <MetricCard label="Cost of goods" value={`GH₵ ${money(report.costOfGoods)}`} note="Saved product cost snapshots" icon="cube-outline" />
      <MetricCard label="Gross profit" value={`GH₵ ${money(report.grossProfit)}`} note="Sales less product cost" icon="wallet-outline" positive={report.grossProfit >= 0} />
      <MetricCard label="Gross margin" value={`${report.totalSales > 0 ? (report.grossProfit / report.totalSales * 100).toFixed(1) : '0.0'}%`} note="Gross profit as a share of sales" icon="pie-chart-outline" positive={report.grossProfit >= 0} />
      <MetricCard label="Expenses" value={`GH₵ ${money(report.totalExpenses)}`} note={`${report.rangeExpenses.length} expense records`} icon="receipt-outline" />
      <MetricCard label="Estimated net" value={`GH₵ ${money(report.netEstimate)}`} note="Gross profit less expenses" icon="analytics-outline" positive={report.netEstimate >= 0} />
      <MetricCard label="Outstanding debts" value={`GH₵ ${money(report.outstanding)}`} note="All-time unpaid credit sales" icon="people-outline" />
      <MetricCard label="Inventory purchases" value={`GH₵ ${money(report.inventoryPurchases)}`} note={`${report.rangePurchases.length} stock purchases; not double-counted as expenses` } icon="cart-outline" />
      <MetricCard label="Supplier payments" value={`GH₵ ${money(report.supplierPaymentsTotal)}`} note={`${report.rangeSupplierPayments.length} Cash / MoMo payments in period`} icon="wallet-outline" />
      <MetricCard label="Supplier payables" value={`GH₵ ${money(report.supplierOutstanding)}`} note="All-time balance owed to suppliers" icon="business-outline" />
    </View>

    {hasCloudBranches && branchFilter === 'all' ? <View style={styles.panel}><SectionTitle detail="Current period · branch comparison">Branch performance</SectionTitle>{report.branchBreakdown.map(item => <View key={item.id} style={styles.productRow}><View style={styles.productInfo}><Text style={styles.productName}>{item.name}</Text><Text style={styles.productQty}>{item.transactions} transactions · expenses GH₵ {money(item.expenses)} · net GH₵ {money(item.estimatedNet)}</Text></View><Text style={styles.productAmount}>GH₵ {money(item.sales)}</Text></View>)}{!report.branchBreakdown.length ? <Text style={styles.empty}>Add branches to compare performance.</Text> : null}</View> : null}

    <View style={styles.panel}>
      <SectionTitle detail="By payment method">Sales breakdown</SectionTitle>
      {report.methods.map(item => <BarRow key={item.label} label={item.label} amount={item.amount} max={Math.max(...report.methods.map(row => row.amount), 1)} />)}
      {report.totalSales === 0 ? <Text style={styles.empty}>No sales recorded in this period.</Text> : null}
      <Text style={styles.chartHint}>Credit shows sales made on credit, not cash already collected. Customer repayments are tracked separately under outstanding debts.</Text>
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

    {report.legacyRecords > 0 ? <View style={styles.legacyNotice}><Ionicons name="alert-circle-outline" size={18} color="#9A6814" /><Text style={styles.legacyText}>{report.legacyRecords} older record(s) have no branch assignment and are excluded from this single-branch view. Switch to All branches to include them.</Text></View> : null}
    <View style={styles.notice}><Ionicons name="information-circle-outline" size={19} color={DARK} /><Text style={styles.noticeText}>These are management estimates, not audited accounts. Older sales without saved product-cost details may make cost of goods and profit incomplete. All figures currently come from data stored on this device. Supplier balances and debt repayments are allocated against oldest outstanding records.</Text></View>
    <Text style={styles.footer}>Adwuma Track · Your Business. Your Money. Your Growth.</Text>
  </ScrollView>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F7FAF7' }, content: { padding: 18, paddingTop: 24, paddingBottom: 36 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F7FAF7' }, loadingText: { color: '#68766E', marginTop: 12, fontSize: 13 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }, eyebrow: { color: GREEN, fontSize: 10, fontWeight: '800', letterSpacing: 1 }, title: { color: DARK, fontSize: 25, fontWeight: '900', marginTop: 5 }, subtitle: { color: '#718078', fontSize: 12, marginTop: 4, maxWidth: 270 }, headerIcon: { width: 46, height: 46, borderRadius: 15, backgroundColor: '#E8F5E9', alignItems: 'center', justifyContent: 'center' },
  branchPanel: { backgroundColor: '#FFFFFF', borderRadius: 15, borderWidth: 1, borderColor: '#E8EFE9', padding: 12, marginBottom: 14 }, branchLabel: { color: DARK, fontSize: 10, fontWeight: '800', letterSpacing: 0.8, marginBottom: 8 }, branchHint: { color: '#849087', fontSize: 10, marginTop: 7 }, legacyNotice: { flexDirection: 'row', alignItems: 'flex-start', backgroundColor: '#FFF5DF', padding: 12, borderRadius: 12, marginBottom: 10 }, legacyText: { flex: 1, color: '#76551D', fontSize: 10, lineHeight: 15, marginLeft: 7 },
  periodPicker: { flexDirection: 'row', flexWrap: 'wrap', backgroundColor: '#EAF1EB', borderRadius: 13, padding: 4, marginBottom: 8 }, periodButton: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 10 }, periodActive: { backgroundColor: '#FFFFFF' }, periodText: { color: '#6E7C73', fontSize: 12, fontWeight: '700' }, periodTextActive: { color: DARK }, rangeHint: { color: '#8A968F', fontSize: 11, marginBottom: 13 },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 10 }, metric: { width: '48.3%', backgroundColor: '#FFFFFF', borderRadius: 15, padding: 13, marginBottom: 10, borderWidth: 1, borderColor: '#E8EFE9' }, metricHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, metricLabel: { color: '#68766E', fontSize: 10, fontWeight: '700' }, metricValue: { color: DARK, fontSize: 17, fontWeight: '900', marginTop: 11 }, negative: { color: '#B5473C' }, metricNote: { color: '#8A968F', fontSize: 9, marginTop: 5 },
  panel: { backgroundColor: '#FFFFFF', borderRadius: 17, borderWidth: 1, borderColor: '#E8EFE9', padding: 16, marginBottom: 12 }, sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }, sectionTitle: { color: DARK, fontSize: 14, fontWeight: '800' }, sectionDetail: { color: '#8A968F', fontSize: 9, marginLeft: 8 },
  chartHint: { color: '#849087', fontSize: 9, lineHeight: 14, marginTop: 2 },
  barRow: { marginBottom: 13 }, barLabelLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }, barLabel: { color: '#53645A', fontSize: 11, fontWeight: '600', flex: 1, marginRight: 8 }, barValue: { color: DARK, fontSize: 11, fontWeight: '700' }, barTrack: { height: 7, backgroundColor: '#EDF2EE', borderRadius: 8, overflow: 'hidden' }, barFill: { height: 7, borderRadius: 8 }, empty: { color: '#8A968F', fontSize: 11, paddingVertical: 5 },
  productRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#F0F3F0' }, productInfo: { flex: 1, paddingRight: 8 }, productName: { color: DARK, fontSize: 12, fontWeight: '700' }, productQty: { color: '#8A968F', fontSize: 10, marginTop: 4 }, productAmount: { color: DARK, fontSize: 12, fontWeight: '800' }, debtAmount: { color: '#B66A12', fontSize: 12, fontWeight: '800' },
  bigValue: { color: DARK, fontSize: 25, fontWeight: '900' }, smallNote: { color: '#849087', fontSize: 10, marginTop: 5 }, notice: { flexDirection: 'row', alignItems: 'flex-start', backgroundColor: '#E8F5E9', padding: 13, borderRadius: 13, marginTop: 3 }, noticeText: { flex: 1, color: '#4F6959', fontSize: 10, lineHeight: 16, marginLeft: 8 }, footer: { color: '#9AA69E', textAlign: 'center', fontSize: 10, marginTop: 18 }
});
