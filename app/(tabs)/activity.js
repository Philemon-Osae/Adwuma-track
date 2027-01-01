import { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TextInput, View, Pressable } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { getActivityLog } from '../../utils/auditLog';
import { getCloudWorkspace } from '../../utils/cloud';

const GREEN = '#00A651';
const DARK = '#0A4D2E';
const labels = {
  sale_created: 'Sale recorded',
  sale_returned: 'Sale return recorded',
  product_created: 'Product added',
  stock_adjusted: 'Stock adjusted',
  purchase_recorded: 'Stock purchased',
  branch_transfer: 'Stock transferred',
  expense_recorded: 'Expense recorded',
  debt_repayment: 'Debtor repayment',
  supplier_payment: 'Supplier payment',
};
const categories = [
  { key: 'all', label: 'All activity' },
  { key: 'sales', label: 'Sales' },
  { key: 'stock', label: 'Stock' },
  { key: 'payments', label: 'Payments' },
  { key: 'other', label: 'Other' },
];
function categoryFor(action = '') {
  if (action === 'sale_created' || action === 'sale_returned') return 'sales';
  if (['product_created', 'stock_adjusted', 'purchase_recorded', 'branch_transfer'].includes(action)) return 'stock';
  if (['debt_repayment', 'supplier_payment'].includes(action)) return 'payments';
  return 'other';
}
function iconFor(action = '') {
  if (action === 'expense_recorded') return 'wallet-outline';
  if (action === 'sale_created' || action === 'sale_returned') return 'receipt-outline';
  if (['product_created', 'stock_adjusted', 'purchase_recorded'].includes(action)) return 'cube-outline';
  if (action === 'branch_transfer') return 'git-branch-outline';
  if (['debt_repayment', 'supplier_payment'].includes(action)) return 'cash-outline';
  return 'time-outline';
}
function money(value) {
  return Number(value || 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function eventDate(value) {
  if (!value) return 'Date unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Date unavailable' : date.toLocaleString('en-GH', { dateStyle: 'medium', timeStyle: 'short' });
}

export default function ActivityScreen() {
  const [rows, setRows] = useState([]);
  const [businessName, setBusinessName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [events, workspace] = await Promise.all([
        getActivityLog(250),
        getCloudWorkspace().catch(() => null),
      ]);
      setRows(events);
      setBusinessName(workspace?.business?.name || '');
    } catch (e) {
      setError(e.message || 'Activity could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  const visibleRows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter(item => {
      const action = item.action || '';
      if (filter !== 'all' && categoryFor(action) !== filter) return false;
      if (!term) return true;
      const searchable = [
        labels[action] || action.replace(/_/g, ' '),
        item.summary,
        item.actorName,
        item.actor_id || item.actorId,
        item.branch_id || item.branchId,
        item.entity_type || item.entityType,
      ].filter(Boolean).join(' ').toLowerCase();
      return searchable.includes(term);
    });
  }, [rows, search, filter]);

  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} tintColor={GREEN} />}
    >
      <Text style={styles.eyebrow}>BUSINESS CONTROL</Text>
      <Text style={styles.title}>Activity log</Text>
      <Text style={styles.subtitle}>{businessName || 'Your business'} · A record of important business actions.</Text>

      <View style={styles.info}>
        <Ionicons name="shield-checkmark-outline" size={18} color={GREEN} />
        <Text style={styles.infoText}>Cloud activity is append-only. Offline events stay on this phone until they sync.</Text>
      </View>

      <View style={styles.searchBox}>
        <Ionicons name="search-outline" size={18} color="#819087" />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search activity, staff or details"
          placeholderTextColor="#98A39C"
          style={styles.searchInput}
          returnKeyType="search"
          accessibilityLabel="Search activity log"
        />
        {search ? (
          <Pressable onPress={() => setSearch('')} accessibilityRole="button" accessibilityLabel="Clear activity search" hitSlop={8}>
            <Ionicons name="close-circle" size={18} color="#819087" />
          </Pressable>
        ) : null}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
        {categories.map(item => (
          <Pressable
            key={item.key}
            onPress={() => setFilter(item.key)}
            accessibilityRole="button"
            accessibilityState={{ selected: filter === item.key }}
            style={[styles.filter, filter === item.key && styles.filterActive]}
          >
            <Text style={[styles.filterText, filter === item.key && styles.filterTextActive]}>{item.label}</Text>
          </Pressable>
        ))}
      </ScrollView>

      <View style={styles.resultsRow}>
        <Text style={styles.results}>{visibleRows.length} {visibleRows.length === 1 ? 'event' : 'events'}</Text>
        {(search || filter !== 'all') ? (
          <Pressable onPress={() => { setSearch(''); setFilter('all'); }} accessibilityRole="button">
            <Text style={styles.clear}>Clear filters</Text>
          </Pressable>
        ) : null}
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      {!rows.length && !loading && !error ? (
        <View style={styles.empty}>
          <Ionicons name="time-outline" size={30} color={GREEN} />
          <Text style={styles.emptyTitle}>No activity yet</Text>
          <Text style={styles.emptyText}>Tracked sales, stock changes and payments will appear here.</Text>
        </View>
      ) : null}

      {!!rows.length && !visibleRows.length ? (
        <View style={styles.empty}>
          <Ionicons name="search-outline" size={27} color={GREEN} />
          <Text style={styles.emptyTitle}>No matching activity</Text>
          <Text style={styles.emptyText}>Try another search or clear the filters.</Text>
        </View>
      ) : null}

      {visibleRows.map((item, index) => {
        const action = item.action || '';
        const date = item.occurred_at || item.occurredAt;
        const metadata = item.metadata || {};
        const synced = Boolean(item.cloudSynced);
        const actor = item.actorName || (item.actor_id || item.actorId
          ? 'Member ' + String(item.actor_id || item.actorId).slice(0, 8)
          : 'Staff member unavailable');
        const branch = item.branch_id || item.branchId;
        return (
          <View key={item.id || item.client_event_id || item.clientEventId || index} style={styles.card}>
            <View style={styles.icon}>
              <Ionicons name={iconFor(action)} size={18} color={GREEN} />
            </View>
            <View style={styles.body}>
              <Text style={styles.action}>{labels[action] || String(action || 'Business activity').replace(/_/g, ' ')}</Text>
              <Text style={styles.summary}>{item.summary || 'No additional details recorded.'}</Text>
              <Text style={styles.meta}>{eventDate(date)} · {actor}{branch ? ' · Branch event' : ''}</Text>
              {metadata.amount != null ? <Text style={styles.amount}>GH₵ {money(metadata.amount)}</Text> : null}
            </View>
            <Text style={[styles.status, synced ? styles.synced : styles.pending]}>{synced ? 'CLOUD' : 'LOCAL'}</Text>
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F7FAF7' },
  content: { padding: 19, paddingBottom: 38 },
  eyebrow: { color: GREEN, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  title: { color: DARK, fontSize: 25, fontWeight: '900', marginTop: 5 },
  subtitle: { color: '#718078', fontSize: 12, lineHeight: 18, marginTop: 5 },
  info: { backgroundColor: '#E8F5E9', borderRadius: 12, padding: 12, marginTop: 16, flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  infoText: { color: DARK, fontSize: 10, lineHeight: 16, flex: 1 },
  searchBox: { minHeight: 45, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E3EBE5', borderRadius: 12, paddingHorizontal: 12, marginTop: 15, flexDirection: 'row', alignItems: 'center', gap: 8 },
  searchInput: { flex: 1, color: DARK, fontSize: 12, paddingVertical: 10 },
  filters: { gap: 7, paddingTop: 12, paddingBottom: 3 },
  filter: { borderWidth: 1, borderColor: '#E1E9E3', backgroundColor: '#FFFFFF', borderRadius: 20, paddingHorizontal: 12, paddingVertical: 8 },
  filterActive: { backgroundColor: DARK, borderColor: DARK },
  filterText: { color: '#627168', fontSize: 10, fontWeight: '700' },
  filterTextActive: { color: '#FFFFFF' },
  resultsRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 13, marginBottom: 2 },
  results: { color: '#718078', fontSize: 10, fontWeight: '700' },
  clear: { color: GREEN, fontSize: 10, fontWeight: '800' },
  error: { color: '#A33A2B', fontSize: 11, marginTop: 12 },
  empty: { backgroundColor: '#FFFFFF', borderRadius: 15, padding: 25, alignItems: 'center', marginTop: 13 },
  emptyTitle: { color: DARK, fontSize: 14, fontWeight: '800', marginTop: 10 },
  emptyText: { color: '#718078', fontSize: 11, textAlign: 'center', marginTop: 5, lineHeight: 17 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 13, padding: 12, marginTop: 9, borderWidth: 1, borderColor: '#E7EEE8', flexDirection: 'row', alignItems: 'flex-start', gap: 9 },
  icon: { width: 35, height: 35, borderRadius: 11, backgroundColor: '#E8F5E9', alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1 },
  action: { color: DARK, fontSize: 11, fontWeight: '900', textTransform: 'capitalize' },
  summary: { color: '#4D5D53', fontSize: 11, marginTop: 4, lineHeight: 16 },
  meta: { color: '#89958D', fontSize: 9, marginTop: 5, lineHeight: 14 },
  amount: { color: DARK, fontSize: 11, fontWeight: '800', marginTop: 4 },
  status: { fontSize: 8, fontWeight: '900', letterSpacing: 0.5 },
  synced: { color: GREEN },
  pending: { color: '#A36B13' },
});
