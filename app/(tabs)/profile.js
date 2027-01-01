import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { getBusinessProfile, saveBusinessProfile } from '../../utils/business';
import { createBusinessForCurrentUser, getCloudWorkspace, getMyBusinesses, setActiveBusinessId } from '../../utils/cloud';
import { isSupabaseConfigured } from '../../utils/supabase';

const GREEN = '#00A651';
const DARK = '#0A4D2E';
const empty = { name: '', type: '', ownerName: '', phone: '', email: '', location: '' };

export default function ProfileScreen() {
  const [form, setForm] = useState(empty);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState(null);
  const [saved, setSaved] = useState(false);
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudBusiness, setCloudBusiness] = useState(null);
  const [cloudChoices, setCloudChoices] = useState([]);
  const [cloudMessage, setCloudMessage] = useState('');

  const load = useCallback(async () => {
    const profile = await getBusinessProfile();
    setForm({ name: profile.name || '', type: profile.type || '', ownerName: profile.ownerName || '', phone: profile.phone || '', email: profile.email || '', location: profile.location || '' });
    setSavedAt(profile.updatedAt);
    setSaved(Boolean(profile.updatedAt));
    if (isSupabaseConfigured) {
      try {
        const workspace = await getCloudWorkspace();
        setCloudBusiness(workspace.business);
        setCloudChoices(workspace.businesses);
        setCloudMessage(workspace.business ? 'Cloud business connected.' : 'No cloud business found. Create one to enable inventory backup.');
      } catch (error) {
        setCloudMessage(error.message || 'Sign in to connect a cloud business.');
      }
    } else setCloudMessage('Add your Supabase settings to the local .env file first.');
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));
  const field = (key, placeholder, keyboardType = 'default') => <TextInput value={form[key]} onChangeText={value => { setForm(current => ({ ...current, [key]: value })); setSaved(false); }} placeholder={placeholder} keyboardType={keyboardType} autoCapitalize={key === 'email' ? 'none' : 'sentences'} autoCorrect={key !== 'email'} accessibilityLabel={placeholder} returnKeyType="next" style={styles.input} />;
  async function submit() {
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return Alert.alert('Check email address', 'Enter a valid email address or leave the optional field blank.');
    setSaving(true);
    try {
      const profile = await saveBusinessProfile(form);
      setForm({ name: profile.name, type: profile.type, ownerName: profile.ownerName, phone: profile.phone, email: profile.email, location: profile.location });
      setSavedAt(profile.updatedAt); setSaved(true);
      Alert.alert('Business profile saved', 'Your business details have been saved on this device.');
    } catch (error) { Alert.alert('Could not save profile', error.message || 'Please try again.'); }
    finally { setSaving(false); }
  }
  async function connectBusiness() {
    if (!form.name.trim()) return Alert.alert('Business name required', 'Save your business name first.');
    setCloudBusy(true);
    try {
      const business = await createBusinessForCurrentUser({ name: form.name, type: form.type });
      setCloudBusiness(business);
      setCloudChoices([business]);
      setCloudMessage('Cloud business created. Its main branch is being prepared by Supabase.');
      Alert.alert('Cloud business connected', business.name + ' is now linked to your account.');
    } catch (error) { Alert.alert('Could not connect business', error.message || 'Check your sign-in and try again.'); }
    finally { setCloudBusy(false); }
  }
  async function switchBusiness(id) {
    setCloudBusy(true);
    try {
      await setActiveBusinessId(id);
      const [workspace, profile] = await Promise.all([getCloudWorkspace(), getBusinessProfile()]);
      setCloudBusiness(workspace.business);
      setCloudChoices(workspace.businesses);
      setForm({ name: profile.name || '', type: profile.type || '', ownerName: profile.ownerName || '', phone: profile.phone || '', email: profile.email || '', location: profile.location || '' });
      setSavedAt(profile.updatedAt);
      setSaved(Boolean(profile.updatedAt));
      setCloudMessage('Active cloud business: ' + workspace.business.name + '. Its offline records are now isolated on this device.');
    } catch (error) { Alert.alert('Could not switch business', error.message || 'Please try again.'); }
    finally { setCloudBusy(false); }
  }
  return <ScrollView style={styles.page} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <Text style={styles.eyebrow}>BUSINESS SETTINGS</Text>
    <Text style={styles.title}>Business profile</Text>
    <Text style={styles.subtitle}>Set up the details used to identify your shop in Adwuma Track.</Text>
    <View style={styles.hero}><View style={styles.heroIcon}><Ionicons name="storefront-outline" size={25} color="#FFFFFF" /></View><View style={{ flex: 1 }}><Text style={styles.heroTitle}>{form.name || 'Your business'}</Text><Text style={styles.heroSub}>{form.type || 'Business type not set'}</Text></View><View style={styles.currencyPill}><Text style={styles.currencyText}>GH₵ · GHS</Text></View></View>
    <View style={styles.form}>
      <Text style={styles.section}>Business information</Text>
      <Text style={styles.label}>BUSINESS / SHOP NAME *</Text>{field('name', 'e.g. Adom Provision Store')}
      <Text style={styles.label}>BUSINESS TYPE</Text>{field('type', 'e.g. Provision shop, pharmacy, fashion')}
      <Text style={styles.label}>BUSINESS LOCATION</Text>{field('location', 'Town, area or shop location')}
      <Text style={styles.section}>Owner contact details</Text>
      <Text style={styles.helper}>These details help identify the business owner and provide contact information on your local profile.</Text>
      <Text style={styles.label}>OWNER / CONTACT PERSON</Text>{field('ownerName', 'Full name')}
      <Text style={styles.label}>PHONE NUMBER</Text>{field('phone', 'e.g. 024 000 0000', 'phone-pad')}
      <Text style={styles.label}>EMAIL (OPTIONAL)</Text>{field('email', 'name@example.com', 'email-address')}
      <Text style={styles.section}>Currency</Text>
      <View style={styles.currencyCard}><Ionicons name="cash-outline" size={21} color={GREEN} /><View style={{ flex: 1 }}><Text style={styles.currencyTitle}>Ghanaian Cedi</Text><Text style={styles.currencySub}>GHS · GH₵ · Default currency for Ghana</Text></View><Ionicons name="checkmark-circle" size={20} color={GREEN} /></View>
      <Pressable disabled={saving} onPress={submit} style={[styles.saveButton, saving && { opacity: 0.6 }]}><Ionicons name="save-outline" size={18} color="#FFFFFF" /><Text style={styles.saveText}>{saving ? 'Saving…' : 'Save business profile'}</Text></Pressable>
      {saved && <Text style={styles.savedNote}>Last saved {savedAt ? new Date(savedAt).toLocaleString() : 'recently'}</Text>}
    </View>
    <View style={styles.cloudCard}>
      <View style={styles.cloudHeading}><Ionicons name="cloud-outline" size={21} color={GREEN} /><Text style={styles.cloudTitle}>Cloud business & backup</Text></View>
      <Text style={styles.cloudText}>{cloudBusiness ? 'Connected business: ' + cloudBusiness.name : cloudMessage}</Text>
      {!cloudBusiness && <Pressable disabled={cloudBusy || !isSupabaseConfigured} onPress={connectBusiness} style={[styles.cloudButton, (cloudBusy || !isSupabaseConfigured) && { opacity: 0.55 }]}><Text style={styles.cloudButtonText}>{cloudBusy ? 'Connecting…' : 'Connect this business to Supabase'}</Text></Pressable>}
      {cloudChoices.length > 1 && <View style={{ marginTop: 10 }}><Text style={styles.label}>ACTIVE CLOUD BUSINESS</Text>{cloudChoices.map(item => <Pressable key={item.id} onPress={() => switchBusiness(item.id)} style={[styles.choice, cloudBusiness?.id === item.id && styles.choiceActive]}><Text style={styles.choiceText}>{item.name}{cloudBusiness?.id === item.id ? '  ✓' : ''}</Text></Pressable>)}</View>}
      <Text style={styles.cloudHint}>{cloudMessage}</Text>
      <Text style={styles.cloudHint}>Each cloud business has a separate offline workspace on this phone. Switching businesses saves the current workspace and opens the selected one. For a business already backed up online, open Sync Center and restore its cloud data. Your first cloud connection keeps your existing offline records with that business.</Text>
    </View>
    <View style={styles.notice}><Ionicons name="information-circle-outline" size={17} color="#8A6518" /><Text style={styles.noticeText}>Your business profile details are stored locally. Cloud business creation is separate and requires an authenticated Supabase account.</Text></View>
  </ScrollView>;
}
const styles = StyleSheet.create({
  page:{flex:1,backgroundColor:'#F7FAF7'},content:{padding:19,paddingBottom:36},eyebrow:{color:GREEN,fontSize:10,fontWeight:'800',letterSpacing:1},title:{color:DARK,fontSize:24,fontWeight:'800',marginTop:5},subtitle:{color:'#718078',fontSize:12,lineHeight:18,marginTop:5},
  hero:{backgroundColor:DARK,borderRadius:16,padding:15,marginTop:18,flexDirection:'row',alignItems:'center',gap:10},heroIcon:{width:43,height:43,borderRadius:13,backgroundColor:'#167A49',alignItems:'center',justifyContent:'center'},heroTitle:{color:'#FFFFFF',fontSize:14,fontWeight:'800'},heroSub:{color:'#C4E8D1',fontSize:10,marginTop:4},currencyPill:{backgroundColor:'#FFFFFF',borderRadius:8,paddingHorizontal:8,paddingVertical:6},currencyText:{color:DARK,fontSize:9,fontWeight:'900'},
  form:{backgroundColor:'#FFFFFF',borderRadius:16,padding:15,marginTop:14,borderWidth:1,borderColor:'#E6EEE8'},section:{color:DARK,fontSize:14,fontWeight:'800',marginTop:17,marginBottom:4},helper:{color:'#829087',fontSize:10,lineHeight:15,marginTop:3},label:{color:'#68766E',fontSize:9,fontWeight:'800',marginTop:13,marginBottom:6},input:{borderWidth:1,borderColor:'#DCE8DF',borderRadius:10,padding:12,color:DARK,fontSize:12},currencyCard:{flexDirection:'row',alignItems:'center',gap:10,backgroundColor:'#F3F8F4',padding:12,borderRadius:11,marginTop:8},currencyTitle:{color:DARK,fontSize:12,fontWeight:'800'},currencySub:{color:'#718078',fontSize:10,marginTop:3},
  saveButton:{backgroundColor:GREEN,borderRadius:12,padding:14,alignItems:'center',justifyContent:'center',flexDirection:'row',gap:8,marginTop:20},saveText:{color:'#FFFFFF',fontSize:12,fontWeight:'800'},savedNote:{color:'#718078',fontSize:10,textAlign:'center',marginTop:10},
  cloudCard:{backgroundColor:'#FFFFFF',borderRadius:16,padding:15,marginTop:14,borderWidth:1,borderColor:'#DDEBE1'},cloudHeading:{flexDirection:'row',alignItems:'center',gap:8},cloudTitle:{fontSize:14,fontWeight:'800',color:DARK},cloudText:{fontSize:11,color:'#53645A',lineHeight:17,marginTop:10},cloudButton:{backgroundColor:GREEN,borderRadius:10,padding:12,alignItems:'center',marginTop:12},cloudButtonText:{color:'#FFFFFF',fontSize:11,fontWeight:'800'},cloudHint:{fontSize:10,color:'#77867D',marginTop:8,lineHeight:15},choice:{padding:10,borderWidth:1,borderColor:'#E2EBE4',borderRadius:9,marginTop:6},choiceActive:{backgroundColor:'#E8F5E9',borderColor:GREEN},choiceText:{fontSize:11,color:DARK,fontWeight:'700'},
  notice:{flexDirection:'row',gap:7,backgroundColor:'#FFF7E6',borderRadius:12,padding:12,marginTop:14,alignItems:'flex-start'},noticeText:{color:'#7D642D',fontSize:10,lineHeight:16,flex:1}
});
