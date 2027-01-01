import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { getActivityLog } from '../../utils/auditLog';
import { getCloudWorkspace } from '../../utils/cloud';
const GREEN='#00A651', DARK='#0A4D2E';
const labels={sale_created:'Sale recorded',sale_returned:'Sale return recorded',product_created:'Product added',stock_adjusted:'Stock adjusted',purchase_recorded:'Stock purchased',branch_transfer:'Stock transferred',expense_recorded:'Expense recorded',debt_repayment:'Debtor repayment',supplier_payment:'Supplier payment'};
function money(v){return Number(v||0).toLocaleString('en-GH',{minimumFractionDigits:2,maximumFractionDigits:2});}
export default function ActivityScreen(){
 const [rows,setRows]=useState([]),[businessName,setBusinessName]=useState(''),[loading,setLoading]=useState(false),[error,setError]=useState('');
 const refresh=useCallback(async()=>{setLoading(true);setError('');try{const [events,workspace]=await Promise.all([getActivityLog(250),getCloudWorkspace().catch(()=>null)]);setRows(events);setBusinessName(workspace?.business?.name||'');}catch(e){setError(e.message||'Activity could not be loaded.');}finally{setLoading(false);}},[]);
 useFocusEffect(useCallback(()=>{refresh();},[refresh]));
 return <ScrollView style={styles.page} contentContainerStyle={styles.content} refreshControl={<RefreshControl refreshing={loading} onRefresh={refresh} tintColor={GREEN}/>}>
  <Text style={styles.eyebrow}>BUSINESS CONTROL</Text><Text style={styles.title}>Activity log</Text><Text style={styles.subtitle}>{businessName||'Your business'} · Important actions recorded across your business.</Text>
  <View style={styles.info}><Ionicons name="shield-checkmark-outline" size={18} color={GREEN}/><Text style={styles.infoText}>Cloud activity is append-only. Offline events stay on this phone until they sync.</Text></View>
  {error?<Text style={styles.error}>{error}</Text>:null}
  {!rows.length&&!loading?<View style={styles.empty}><Ionicons name="time-outline" size={30} color={GREEN}/><Text style={styles.emptyTitle}>No activity yet</Text><Text style={styles.emptyText}>Tracked sales, stock changes and payments will appear here.</Text></View>:null}
  {rows.map((item,index)=>{const action=item.action,date=item.occurred_at||item.occurredAt,metadata=item.metadata||{},synced=Boolean(item.cloudSynced);return <View key={item.id||item.client_event_id||index} style={styles.card}>
   <View style={styles.icon}><Ionicons name={action==='expense_recorded'?'wallet-outline':action==='sale_created'?'receipt-outline':action==='branch_transfer'?'git-branch-outline':'time-outline'} size={18} color={GREEN}/></View>
   <View style={styles.body}><Text style={styles.action}>{labels[action]||String(action||'Business activity').replace(/_/g,' ')}</Text><Text style={styles.summary}>{item.summary}</Text><Text style={styles.meta}>{date?new Date(date).toLocaleString():'Date unavailable'}{item.branch_id||item.branchId?' · Branch activity':''}{item.actorName?' · '+item.actorName:item.actor_id||item.actorId?' · Member '+String(item.actor_id||item.actorId).slice(0,8):''}</Text>{metadata.amount!=null?<Text style={styles.amount}>GH₵ {money(metadata.amount)}</Text>:null}</View>
   <Text style={[styles.status,synced?styles.synced:styles.pending]}>{synced?'CLOUD':'LOCAL'}</Text>
  </View>;})}
 </ScrollView>;
}
const styles=StyleSheet.create({page:{flex:1,backgroundColor:'#F7FAF7'},content:{padding:19,paddingBottom:38},eyebrow:{color:GREEN,fontSize:10,fontWeight:'800',letterSpacing:1},title:{color:DARK,fontSize:25,fontWeight:'900',marginTop:5},subtitle:{color:'#718078',fontSize:12,lineHeight:18,marginTop:5},info:{backgroundColor:'#E8F5E9',borderRadius:12,padding:12,marginTop:16,flexDirection:'row',alignItems:'flex-start',gap:8},infoText:{color:DARK,fontSize:10,lineHeight:16,flex:1},error:{color:'#A33A2B',fontSize:11,marginTop:12},empty:{backgroundColor:'#FFFFFF',borderRadius:15,padding:25,alignItems:'center',marginTop:16},emptyTitle:{color:DARK,fontSize:14,fontWeight:'800',marginTop:10},emptyText:{color:'#718078',fontSize:11,textAlign:'center',marginTop:5},card:{backgroundColor:'#FFFFFF',borderRadius:13,padding:12,marginTop:9,borderWidth:1,borderColor:'#E7EEE8',flexDirection:'row',alignItems:'flex-start',gap:9},icon:{width:35,height:35,borderRadius:11,backgroundColor:'#E8F5E9',alignItems:'center',justifyContent:'center'},body:{flex:1},action:{color:DARK,fontSize:11,fontWeight:'900',textTransform:'capitalize'},summary:{color:'#4D5D53',fontSize:11,marginTop:4},meta:{color:'#89958D',fontSize:9,marginTop:5},amount:{color:DARK,fontSize:11,fontWeight:'800',marginTop:4},status:{fontSize:8,fontWeight:'900',letterSpacing:0.5},synced:{color:GREEN},pending:{color:'#A36B13'}});
