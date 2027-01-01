import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { getLocalBranchContext } from './branchContext';
import { getBranchStockQuantity } from './branchStock';
const INVENTORY_KEY = '@adwuma_track_inventory_v1';
const ENABLED_KEY = '@adwuma_track_low_stock_alerts_enabled_v1';
const REMINDER_ID_KEY = '@adwuma_track_low_stock_reminder_id_v1';
const CHANNEL_ID = 'stock-alerts';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

async function configureChannel() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Stock alerts',
      importance: Notifications.AndroidImportance.DEFAULT,
      sound: 'default',
    });
  }
}

export async function areLowStockAlertsEnabled() {
  return (await AsyncStorage.getItem(ENABLED_KEY)) === 'true';
}

export async function enableLowStockAlerts() {
  await configureChannel();
  const current = await Notifications.getPermissionsAsync();
  let status = current.status;
  if (status !== 'granted') {
    const requested = await Notifications.requestPermissionsAsync();
    status = requested.status;
  }
  if (status !== 'granted') {
    throw new Error('Notification permission was not granted. Enable notifications for Adwuma Track in your phone settings.');
  }
  await AsyncStorage.setItem(ENABLED_KEY, 'true');
  await refreshLowStockReminder();
  return true;
}

export async function refreshLowStockReminder() {
  if (!(await areLowStockAlertsEnabled())) return { scheduled: false, reason: 'Alerts are disabled.' };

  let products = [];
  try {
    const raw = await AsyncStorage.getItem(INVENTORY_KEY);
    const stored = raw ? JSON.parse(raw) : [];
    const { branchId } = await getLocalBranchContext();
    products = await Promise.all(stored.map(async product => ({
      ...product,
      quantity: await getBranchStockQuantity(product.id, branchId, product.quantity),
    })));
  } catch {
    products = [];
  }
  const lowProducts = products.filter(product =>
    Number(product.quantity || 0) <= Number(product.lowStockThreshold || 0)
  );

  const oldId = await AsyncStorage.getItem(REMINDER_ID_KEY);
  if (oldId) await Notifications.cancelScheduledNotificationAsync(oldId);
  await AsyncStorage.removeItem(REMINDER_ID_KEY);

  if (lowProducts.length === 0) return { scheduled: false, lowCount: 0 };

  await configureChannel();
  const id = await Notifications.scheduleNotificationAsync({
    content: {
      title: 'Adwuma Track · Stock reminder',
      body: lowProducts.length === 1
        ? '1 product is at or below its low-stock level. Review your inventory and plan a restock.'
        : `${lowProducts.length} products are at or below their low-stock levels. Review your inventory and plan a restock.`,
      sound: 'default',
      data: { screen: 'inventory', type: 'low_stock_daily' },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour: 6,
      minute: 0,
      ...(Platform.OS === 'android' ? { channelId: CHANNEL_ID } : {}),
    },
  });
  await AsyncStorage.setItem(REMINDER_ID_KEY, id);
  return { scheduled: true, lowCount: lowProducts.length };
}

export async function disableLowStockAlerts() {
  const oldId = await AsyncStorage.getItem(REMINDER_ID_KEY);
  if (oldId) await Notifications.cancelScheduledNotificationAsync(oldId);
  await AsyncStorage.multiRemove([ENABLED_KEY, REMINDER_ID_KEY]);
  return true;
}
