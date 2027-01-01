import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { createCloudBranch, getCloudWorkspace, setActiveBranchId } from '../../utils/cloud';
import { isSupabaseConfigured } from '../../utils/supabase';

const GREEN = '#00A651';
const DARK = '#0A4D2E';
const EMPTY = { name: '', code: '', address: '', phone: '' };

export default function BranchesScreen() {
  const [workspace, setWorkspace] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [switching, setSwitching] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getCloudWorkspace();
      setWorkspace(data);
    } catch (error) {
      Alert.alert('Could not load branches', error.message || 'Check your connection and sign-in.');
    } finally { setLoading(false); }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const field = (key, placeholder, keyboardType = 'default') => (
    <TextInput
      value={form[key]}
      onChangeText={value => setForm(current => ({ ...current, [key]: value }))}
      placeholder={placeholder}
      keyboardType={keyboardType}
      autoCapitalize={key === 'phone' || key === 'code' ? 'characters' : 'words'}
      style={styles.input}
      placeholderTextColor="#98A59C"
    />
  );

  async function chooseBranch(branch) {
    if (!workspace?.business || branch.id === workspace.branch?.id) return;
    setSwitching(branch.id);
    try {
      await setActiveBranchId(workspace.business.id, branch.id);
      const refreshed = await getCloudWorkspace();
      setWorkspace(refreshed);
      Alert.alert('Active branch changed', branch.name + ' is now the selected cloud branch for new syncs.');
    } catch (error) {
      Alert.alert('Could not switch branch', error.message || 'Please try again.');
    } finally { setSwitching(''); }
  }

  async function addBranch() {
    if (!workspace?.business) {
      Alert.alert('Cloud business required', 'Connect or select a cloud business in Profile first.');
      return;
    }
    if (!form.name.trim()) {
      Alert.alert('Branch name required', 'Enter a name for this branch.');
      return;
    }
    setSaving(true);
    try {
      const branch = await createCloudBranch({ businessId: workspace.business.id, ...form });
      await setActiveBranchId(workspace.business.id, branch.id);
      setForm(EMPTY);
      const refreshed = await getCloudWorkspace();
      setWorkspace(refreshed);
      Alert.alert('Branch created', branch.name + ' has been added and selected.');
    } catch (error) {
      Alert.alert('Could not create branch', error.message || 'Check your permissions and try again.');
    } finally { setSaving(false); }
  }

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.eyebrow}>BUSINESS LOCATIONS</Text>
      <Text style={styles.title}>Branches</Text>
      <Text style={styles.subtitle}>Manage your shop locations and choose where new cloud sales, expenses, purchases and stock movements are recorded.</Text>

      {!isSupabaseConfigured ? (
        <View style={styles.notice}><Text style={styles.noticeText}>Add your Supabase URL and publishable key to the local .env file to manage branches.</Text></View>
      ) : loading ? (
        <View style={styles.card}><Text style={styles.body}>Loading your business branches…</Text></View>
      ) : !workspace?.business ? (
        <View style={styles.notice}><Text style={styles.noticeText}>No cloud business is selected. Open Profile and connect or select a cloud business first.</Text></View>
      ) : (
        <>
          <View style={styles.businessCard}>
            <Ionicons name="business-outline" size={23} color="#FFFFFF" />
            <View style={{ flex: 1 }}>
              <Text style={styles.businessLabel}>CLOUD BUSINESS</Text>
              <Text style={styles.businessName}>{workspace.business.name}</Text>
            </View>
          </View>

          <Text style={styles.section}>Your branches ({workspace.branches?.length || 0})</Text>
          {(workspace.branches || []).map(branch => {
            const active = branch.id === workspace.branch?.id;
            return (
              <Pressable key={branch.id} disabled={Boolean(switching)} onPress={() => chooseBranch(branch)} style={[styles.branchCard, active && styles.branchActive]}>
                <View style={styles.branchIcon}><Ionicons name={branch.is_main ? 'home-outline' : 'storefront-outline'} size={21} color={active ? GREEN : DARK} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.branchName}>{branch.name}{branch.is_main ? ' · Main' : ''}</Text>
                  <Text style={styles.branchMeta}>{branch.code ? branch.code + ' · ' : ''}{branch.address || 'Location not added'}</Text>
                  {branch.phone ? <Text style={styles.branchMeta}>{branch.phone}</Text> : null}
                </View>
                {active ? <View style={styles.activePill}><Text style={styles.activeText}>ACTIVE</Text></View> : <Text style={styles.selectText}>{switching === branch.id ? 'Switching…' : 'Select'}</Text>}
              </Pressable>
            );
          })}

          <View style={styles.formCard}>
            <Text style={styles.section}>Add a branch</Text>
            <Text style={styles.help}>For example: Madina Shop, Tema Branch or Kasoa Outlet.</Text>
            <Text style={styles.label}>BRANCH NAME *</Text>{field('name', 'e.g. Madina Branch')}
            <Text style={styles.label}>BRANCH CODE (OPTIONAL)</Text>{field('code', 'e.g. MAD-01')}
            <Text style={styles.label}>ADDRESS / LOCATION</Text>{field('address', 'Town, area or street')}
            <Text style={styles.label}>PHONE NUMBER</Text>{field('phone', 'Branch contact number', 'phone-pad')}
            <Pressable disabled={saving} onPress={addBranch} style={[styles.addButton, saving && { opacity: 0.6 }]}>
              <Ionicons name="add-circle-outline" size={19} color="#FFFFFF" />
              <Text style={styles.addText}>{saving ? 'Creating branch…' : 'Create branch'}</Text>
            </Pressable>
          </View>

          <View style={styles.notice}>
            <Ionicons name="information-circle-outline" size={18} color="#8A6518" />
            <Text style={styles.noticeText}>Branch selection controls the branch ID used by cloud sync. Local inventory quantities are still shared within this business on this phone; separate per-branch offline stock and stock transfers are a later stage. Existing cloud stock balances remain branch-specific.</Text>
          </View>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F7FAF7' },
  content: { padding: 19, paddingBottom: 40 },
  eyebrow: { color: GREEN, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  title: { color: DARK, fontSize: 25, fontWeight: '800', marginTop: 5 },
  subtitle: { color: '#718078', fontSize: 12, lineHeight: 19, marginTop: 6, marginBottom: 18 },
  businessCard: { backgroundColor: DARK, borderRadius: 15, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 22 },
  businessLabel: { color: '#BDE8CE', fontSize: 9, fontWeight: '800', letterSpacing: 1 },
  businessName: { color: '#FFFFFF', fontSize: 16, fontWeight: '800', marginTop: 4 },
  section: { color: DARK, fontSize: 15, fontWeight: '800', marginBottom: 10, marginTop: 4 },
  branchCard: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 13, borderWidth: 1, borderColor: '#E5EDE7', flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 9 },
  branchActive: { borderColor: GREEN, backgroundColor: '#F0FAF3' },
  branchIcon: { width: 40, height: 40, borderRadius: 12, backgroundColor: '#E8F5E9', alignItems: 'center', justifyContent: 'center' },
  branchName: { color: DARK, fontSize: 13, fontWeight: '800' },
  branchMeta: { color: '#77847C', fontSize: 10, marginTop: 4 },
  activePill: { backgroundColor: '#DDF4E4', borderRadius: 20, paddingHorizontal: 9, paddingVertical: 5 },
  activeText: { color: '#087A3C', fontSize: 9, fontWeight: '900' },
  selectText: { color: GREEN, fontSize: 11, fontWeight: '800' },
  formCard: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 15, borderWidth: 1, borderColor: '#E5EDE7', marginTop: 16 },
  help: { color: '#77847C', fontSize: 11, marginBottom: 7 },
  label: { color: '#68766E', fontSize: 9, fontWeight: '800', marginTop: 12, marginBottom: 6 },
  input: { borderWidth: 1, borderColor: '#DCE8DF', borderRadius: 10, padding: 12, color: DARK, fontSize: 12 },
  addButton: { backgroundColor: GREEN, borderRadius: 11, padding: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 17 },
  addText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  notice: { backgroundColor: '#FFF8E8', borderColor: '#F1E0B7', borderWidth: 1, borderRadius: 12, padding: 12, flexDirection: 'row', gap: 8, marginTop: 16 },
  noticeText: { color: '#725B2D', fontSize: 10, lineHeight: 16, flex: 1 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 14, padding: 16 },
  body: { color: '#718078', fontSize: 12 }
});
