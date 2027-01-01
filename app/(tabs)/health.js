import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { runSystemHealthCheck } from '../../utils/healthCheck';

const GREEN = '#00A651';
const DARK = '#0A4D2E';
const palette = {
  pass: { background: '#E8F5E9', color: '#16834A', icon: 'checkmark-circle' },
  warning: { background: '#FFF5DF', color: '#9A6B12', icon: 'alert-circle' },
  fail: { background: '#FDEBE8', color: '#B63F32', icon: 'close-circle' }
};

export default function HealthScreen() {
  const router = useRouter();
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const run = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setResult(await runSystemHealthCheck());
    } catch (e) {
      setError(e?.message || 'The health check could not finish.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { run(); }, [run]));

  const status = result?.summary === 'healthy' ? 'All checked systems look good'
    : result?.summary === 'needs_attention' ? 'Some checks need attention'
    : 'Review these connection warnings';

  return <ScrollView style={styles.page} contentContainerStyle={styles.content}>
    <Text style={styles.eyebrow}>SYSTEM DIAGNOSTICS</Text>
    <Text style={styles.title}>System health</Text>
    <Text style={styles.subtitle}>A read-only check of your sign-in, business workspace, branch, local records and cloud sync readiness. It does not create, edit or delete business data.</Text>

    <View style={styles.hero}>
      <View style={styles.heroIcon}><Ionicons name="pulse-outline" size={25} color="#FFFFFF" /></View>
      <View style={{ flex: 1 }}>
        <Text style={styles.heroTitle}>{loading && !result ? 'Checking your setup…' : status}</Text>
        <Text style={styles.heroSub}>{result ? result.failures + ' failed · ' + result.warnings + ' warnings' : 'Checks run on this device'}</Text>
      </View>
      {loading ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name={result?.summary === 'healthy' ? 'shield-checkmark' : 'shield-outline'} size={25} color="#FFFFFF" />}
    </View>

    {loading && !result ? <View style={styles.loading}><ActivityIndicator color={GREEN} /><Text style={styles.loadingText}>Checking app configuration and workspace…</Text></View> : null}
    {error ? <Text style={styles.error}>{error}</Text> : null}

    {result?.checks?.map(item => {
      const look = palette[item.status] || palette.warning;
      return <View key={item.key} style={styles.check}>
        <View style={[styles.checkIcon, { backgroundColor: look.background }]}><Ionicons name={look.icon} size={20} color={look.color} /></View>
        <View style={{ flex: 1 }}>
          <Text style={styles.checkTitle}>{item.label}</Text>
          <Text style={styles.checkDetail}>{item.detail}</Text>
        </View>
        <Text style={[styles.status, { color: look.color }]}>{item.status === 'pass' ? 'OK' : item.status === 'fail' ? 'FAILED' : 'CHECK'}</Text>
      </View>;
    })}

    {result?.checkedAt ? <Text style={styles.timestamp}>Last checked: {new Date(result.checkedAt).toLocaleString()}</Text> : null}
    <Pressable disabled={loading} onPress={run} style={[styles.primary, loading && { opacity: 0.6 }]}>
      <Ionicons name="refresh-outline" size={18} color="#FFFFFF" />
      <Text style={styles.primaryText}>{loading ? 'Checking…' : 'Run checks again'}</Text>
    </Pressable>
    <Pressable onPress={() => router.push('/(tabs)/sync')} style={styles.secondary}>
      <Ionicons name="cloud-upload-outline" size={18} color={DARK} />
      <Text style={styles.secondaryText}>Open Sync Center</Text>
      <Ionicons name="chevron-forward" size={16} color={DARK} />
    </Pressable>
    <Pressable onPress={() => router.push('/(tabs)/profile')} style={styles.secondary}>
      <Ionicons name="storefront-outline" size={18} color={DARK} />
      <Text style={styles.secondaryText}>Open business profile</Text>
      <Ionicons name="chevron-forward" size={16} color={DARK} />
    </Pressable>
    <View style={styles.note}><Ionicons name="information-circle-outline" size={17} color="#8A6518" /><Text style={styles.noteText}>A passing check confirms that the app can read the relevant configuration or records. It does not prove SMS delivery, background sync, payment processing or multi-device behavior. Those require real device tests.</Text></View>
  </ScrollView>;
}

const styles = StyleSheet.create({
  page:{flex:1,backgroundColor:'#F7FAF7'},content:{padding:19,paddingBottom:38},eyebrow:{color:GREEN,fontSize:10,fontWeight:'900',letterSpacing:1},title:{color:DARK,fontSize:25,fontWeight:'900',marginTop:5},subtitle:{color:'#718078',fontSize:11,lineHeight:17,marginTop:6},
  hero:{backgroundColor:DARK,borderRadius:16,padding:15,marginTop:18,flexDirection:'row',alignItems:'center',gap:11},heroIcon:{width:43,height:43,borderRadius:13,backgroundColor:'#167A49',alignItems:'center',justifyContent:'center'},heroTitle:{color:'#FFFFFF',fontSize:12,fontWeight:'900'},heroSub:{color:'#C4E8D1',fontSize:10,marginTop:4},
  loading:{alignItems:'center',padding:25,gap:9},loadingText:{color:'#718078',fontSize:11},error:{color:'#B63F32',fontSize:11,marginTop:13},
  check:{backgroundColor:'#FFFFFF',borderRadius:13,borderWidth:1,borderColor:'#E5ECE6',padding:12,marginTop:9,flexDirection:'row',alignItems:'center',gap:10},checkIcon:{width:36,height:36,borderRadius:11,alignItems:'center',justifyContent:'center'},checkTitle:{color:DARK,fontSize:11,fontWeight:'900'},checkDetail:{color:'#718078',fontSize:10,lineHeight:15,marginTop:3},status:{fontSize:8,fontWeight:'900',letterSpacing:0.4},
  timestamp:{color:'#87938B',fontSize:9,textAlign:'center',marginTop:13},primary:{backgroundColor:GREEN,borderRadius:12,padding:14,marginTop:18,flexDirection:'row',justifyContent:'center',alignItems:'center',gap:8},primaryText:{color:'#FFFFFF',fontSize:11,fontWeight:'900'},
  secondary:{backgroundColor:'#FFFFFF',borderWidth:1,borderColor:'#DFE9E1',borderRadius:12,padding:13,marginTop:9,flexDirection:'row',alignItems:'center',gap:9},secondaryText:{color:DARK,fontSize:11,fontWeight:'800',flex:1},
  note:{flexDirection:'row',gap:7,backgroundColor:'#FFF7E6',borderRadius:12,padding:12,marginTop:16,alignItems:'flex-start'},noteText:{color:'#7D642D',fontSize:10,lineHeight:15,flex:1}
});
