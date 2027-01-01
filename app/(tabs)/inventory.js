import { useCallback, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { adjustLocalStock, getLocalProducts, saveLocalProduct } from '../../utils/inventory';
import { getLocalStockMovements } from '../../utils/stockMovements';
import { getLocalPurchases, recordLocalPurchase } from '../../utils/purchases';
import { syncLocalInventory } from '../../utils/cloud';
import { areLowStockAlertsEnabled, enableLowStockAlerts, disableLowStockAlerts, refreshLowStockReminder } from '../../utils/lowStockNotifications';
import BarcodeScannerModal from '../../components/BarcodeScannerModal';

const GREEN = '#00A651';
const DARK = '#0A4D2E';

function money(value) {
  return Number(value || 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function InventoryScreen() {
  const [products, setProducts] = useState([]);
  const [movements, setMovements] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [showPurchaseForm, setShowPurchaseForm] = useState(false);
  const [purchaseProductId, setPurchaseProductId] = useState('');
  const [purchaseQuantity, setPurchaseQuantity] = useState('1');
  const [purchaseUnitCost, setPurchaseUnitCost] = useState('');
  const [purchaseAmountPaid, setPurchaseAmountPaid] = useState('');
  const [supplier, setSupplier] = useState('');
  const [purchaseNote, setPurchaseNote] = useState('');
  const [savingPurchase, setSavingPurchase] = useState(false);
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [scannerVisible, setScannerVisible] = useState(false);
  const [unit, setUnit] = useState('piece');
  const [buyingPrice, setBuyingPrice] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [quantity, setQuantity] = useState('0');
  const [lowStock, setLowStock] = useState('5');
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [alertsEnabled, setAlertsEnabled] = useState(false);
  const [alertsBusy, setAlertsBusy] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [stockFilter, setStockFilter] = useState('all');

  const loadProducts = useCallback(async () => {
    const [savedProducts, savedMovements, savedPurchases] = await Promise.all([getLocalProducts(), getLocalStockMovements(), getLocalPurchases()]);
    setProducts(savedProducts);
    setMovements(savedMovements);
    setPurchases(savedPurchases);
    const enabled = await areLowStockAlertsEnabled();
    setAlertsEnabled(enabled);
    if (enabled) await refreshLowStockReminder().catch(() => {});
  }, []);
  useFocusEffect(useCallback(() => { loadProducts(); }, [loadProducts]));

  const submitProduct = async () => {
    const buy = Number(buyingPrice);
    const sell = Number(sellingPrice);
    const qty = Number(quantity);
    const threshold = Number(lowStock);
    if (!name.trim()) return Alert.alert('Product name required', 'Enter a name for this product.');
    if (!sellingPrice.trim() || !Number.isFinite(sell) || sell < 0) return Alert.alert('Invalid selling price', 'Enter a valid selling price.');
    if (buyingPrice.trim() && (!Number.isFinite(buy) || buy < 0)) return Alert.alert('Invalid buying price', 'Enter a valid buying price or leave it blank.');
    if (!Number.isFinite(qty) || qty < 0 || !Number.isFinite(threshold) || threshold < 0) return Alert.alert('Check stock quantity', 'Quantity and low-stock level must be zero or higher.');

    setSaving(true);
    try {
      const product = {
        id: String(Date.now()),
        name: name.trim(),
        sku: sku.trim(),
        barcode: barcode.trim() || null,
        unit: unit.trim() || 'piece',
        buyingPrice: buyingPrice.trim() ? Number(buy.toFixed(2)) : null,
        sellingPrice: Number(sell.toFixed(2)),
        quantity: Number(qty.toFixed(3)),
        lowStockThreshold: Number(threshold.toFixed(3)),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      const updated = await saveLocalProduct(product);
      setProducts(updated);
      setName(''); setSku(''); setBarcode(''); setUnit('piece'); setBuyingPrice(''); setSellingPrice(''); setQuantity('0'); setLowStock('5'); setShowForm(false);
      Alert.alert('Product saved', 'The product is saved on this device. Sync inventory to cloud when you are online to back it up.');
    } catch (error) {
      Alert.alert('Could not save product', error.message || 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const changeStock = async (product, difference) => {
    if (difference < 0 && Number(product.quantity) <= 0) return;
    const applyChange = async () => {
      try {
        const updated = await adjustLocalStock(product.id, difference, difference > 0 ? 'Manual stock increase' : 'Manual stock decrease');
        setProducts(updated);
        setMovements(await getLocalStockMovements());
      } catch (error) {
        Alert.alert('Stock not updated', error.message || 'Please try again.');
      }
    };
    if (difference < 0) {
      Alert.alert(
        'Reduce stock?',
        `Remove 1 ${product.unit || 'unit'} from ${product.name}? This will be recorded in stock movement history.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Reduce stock', style: 'destructive', onPress: applyChange }
        ]
      );
      return;
    }
    await applyChange();
  };


  const submitPurchase = async () => {
    const product = products.find(item => item.id === purchaseProductId);
    if (!product) return Alert.alert('Select a product', 'Choose the product being restocked.');
    const qty = Number(purchaseQuantity);
    const cost = Number(purchaseUnitCost);
    if (!Number.isFinite(qty) || qty <= 0) return Alert.alert('Invalid quantity', 'Enter a quantity greater than zero.');
    if (purchaseUnitCost.trim() === '' || !Number.isFinite(cost) || cost < 0) return Alert.alert('Invalid unit cost', 'Enter the cost paid for one unit.');
    const total = Number((qty * cost).toFixed(2));
    const paid = purchaseAmountPaid.trim() === '' ? total : Number(purchaseAmountPaid);
    if (!Number.isFinite(paid) || paid < 0 || paid > total) return Alert.alert('Invalid amount paid', 'Enter an amount between zero and the total purchase cost.');
    if (paid < total && !supplier.trim()) return Alert.alert('Supplier required', 'Enter the supplier name when you are buying on credit.');
    setSavingPurchase(true);
    try {
      const result = await recordLocalPurchase({ productId: product.id, quantity: qty, unitCost: cost, supplier, amountPaid: paid, note: purchaseNote });
      setProducts(result.products);
      setMovements(result.movements);
      setPurchases(result.purchases);
      setPurchaseQuantity('1'); setPurchaseUnitCost(''); setPurchaseAmountPaid(''); setSupplier(''); setPurchaseNote('');
      setShowPurchaseForm(false);
      Alert.alert('Purchase recorded', `Added ${qty} ${product.unit || 'unit'} of ${product.name}. Stock is now ${result.purchase.quantity + Number(product.quantity || 0)}.`);
    } catch (error) {
      Alert.alert('Purchase not saved', error.message || 'Please try again.');
    } finally {
      setSavingPurchase(false);
    }
  };

  const outOfStockCount = products.filter(product => Number(product.quantity) <= 0).length;
  const lowCount = products.filter(product => Number(product.quantity) > 0 && Number(product.quantity) <= Number(product.lowStockThreshold)).length;
  const filteredProducts = products.filter(product => {
    const query = searchQuery.trim().toLowerCase();
    const matchesSearch = !query || [product.name, product.sku, product.barcode]
      .some(value => String(value || '').toLowerCase().includes(query));
    const isLow = Number(product.quantity) <= Number(product.lowStockThreshold);
    const matchesFilter = stockFilter === 'all' || (stockFilter === 'low' ? isLow : !isLow);
    return matchesSearch && matchesFilter;
  });

  const toggleLowStockAlerts = async () => {
    setAlertsBusy(true);
    try {
      if (alertsEnabled) {
        await disableLowStockAlerts();
        setAlertsEnabled(false);
        Alert.alert('Stock alerts turned off', 'Daily low-stock reminders have been cancelled.');
      } else {
        const result = await enableLowStockAlerts();
        setAlertsEnabled(true);
        Alert.alert('Stock alerts enabled', result ? 'Adwuma Track will remind you at 6:00 AM when products are at or below their low-stock levels.' : 'Alerts enabled.');
      }
    } catch (error) {
      Alert.alert('Could not update alerts', error.message || 'Please check notification permissions in your phone settings.');
    } finally { setAlertsBusy(false); }
  };

  const syncInventory = async () => {
    setSyncing(true);
    try {
      const result = await syncLocalInventory();
      await loadProducts();
      Alert.alert('Inventory sync complete', `${result.productCount} new products and ${result.movementCount} stock movements uploaded for ${result.businessName}.`);
    } catch (error) {
      Alert.alert('Inventory not fully synced', error.message || 'Check your connection and cloud business setup, then try again.');
    } finally { setSyncing(false); }
  };

  return (
    <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <BarcodeScannerModal visible={scannerVisible} onClose={() => setScannerVisible(false)} onScanned={value => { setBarcode(value); setScannerVisible(false); }} title="Scan product barcode" />
        <View style={styles.header}>
          <View>
            <Text style={styles.eyebrow}>PRODUCTS & STOCK</Text>
            <Text style={styles.title}>Inventory</Text>
            <Text style={styles.subtitle}>Know what you have in your shop.</Text>
          </View>
          <View style={styles.headerIcon}><Ionicons name="cube-outline" size={25} color={GREEN} /></View>
        </View>

        <View style={styles.stats}>
          <View style={styles.stat}><Text style={styles.statValue}>{products.length}</Text><Text style={styles.statLabel}>Products</Text></View>
          <View style={styles.stat}><Text style={[styles.statValue, lowCount > 0 && { color: '#B7791F' }]}>{lowCount}</Text><Text style={styles.statLabel}>Low stock</Text></View>
          <View style={styles.stat}><Text style={[styles.statValue, outOfStockCount > 0 && { color: '#A33D32' }]}>{outOfStockCount}</Text><Text style={styles.statLabel}>Out of stock</Text></View>
        </View>

        <Pressable disabled={syncing} style={styles.purchaseButton} onPress={syncInventory}>
          <Ionicons name="cloud-upload-outline" size={19} color={DARK} />
          <Text style={styles.purchaseButtonText}>{syncing ? 'Syncing inventory…' : 'Sync inventory to cloud'}</Text>
        </Pressable>

        <Pressable disabled={alertsBusy} style={styles.purchaseButton} onPress={toggleLowStockAlerts}>
          <Ionicons name={alertsEnabled ? 'notifications-off-outline' : 'notifications-outline'} size={19} color={DARK} />
          <Text style={styles.purchaseButtonText}>{alertsBusy ? 'Updating alerts…' : alertsEnabled ? 'Turn off daily low-stock alerts' : 'Enable daily low-stock alerts'}</Text>
        </Pressable>

        <Pressable style={styles.addButton} onPress={() => setShowForm(!showForm)}>
          <Ionicons name={showForm ? 'close' : 'add'} size={20} color="#FFFFFF" />
          <Text style={styles.addButtonText}>{showForm ? 'Close product form' : 'Add a product'}</Text>
        </Pressable>

        {showForm && (
          <View style={styles.formCard}>
            <Text style={styles.formTitle}>New product</Text>
            <Text style={styles.label}>PRODUCT NAME *</Text>
            <TextInput value={name} onChangeText={setName} placeholder="e.g. Sugar" style={styles.input} placeholderTextColor="#9AA69E" />
            <Text style={styles.label}>SKU / PRODUCT CODE (OPTIONAL)</Text>
            <TextInput value={sku} onChangeText={setSku} placeholder="e.g. SUG-001" style={styles.input} placeholderTextColor="#9AA69E" autoCapitalize="characters" />
            <Text style={styles.label}>BARCODE (OPTIONAL)</Text>
            <View style={styles.barcodeRow}>
              <TextInput value={barcode} onChangeText={setBarcode} placeholder="Scan or enter barcode" style={[styles.input, styles.barcodeInput]} placeholderTextColor="#9AA69E" autoCapitalize="none" />
              <Pressable style={styles.scanButton} onPress={() => setScannerVisible(true)}><Ionicons name="barcode-outline" size={20} color={DARK} /><Text style={styles.scanButtonText}>Scan</Text></Pressable>
            </View>
            <Text style={styles.label}>UNIT</Text>
            <TextInput value={unit} onChangeText={setUnit} placeholder="piece, kg, bag, crate..." style={styles.input} placeholderTextColor="#9AA69E" />
            <View style={styles.twoColumns}>
              <View style={styles.fieldHalf}><Text style={styles.label}>BUYING PRICE (GH₵)</Text><TextInput value={buyingPrice} onChangeText={setBuyingPrice} keyboardType="decimal-pad" placeholder="Optional" style={styles.input} placeholderTextColor="#9AA69E" /></View>
              <View style={styles.fieldHalf}><Text style={styles.label}>SELLING PRICE (GH₵) *</Text><TextInput value={sellingPrice} onChangeText={setSellingPrice} keyboardType="decimal-pad" placeholder="0.00" style={styles.input} placeholderTextColor="#9AA69E" /></View>
            </View>
            <View style={styles.twoColumns}>
              <View style={styles.fieldHalf}><Text style={styles.label}>OPENING QUANTITY</Text><TextInput value={quantity} onChangeText={setQuantity} keyboardType="decimal-pad" style={styles.input} /></View>
              <View style={styles.fieldHalf}><Text style={styles.label}>LOW-STOCK ALERT AT</Text><TextInput value={lowStock} onChangeText={setLowStock} keyboardType="decimal-pad" style={styles.input} /></View>
            </View>
            <Pressable disabled={saving} onPress={submitProduct} style={[styles.saveButton, saving && { opacity: 0.6 }]}><Text style={styles.saveText}>{saving ? 'Saving...' : 'Save product'}</Text></Pressable>
          </View>
        )}


        <Pressable style={styles.purchaseButton} onPress={() => { setShowPurchaseForm(!showPurchaseForm); if (!purchaseProductId && products[0]) { setPurchaseProductId(products[0].id); setPurchaseUnitCost(String(products[0].buyingPrice ?? '')); } }}>
          <Ionicons name="cart-outline" size={19} color={DARK} />
          <Text style={styles.purchaseButtonText}>{showPurchaseForm ? 'Close purchase form' : 'Record stock purchase'}</Text>
        </Pressable>
        {showPurchaseForm && (
          <View style={styles.formCard}>
            <Text style={styles.formTitle}>Restock products</Text>
            <Text style={styles.label}>PRODUCT *</Text>
            <View style={styles.purchaseChoices}>
              {products.map(product => <Pressable key={product.id} onPress={() => { setPurchaseProductId(product.id); setPurchaseUnitCost(String(product.buyingPrice ?? '')); }} style={[styles.purchaseChoice, purchaseProductId === product.id && styles.purchaseChoiceActive]}>
                <Text style={styles.purchaseChoiceName}>{product.name}</Text>
                <Text style={styles.purchaseChoiceMeta}>Current: {product.quantity} {product.unit || 'piece'}</Text>
              </Pressable>)}
            </View>
            <View style={styles.twoColumns}>
              <View style={styles.fieldHalf}><Text style={styles.label}>QUANTITY *</Text><TextInput value={purchaseQuantity} onChangeText={setPurchaseQuantity} keyboardType="decimal-pad" style={styles.input} /></View>
              <View style={styles.fieldHalf}><Text style={styles.label}>COST PER UNIT (GH₵) *</Text><TextInput value={purchaseUnitCost} onChangeText={setPurchaseUnitCost} keyboardType="decimal-pad" placeholder="0.00" style={styles.input} placeholderTextColor="#9AA69E" /></View>
            </View>
            <Text style={styles.label}>AMOUNT PAID NOW (GH₵)</Text>
            <TextInput value={purchaseAmountPaid} onChangeText={setPurchaseAmountPaid} keyboardType="decimal-pad" placeholder="Leave blank if fully paid" style={styles.input} placeholderTextColor="#9AA69E" />
            <Text style={styles.purchaseHint}>Leave blank to mark the purchase fully paid. Enter a smaller amount to record supplier credit.</Text>
            <Text style={styles.label}>SUPPLIER (OPTIONAL IF FULLY PAID)</Text>
            <TextInput value={supplier} onChangeText={setSupplier} placeholder="Supplier or market name" style={styles.input} placeholderTextColor="#9AA69E" />
            <Text style={styles.label}>NOTE / RECEIPT REFERENCE (OPTIONAL)</Text>
            <TextInput value={purchaseNote} onChangeText={setPurchaseNote} placeholder="Any useful purchase details" style={styles.input} placeholderTextColor="#9AA69E" />
            <Text style={styles.purchaseHint}>The app adds the quantity to stock and recalculates the product's weighted average buying cost.</Text>
            <Pressable disabled={savingPurchase} onPress={submitPurchase} style={[styles.saveButton, savingPurchase && { opacity: 0.6 }]}><Text style={styles.saveText}>{savingPurchase ? 'Saving...' : 'Save purchase & increase stock'}</Text></Pressable>
          </View>
        )}
        <View style={styles.historyHeader}><Text style={styles.sectionTitle}>Recent purchases</Text><Text style={styles.count}>{purchases.length} records</Text></View>
        {purchases.length === 0 ? <View style={styles.historyEmpty}><Ionicons name="cart-outline" size={20} color="#8A968F" /><Text style={styles.historyEmptyText}>Supplier purchases and restocks will appear here.</Text></View> : purchases.slice(0, 5).map(purchase => <View key={purchase.id} style={styles.movementRow}>
          <View style={[styles.movementIcon, styles.movementIn]}><Ionicons name="cart-outline" size={17} color={DARK} /></View>
          <View style={styles.movementInfo}><Text style={styles.movementName}>{purchase.productName} · {purchase.quantity} {purchase.unit}</Text><Text style={styles.movementMeta}>{purchase.supplier || 'Supplier not specified'} · {new Date(purchase.createdAt).toLocaleString()}</Text><Text style={styles.movementBalance}>Cost: GH₵ {money(purchase.totalCost)} · Paid: GH₵ {money(purchase.amountPaid ?? purchase.totalCost)} · Due: GH₵ {money(purchase.balanceDue || 0)}</Text></View>
        </View>)}

        <View style={styles.listHeader}><Text style={styles.sectionTitle}>Your products</Text><Text style={styles.count}>{filteredProducts.length} of {products.length}</Text></View>
        {products.length > 0 && <>
          <View style={styles.searchBox}>
            <Ionicons name="search-outline" size={18} color="#829087" />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search name, SKU or barcode"
              placeholderTextColor="#98A39C"
              style={styles.searchInput}
              returnKeyType="search"
              accessibilityLabel="Search products by name, SKU or barcode"
            />
            {!!searchQuery && <Pressable onPress={() => setSearchQuery('')} accessibilityRole="button" accessibilityLabel="Clear product search"><Ionicons name="close-circle" size={18} color="#829087" /></Pressable>}
          </View>
          <View style={styles.filterRow}>
            {[
              { key: 'all', label: 'All products' },
              { key: 'low', label: 'Low stock' },
              { key: 'available', label: 'In stock' }
            ].map(filter => <Pressable key={filter.key} onPress={() => setStockFilter(filter.key)} style={[styles.filterChip, stockFilter === filter.key && styles.filterChipActive]}><Text style={[styles.filterChipText, stockFilter === filter.key && styles.filterChipTextActive]}>{filter.label}</Text></Pressable>)}
          </View>
        </>}
        {products.length === 0 ? (
          <View style={styles.empty}>
            <View style={styles.emptyIcon}><Ionicons name="cube-outline" size={27} color={GREEN} /></View>
            <Text style={styles.emptyTitle}>No products yet</Text>
            <Text style={styles.emptyText}>Add the products you sell, their prices and current quantities to begin tracking stock.</Text>
          </View>
        ) : filteredProducts.length === 0 ? (
          <View style={styles.empty}>
            <View style={styles.emptyIcon}><Ionicons name="search-outline" size={25} color={GREEN} /></View>
            <Text style={styles.emptyTitle}>No matching products</Text>
            <Text style={styles.emptyText}>Try another product name, SKU or barcode, or change the stock filter.</Text>
            <Pressable onPress={() => { setSearchQuery(''); setStockFilter('all'); }} style={styles.clearFiltersButton}><Text style={styles.clearFiltersText}>Clear search and filters</Text></Pressable>
          </View>
        ) : filteredProducts.map(product => {
          const quantityOnHand = Number(product.quantity || 0);
          const isOut = quantityOnHand <= 0;
          const isLow = !isOut && quantityOnHand <= Number(product.lowStockThreshold);
          const stockLabel = isOut ? 'OUT OF STOCK' : isLow ? 'LOW STOCK' : 'IN STOCK';
          return (
            <View key={product.id} style={[styles.productCard, isOut && styles.outOfStockCard]}>
              <View style={styles.productTop}>
                <View style={styles.productIcon}><Ionicons name="pricetag-outline" size={19} color={GREEN} /></View>
                <View style={styles.productDetails}>
                  <Text style={styles.productName}>{product.name}</Text>
                  <Text style={styles.productMeta}>{product.sku ? product.sku + ' · ' : ''}Per {product.unit}</Text>
                  {product.barcode ? <Text style={styles.productMeta}>Barcode: {product.barcode}</Text> : null}
                </View>
                <View style={[styles.stockBadge, isLow && styles.lowBadge, isOut && styles.outBadge]}><Text style={[styles.stockBadgeText, isLow && styles.lowBadgeText, isOut && styles.outBadgeText]}>{stockLabel}</Text></View>
              </View>
              <View style={styles.productPrices}>
                <View><Text style={styles.priceLabel}>SELLING PRICE</Text><Text style={styles.priceValue}>GH₵ {money(product.sellingPrice)}</Text></View>
                <View><Text style={styles.priceLabel}>BUYING PRICE</Text><Text style={styles.priceValue}>{product.buyingPrice == null ? 'Not set' : 'GH₵ ' + money(product.buyingPrice)}</Text></View>
                <View><Text style={styles.priceLabel}>QUANTITY</Text><Text style={styles.priceValue}>{product.quantity} {product.unit}</Text></View>
              </View>
              <View style={styles.stockControls}>
                <Text style={styles.adjustLabel}>Adjust stock</Text>
                <View style={styles.adjustButtons}>
                  <Pressable disabled={isOut} onPress={() => changeStock(product, -1)} accessibilityRole="button" accessibilityLabel={`Reduce ${product.name} stock by one`} style={[styles.adjustButton, isOut && styles.adjustButtonDisabled]}><Ionicons name="remove" size={18} color={isOut ? '#AAB4AD' : DARK} /></Pressable>
                  <Pressable onPress={() => changeStock(product, 1)} accessibilityRole="button" accessibilityLabel={`Increase ${product.name} stock by one`} style={styles.adjustButton}><Ionicons name="add" size={18} color={DARK} /></Pressable>
                </View>
              </View>
              {(isLow || isOut) && <Text style={[styles.lowNotice, isOut && styles.outNotice]}><Ionicons name="warning-outline" size={13} color={isOut ? '#A33D32' : '#A36B14'} /> {isOut ? 'No stock available · Restock this product' : `Restock soon · Alert level: ${product.lowStockThreshold} ${product.unit}`}</Text>}
            </View>
          );
        })}
        <View style={styles.historyHeader}><Text style={styles.sectionTitle}>Stock movement history</Text><Text style={styles.count}>{movements.length} records</Text></View>
        {movements.length === 0 ? <View style={styles.historyEmpty}><Ionicons name="time-outline" size={20} color="#8A968F" /><Text style={styles.historyEmptyText}>Stock changes will appear here when you add opening stock, record sales or adjust quantities.</Text></View> : movements.slice(0, 20).map(movement => {
          const isIncrease = Number(movement.quantityDelta) > 0;
          const label = movement.type === 'sale' ? 'Sale' : movement.type === 'purchase' ? 'Purchase / restock' : movement.type === 'opening_stock' ? 'Opening stock' : movement.type === 'transfer_in' ? 'Transfer received' : movement.type === 'transfer_out' ? 'Transfer sent' : isIncrease ? 'Stock increased' : 'Stock decreased';
          return <View key={movement.id} style={styles.movementRow}>
            <View style={[styles.movementIcon, isIncrease ? styles.movementIn : styles.movementOut]}><Ionicons name={movement.type === 'transfer_in' || movement.type === 'transfer_out' ? 'swap-horizontal' : movement.type === 'sale' || movement.type === 'purchase' ? 'cart-outline' : isIncrease ? 'add' : 'remove'} size={17} color={isIncrease ? DARK : '#9B4A3F'} /></View>
            <View style={styles.movementInfo}><Text style={styles.movementName}>{movement.productName} · {label}</Text><Text style={styles.movementMeta}>{movement.note || 'Stock movement'} · {new Date(movement.createdAt).toLocaleString()}</Text><Text style={styles.movementBalance}>Balance: {movement.quantityAfter} {products.find(p => p.id === movement.productId)?.unit || ''}</Text></View>
            <Text style={[styles.movementQty, { color: isIncrease ? GREEN : '#A34B40' }]}>{isIncrease ? '+' : ''}{movement.quantityDelta}</Text>
          </View>;
        })}
        <Text style={styles.footer}>Stock quantity shown here belongs to the selected branch. Sales, purchases and adjustments update this branch only. Use Home → Transfer stock to move inventory between branches. Daily stock reminders run locally at 6:00 AM when enabled.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F7FAF7' },
  content: { padding: 18, paddingBottom: 38 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 },
  eyebrow: { color: GREEN, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  title: { color: DARK, fontSize: 24, fontWeight: '800', marginTop: 5 },
  subtitle: { color: '#718078', fontSize: 12, marginTop: 5 },
  headerIcon: { width: 46, height: 46, borderRadius: 15, backgroundColor: '#E8F5E9', alignItems: 'center', justifyContent: 'center' },
  stats: { flexDirection: 'row', gap: 8, marginBottom: 15 },
  stat: { flex: 1, minWidth: 0, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E6EEE8', borderRadius: 14, padding: 11 },
  statValue: { color: DARK, fontSize: 19, fontWeight: '800' },
  statLabel: { color: '#7A887F', fontSize: 10, marginTop: 4 },
  addButton: { backgroundColor: GREEN, borderRadius: 12, padding: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, marginBottom: 15 },
  addButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  purchaseButton: { backgroundColor: '#E8F5E9', borderRadius: 12, padding: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, marginBottom: 15 },
  purchaseButtonText: { color: DARK, fontSize: 12, fontWeight: '800' },
  purchaseChoices: { gap: 7 }, purchaseChoice: { borderWidth: 1, borderColor: '#DCE8DF', borderRadius: 10, padding: 10 }, purchaseChoiceActive: { borderColor: GREEN, backgroundColor: '#E8F5E9' }, purchaseChoiceName: { color: DARK, fontSize: 11, fontWeight: '800' }, purchaseChoiceMeta: { color: '#718078', fontSize: 9, marginTop: 3 }, purchaseHint: { color: '#63766A', fontSize: 10, lineHeight: 15, marginTop: 10 },
  formCard: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 15, borderWidth: 1, borderColor: '#E5EDE7', marginBottom: 20 },
  formTitle: { color: DARK, fontSize: 16, fontWeight: '800' },
  label: { color: '#68766E', fontSize: 9, fontWeight: '800', letterSpacing: 0.5, marginTop: 14, marginBottom: 7 },
  input: { borderWidth: 1, borderColor: '#DCE8DF', borderRadius: 10, padding: 12, color: DARK, fontSize: 13 },
  barcodeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 }, barcodeInput: { flex: 1 }, scanButton: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#E8F5E9', borderRadius: 10, paddingHorizontal: 12, paddingVertical: 13 }, scanButtonText: { color: DARK, fontSize: 11, fontWeight: '800' },
  twoColumns: { flexDirection: 'row', gap: 9 },
  fieldHalf: { flex: 1 },
  saveButton: { backgroundColor: DARK, borderRadius: 11, padding: 14, alignItems: 'center', marginTop: 19 },
  saveText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
  listHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  searchBox: { minHeight: 48, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#DCE8DF', borderRadius: 12, paddingHorizontal: 13, flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 10 },
  searchInput: { flex: 1, color: DARK, fontSize: 13, paddingVertical: 11 },
  filterRow: { flexDirection: 'row', gap: 8, marginBottom: 14, flexWrap: 'wrap' },
  filterChip: { borderWidth: 1, borderColor: '#DCE8DF', borderRadius: 20, paddingHorizontal: 13, paddingVertical: 8, backgroundColor: '#FFFFFF' },
  filterChipActive: { backgroundColor: DARK, borderColor: DARK },
  filterChipText: { color: '#63766A', fontSize: 10, fontWeight: '700' },
  filterChipTextActive: { color: '#FFFFFF' },
  clearFiltersButton: { marginTop: 13, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10, backgroundColor: '#E8F5E9' },
  clearFiltersText: { color: DARK, fontSize: 11, fontWeight: '800' },
  sectionTitle: { color: DARK, fontSize: 16, fontWeight: '800' },
  count: { color: GREEN, fontSize: 12, fontWeight: '800' },
  empty: { backgroundColor: '#FFFFFF', borderRadius: 15, borderWidth: 1, borderColor: '#E6EEE8', padding: 25, alignItems: 'center' },
  emptyIcon: { width: 50, height: 50, borderRadius: 15, backgroundColor: '#E8F5E9', alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { color: DARK, fontSize: 14, fontWeight: '800', marginTop: 11 },
  emptyText: { color: '#829087', fontSize: 11, lineHeight: 17, textAlign: 'center', marginTop: 6 },
  productCard: { backgroundColor: '#FFFFFF', borderRadius: 15, borderWidth: 1, borderColor: '#E6EEE8', padding: 14, marginBottom: 10 },
  productTop: { flexDirection: 'row', alignItems: 'center' },
  productIcon: { width: 38, height: 38, borderRadius: 12, backgroundColor: '#E8F5E9', alignItems: 'center', justifyContent: 'center', marginRight: 9 },
  productDetails: { flex: 1 },
  productName: { color: DARK, fontSize: 13, fontWeight: '800' },
  productMeta: { color: '#89958D', fontSize: 10, marginTop: 3 },
  stockBadge: { backgroundColor: '#E8F5E9', borderRadius: 7, paddingHorizontal: 8, paddingVertical: 5 },
  stockBadgeText: { color: DARK, fontSize: 8, fontWeight: '800' },
  lowBadge: { backgroundColor: '#FFF2D9' },
  lowBadgeText: { color: '#9A6412' },
  outOfStockCard: { borderColor: '#F0D6D2' },
  outBadge: { backgroundColor: '#FCEAE7' },
  outBadgeText: { color: '#A33D32' },
  outNotice: { color: '#A33D32' },
  productPrices: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderBottomWidth: 1, borderColor: '#EEF2EF', paddingVertical: 12, marginTop: 13 },
  priceLabel: { color: '#8B978F', fontSize: 8, fontWeight: '700' },
  priceValue: { color: DARK, fontSize: 11, fontWeight: '800', marginTop: 5 },
  stockControls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 11 },
  adjustLabel: { color: '#718078', fontSize: 10, fontWeight: '700' },
  adjustButtons: { flexDirection: 'row', gap: 8 },
  adjustButton: { width: 31, height: 29, borderRadius: 9, backgroundColor: '#E8F5E9', alignItems: 'center', justifyContent: 'center' },
  adjustButtonDisabled: { backgroundColor: '#F0F2F0' },
  lowNotice: { color: '#94651A', fontSize: 10, marginTop: 9 },
  historyHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 23, marginBottom: 11 }, historyEmpty: { backgroundColor: '#FFFFFF', borderRadius: 13, padding: 15, borderWidth: 1, borderColor: '#E6EEE8', flexDirection: 'row', alignItems: 'center', gap: 10 }, historyEmptyText: { color: '#849188', fontSize: 10, lineHeight: 15, flex: 1 }, movementRow: { backgroundColor: '#FFFFFF', borderRadius: 13, padding: 12, marginBottom: 8, borderWidth: 1, borderColor: '#E6EEE8', flexDirection: 'row', alignItems: 'center', gap: 9 }, movementIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' }, movementIn: { backgroundColor: '#E8F5E9' }, movementOut: { backgroundColor: '#FCECE9' }, movementInfo: { flex: 1 }, movementName: { color: DARK, fontSize: 11, fontWeight: '800' }, movementMeta: { color: '#849188', fontSize: 9, marginTop: 3 }, movementBalance: { color: '#63766A', fontSize: 9, marginTop: 3 }, movementQty: { fontSize: 12, fontWeight: '900' },
  footer: { color: '#89958D', fontSize: 10, lineHeight: 16, textAlign: 'center', marginTop: 15 }
});
