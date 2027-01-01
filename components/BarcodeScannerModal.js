import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
const GREEN = '#00A651';
const DARK = '#0A4D2E';
export default function BarcodeScannerModal({ visible, onClose, onScanned, title = 'Scan barcode' }) {
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  useEffect(() => { if (visible) setScanned(false); }, [visible]);
  useEffect(() => {
    if (visible && permission && !permission.granted && permission.canAskAgain) requestPermission();
  }, [visible, permission, requestPermission]);
  const handleScan = ({ data }) => {
    if (scanned || !data) return;
    setScanned(true);
    onScanned(String(data).trim());
  };
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.page, { paddingTop: insets.top + 12, paddingBottom: insets.bottom + 12 }]}>
        <View style={styles.header}>
          <View><Text style={styles.eyebrow}>ADWUMA TRACK</Text><Text style={styles.title}>{title}</Text></View>
          <Pressable onPress={onClose} style={styles.close}><Ionicons name="close" size={23} color={DARK} /></Pressable>
        </View>
        {!permission ? <View style={styles.message}><ActivityIndicator color={GREEN} /><Text style={styles.messageText}>Checking camera permission…</Text></View>
        : !permission.granted ? <View style={styles.message}>
          <Ionicons name="camera-outline" size={42} color={GREEN} /><Text style={styles.messageTitle}>Camera access needed</Text>
          <Text style={styles.messageText}>Allow camera access to scan product barcodes.</Text>
          {permission.canAskAgain ? <Pressable onPress={requestPermission} style={styles.action}><Text style={styles.actionText}>Allow camera</Text></Pressable> : <Text style={styles.messageText}>Enable camera permission for Adwuma Track in your phone settings, then reopen the scanner.</Text>}
        </View> : <View style={styles.cameraWrap}>
          <CameraView style={StyleSheet.absoluteFillObject} facing="back" active={visible}
            barcodeScannerSettings={{ barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'itf14', 'qr'] }}
            onBarcodeScanned={scanned ? undefined : handleScan} />
          <View pointerEvents="none" style={styles.scanFrame}><View style={styles.cornerTopLeft} /><View style={styles.cornerTopRight} /><View style={styles.cornerBottomLeft} /><View style={styles.cornerBottomRight} /></View>
          <View style={styles.instruction}><Text style={styles.instructionText}>Hold the barcode inside the frame. Scanning happens automatically.</Text></View>
        </View>}
        <Pressable onPress={onClose} style={styles.cancel}><Text style={styles.cancelText}>Cancel scanning</Text></Pressable>
      </View>
    </Modal>
  );
}
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F7FAF7', paddingTop: 12, paddingHorizontal: 18, paddingBottom: 12 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 },
  eyebrow: { color: GREEN, fontSize: 10, fontWeight: '800', letterSpacing: 1 }, title: { color: DARK, fontSize: 20, fontWeight: '800', marginTop: 4 },
  close: { width: 42, height: 42, borderRadius: 13, backgroundColor: '#E8F5E9', alignItems: 'center', justifyContent: 'center' },
  cameraWrap: { flex: 1, borderRadius: 18, overflow: 'hidden', backgroundColor: '#101810' },
  scanFrame: { position: 'absolute', width: '78%', height: 150, alignSelf: 'center', top: '35%' },
  cornerTopLeft: { position: 'absolute', top: 0, left: 0, width: 35, height: 35, borderTopWidth: 4, borderLeftWidth: 4, borderColor: '#FFFFFF', borderTopLeftRadius: 9 },
  cornerTopRight: { position: 'absolute', top: 0, right: 0, width: 35, height: 35, borderTopWidth: 4, borderRightWidth: 4, borderColor: '#FFFFFF', borderTopRightRadius: 9 },
  cornerBottomLeft: { position: 'absolute', bottom: 0, left: 0, width: 35, height: 35, borderBottomWidth: 4, borderLeftWidth: 4, borderColor: '#FFFFFF', borderBottomLeftRadius: 9 },
  cornerBottomRight: { position: 'absolute', bottom: 0, right: 0, width: 35, height: 35, borderBottomWidth: 4, borderRightWidth: 4, borderColor: '#FFFFFF', borderBottomRightRadius: 9 },
  instruction: { position: 'absolute', bottom: 20, left: 18, right: 18, backgroundColor: 'rgba(0,0,0,0.68)', padding: 13, borderRadius: 11 },
  instructionText: { color: '#FFFFFF', fontSize: 12, textAlign: 'center' },
  message: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 22, gap: 12 },
  messageTitle: { color: DARK, fontSize: 17, fontWeight: '800' }, messageText: { color: '#718078', fontSize: 12, textAlign: 'center', lineHeight: 18 },
  action: { backgroundColor: GREEN, paddingHorizontal: 22, paddingVertical: 13, borderRadius: 11, marginTop: 5 }, actionText: { color: '#FFFFFF', fontWeight: '800', fontSize: 12 },
  cancel: { backgroundColor: '#E8F5E9', borderRadius: 12, padding: 15, alignItems: 'center', marginTop: 14 }, cancelText: { color: DARK, fontWeight: '800', fontSize: 12 }
});
