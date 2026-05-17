# 📱 MediStore Mobile App — Full Structure Guide
**React Native (Expo) + Node.js Backend + PostgreSQL**

---

## 🗂️ Complete Folder Structure

```
MediStoreApp/
│
├── App.js                          # Root entry point
├── app.json                        # Expo config
├── package.json
├── babel.config.js
├── .env                            # API base URL, keys
│
├── assets/
│   ├── icon.png
│   ├── splash.png
│   └── fonts/
│       └── Poppins-Regular.ttf
│
├── src/
│   │
│   ├── navigation/
│   │   ├── AppNavigator.js         # Root navigator (Auth vs Main)
│   │   ├── AuthNavigator.js        # Login / Register stack
│   │   └── MainNavigator.js        # Bottom tabs + stacks
│   │
│   ├── screens/
│   │   ├── auth/
│   │   │   ├── SplashScreen.js
│   │   │   ├── LoginScreen.js
│   │   │   └── RegisterScreen.js
│   │   │
│   │   ├── dashboard/
│   │   │   └── DashboardScreen.js  # Charts, summary cards
│   │   │
│   │   ├── stock/
│   │   │   ├── StockListScreen.js  # All medicines
│   │   │   ├── StockDetailScreen.js
│   │   │   ├── AddMedicineScreen.js
│   │   │   ├── EditMedicineScreen.js
│   │   │   ├── SearchScreen.js
│   │   │   └── LowStockScreen.js
│   │   │
│   │   ├── sales/
│   │   │   ├── SalesScreen.js      # Record a sale
│   │   │   ├── SalesHistoryScreen.js
│   │   │   └── ProfitLossScreen.js
│   │   │
│   │   ├── export/
│   │   │   └── ExportScreen.js     # Export Excel/PDF
│   │   │
│   │   └── ai/
│   │       └── AIChatScreen.js     # Meera AI assistant
│   │
│   ├── components/
│   │   ├── common/
│   │   │   ├── Button.js
│   │   │   ├── Input.js
│   │   │   ├── Card.js
│   │   │   ├── Badge.js            # Low/OK/Critical stock
│   │   │   ├── Loader.js
│   │   │   ├── EmptyState.js
│   │   │   └── Header.js
│   │   │
│   │   ├── dashboard/
│   │   │   ├── SummaryCard.js      # Total medicines, value
│   │   │   ├── SalesChart.js       # Line/Bar chart
│   │   │   └── LowStockAlert.js    # Top banner
│   │   │
│   │   ├── stock/
│   │   │   ├── MedicineCard.js
│   │   │   └── StockBadge.js
│   │   │
│   │   └── sales/
│   │       ├── SaleItem.js
│   │       └── ConfirmSaleModal.js
│   │
│   ├── api/
│   │   ├── client.js               # Axios instance + interceptors
│   │   ├── authAPI.js
│   │   ├── medicineAPI.js
│   │   ├── salesAPI.js
│   │   ├── exportAPI.js
│   │   └── aiAPI.js
│   │
│   ├── store/                      # Zustand global state
│   │   ├── authStore.js
│   │   ├── medicineStore.js
│   │   └── salesStore.js
│   │
│   ├── hooks/
│   │   ├── useAuth.js
│   │   ├── useMedicines.js
│   │   ├── useSales.js
│   │   └── useLowStock.js
│   │
│   ├── utils/
│   │   ├── formatter.js            # Currency, date formatting
│   │   ├── validator.js            # Form validation
│   │   └── storage.js              # AsyncStorage helpers
│   │
│   └── theme/
│       ├── colors.js
│       ├── typography.js
│       └── spacing.js
│
└── backend/                        # Your existing Node.js bot
    └── (add REST API routes here)
```

---

## ⚙️ Step 1 — Setup

```bash
# Install Expo CLI
npm install -g expo-cli

# Create project
npx create-expo-app MediStoreApp --template blank
cd MediStoreApp

# Install all dependencies
npm install \
  @react-navigation/native \
  @react-navigation/native-stack \
  @react-navigation/bottom-tabs \
  react-native-screens \
  react-native-safe-area-context \
  axios \
  zustand \
  @react-native-async-storage/async-storage \
  react-native-vector-icons \
  victory-native \
  react-native-reanimated \
  react-native-gesture-handler \
  react-native-paper \
  expo-document-picker \
  expo-file-system \
  expo-sharing \
  expo-font \
  react-native-dotenv
```

---

## 🔌 Step 2 — Backend REST API (add to your existing index.js)

Add these routes to your **existing Node.js backend**:

```js
// backend/routes/api.js  — mount as app.use('/api', apiRoutes)

const express = require('express');
const router  = express.Router();
const jwt     = require('jsonwebtoken');
const bcrypt  = require('bcryptjs');
const db      = require('../config/db');
const {
  addMedicine, updateStock, deleteMedicine,
  getStock, getAllMedicines, searchMedicine,
  getLowStock, getStockByRange, getCount,
} = require('../services/medicineService');
const { recordSale, getTodaySales, getProfitLoss } = require('../services/salesService');
const { exportExcel, exportPDF } = require('../services/exportService');
const askAI = require('../ai/ai');

// ── Auth middleware ────────────────────────────────────────────
function auth(req, res, next) {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'No token' });
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid token' });
  }
}

// ══════════════════════════════════════
// AUTH
// ══════════════════════════════════════
// POST /api/auth/login
router.post('/auth/login', async (req, res) => {
  try {
    const { emp_code, password } = req.body;
    const r = await db.query(
      `SELECT * FROM registered_users WHERE LOWER(emp_code)=LOWER($1)`,
      [emp_code]
    );
    if (!r.rows.length) return res.status(404).json({ error: 'Employee not found' });
    const user = r.rows[0];
    const ok   = await bcrypt.compare(password, user.password_hash);
    if (!ok) return res.status(401).json({ error: 'Wrong password' });
    const token = jwt.sign(
      { id: user.id, emp_code: user.emp_code, name: user.full_name },
      process.env.JWT_SECRET,
      { expiresIn: '30d' }
    );
    res.json({ token, user: { name: user.full_name, emp_code: user.emp_code, phone: user.phone } });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /api/auth/register
router.post('/auth/register', async (req, res) => {
  try {
    const { full_name, phone, email, emp_code, password } = req.body;
    const exists = await db.query(
      `SELECT id FROM registered_users WHERE LOWER(emp_code)=LOWER($1)`, [emp_code]
    );
    if (exists.rows.length) return res.status(409).json({ error: 'Employee code already exists' });
    const hash = await bcrypt.hash(password, 10);
    await db.query(
      `INSERT INTO registered_users (full_name, phone, email, emp_code, password_hash)
       VALUES ($1,$2,$3,$4,$5)`,
      [full_name, phone, email || null, emp_code, hash]
    );
    res.status(201).json({ message: 'Registered successfully' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ══════════════════════════════════════
// MEDICINES
// ══════════════════════════════════════
router.get   ('/medicines',              auth, async (req, res) => { try { const r = await getStock();                         res.json(r.rows); } catch(e){ res.status(500).json({error:e.message}); }});
router.get   ('/medicines/all',          auth, async (req, res) => { try { const r = await getAllMedicines();                  res.json(r.rows); } catch(e){ res.status(500).json({error:e.message}); }});
router.get   ('/medicines/count',        auth, async (req, res) => { try { const r = await getCount();                        res.json(r.rows[0]); } catch(e){ res.status(500).json({error:e.message}); }});
router.get   ('/medicines/lowstock',     auth, async (req, res) => { try { const r = await getLowStock(req.query.threshold||10); res.json(r.rows); } catch(e){ res.status(500).json({error:e.message}); }});
router.get   ('/medicines/search',       auth, async (req, res) => { try { const r = await searchMedicine(req.query.q||'');   res.json(r.rows); } catch(e){ res.status(500).json({error:e.message}); }});
router.get   ('/medicines/range',        auth, async (req, res) => { try { const r = await getStockByRange(req.query.min||0, req.query.max||99999); res.json(r.rows); } catch(e){ res.status(500).json({error:e.message}); }});
router.post  ('/medicines',              auth, async (req, res) => { try { await addMedicine(req.body);                       res.status(201).json({message:'Added'}); } catch(e){ res.status(500).json({error:e.message}); }});
router.put   ('/medicines/:name/stock',  auth, async (req, res) => { try { await updateStock(req.params.name, req.body.stock); res.json({message:'Updated'}); } catch(e){ res.status(500).json({error:e.message}); }});
router.delete('/medicines/:name',        auth, async (req, res) => { try { await deleteMedicine(req.params.name);             res.json({message:'Deleted'}); } catch(e){ res.status(500).json({error:e.message}); }});

// ══════════════════════════════════════
// SALES
// ══════════════════════════════════════
router.post('/sales', auth, async (req, res) => {
  try {
    const { medicine_name, quantity, sell_price, cost_price } = req.body;
    // Deduct stock
    await db.query(`UPDATE medicines SET stock=stock-$1 WHERE LOWER(name)=LOWER($2)`, [quantity, medicine_name]);
    await recordSale({ medicine_name, quantity, sell_price, cost_price, sold_by_telegram_id: null });
    res.status(201).json({ message: 'Sale recorded' });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/sales/today',  auth, async (req, res) => { try { const r = await getTodaySales();  res.json(r.rows);    } catch(e){ res.status(500).json({error:e.message}); }});
router.get('/sales/profit', auth, async (req, res) => { try { const r = await getProfitLoss(); res.json(r.rows[0]); } catch(e){ res.status(500).json({error:e.message}); }});

// ══════════════════════════════════════
// EXPORT
// ══════════════════════════════════════
router.get('/export/stock', auth, async (req, res) => {
  const path = require('path');
  const ts   = Date.now();
  const type = req.query.type || 'excel'; // excel | pdf
  const fp   = path.join(__dirname, `../temp/stock_${ts}.${type==='pdf'?'pdf':'xlsx'}`);
  try {
    const r    = await getAllMedicines();
    const data = r.rows.map(m => ({ Name:m.name, Stock:m.stock, Price:m.price, Company:m.company||'', Expiry:m.expiry||'' }));
    if (type === 'pdf') {
      await exportPDF(r.rows, fp, '📦 Medicine Stock Report');
      res.download(fp, `stock_${ts}.pdf`, () => { try{ require('fs').unlinkSync(fp); }catch{} });
    } else {
      await exportExcel(data, fp);
      res.download(fp, `stock_${ts}.xlsx`, () => { try{ require('fs').unlinkSync(fp); }catch{} });
    }
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/export/sales', auth, async (req, res) => {
  const path = require('path');
  const ts   = Date.now();
  const type = req.query.type || 'excel';
  const fp   = path.join(__dirname, `../temp/sales_${ts}.${type==='pdf'?'pdf':'xlsx'}`);
  try {
    const r    = await getTodaySales();
    const data = r.rows.map(s => ({ Medicine:s.medicine_name, Qty:s.quantity, SellPrice:s.sell_price, Profit:s.profit }));
    if (type === 'pdf') {
      await exportPDF(r.rows, fp, "🛒 Today's Sales Report");
      res.download(fp, `sales_${ts}.pdf`, () => { try{ require('fs').unlinkSync(fp); }catch{} });
    } else {
      await exportExcel(data, fp);
      res.download(fp, `sales_${ts}.xlsx`, () => { try{ require('fs').unlinkSync(fp); }catch{} });
    }
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ══════════════════════════════════════
// AI
// ══════════════════════════════════════
router.post('/ai', auth, async (req, res) => {
  try {
    const answer = await askAI(req.body.message);
    res.json({ reply: answer });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
```

**Add to your existing `index.js`:**
```js
const express   = require('express');
const app       = express();
app.use(express.json());
app.use('/api', require('./routes/api'));
app.listen(process.env.PORT || 3000, () => console.log('API running'));
```

**Add to `.env`:**
```env
JWT_SECRET=your_super_secret_key_here
PORT=3000
```

---

## 📁 Step 3 — All Key Source Files

### `src/api/client.js`
```js
import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';

const client = axios.create({
  baseURL: process.env.API_URL || 'http://YOUR_SERVER_IP:3000/api',
  timeout: 15000,
});

// Attach JWT automatically to every request
client.interceptors.request.use(async (config) => {
  const token = await AsyncStorage.getItem('token');
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// Handle 401 globally
client.interceptors.response.use(
  res => res,
  async err => {
    if (err.response?.status === 401) {
      await AsyncStorage.removeItem('token');
      // Navigate to login — handled by AppNavigator
    }
    return Promise.reject(err);
  }
);

export default client;
```

### `src/api/medicineAPI.js`
```js
import client from './client';

export const getMedicines    = ()           => client.get('/medicines');
export const getAllMedicines  = ()           => client.get('/medicines/all');
export const getCount        = ()           => client.get('/medicines/count');
export const getLowStock     = (n=10)       => client.get(`/medicines/lowstock?threshold=${n}`);
export const searchMedicine  = (q)          => client.get(`/medicines/search?q=${encodeURIComponent(q)}`);
export const getRangeStock   = (min, max)   => client.get(`/medicines/range?min=${min}&max=${max}`);
export const addMedicine     = (data)       => client.post('/medicines', data);
export const updateStock     = (name, stock)=> client.put(`/medicines/${encodeURIComponent(name)}/stock`, { stock });
export const deleteMedicine  = (name)       => client.delete(`/medicines/${encodeURIComponent(name)}`);
```

### `src/api/salesAPI.js`
```js
import client from './client';

export const recordSale   = (data) => client.post('/sales', data);
export const getTodaySales= ()     => client.get('/sales/today');
export const getProfitLoss= ()     => client.get('/sales/profit');
```

### `src/api/authAPI.js`
```js
import client from './client';

export const login    = (emp_code, password) => client.post('/auth/login', { emp_code, password });
export const register = (data)               => client.post('/auth/register', data);
```

### `src/api/aiAPI.js`
```js
import client from './client';
export const askMeera = (message) => client.post('/ai', { message });
```

---

### `src/store/authStore.js`  (Zustand)
```js
import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { login, register } from '../api/authAPI';

export const useAuthStore = create((set) => ({
  token: null,
  user:  null,
  isLoggedIn: false,

  init: async () => {
    const token = await AsyncStorage.getItem('token');
    const user  = JSON.parse(await AsyncStorage.getItem('user') || 'null');
    if (token) set({ token, user, isLoggedIn: true });
  },

  login: async (emp_code, password) => {
    const res = await login(emp_code, password);
    await AsyncStorage.setItem('token', res.data.token);
    await AsyncStorage.setItem('user',  JSON.stringify(res.data.user));
    set({ token: res.data.token, user: res.data.user, isLoggedIn: true });
  },

  register: async (data) => {
    await register(data);
  },

  logout: async () => {
    await AsyncStorage.multiRemove(['token', 'user']);
    set({ token: null, user: null, isLoggedIn: false });
  },
}));
```

### `src/store/medicineStore.js`
```js
import { create } from 'zustand';
import * as API from '../api/medicineAPI';

export const useMedicineStore = create((set, get) => ({
  medicines:  [],
  lowStock:   [],
  summary:    null,
  loading:    false,
  error:      null,

  fetchMedicines: async () => {
    set({ loading: true });
    try {
      const res = await API.getMedicines();
      set({ medicines: res.data, loading: false });
    } catch (e) { set({ error: e.message, loading: false }); }
  },

  fetchLowStock: async (n = 10) => {
    const res = await API.getLowStock(n);
    set({ lowStock: res.data });
  },

  fetchSummary: async () => {
    const res = await API.getCount();
    set({ summary: res.data });
  },

  addMedicine: async (data) => {
    await API.addMedicine(data);
    get().fetchMedicines();
  },

  updateStock: async (name, stock) => {
    await API.updateStock(name, stock);
    get().fetchMedicines();
  },

  deleteMedicine: async (name) => {
    await API.deleteMedicine(name);
    get().fetchMedicines();
  },
}));
```

---

### `src/navigation/AppNavigator.js`
```js
import React, { useEffect } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { useAuthStore } from '../store/authStore';
import AuthNavigator from './AuthNavigator';
import MainNavigator from './MainNavigator';

export default function AppNavigator() {
  const { isLoggedIn, init } = useAuthStore();
  useEffect(() => { init(); }, []);
  return (
    <NavigationContainer>
      {isLoggedIn ? <MainNavigator /> : <AuthNavigator />}
    </NavigationContainer>
  );
}
```

### `src/navigation/MainNavigator.js`
```js
import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';

import DashboardScreen    from '../screens/dashboard/DashboardScreen';
import StockListScreen    from '../screens/stock/StockListScreen';
import AddMedicineScreen  from '../screens/stock/AddMedicineScreen';
import EditMedicineScreen from '../screens/stock/EditMedicineScreen';
import SearchScreen       from '../screens/stock/SearchScreen';
import LowStockScreen     from '../screens/stock/LowStockScreen';
import SalesScreen        from '../screens/sales/SalesScreen';
import SalesHistoryScreen from '../screens/sales/SalesHistoryScreen';
import ProfitLossScreen   from '../screens/sales/ProfitLossScreen';
import ExportScreen       from '../screens/export/ExportScreen';
import AIChatScreen       from '../screens/ai/AIChatScreen';

const Tab   = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

function StockStack() {
  return (
    <Stack.Navigator>
      <Stack.Screen name="StockList"    component={StockListScreen}    options={{ title: '💊 Stock' }} />
      <Stack.Screen name="AddMedicine"  component={AddMedicineScreen}  options={{ title: 'Add Medicine' }} />
      <Stack.Screen name="EditMedicine" component={EditMedicineScreen} options={{ title: 'Edit Medicine' }} />
      <Stack.Screen name="Search"       component={SearchScreen}       options={{ title: 'Search' }} />
      <Stack.Screen name="LowStock"     component={LowStockScreen}     options={{ title: '⚠️ Low Stock' }} />
    </Stack.Navigator>
  );
}

function SalesStack() {
  return (
    <Stack.Navigator>
      <Stack.Screen name="Sales"        component={SalesScreen}        options={{ title: '🛒 Record Sale' }} />
      <Stack.Screen name="SalesHistory" component={SalesHistoryScreen} options={{ title: "Today's Sales" }} />
      <Stack.Screen name="ProfitLoss"   component={ProfitLossScreen}   options={{ title: 'P&L Report' }} />
    </Stack.Navigator>
  );
}

export default function MainNavigator() {
  return (
    <Tab.Navigator screenOptions={({ route }) => ({
      tabBarIcon: ({ color, size }) => {
        const icons = {
          Dashboard: 'view-dashboard',
          Stock:     'pill',
          Sales:     'cart',
          Export:    'file-export',
          AI:        'robot',
        };
        return <Icon name={icons[route.name] || 'circle'} color={color} size={size} />;
      },
      tabBarActiveTintColor:   '#2d6a4f',
      tabBarInactiveTintColor: '#999',
    })}>
      <Tab.Screen name="Dashboard" component={DashboardScreen}  options={{ headerShown: false }} />
      <Tab.Screen name="Stock"     component={StockStack}        options={{ headerShown: false }} />
      <Tab.Screen name="Sales"     component={SalesStack}        options={{ headerShown: false }} />
      <Tab.Screen name="Export"    component={ExportScreen} />
      <Tab.Screen name="AI"        component={AIChatScreen}      options={{ title: '🤖 Meera AI' }} />
    </Tab.Navigator>
  );
}
```

---

### `src/screens/dashboard/DashboardScreen.js`
```js
import React, { useEffect } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity } from 'react-native';
import { useMedicineStore } from '../../store/medicineStore';
import { useAuthStore }     from '../../store/authStore';
import { VictoryBar, VictoryChart, VictoryTheme } from 'victory-native';

export default function DashboardScreen({ navigation }) {
  const { summary, lowStock, fetchSummary, fetchLowStock } = useMedicineStore();
  const { user, logout } = useAuthStore();

  useEffect(() => {
    fetchSummary();
    fetchLowStock(10);
  }, []);

  return (
    <ScrollView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.greeting}>👋 Hello, {user?.name}</Text>
        <TouchableOpacity onPress={logout}>
          <Text style={styles.logout}>Logout</Text>
        </TouchableOpacity>
      </View>

      {/* Summary Cards */}
      <View style={styles.cardRow}>
        <View style={[styles.card, { backgroundColor: '#2d6a4f' }]}>
          <Text style={styles.cardValue}>{summary?.total || 0}</Text>
          <Text style={styles.cardLabel}>Medicines</Text>
        </View>
        <View style={[styles.card, { backgroundColor: '#40916c' }]}>
          <Text style={styles.cardValue}>{summary?.total_stock || 0}</Text>
          <Text style={styles.cardLabel}>Total Units</Text>
        </View>
        <View style={[styles.card, { backgroundColor: '#52b788' }]}>
          <Text style={styles.cardValue}>₹{parseFloat(summary?.total_value || 0).toFixed(0)}</Text>
          <Text style={styles.cardLabel}>Value</Text>
        </View>
      </View>

      {/* Low Stock Alert */}
      {lowStock.length > 0 && (
        <TouchableOpacity
          style={styles.alertBox}
          onPress={() => navigation.navigate('Stock', { screen: 'LowStock' })}
        >
          <Text style={styles.alertText}>
            ⚠️ {lowStock.length} medicines low on stock — Tap to view
          </Text>
        </TouchableOpacity>
      )}

      {/* Chart placeholder — replace data with real sales */}
      <View style={styles.chartBox}>
        <Text style={styles.chartTitle}>📊 Weekly Sales</Text>
        <VictoryChart theme={VictoryTheme.material} height={200}>
          <VictoryBar
            data={[
              { x: 'Mon', y: 4 }, { x: 'Tue', y: 7 },
              { x: 'Wed', y: 3 }, { x: 'Thu', y: 9 },
              { x: 'Fri', y: 6 }, { x: 'Sat', y: 11 },
              { x: 'Sun', y: 5 },
            ]}
            style={{ data: { fill: '#2d6a4f' } }}
          />
        </VictoryChart>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container:    { flex: 1, backgroundColor: '#f5f5f5' },
  header:       { flexDirection:'row', justifyContent:'space-between', alignItems:'center', padding:20, backgroundColor:'#fff' },
  greeting:     { fontSize:18, fontWeight:'700', color:'#2d6a4f' },
  logout:       { fontSize:14, color:'#e63946' },
  cardRow:      { flexDirection:'row', justifyContent:'space-between', padding:16, gap:8 },
  card:         { flex:1, borderRadius:12, padding:16, alignItems:'center' },
  cardValue:    { fontSize:20, fontWeight:'800', color:'#fff' },
  cardLabel:    { fontSize:11, color:'rgba(255,255,255,0.8)', marginTop:4 },
  alertBox:     { margin:16, padding:14, backgroundColor:'#fff3cd', borderRadius:10, borderLeftWidth:4, borderLeftColor:'#f4a261' },
  alertText:    { color:'#856404', fontWeight:'600' },
  chartBox:     { margin:16, backgroundColor:'#fff', borderRadius:12, padding:16 },
  chartTitle:   { fontSize:16, fontWeight:'700', color:'#333', marginBottom:8 },
});
```

### `src/screens/stock/StockListScreen.js`
```js
import React, { useEffect, useState } from 'react';
import {
  View, Text, FlatList, StyleSheet,
  TouchableOpacity, TextInput, RefreshControl,
} from 'react-native';
import { useMedicineStore } from '../../store/medicineStore';

export default function StockListScreen({ navigation }) {
  const { medicines, loading, fetchMedicines } = useMedicineStore();
  const [query, setQuery] = useState('');

  useEffect(() => { fetchMedicines(); }, []);

  const filtered = medicines.filter(m =>
    m.name.toLowerCase().includes(query.toLowerCase())
  );

  const stockColor = (s) => s <= 5 ? '#e63946' : s <= 15 ? '#f4a261' : '#2d6a4f';

  return (
    <View style={styles.container}>
      <TextInput
        style={styles.search}
        placeholder="🔍 Search medicine..."
        value={query}
        onChangeText={setQuery}
      />
      <FlatList
        data={filtered}
        keyExtractor={i => String(i.id)}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={fetchMedicines} />}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.card}
            onPress={() => navigation.navigate('EditMedicine', { medicine: item })}
          >
            <View style={styles.cardLeft}>
              <Text style={styles.name}>{item.name}</Text>
              <Text style={styles.sub}>{item.company || '—'}  •  {item.expiry || '—'}</Text>
            </View>
            <View style={styles.cardRight}>
              <Text style={[styles.stock, { color: stockColor(item.stock) }]}>
                {item.stock} units
              </Text>
              <Text style={styles.price}>₹{item.price}</Text>
            </View>
          </TouchableOpacity>
        )}
        ListEmptyComponent={
          <Text style={styles.empty}>No medicines found.\nTap ➕ to add one.</Text>
        }
      />
      <TouchableOpacity
        style={styles.fab}
        onPress={() => navigation.navigate('AddMedicine')}
      >
        <Text style={styles.fabText}>+</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex:1, backgroundColor:'#f5f5f5' },
  search:    { margin:12, padding:12, backgroundColor:'#fff', borderRadius:10, fontSize:15, elevation:2 },
  card:      { flexDirection:'row', justifyContent:'space-between', alignItems:'center', backgroundColor:'#fff', marginHorizontal:12, marginBottom:8, padding:14, borderRadius:10, elevation:2 },
  cardLeft:  { flex:1 },
  cardRight: { alignItems:'flex-end' },
  name:      { fontSize:15, fontWeight:'700', color:'#222' },
  sub:       { fontSize:12, color:'#888', marginTop:2 },
  stock:     { fontSize:14, fontWeight:'700' },
  price:     { fontSize:13, color:'#555', marginTop:2 },
  empty:     { textAlign:'center', marginTop:60, color:'#aaa', fontSize:15, lineHeight:26 },
  fab:       { position:'absolute', right:20, bottom:24, width:56, height:56, borderRadius:28, backgroundColor:'#2d6a4f', justifyContent:'center', alignItems:'center', elevation:6 },
  fabText:   { color:'#fff', fontSize:32, lineHeight:36 },
});
```

### `src/screens/sales/SalesScreen.js`
```js
import React, { useState } from 'react';
import {
  View, Text, TextInput, StyleSheet,
  TouchableOpacity, Alert, ScrollView,
} from 'react-native';
import { recordSale } from '../../api/salesAPI';
import { searchMedicine } from '../../api/medicineAPI';

export default function SalesScreen({ navigation }) {
  const [name,  setName]  = useState('');
  const [qty,   setQty]   = useState('');
  const [price, setPrice] = useState('');
  const [found, setFound] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleSearch = async () => {
    if (!name.trim()) return;
    try {
      const res = await searchMedicine(name);
      if (res.data.length) setFound(res.data[0]);
      else Alert.alert('Not Found', `"${name}" not in stock.`);
    } catch { Alert.alert('Error', 'Search failed'); }
  };

  const handleSell = async () => {
    if (!found || !qty || !price) return Alert.alert('Missing', 'Fill all fields first.');
    const q = parseInt(qty), p = parseFloat(price);
    if (q > found.stock) return Alert.alert('Insufficient Stock', `Only ${found.stock} units available!`);
    Alert.alert(
      'Confirm Sale',
      `${found.name} × ${q}\nRevenue: ₹${(p * q).toFixed(2)}`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm', onPress: async () => {
            setLoading(true);
            try {
              await recordSale({
                medicine_name: found.name,
                quantity:      q,
                sell_price:    p,
                cost_price:    parseFloat(found.cost_price || found.price),
              });
              Alert.alert('✅ Sold!', `${found.name} × ${q} recorded.`);
              setName(''); setQty(''); setPrice(''); setFound(null);
              navigation.navigate('SalesHistory');
            } catch (e) { Alert.alert('Error', e.message); }
            setLoading(false);
          },
        },
      ]
    );
  };

  return (
    <ScrollView style={styles.container} keyboardShouldPersistTaps="handled">
      <Text style={styles.title}>🛒 Record Sale</Text>

      <View style={styles.row}>
        <TextInput
          style={[styles.input, { flex: 1 }]}
          placeholder="Medicine name..."
          value={name}
          onChangeText={setName}
        />
        <TouchableOpacity style={styles.searchBtn} onPress={handleSearch}>
          <Text style={styles.searchBtnText}>Find</Text>
        </TouchableOpacity>
      </View>

      {found && (
        <View style={styles.foundCard}>
          <Text style={styles.foundName}>{found.name}</Text>
          <Text style={styles.foundSub}>Stock: {found.stock} units  •  Cost: ₹{found.price}</Text>
        </View>
      )}

      <TextInput style={styles.input} placeholder="Quantity" keyboardType="numeric" value={qty}   onChangeText={setQty} />
      <TextInput style={styles.input} placeholder="Sell Price per unit ₹" keyboardType="decimal-pad" value={price} onChangeText={setPrice} />

      {qty && price && found && (
        <View style={styles.preview}>
          <Text style={styles.previewText}>
            💵 Revenue: ₹{(parseFloat(price) * parseInt(qty) || 0).toFixed(2)}
          </Text>
        </View>
      )}

      <TouchableOpacity
        style={[styles.btn, loading && { opacity: 0.6 }]}
        onPress={handleSell}
        disabled={loading}
      >
        <Text style={styles.btnText}>{loading ? 'Processing...' : '✅ Record Sale'}</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.historyBtn}
        onPress={() => navigation.navigate('SalesHistory')}
      >
        <Text style={styles.historyBtnText}>📊 View Today's Sales</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container:      { flex:1, backgroundColor:'#f5f5f5', padding:16 },
  title:          { fontSize:22, fontWeight:'800', color:'#2d6a4f', marginBottom:20 },
  row:            { flexDirection:'row', gap:8, marginBottom:12 },
  input:          { backgroundColor:'#fff', borderRadius:10, padding:14, fontSize:15, elevation:1, marginBottom:12 },
  searchBtn:      { backgroundColor:'#2d6a4f', borderRadius:10, paddingHorizontal:18, justifyContent:'center' },
  searchBtnText:  { color:'#fff', fontWeight:'700' },
  foundCard:      { backgroundColor:'#d8f3dc', borderRadius:10, padding:14, marginBottom:12 },
  foundName:      { fontSize:16, fontWeight:'700', color:'#1b4332' },
  foundSub:       { fontSize:13, color:'#40916c', marginTop:4 },
  preview:        { backgroundColor:'#fff3cd', borderRadius:10, padding:12, marginBottom:12 },
  previewText:    { color:'#856404', fontWeight:'700', fontSize:15 },
  btn:            { backgroundColor:'#2d6a4f', borderRadius:12, padding:16, alignItems:'center', marginBottom:12 },
  btnText:        { color:'#fff', fontSize:16, fontWeight:'800' },
  historyBtn:     { borderRadius:12, padding:14, alignItems:'center', borderWidth:1.5, borderColor:'#2d6a4f' },
  historyBtnText: { color:'#2d6a4f', fontWeight:'700' },
});
```

### `src/screens/ai/AIChatScreen.js`
```js
import React, { useState, useRef } from 'react';
import {
  View, Text, TextInput, FlatList,
  StyleSheet, TouchableOpacity, KeyboardAvoidingView, Platform,
} from 'react-native';
import { askMeera } from '../../api/aiAPI';

export default function AIChatScreen() {
  const [messages, setMessages] = useState([
    { id: '0', from: 'ai', text: '👋 Hi! I am Meera, your pharmacy assistant. How can I help you?' },
  ]);
  const [input, setInput]     = useState('');
  const [typing, setTyping]   = useState(false);
  const listRef = useRef(null);

  const send = async () => {
    const text = input.trim();
    if (!text) return;
    const userMsg = { id: Date.now().toString(), from: 'user', text };
    setMessages(m => [...m, userMsg]);
    setInput('');
    setTyping(true);
    try {
      const res  = await askMeera(text);
      const aiMsg = { id: (Date.now()+1).toString(), from: 'ai', text: res.data.reply };
      setMessages(m => [...m, aiMsg]);
    } catch {
      setMessages(m => [...m, { id: (Date.now()+1).toString(), from: 'ai', text: '❌ Sorry, AI is unavailable right now.' }]);
    }
    setTyping(false);
    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <FlatList
        ref={listRef}
        data={messages}
        keyExtractor={i => i.id}
        contentContainerStyle={{ padding: 16 }}
        renderItem={({ item }) => (
          <View style={[styles.bubble, item.from === 'user' ? styles.userBubble : styles.aiBubble]}>
            <Text style={[styles.bubbleText, item.from === 'user' ? styles.userText : styles.aiText]}>
              {item.text}
            </Text>
          </View>
        )}
        ListFooterComponent={typing ? (
          <View style={styles.aiBubble}><Text style={styles.aiText}>Meera is typing...</Text></View>
        ) : null}
      />
      <View style={styles.inputRow}>
        <TextInput
          style={styles.input}
          placeholder="Ask Meera anything..."
          value={input}
          onChangeText={setInput}
          onSubmitEditing={send}
        />
        <TouchableOpacity style={styles.sendBtn} onPress={send}>
          <Text style={styles.sendText}>➤</Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container:  { flex:1, backgroundColor:'#f5f5f5' },
  bubble:     { maxWidth:'80%', borderRadius:16, padding:12, marginBottom:8 },
  userBubble: { alignSelf:'flex-end', backgroundColor:'#2d6a4f' },
  aiBubble:   { alignSelf:'flex-start', backgroundColor:'#fff', elevation:1 },
  bubbleText: { fontSize:14, lineHeight:20 },
  userText:   { color:'#fff' },
  aiText:     { color:'#333' },
  inputRow:   { flexDirection:'row', padding:12, backgroundColor:'#fff', gap:8 },
  input:      { flex:1, backgroundColor:'#f5f5f5', borderRadius:24, paddingHorizontal:16, paddingVertical:10, fontSize:15 },
  sendBtn:    { width:44, height:44, borderRadius:22, backgroundColor:'#2d6a4f', justifyContent:'center', alignItems:'center' },
  sendText:   { color:'#fff', fontSize:18 },
});
```

---

## 🚀 Step 4 — Run & Build

```bash
# Development (physical device via Expo Go app)
npx expo start

# Android APK (production)
npx expo build:android

# iOS (needs Mac + Apple account)
npx expo build:ios

# EAS Build (recommended for production)
npm install -g eas-cli
eas build --platform android
```

---

## 📦 Step 5 — `.env` file

```env
API_URL=http://YOUR_SERVER_IP:3000/api
# For production: https://yourdomain.com/api
```

---

## ✅ Summary — কী কী আছে

| Feature | Status |
|---|---|
| Login / Register (JWT) | ✅ |
| Dashboard + Charts | ✅ |
| Medicine Stock (CRUD) | ✅ |
| Search (case-insensitive) | ✅ |
| Low Stock Alerts | ✅ |
| Record Sales | ✅ |
| Sales History + P&L | ✅ |
| Excel + PDF Export | ✅ |
| Meera AI Chat | ✅ |
| Same backend reused | ✅ |

---

## 🔧 Extra Packages to install on Backend

```bash
npm install express jsonwebtoken cors
```

Add to backend `index.js`:
```js
const cors = require('cors');
app.use(cors()); // Allow mobile app requests
```
