import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { getLocalSales } from '../../utils/sales';

const GREEN = '#00A651';
const DARK = '#0A4D2E';

function money(value) {
  return Number(value || 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function DebtorsScreen() {
  const [debtors, setDebtors] = useState([]);

  useFocusEffect(useCallback(() => {
    let active = true;
    getLocalSales().then(sales => {
      const grouped = sales.filter(sale => sale.paymentMethod === 'Credit').reduce((map, sale) => {
        const name = sale.customerName || 'Unnamed customer';
        if (!map[name]) map[name] = { name, total: 0, count: 0, latest: sale.createdAt };
        map[name].total += Number(sale.amount || 0);
        map[name].count += 1;
        if (new Date(sale.createdAt) > new Date(map[name].latest)) map[name].latest = sale.createdAt;
        return map;
      }, {});
      if (active) setDebtors(Object.values(grouped).sort((a, b) => b.total - a.total));
    });
    return () => { active = false; };
  }, []));

  const totalOwed = debtors.reduce((sum, debtor) => sum + debtor.total, 0);

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content}>
      <Text style={styles.eyebrow}>CREDIT MANAGEMENT</Text>
      <Text style={styles.title}>Customer debts</Text>
      <Text style={styles.subtitle}>Keep a clear record of customers who bought on credit.</Text>

      <View style={styles.summary}>
        <Text style={styles.summaryLabel}>Credit sales recorded</Text>
        <Text style={styles.summaryValue}>GH₵ {money(totalOwed)}</Text>
        <Text style={styles.summaryFoot}>{debtors.length} {debtors.length === 1 ? 'customer' : 'customers'} with credit sales</Text>
      </View>

      <Text style={styles.sectionTitle}>Customers owing</Text>
      {debtors.length === 0 ? (
        <View style={styles.empty}>
          <View style={styles.emptyIcon}><Ionicons name="people-outline" size={25} color={GREEN} /></View>
          <Text style={styles.emptyTitle}>No credit sales yet</Text>
          <Text style={styles.emptyText}>When you record a sale and select Credit, the customer's name and amount will appear here.</Text>
        </View>
      ) : debtors.map(debtor => (
        <View key={debtor.name} style={styles.row}>
          <View style={styles.personIcon}><Ionicons name="person-outline" size={19} color={GREEN} /></View>
          <View style={styles.personInfo}>
            <Text style={styles.name}>{debtor.name}</Text>
            <Text style={styles.meta}>{debtor.count} credit {debtor.count === 1 ? 'sale' : 'sales'} · Latest {new Date(debtor.latest).toLocaleDateString()}</Text>
          </View>
          <Text style={styles.amount}>GH₵ {money(debtor.total)}</Text>
        </View>
      ))}

      <View style={styles.notice}>
        <Ionicons name="information-circle-outline" size={17} color="#8A6518" />
        <Text style={styles.noticeText}>These totals are based on credit sales recorded on this device. Payment collection and balance adjustments are not implemented yet.</Text>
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
  summary: { backgroundColor: DARK, borderRadius: 17, padding: 18, marginTop: 20, marginBottom: 24 },
  summaryLabel: { color: '#C4E8D1', fontSize: 11, fontWeight: '600' },
  summaryValue: { color: '#FFFFFF', fontSize: 26, fontWeight: '800', marginTop: 7 },
  summaryFoot: { color: '#C4E8D1', fontSize: 11, marginTop: 5 },
  sectionTitle: { color: DARK, fontSize: 16, fontWeight: '800', marginBottom: 12 },
  empty: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 24, alignItems: 'center', borderWidth: 1, borderColor: '#E6EEE8' },
  emptyIcon: { width: 48, height: 48, borderRadius: 15, backgroundColor: '#E8F5E9', alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { color: DARK, fontSize: 14, fontWeight: '800', marginTop: 11 },
  emptyText: { color: '#7B8980', fontSize: 11, lineHeight: 18, textAlign: 'center', marginTop: 6 },
  row: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 13, marginBottom: 9, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: '#E6EEE8' },
  personIcon: { width: 39, height: 39, borderRadius: 12, backgroundColor: '#E8F5E9', alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  personInfo: { flex: 1 },
  name: { color: DARK, fontSize: 13, fontWeight: '800' },
  meta: { color: '#849188', fontSize: 10, marginTop: 4 },
  amount: { color: DARK, fontSize: 12, fontWeight: '800', marginLeft: 5 },
  notice: { flexDirection: 'row', gap: 7, backgroundColor: '#FFF7E6', borderRadius: 12, padding: 12, marginTop: 16, alignItems: 'flex-start' },
  noticeText: { color: '#7D642D', fontSize: 10, lineHeight: 16, flex: 1 }
});
