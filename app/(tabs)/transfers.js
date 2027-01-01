import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { getCloudWorkspace, getCachedBranchWorkspace } from '../../utils/cloud';
import { getLocalProducts } from '../../utils/inventory';
import { recordLocalBranchTransfer } from '../../utils/branchTransfers';
import { isSupabaseConfigured } from '../../utils/supabase';

const GREEN = '#00A651';
const DARK = '#0A4D2E';
export default function TransfersScreen() {
  const [workspace, setWorkspace] = useState(null);
  const [products, setProducts] = useState([]);
  const [productId, setProductId] = useState('');
  const [destinationBranchId, setDestinationBranchId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      let cloud;
      try { cloud = await getCloudWorkspace(); }
      catch (onlineError) {
        cloud = await getCachedBranchWorkspace();
        if (!cloud) throw onlineError;
      }
      const localProducts = await getLocalProducts();
      setWorkspace(cloud); setProducts(localProducts);
      setProductId(current => localProducts.some(item => item.id === current) ? current : localProducts[0]?.id || '');
      setDestinationBranchId(current => cloud.branches?.some(item => item.id === current && item.id !== cloud.branch?.id) ? current : cloud.branches?.find(item => item.id !== cloud.branch?.id)?.id || '');
    } catch (error) { Alert.alert('Could not load transfer details', error.message || 'Check your connection.'); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const product = products.find(item => item.id === productId);
  const destinations = (workspace?.branches || []).filter(item => item.id !== workspace?.branch?.id);
  async function submit() {
    const qty = Number(quantity);
    if (!product) return Alert.alert('Choose a product', 'Select the product to transfer.');
    if (!destinationBranchId) return Alert.alert('Choose destination', 'Select another branch.');
    if (!Number.isFinite(qty) || qty <= 0) return Alert.alert('Invalid quantity', 'Enter a quantity greater than zero.');
    if (Math.abs(qty * 1000 - Math.round(qty * 1000)) > 1e-8) return Alert.alert('Invalid quantity precision', 'Use up to 3 decimal places for stock quantities.');
    setSaving(true);
    try {
      const target = destinations.find(item => item.id === destinationBranchId);
      const result = await recordLocalBranchTransfer({ productId, quantity: qty, destinationBranchId, destinationBranchName: target?.name, note });
      Alert.alert('Transfer recorded', qty + ' ' + (product.unit || '') + ' of ' + product.name + ' moved to ' + (target?.name || 'the destination branch') + '. Sync the movements when online.');
      setQuantity('1'); setNote(''); await load();
    } catch (error) { Alert.alert('Transfer not completed', error.message || 'Please try again.'); }
    finally { setSaving(false); }
  }
  return <ScrollView style={styles.page} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
    <Text style={styles.eyebrow}>INVENTORY CONTROL</Text><Text style={styles.title}>Stock transfers</Text>
    <Text style={styles.subtitle}>Move stock between branches. The source branch is the currently selected branch.</Text>
    {!isSupabaseConfigured ? <View style={styles.notice}><Text style={styles.noticeText}>Connect Supabase to manage branch transfers.</Text></View> : loading ? <Text style={styles.body}>Loading branches and stock…</Text> : !workspace?.business || !workspace?.branch ? <View style={styles.notice}><Text style={styles.noticeText}>Connect a cloud business and select a branch before transferring stock.</Text></View> : destinations.length === 0 ? <View style={styles.notice}><Text style={styles.noticeText}>Add at least one more branch in Manage Branches before making a transfer.</Text></View> : <>
      <View style={styles.route}><View style={styles.routeIcon}><Ionicons name="storefront-outline" size={20} color={GREEN}/></View><View style={{flex:1}}><Text style={styles.label}>FROM</Text><Text style={styles.branch}>{workspace.branch.name}</Text></View><Ionicons name="arrow-forward" size={20} color={GREEN}/></View>
      <Text style={styles.label}>DESTINATION BRANCH</Text>{destinations.map(item => <Pressable key={item.id} onPress={() => setDestinationBranchId(item.id)} style={[styles.option,destinationBranchId===item.id&&styles.selected]}><Text style={styles.optionText}>{item.name}</Text>{destinationBranchId===item.id?<Ionicons name="checkmark-circle" color={GREEN} size={20}/>:null}</Pressable>)}
      <Text style={styles.label}>PRODUCT</Text>{products.map(item => <Pressable key={item.id} onPress={() => setProductId(item.id)} style={[styles.option,productId===item.id&&styles.selected]}><View style={{flex:1}}><Text style={styles.optionText}>{item.name}</Text><Text style={styles.meta}>Available here: {item.quantity} {item.unit}</Text></View>{productId===item.id?<Ionicons name="checkmark-circle" color={GREEN} size={20}/>:null}</Pressable>)}
      <Text style={styles.label}>QUANTITY TO TRANSFER</Text><TextInput value={quantity} onChangeText={setQuantity} keyboardType="decimal-pad" accessibilityLabel="Quantity to transfer, up to three decimal places" style={styles.input} placeholder="e.g. 5" placeholderTextColor="#98A59C"/>
      <Text style={styles.label}>NOTE (OPTIONAL)</Text><TextInput value={note} onChangeText={setNote} maxLength={240} accessibilityLabel="Optional transfer note" style={styles.input} placeholder="Transfer reference or reason" placeholderTextColor="#98A59C"/>
      <Pressable disabled={saving} onPress={submit} style={[styles.button,saving&&{opacity:.6}]}><Ionicons name="swap-horizontal" size={19} color="#FFF"/><Text style={styles.buttonText}>{saving?'Recording transfer…':'Record stock transfer'}</Text></Pressable>
      <View style={styles.notice}><Ionicons name="information-circle-outline" size={18} color="#8A6518"/><Text style={styles.noticeText}>Transfers are recorded locally as a paired stock-out and stock-in movement. When synced, Supabase updates each branch balance. Both branches must belong to the selected business.</Text></View>
    </>}
  </ScrollView>;
}
const styles=StyleSheet.create({page:{flex:1,backgroundColor:'#F7FAF7'},content:{padding:19,paddingBottom:40},eyebrow:{color:GREEN,fontSize:10,fontWeight:'800',letterSpacing:1},title:{color:DARK,fontSize:25,fontWeight:'800',marginTop:5},subtitle:{color:'#718078',fontSize:12,lineHeight:19,marginTop:6,marginBottom:18},route:{backgroundColor:'#E8F5E9',borderRadius:14,padding:14,flexDirection:'row',alignItems:'center',gap:10,marginBottom:18},routeIcon:{width:38,height:38,borderRadius:12,backgroundColor:'#FFF',alignItems:'center',justifyContent:'center'},label:{color:'#68766E',fontSize:9,fontWeight:'800',letterSpacing:.5,marginTop:12,marginBottom:7},branch:{color:DARK,fontSize:14,fontWeight:'800',marginTop:3},option:{backgroundColor:'#FFF',borderWidth:1,borderColor:'#E5EDE7',borderRadius:11,padding:12,marginBottom:7,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},selected:{borderColor:GREEN,backgroundColor:'#F0FAF3'},optionText:{color:DARK,fontSize:12,fontWeight:'700'},meta:{color:'#7A887F',fontSize:10,marginTop:4},input:{backgroundColor:'#FFF',borderWidth:1,borderColor:'#DCE8DF',borderRadius:10,padding:12,color:DARK,fontSize:13},button:{backgroundColor:GREEN,borderRadius:12,padding:14,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:8,marginTop:20},buttonText:{color:'#FFF',fontSize:13,fontWeight:'800'},notice:{backgroundColor:'#FFF8E8',borderColor:'#F1E0B7',borderWidth:1,borderRadius:12,padding:12,flexDirection:'row',gap:8,marginTop:16},noticeText:{color:'#725B2D',fontSize:10,lineHeight:16,flex:1},body:{color:'#718078',fontSize:12}});
