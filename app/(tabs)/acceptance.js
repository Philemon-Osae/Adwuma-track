import { useCallback, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

const KEY = '@adwuma_track_acceptance_checklist_v1';
const GREEN = '#00A651';
const DARK = '#0A4D2E';
const steps = [
  { id:'otp', phase:'ACCOUNT', title:'Verify phone number with SMS OTP', detail:'Use a dedicated test phone/account. Create an account, wait for the SMS, enter the code and confirm that the app proceeds into the business setup flow.', route:'/auth', action:'Open sign-in', expected:'The account is verified and a signed-in session exists.', caution:'SMS delivery depends on the configured Supabase/Twilio provider. Do not use someone else’s phone number.' },
  { id:'business', phase:'BUSINESS SETUP', title:'Create the test business', detail:'Complete the first-run form using a clearly labelled test business name, such as “Adwuma QA Test Shop”.', route:'/onboarding', action:'Open business setup', expected:'The new business appears on the dashboard with GHS currency.' },
  { id:'owner', phase:'ACCESS & BRANCH', title:'Confirm owner access and Main branch', detail:'Open System health and review the business access and active branch checks.', route:'/(tabs)/health', action:'Open system health', expected:'Business access shows an active owner role and an active Main branch.' },
  { id:'product', phase:'INVENTORY', title:'Add one test product', detail:'Create a product with a small opening quantity, a buying price and a selling price. Use a clearly identifiable test product.', route:'/(tabs)/inventory', action:'Open inventory', expected:'The product appears in the active branch with the expected quantity.' },
  { id:'sale', phase:'SALES', title:'Record one small Cash sale', detail:'Sell a small quantity of the test product using Cash. Check the total before confirming the sale.', route:'/(tabs)/transactions', action:'Open sales', expected:'A completed sale appears in transaction history with the correct amount.' },
  { id:'stock', phase:'SALES & STOCK', title:'Confirm stock reduced correctly', detail:'Return to inventory and compare the remaining quantity with the opening quantity minus the sold quantity.', route:'/(tabs)/inventory', action:'Check inventory', expected:'The active branch stock decreased by exactly the sold quantity.' },
  { id:'sync', phase:'CLOUD SYNC', title:'Sync the test records', detail:'With internet available, open Sync Center and run the available sync stages. Review any errors; do not repeatedly retry an unresolved conflict.', route:'/(tabs)/sync', action:'Open Sync Center', expected:'The test product, stock movement and sale sync successfully without duplicates.' },
  { id:'cloud', phase:'FINAL CHECK', title:'Recheck cloud workspace health', detail:'Run System health again and confirm that the account, workspace, branch and sync queue checks are healthy or understood.', route:'/(tabs)/health', action:'Run final health check', expected:'No unexplained failed checks or pending test records remain.' },
  { id:'android_device', phase:'ANDROID DEVICE', title:'Complete Android Expo Go verification', detail:'On a physical Android phone, open this same project in Expo Go. Check sign-in/navigation, safe areas and keyboard, camera barcode scanning, PDF receipt sharing/printing, local notification permission and reminder behavior. Record any feature unavailable in Expo Go as a limitation rather than marking it passed.', route:'/(tabs)/health', action:'Open system health', expected:'The app opens and core business flows work on Android; device-specific issues are recorded.' },
  { id:'ios_device', phase:'IOS DEVICE', title:'Complete iPhone Expo Go verification', detail:'On a physical iPhone, open this same project in Expo Go. Check sign-in/navigation, safe areas and keyboard, camera barcode scanning, PDF receipt sharing/printing, local notification permission and reminder behavior. Record any feature unavailable in Expo Go as a limitation rather than marking it passed.', route:'/(tabs)/health', action:'Open system health', expected:'The app opens and core business flows work on iOS; device-specific issues are recorded.' }
];

const palette = {
  pending:{label:'NOT TESTED',color:'#718078',background:'#EEF2EF'},
  pass:{label:'PASSED',color:'#16834A',background:'#E8F5E9'},
  fail:{label:'NEEDS FIX',color:'#B63F32',background:'#FDEBE8'}
};

export default function AcceptanceScreen() {
  const router = useRouter();
  const [results,setResults] = useState({});
  const [loaded,setLoaded] = useState(false);

  const load = useCallback(async () => {
    try {
      const raw = await AsyncStorage.getItem(KEY);
      setResults(raw ? JSON.parse(raw) : {});
    } catch {
      setResults({});
    } finally {
      setLoaded(true);
    }
  },[]);

  useFocusEffect(useCallback(() => { load(); },[load]));

  const counts = useMemo(() => ({
    pass:steps.filter(step=>results[step.id]==='pass').length,
    fail:steps.filter(step=>results[step.id]==='fail').length,
    pending:steps.filter(step=>!results[step.id]||results[step.id]==='pending').length
  }),[results]);

  async function mark(id,status) {
    const next = {...results,[id]:status};
    setResults(next);
    await AsyncStorage.setItem(KEY,JSON.stringify(next));
  }

  function reset() {
    Alert.alert('Reset test progress?','This clears only the checklist marks on this device. It does not delete any business records.',[
      {text:'Cancel',style:'cancel'},
      {text:'Reset progress',style:'destructive',onPress:async()=>{setResults({});await AsyncStorage.removeItem(KEY);}}
    ]);
  }

  return <ScrollView style={styles.page} contentContainerStyle={styles.content}>
    <Text style={styles.eyebrow}>RELEASE READINESS</Text>
    <Text style={styles.title}>Acceptance testing</Text>
    <Text style={styles.subtitle}>Follow the real first-time user journey. Mark each step only after you have personally verified the expected result.</Text>

    <View style={styles.warning}>
      <Ionicons name="warning-outline" size={20} color="#986A13" />
      <View style={{flex:1}}>
        <Text style={styles.warningTitle}>Use a dedicated test business</Text>
        <Text style={styles.warningText}>Sales and products entered during this test are real records. Use a test account and test business, not your everyday shop. This checklist never creates or deletes business records for you.</Text>
      </View>
    </View>

    <View style={styles.summary}>
      <View style={styles.summaryTop}><Text style={styles.summaryTitle}>Test progress</Text><Text style={styles.summaryCount}>{counts.pass} / {steps.length} passed</Text></View>
      <View style={styles.progress}><View style={[styles.progressFill,{width:(counts.pass/steps.length*100)+'%'}]} /></View>
      <View style={styles.summaryBottom}>
        <Text style={styles.summaryMeta}>{counts.pending} not tested</Text>
        <Text style={[styles.summaryMeta,counts.fail>0&&{color:'#B63F32'}]}>{counts.fail} need fixing</Text>
      </View>
    </View>

    {steps.map((step,index)=>{
      const status=results[step.id]||'pending';
      const look=palette[status]||palette.pending;
      return <View key={step.id} style={styles.step}>
        <View style={styles.stepHead}>
          <View style={styles.number}><Text style={styles.numberText}>{index+1}</Text></View>
          <View style={{flex:1}}>
            <Text style={styles.phase}>{step.phase}</Text>
            <Text style={styles.stepTitle}>{step.title}</Text>
          </View>
          <View style={[styles.badge,{backgroundColor:look.background}]}><Text style={[styles.badgeText,{color:look.color}]}>{look.label}</Text></View>
        </View>
        <Text style={styles.detail}>{step.detail}</Text>
        <View style={styles.expected}><Text style={styles.expectedLabel}>EXPECTED RESULT</Text><Text style={styles.expectedText}>{step.expected}</Text></View>
        {step.caution?<Text style={styles.caution}>{step.caution}</Text>:null}
        <Pressable onPress={()=>router.push(step.route)} style={styles.openButton}>
          <Text style={styles.openText}>{step.action}</Text><Ionicons name="arrow-forward" size={16} color={DARK}/>
        </Pressable>
        <View style={styles.markRow}>
          <Pressable onPress={()=>mark(step.id,'pass')} style={[styles.markButton,styles.passButton,status==='pass'&&styles.selectedPass]}>
            <Ionicons name="checkmark-circle-outline" size={16} color={status==='pass'?'#FFFFFF':'#16834A'}/><Text style={[styles.markText,{color:status==='pass'?'#FFFFFF':'#16834A'}]}>Passed</Text>
          </Pressable>
          <Pressable onPress={()=>mark(step.id,'fail')} style={[styles.markButton,styles.failButton,status==='fail'&&styles.selectedFail]}>
            <Ionicons name="alert-circle-outline" size={16} color={status==='fail'?'#FFFFFF':'#B63F32'}/><Text style={[styles.markText,{color:status==='fail'?'#FFFFFF':'#B63F32'}]}>Needs fixing</Text>
          </Pressable>
          <Pressable onPress={()=>mark(step.id,'pending')} style={styles.clearButton}><Text style={styles.clearText}>Clear</Text></Pressable>
        </View>
      </View>;
    })}

    <View style={styles.finish}>
      <Ionicons name={counts.pass===steps.length?'checkmark-circle':'flag-outline'} size={23} color={counts.pass===steps.length?'#16834A':GREEN}/>
      <Text style={styles.finishTitle}>{counts.pass===steps.length?'All checklist steps marked passed':'Testing is not complete'}</Text>
      <Text style={styles.finishText}>A completed checklist is a manual record of what you tested. It is not an automated certification or proof of production readiness.</Text>
    </View>
    <Pressable onPress={reset} style={styles.reset}><Ionicons name="refresh-outline" size={16} color="#718078"/><Text style={styles.resetText}>Reset checklist progress</Text></Pressable>
    <Text style={styles.footer}>Progress is saved on this device only.</Text>
  </ScrollView>;
}

const styles=StyleSheet.create({
 page:{flex:1,backgroundColor:'#F7FAF7'},content:{padding:18,paddingBottom:40},eyebrow:{color:GREEN,fontSize:10,fontWeight:'900',letterSpacing:1},title:{color:DARK,fontSize:25,fontWeight:'900',marginTop:5},subtitle:{color:'#718078',fontSize:11,lineHeight:17,marginTop:6},
 warning:{flexDirection:'row',gap:9,backgroundColor:'#FFF6E5',borderRadius:13,padding:13,marginTop:16},warningTitle:{color:'#765315',fontSize:11,fontWeight:'900'},warningText:{color:'#806A3C',fontSize:10,lineHeight:15,marginTop:4},
 summary:{backgroundColor:'#FFFFFF',borderWidth:1,borderColor:'#E5ECE6',borderRadius:15,padding:14,marginTop:14},summaryTop:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},summaryTitle:{color:DARK,fontSize:13,fontWeight:'900'},summaryCount:{color:GREEN,fontSize:11,fontWeight:'900'},progress:{height:7,backgroundColor:'#E8F0E9',borderRadius:8,overflow:'hidden',marginTop:12},progressFill:{height:'100%',backgroundColor:GREEN},summaryBottom:{flexDirection:'row',justifyContent:'space-between',marginTop:8},summaryMeta:{color:'#718078',fontSize:9,fontWeight:'700'},
 step:{backgroundColor:'#FFFFFF',borderWidth:1,borderColor:'#E5ECE6',borderRadius:15,padding:13,marginTop:12},stepHead:{flexDirection:'row',alignItems:'center',gap:9},number:{width:29,height:29,borderRadius:10,backgroundColor:'#E8F5E9',alignItems:'center',justifyContent:'center'},numberText:{color:DARK,fontSize:11,fontWeight:'900'},phase:{color:GREEN,fontSize:8,fontWeight:'900',letterSpacing:0.8},stepTitle:{color:DARK,fontSize:12,fontWeight:'900',marginTop:3},badge:{paddingHorizontal:7,paddingVertical:5,borderRadius:7},badgeText:{fontSize:7,fontWeight:'900'},detail:{color:'#718078',fontSize:10,lineHeight:15,marginTop:10},expected:{backgroundColor:'#F3F8F4',borderRadius:9,padding:10,marginTop:10},expectedLabel:{color:GREEN,fontSize:8,fontWeight:'900',letterSpacing:0.6},expectedText:{color:DARK,fontSize:10,lineHeight:15,marginTop:3},caution:{color:'#8A6518',fontSize:9,lineHeight:14,marginTop:8},
 openButton:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',borderWidth:1,borderColor:'#DCE9DF',borderRadius:9,padding:10,marginTop:11},openText:{color:DARK,fontSize:10,fontWeight:'900'},markRow:{flexDirection:'row',gap:7,marginTop:9},markButton:{flex:1,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:4,borderRadius:9,paddingVertical:9,borderWidth:1},passButton:{borderColor:'#B8DEC4',backgroundColor:'#F1F9F3'},failButton:{borderColor:'#F0C9C4',backgroundColor:'#FFF5F3'},selectedPass:{backgroundColor:'#16834A',borderColor:'#16834A'},selectedFail:{backgroundColor:'#B63F32',borderColor:'#B63F32'},markText:{fontSize:9,fontWeight:'900'},clearButton:{justifyContent:'center',paddingHorizontal:8},clearText:{color:'#718078',fontSize:9,fontWeight:'800'},
 finish:{backgroundColor:'#EDF6EF',borderRadius:14,padding:14,alignItems:'center',marginTop:16},finishTitle:{color:DARK,fontSize:12,fontWeight:'900',marginTop:7},finishText:{color:'#718078',fontSize:10,lineHeight:15,textAlign:'center',marginTop:5},reset:{flexDirection:'row',justifyContent:'center',alignItems:'center',gap:6,padding:14,marginTop:8},resetText:{color:'#718078',fontSize:10,fontWeight:'800'},footer:{color:'#9AA69E',fontSize:9,textAlign:'center',marginTop:3}
});
