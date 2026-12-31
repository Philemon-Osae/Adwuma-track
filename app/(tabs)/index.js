import { useCallback, useState } from 'react';
import { ScrollView, View, Text, StyleSheet, Pressable } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { getLocalSales } from '../../utils/sales';
import { getLocalProducts } from '../../utils/inventory';

const GREEN = '#00A651';
const DARK = '#0A4D2E';

function money(value) {
  return Number(value || 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function Metric({ label, value, note, icon }) {
  return (
    <View style={styles.metric}>
      <View style={styles.metricTop}>
        <Text style={styles.metricLabel}>{label}</Text>
        <Ionicons name={icon} size={18} color={GREEN} />
      </View>
      <Text style={styles.metricValue}>{value}</Text>
      <Text style={styles.metricNote}>{note}</Text>
    </View>
  );
}

function Action({ label, icon, onPress }) {
  return (
    <Pressable style={styles.action} onPress={onPress}>
      <View style={styles.actionIcon}><Ionicons name={icon} size={21} color={GREEN} /></View>
      <Text style={styles.actionText}>{label}</Text>
    </Pressable>
  );
}

export default function HomeScreen() {
  const router = useRouter();
  const [sales, setSales] = useState([]);
  const [products, setProducts] = useState([]);
  useFocusEffect(useCallback(() => {
    getLocalSales().then(setSales);
    getLocalProducts().then(setProducts);
  }, []));
  const today = new Date().toDateString();
  const todaysSales = sales.filter(sale => new Date(sale.createdAt).toDateString() === today);
  const todayTotal = todaysSales.reduce((sum, sale) => sum + Number(sale.amount || 0), 0);

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <View>
          <Text style={styles.eyebrow}>YOUR BUSINESS. YOUR MONEY.</Text>
          <Text style={styles.heading}>Good day 👋</Text>
          <Text style={styles.subheading}>Here is your business overview.</Text>
        </View>
        <Pressable style={styles.avatar}><Ionicons name="notifications-outline" size={22} color={DARK} /></Pressable>
      </View>

      <View style={styles.businessCard}>
        <View>
          <Text style={styles.businessCaption}>CURRENT BUSINESS</Text>
          <Text style={styles.businessName}>My Business</Text>
          <Text style={styles.businessHint}>Set up your shop details to get started</Text>
        </View>
        <View style={styles.businessMark}><Ionicons name="storefront-outline" size={25} color="#FFFFFF" /></View>
      </View>

      <View style={styles.sectionHeading}>
        <Text style={styles.sectionTitle}>Business overview</Text>
        <Text style={styles.period}>Today</Text>
      </View>
      <View style={styles.metrics}>
        <Metric label="Sales" value={`GH₵ ${money(todayTotal)}`} note={`${todaysSales.length} transactions`} icon="trending-up-outline" />
        <Metric label="Expenses" value="GH₵ 0.00" note="Today's spending" icon="wallet-outline" />
        <Metric label="Outstanding debts" value={`GH₵ ${money(sales.filter(s => s.paymentMethod === 'Credit').reduce((sum, s) => sum + Number(s.amount || 0), 0))}`} note="Recorded credit sales" icon="people-outline" />
        <Metric label="Stock items" value={String(products.length)} note="Products recorded" icon="cube-outline" />
      </View>

      <Text style={styles.sectionTitle}>Quick actions</Text>
      <View style={styles.actions}>
        <Action label="Record a sale" icon="add-circle-outline" onPress={() => router.push('/(tabs)/transactions')} />
        <Action label="Add product" icon="cube-outline" onPress={() => router.push('/(tabs)/inventory')} />
        <Action label="Add expense" icon="wallet-outline" onPress={() => router.push('/(tabs)/profile')} />
        <Action label="Record debt" icon="person-add-outline" onPress={() => router.push('/(tabs)/debtors')} />
      </View>

      <View style={styles.emptyCard}>
        <View style={styles.emptyIcon}><Ionicons name="bar-chart-outline" size={26} color={GREEN} /></View>
        <Text style={styles.emptyTitle}>Build a clearer picture of your business</Text>
        <Text style={styles.emptyText}>Record sales consistently. Adwuma Track will help you understand your sales, stock, debts and real business position.</Text>
        <Text style={styles.offlineNote}><Ionicons name="cloud-offline-outline" size={14} color={DARK} />  Sales are stored on this device for now</Text>
      </View>
      <Text style={styles.footer}>Adwuma Track · Your Business. Your Money. Your Growth.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F7FAF7' },
  content: { padding: 20, paddingTop: 24, paddingBottom: 32 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 22 },
  eyebrow: { color: GREEN, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  heading: { color: DARK, fontSize: 27, fontWeight: '800', marginTop: 5 },
  subheading: { color: '#718078', fontSize: 13, marginTop: 4 },
  avatar: { width: 44, height: 44, borderRadius: 15, backgroundColor: '#E8F5E9', alignItems: 'center', justifyContent: 'center' },
  businessCard: { backgroundColor: DARK, borderRadius: 18, padding: 19, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 25 },
  businessCaption: { color: '#BDE8CE', fontSize: 10, fontWeight: '700', letterSpacing: 1 },
  businessName: { color: '#FFFFFF', fontSize: 21, fontWeight: '800', marginTop: 5 },
  businessHint: { color: '#D1E9DA', fontSize: 11, marginTop: 5 },
  businessMark: { width: 48, height: 48, borderRadius: 15, backgroundColor: '#167A49', alignItems: 'center', justifyContent: 'center' },
  sectionHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  sectionTitle: { color: DARK, fontSize: 16, fontWeight: '800', marginBottom: 12 },
  period: { color: GREEN, fontSize: 12, fontWeight: '700', marginBottom: 12 },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 23 },
  metric: { width: '48.2%', backgroundColor: '#FFFFFF', borderRadius: 16, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: '#E8EFE9' },
  metricTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  metricLabel: { color: '#68766E', fontSize: 11, fontWeight: '600' },
  metricValue: { color: DARK, fontSize: 19, fontWeight: '800', marginTop: 12 },
  metricNote: { color: '#8A968F', fontSize: 10, marginTop: 5 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 22 },
  action: { width: '48.2%', backgroundColor: '#FFFFFF', borderRadius: 14, padding: 13, flexDirection: 'row', alignItems: 'center', marginBottom: 10, borderWidth: 1, borderColor: '#E8EFE9' },
  actionIcon: { width: 36, height: 36, borderRadius: 11, backgroundColor: '#E8F5E9', alignItems: 'center', justifyContent: 'center', marginRight: 9 },
  actionText: { color: DARK, fontSize: 12, fontWeight: '700', flexShrink: 1 },
  emptyCard: { backgroundColor: '#E8F5E9', borderRadius: 18, padding: 19, alignItems: 'center' },
  emptyIcon: { width: 48, height: 48, borderRadius: 15, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', marginBottom: 11 },
  emptyTitle: { color: DARK, fontSize: 15, fontWeight: '800', textAlign: 'center' },
  emptyText: { color: '#4F6959', fontSize: 12, lineHeight: 19, textAlign: 'center', marginTop: 8 },
  offlineNote: { color: DARK, fontSize: 11, fontWeight: '700', marginTop: 13 },
  footer: { color: '#9AA69E', textAlign: 'center', fontSize: 10, marginTop: 20 }
});
