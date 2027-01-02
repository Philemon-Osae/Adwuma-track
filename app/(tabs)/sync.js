import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { getLocalProducts } from '../../utils/inventory';
import { getLocalStockMovements } from '../../utils/stockMovements';
import { getLocalSales } from '../../utils/sales';
import { getLocalCustomers } from '../../utils/customers';
import { getLocalExpenses } from '../../utils/expenses';
import { getLocalDebtPayments } from '../../utils/debts';
import { getLocalSuppliers, getLocalSupplierPayments } from '../../utils/suppliers';
import { getLocalPurchases } from '../../utils/purchases';
import { getLocalAuditLogs } from '../../utils/auditLog';
import { getCloudWorkspace, syncLocalInventory, syncLocalCustomers, syncLocalSales, syncLocalExpenses, syncLocalDebtPayments, syncLocalSuppliers, syncLocalAuditLogs, restoreCloudWorkspace } from '../../utils/cloud';

const GREEN = '#00A651';
const DARK = '#0A4D2E';

export default function SyncCenterScreen() {
  const router = useRouter();
  const [summary, setSummary] = useState({ inventory: 0, sales: 0, customers: 0, expenses: 0, repayments: 0, suppliers: 0, audit: 0, total: 0 });
  const [businessName, setBusinessName] = useState('');
  const [cloudReady, setCloudReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [stage, setStage] = useState('');
  const [lastResult, setLastResult] = useState(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [products, movements, sales, customers, expenses, repayments, suppliers, purchases, supplierPayments, audit] = await Promise.all([
        getLocalProducts(), getLocalStockMovements(), getLocalSales(),
        getLocalCustomers(), getLocalExpenses(), getLocalDebtPayments(), getLocalSuppliers(), getLocalPurchases(), getLocalSupplierPayments(), getLocalAuditLogs()
      ]);
      const counts = {
        inventory: products.filter(item => !item.cloudId || !item.cloudBusinessId).length +
          movements.filter(item => item.type !== 'sale' && !item.cloudSynced).length,
        sales: sales.filter(item => !item.cloudSynced).length +
          sales.filter(item => item.cloudSynced).reduce((sum, sale) =>
            sum + (sale.returns || []).filter(record => !record.cloudSynced).length, 0),
        customers: customers.filter(item => !item.cloudSynced || item.syncStatus === 'pending').length,
        expenses: expenses.filter(item => !item.cloudSynced).length,
        repayments: repayments.filter(item => !item.cloudSynced).length,
        suppliers: suppliers.filter(item => !item.cloudSynced).length + purchases.filter(item => item.supplierId && !item.cloudSynced).length + supplierPayments.filter(item => !item.cloudSynced).length,
        audit: audit.filter(item => !item.cloudSynced).length,
      };
      setSummary({ ...counts, total: Object.values(counts).reduce((sum, count) => sum + count, 0) });
      try {
        const workspace = await getCloudWorkspace();
        setCloudReady(Boolean(workspace.business && workspace.branch));
        setBusinessName(workspace.business?.name || '');
      } catch {
        setCloudReady(false);
        setBusinessName('');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  async function syncEverything() {
    if (syncing || restoring) return;
    setSyncing(true);
    setLastResult(null);
    const steps = [
      ['Inventory & stock movements', syncLocalInventory],
      ['Suppliers & payables', syncLocalSuppliers],
      ['Customer directory', syncLocalCustomers],
      ['Sales & payments', syncLocalSales],
      ['Expenses', syncLocalExpenses],
      ['Debtor repayments', syncLocalDebtPayments],
      ['Business activity log', syncLocalAuditLogs],
    ];
    const completed = [];
    try {
      for (const [label, action] of steps) {
        setStage(label);
        await action();
        completed.push(label);
      }
      setLastResult({ success: true, completed });
      await refresh();
      Alert.alert('Sync complete', 'All seven sync stages finished for ' + (businessName || 'your cloud business') + '.');
    } catch (error) {
      setLastResult({ success: false, completed, error: error.message || 'A sync stage failed.' });
      await refresh();
      Alert.alert('Sync stopped', (completed.length ? completed.length + ' stage(s) completed. ' : '') + (error.message || 'A sync stage failed. Retry after checking your connection.'));
    } finally {
      setStage('');
      setSyncing(false);
    }
  }


  async function restoreEverything() {
    if (syncing || restoring || !cloudReady) return;
    setRestoring(true);
    setLastResult(null);
    setStage('Downloading and merging cloud records');
    try {
      const result = await restoreCloudWorkspace();
      await refresh();
      const counts = Object.entries(result.restored).filter(([, count]) => count > 0)
        .map(([name, count]) => name + ': ' + count).join(' · ');
      Alert.alert('Cloud restore complete',
        'Business: ' + result.businessName + '\\nNew records added: ' + (counts || 'No new records') +
        '\\nExisting cloud-linked records refreshed: ' +
        Object.values(result.refreshed).reduce((sum, count) => sum + count, 0) +
        '\\nYour local-only records were kept.');
      setLastResult({ success: true, action: 'restore', completed: ['Cloud records restored and merged'] });
    } catch (error) {
      await refresh();
      Alert.alert('Restore stopped', error.message || 'Cloud records could not be restored.');
      setLastResult({ success: false, action: 'restore', completed: [], error: error.message || 'Cloud restore could not be completed.' });
    } finally {
      setStage('');
      setRestoring(false);
    }
  }

  const rows = [
    { key: 'inventory', label: 'Inventory & stock', detail: 'Products and non-sale stock movements', icon: 'cube-outline', route: '/(tabs)/inventory' },
    { key: 'sales', label: 'Sales, payments & returns', detail: 'Sales, Cash / MoMo payments and item-level returns', icon: 'receipt-outline', route: '/(tabs)/transactions' },
    { key: 'customers', label: 'Customer directory', detail: 'Names, phone numbers and notes', icon: 'people-outline', route: '/(tabs)/customers' },
    { key: 'expenses', label: 'Expenses', detail: 'Business expense records', icon: 'wallet-outline', route: '/(tabs)/expenses' },
    { key: 'repayments', label: 'Debtor repayments', detail: 'Allocates repayments to outstanding credit sales', icon: 'cash-outline', route: '/(tabs)/debtors' },
    { key: 'suppliers', label: 'Suppliers & payables', detail: 'Supplier directory, stock purchases and supplier payments', icon: 'business-outline', route: '/(tabs)/suppliers' },
    { key: 'audit', label: 'Business activity log', detail: 'Who recorded sales, stock changes and payments', icon: 'time-outline', route: '/(tabs)/activity' },
  ];

  return <ScrollView style={styles.page} contentContainerStyle={styles.content}>
    <Text style={styles.eyebrow}>CLOUD BACKUP</Text>
    <Text style={styles.title}>Sync Center</Text>
    <Text style={styles.subtitle}>Send offline records to the cloud, or safely restore cloud records onto a new or existing phone.</Text>

    <View style={styles.statusCard}>
      <View style={styles.statusTop}>
        <View style={styles.cloudIcon}><Ionicons name={cloudReady ? 'cloud-done-outline' : 'cloud-offline-outline'} size={23} color="#FFFFFF" /></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.statusTitle}>{cloudReady ? 'Cloud business connected' : 'Cloud business not ready'}</Text>
          <Text style={styles.statusSub}>{cloudReady ? businessName : 'Sign in and connect a business in Profile.'}</Text>
        </View>
        <View style={[styles.dot, cloudReady ? styles.dotOn : styles.dotOff]} />
      </View>
      {!cloudReady && <Pressable style={styles.profileButton} accessibilityRole="button" onPress={() => router.push('/(tabs)/profile')}><Text style={styles.profileButtonText}>Open business profile</Text><Ionicons name="arrow-forward" size={15} color={DARK} /></Pressable>}
    </View>

    <View style={styles.totalCard}>
      <View><Text style={styles.totalLabel}>PENDING CLOUD RECORDS</Text><Text style={styles.totalValue}>{loading ? '—' : summary.total}</Text><Text style={styles.totalNote}>Across all seven sync categories</Text></View>
      <Ionicons name="cloud-upload-outline" size={34} color="#C4E8D1" />
    </View>

    <View style={styles.sectionRow}><Text style={styles.sectionTitle}>Sync breakdown</Text><Pressable onPress={refresh} disabled={loading} accessibilityRole="button" accessibilityLabel="Refresh sync status"><Ionicons name="refresh-outline" size={19} color={GREEN} /></Pressable></View>
    {rows.map(item => <Pressable key={item.key} style={styles.row} onPress={() => router.push(item.route)}>
      <View style={styles.rowIcon}><Ionicons name={item.icon} size={20} color={GREEN} /></View>
      <View style={{ flex: 1 }}><Text style={styles.rowTitle}>{item.label}</Text><Text style={styles.rowDetail}>{item.detail}</Text></View>
      <View style={styles.count}><Text style={styles.countText}>{loading ? '—' : summary[item.key]}</Text><Text style={styles.countLabel}>pending</Text></View>
      <Ionicons name="chevron-forward" size={16} color="#91A097" />
    </Pressable>)}

    <Pressable disabled={syncing || restoring || !cloudReady || loading} onPress={syncEverything} style={[styles.syncButton, (syncing || restoring || !cloudReady || loading) && styles.disabled]}>
      <Ionicons name={syncing ? 'sync-outline' : 'cloud-upload-outline'} size={19} color="#FFFFFF" />
      <Text style={styles.syncButtonText}>{syncing ? 'Syncing…' : 'Sync everything now'}</Text>
    </Pressable>
    <Pressable disabled={syncing || restoring || !cloudReady || loading} onPress={restoreEverything} style={[styles.restoreButton, (syncing || restoring || !cloudReady || loading) && styles.disabled]}>
      <Ionicons name={restoring ? 'sync-outline' : 'cloud-download-outline'} size={19} color={DARK} />
      <Text style={styles.restoreButtonText}>{restoring ? 'Restoring…' : 'Restore cloud data to this phone'}</Text>
    </Pressable>
    {(syncing || restoring) && <View style={styles.progress}><Ionicons name="time-outline" size={15} color={GREEN} /><Text style={styles.progressText}>Current stage: {stage}</Text></View>}
    {lastResult && <View style={styles.result}><Ionicons name={lastResult.success ? 'checkmark-circle' : 'alert-circle'} size={18} color={lastResult.success ? GREEN : '#A36B13'} /><View style={{ flex: 1 }}><Text style={styles.resultTitle}>{lastResult.action === 'restore' ? (lastResult.success ? 'Cloud restore completed' : 'Restore paused safely') : (lastResult.success ? 'All stages completed' : 'Sync paused safely')}</Text><Text style={styles.resultText}>{lastResult.error ? lastResult.error + ' ' : ''}{lastResult.completed.length} stage(s) completed. You can retry; completed records use sync identifiers to prevent duplicate uploads.</Text></View></View>}
    <View style={styles.notice}><Ionicons name="information-circle-outline" size={17} color="#8A6518" /><Text style={styles.noticeText}>Automatic retry runs when internet returns and when you reopen the app, provided you are signed in and have an active cloud business. Sync Center can also run it manually. It runs inventory, suppliers, customers, sales and item returns, expenses, repayments and activity log in dependency order. If a stage fails, later stages are skipped and pending records are retried later. Automatic retry requires the app to be running or reopened; it is not a guaranteed background job while the app is closed. Keep the app installed and do not clear its data until a verified backup exists.</Text></View>
  </ScrollView>;
}

const styles = StyleSheet.create({
  page:{flex:1,backgroundColor:'#F7FAF7'},content:{padding:19,paddingBottom:38},eyebrow:{color:GREEN,fontSize:10,fontWeight:'800',letterSpacing:1},title:{color:DARK,fontSize:25,fontWeight:'900',marginTop:5},subtitle:{color:'#718078',fontSize:12,lineHeight:18,marginTop:5},
  statusCard:{backgroundColor:'#FFFFFF',borderRadius:15,padding:14,marginTop:18,borderWidth:1,borderColor:'#E4ECE6'},statusTop:{flexDirection:'row',alignItems:'center',gap:10},cloudIcon:{width:42,height:42,borderRadius:13,backgroundColor:DARK,alignItems:'center',justifyContent:'center'},statusTitle:{color:DARK,fontSize:12,fontWeight:'800'},statusSub:{color:'#718078',fontSize:10,marginTop:4},dot:{width:9,height:9,borderRadius:5},dotOn:{backgroundColor:GREEN},dotOff:{backgroundColor:'#D5A13B'},profileButton:{marginTop:12,backgroundColor:'#E8F5E9',borderRadius:9,padding:10,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:7},profileButtonText:{color:DARK,fontSize:10,fontWeight:'800'},
  totalCard:{backgroundColor:DARK,borderRadius:16,padding:17,marginTop:13,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},totalLabel:{color:'#C4E8D1',fontSize:9,fontWeight:'800',letterSpacing:0.7},totalValue:{color:'#FFFFFF',fontSize:30,fontWeight:'900',marginTop:3},totalNote:{color:'#D5EBDD',fontSize:10,marginTop:2},
  sectionRow:{flexDirection:'row',justifyContent:'space-between',alignItems:'center',marginTop:22,marginBottom:10},sectionTitle:{color:DARK,fontSize:15,fontWeight:'900'},row:{backgroundColor:'#FFFFFF',borderRadius:13,padding:11,marginBottom:8,flexDirection:'row',alignItems:'center',gap:9,borderWidth:1,borderColor:'#E7EEE8'},rowIcon:{width:37,height:37,borderRadius:11,backgroundColor:'#E8F5E9',alignItems:'center',justifyContent:'center'},rowTitle:{color:DARK,fontSize:11,fontWeight:'800'},rowDetail:{color:'#849188',fontSize:9,marginTop:3,flexShrink:1},count:{alignItems:'center',minWidth:38},countText:{color:DARK,fontSize:15,fontWeight:'900'},countLabel:{color:'#8B978F',fontSize:8},
  syncButton:{backgroundColor:GREEN,borderRadius:13,padding:15,marginTop:12,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:9},syncButtonText:{color:'#FFFFFF',fontSize:12,fontWeight:'900'},restoreButton:{backgroundColor:'#E8F5E9',borderRadius:13,padding:15,marginTop:10,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:9,borderWidth:1,borderColor:'#CDE8D6'},restoreButtonText:{color:DARK,fontSize:12,fontWeight:'900'},disabled:{opacity:0.48},progress:{flexDirection:'row',alignItems:'center',gap:7,marginTop:12,justifyContent:'center'},progressText:{color:DARK,fontSize:10,fontWeight:'700'},result:{backgroundColor:'#FFFFFF',borderRadius:12,padding:12,marginTop:12,flexDirection:'row',alignItems:'flex-start',gap:8,borderWidth:1,borderColor:'#E4ECE6'},resultTitle:{color:DARK,fontSize:11,fontWeight:'800'},resultText:{color:'#718078',fontSize:10,lineHeight:15,marginTop:3},
  notice:{flexDirection:'row',gap:7,backgroundColor:'#FFF7E6',borderRadius:12,padding:12,marginTop:15,alignItems:'flex-start'},noticeText:{color:'#7D642D',fontSize:10,lineHeight:16,flex:1}
});
