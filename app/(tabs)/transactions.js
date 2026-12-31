import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export default function TransactionsScreen() {
  return <View style={styles.page}><View style={styles.icon}><Ionicons name="receipt-outline" size={28} color="#00A651" /></View><Text style={styles.title}>Sales & transactions</Text><Text style={styles.body}>Your cash, MoMo and credit sales will appear here. The next build step will add the sale-recording flow.</Text></View>;
}
const styles = StyleSheet.create({ page: { flex: 1, backgroundColor: '#F7FAF7', alignItems: 'center', justifyContent: 'center', padding: 28 }, icon: { width: 64, height: 64, borderRadius: 20, backgroundColor: '#E8F5E9', alignItems: 'center', justifyContent: 'center', marginBottom: 16 }, title: { color: '#0A4D2E', fontSize: 20, fontWeight: '800' }, body: { color: '#718078', textAlign: 'center', lineHeight: 21, marginTop: 9 } });