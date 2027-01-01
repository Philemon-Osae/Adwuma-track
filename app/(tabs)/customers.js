import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { getLocalCustomers, saveLocalCustomer, updateLocalCustomer } from '../../utils/customers';
import { syncLocalCustomers } from '../../utils/cloud';

const GREEN = '#00A651';
const DARK = '#0A4D2E';
const blank = { name: '', phone: '', email: '', address: '', note: '' };

export default function CustomersScreen() {
  const [customers, setCustomers] = useState([]);
  const [form, setForm] = useState(blank);
  const [editing, setEditing] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const refresh = useCallback(async () => setCustomers(await getLocalCustomers()), []);
  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));
  const pendingCount = customers.filter(item => !item.cloudSynced || item.syncStatus === 'pending').length;
  async function syncCustomers() {
    setSyncing(true);
    try {
      const result = await syncLocalCustomers();
      await refresh();
      Alert.alert('Customer sync complete', `${result.syncedCount} customer(s) synced to ${result.businessName}.${result.matchedCount ? `\n${result.matchedCount} existing cloud customer(s) matched by phone.` : ''}`);
    } catch (error) {
      Alert.alert('Customer sync failed', error.message || 'Please try again.');
    } finally { setSyncing(false); }
  }
  const field = (key, placeholder, keyboardType = 'default') => <TextInput value={form[key]} onChangeText={value => setForm(current => ({ ...current, [key]: value }))} placeholder={placeholder} keyboardType={keyboardType} autoCapitalize={key === 'email' ? 'none' : 'sentences'} style={styles.input} />;
  function openNew() { setEditing(null); setForm(blank); setShowForm(true); }
  function openEdit(customer) { setEditing(customer.id); setForm({ name: customer.name || '', phone: customer.phone || '', email: customer.email || '', address: customer.address || '', note: customer.note || '' }); setShowForm(true); }
  async function save() {
    setSaving(true);
    try {
      const updated = editing ? await updateLocalCustomer(editing, form) : await saveLocalCustomer(form);
      setCustomers(updated); setShowForm(false); setForm(blank); setEditing(null);
    } catch (error) { Alert.alert('Could not save customer', error.message || 'Please try again.'); }
    finally { setSaving(false); }
  }
  return <ScrollView style={styles.page} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
    <Text style={styles.eyebrow}>CUSTOMER DIRECTORY</Text>
    <Text style={styles.title}>Customers</Text>
    <Text style={styles.subtitle}>Keep customer contact details together and select registered customers when recording credit sales.</Text>
    <View style={styles.summary}><View><Text style={styles.summaryLabel}>REGISTERED CUSTOMERS</Text><Text style={styles.summaryValue}>{customers.length}</Text></View><Ionicons name="people" size={28} color="#C4E8D1" /></View>
    <Pressable disabled={syncing || customers.length === 0} style={[styles.syncButton, (syncing || customers.length === 0) && styles.disabled]} onPress={syncCustomers}><Ionicons name="cloud-upload-outline" size={17} color={DARK} /><Text style={styles.syncText}>{syncing ? 'Syncing customers…' : `Sync customers to cloud · ${pendingCount} pending`}</Text></Pressable>
    <Pressable style={styles.addButton} onPress={openNew}><Ionicons name="person-add-outline" size={18} color="#FFFFFF" /><Text style={styles.addText}>Add customer</Text></Pressable>
    {showForm && <View style={styles.form}>
      <Text style={styles.formTitle}>{editing ? 'Edit customer' : 'New customer'}</Text>
      <Text style={styles.label}>FULL NAME *</Text>{field('name', 'Customer name')}
      <Text style={styles.label}>PHONE NUMBER</Text>{field('phone', 'e.g. 024 000 0000', 'phone-pad')}
      <Text style={styles.label}>EMAIL (OPTIONAL)</Text>{field('email', 'name@example.com', 'email-address')}
      <Text style={styles.label}>ADDRESS / AREA</Text>{field('address', 'Town, area or location')}
      <Text style={styles.label}>NOTES</Text>{field('note', 'Optional notes')}
      <View style={styles.actions}><Pressable style={styles.cancel} onPress={() => setShowForm(false)}><Text style={styles.cancelText}>Cancel</Text></Pressable><Pressable disabled={saving} style={styles.save} onPress={save}><Text style={styles.saveText}>{saving ? 'Saving…' : 'Save customer'}</Text></Pressable></View>
    </View>}
    <Text style={styles.section}>Customer list</Text>
    {customers.length === 0 ? <View style={styles.empty}><Ionicons name="people-outline" size={30} color={GREEN} /><Text style={styles.emptyTitle}>No customers added</Text><Text style={styles.emptyText}>Add your regular customers to keep their details ready for sales and credit records.</Text></View> : customers.map(customer => <View key={customer.id} style={styles.card}>
      <View style={styles.person}><View style={styles.avatar}><Ionicons name="person-outline" size={19} color={GREEN} /></View><View style={{ flex: 1 }}><Text style={styles.name}>{customer.name}</Text><Text style={styles.meta}>{customer.phone || 'No phone number added'}</Text>{!!customer.address && <Text style={styles.meta}>{customer.address}</Text>}{!!customer.email && <Text style={styles.meta}>{customer.email}</Text>}</View><Pressable style={styles.edit} onPress={() => openEdit(customer)}><Ionicons name="create-outline" size={19} color={DARK} /></Pressable></View>
      {!!customer.note && <Text style={styles.note}>{customer.note}</Text>}\n      <Text style={styles.syncStatus}>{customer.cloudSynced ? 'Synced to cloud' : 'Pending cloud sync'}</Text>
    </View>)}
    <View style={styles.notice}><Ionicons name="information-circle-outline" size={17} color="#8A6518" /><Text style={styles.noticeText}>Customer names, phone numbers and notes sync to your active cloud business. Email and address stay on this device for now. Sync is manual while online.</Text></View>
  </ScrollView>;
}
const styles = StyleSheet.create({
  page:{flex:1,backgroundColor:'#F7FAF7'},content:{padding:19,paddingBottom:36},eyebrow:{color:GREEN,fontSize:10,fontWeight:'800',letterSpacing:1},title:{color:DARK,fontSize:24,fontWeight:'800',marginTop:5},subtitle:{color:'#718078',fontSize:12,lineHeight:18,marginTop:5},
  summary:{backgroundColor:DARK,borderRadius:16,padding:17,marginTop:18,flexDirection:'row',justifyContent:'space-between',alignItems:'center'},summaryLabel:{color:'#C4E8D1',fontSize:10,fontWeight:'700'},summaryValue:{color:'#FFFFFF',fontSize:25,fontWeight:'900',marginTop:5},
  syncButton:{backgroundColor:'#E8F5E9',borderRadius:12,padding:13,alignItems:'center',justifyContent:'center',flexDirection:'row',gap:8,marginTop:12,borderWidth:1,borderColor:'#C8E6D0'},syncText:{color:DARK,fontSize:11,fontWeight:'800'},disabled:{opacity:0.5},syncStatus:{color:'#39845A',fontSize:9,fontWeight:'700',marginTop:8},
  addButton:{backgroundColor:GREEN,borderRadius:12,padding:14,alignItems:'center',justifyContent:'center',flexDirection:'row',gap:8,marginTop:13},addText:{color:'#FFFFFF',fontSize:12,fontWeight:'800'},
  form:{backgroundColor:'#FFFFFF',borderRadius:15,padding:14,marginTop:14,borderWidth:1,borderColor:'#E6EEE8'},formTitle:{color:DARK,fontSize:15,fontWeight:'800'},label:{color:'#68766E',fontSize:9,fontWeight:'800',marginTop:13,marginBottom:6},input:{borderWidth:1,borderColor:'#DCE8DF',borderRadius:10,padding:12,color:DARK,fontSize:12},actions:{flexDirection:'row',gap:8,marginTop:15},cancel:{flex:1,padding:12,backgroundColor:'#E8EFEA',borderRadius:10,alignItems:'center'},cancelText:{color:'#52665A',fontWeight:'800',fontSize:11},save:{flex:1,padding:12,backgroundColor:DARK,borderRadius:10,alignItems:'center'},saveText:{color:'#FFFFFF',fontWeight:'800',fontSize:11},
  section:{color:DARK,fontSize:16,fontWeight:'800',marginTop:22,marginBottom:10},card:{backgroundColor:'#FFFFFF',borderRadius:14,padding:13,marginBottom:9,borderWidth:1,borderColor:'#E6EEE8'},person:{flexDirection:'row',alignItems:'center'},avatar:{width:39,height:39,borderRadius:12,backgroundColor:'#E8F5E9',alignItems:'center',justifyContent:'center',marginRight:10},name:{color:DARK,fontSize:13,fontWeight:'800'},meta:{color:'#849188',fontSize:10,marginTop:3},edit:{padding:8},note:{color:'#63766A',fontSize:10,marginTop:9,paddingTop:8,borderTopWidth:1,borderTopColor:'#EEF2EF'},
  empty:{backgroundColor:'#FFFFFF',borderRadius:15,padding:24,alignItems:'center',borderWidth:1,borderColor:'#E6EEE8'},emptyTitle:{color:DARK,fontSize:14,fontWeight:'800',marginTop:10},emptyText:{color:'#849188',fontSize:11,lineHeight:17,textAlign:'center',marginTop:5},
  notice:{flexDirection:'row',gap:7,backgroundColor:'#FFF7E6',borderRadius:12,padding:12,marginTop:16,alignItems:'flex-start'},noticeText:{color:'#7D642D',fontSize:10,lineHeight:16,flex:1}
});
