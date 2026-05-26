# URL Routing Implementation

## สรุป (Overview)

เพิ่ม React Router เพื่อให้มีการเปลี่ยน URL เมื่อคลิกเมนู ตอนนี้แต่ละหน้าจะมี URL ที่ไม่ซ้ำกันและสามารถ bookmark หรือ share link ได้

## การเปลี่ยนแปลง (Changes Made)

### 1. ติดตั้ง React Router DOM

```bash
npm install react-router-dom
```

### 2. แก้ไข [main.jsx](../src/main.jsx)

เพิ่ม `BrowserRouter` wrapper:

```javascript
import { BrowserRouter } from 'react-router-dom'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <LanguageProvider>
        <App />
      </LanguageProvider>
    </BrowserRouter>
  </React.StrictMode>,
)
```

### 3. แก้ไข [App.jsx](../src/App.jsx)

#### Import React Router hooks:
```javascript
import { Routes, Route, useNavigate, useLocation } from 'react-router-dom';
```

#### แก้ไข Sidebar Component:

**เดิม**:
```javascript
const Sidebar = ({ activeItem, setActiveItem, collapsed, setCollapsed }) => {
  // ...
  const handleNavClick = (itemId, event) => {
    setActiveItem(itemId);
  };
}
```

**ใหม่**:
```javascript
const Sidebar = ({ collapsed, setCollapsed }) => {
  const navigate = useNavigate();
  const location = useLocation();

  // Get active item from URL
  const getActiveItemFromPath = () => {
    const path = location.pathname.slice(1);
    return path || 'dashboard';
  };

  const activeItem = getActiveItemFromPath();

  const handleNavClick = (itemId, event) => {
    navigate(`/${itemId}`);
  };
}
```

#### แก้ไข App Component:

**เดิม**:
```javascript
const App = () => {
  const [activeItem, setActiveItem] = useState('dashboard');

  return (
    <Sidebar activeItem={activeItem} setActiveItem={setActiveItem} />
    <main>
      {activeItem === 'dashboard' ? <Dashboard /> : ...}
    </main>
  );
}
```

**ใหม่**:
```javascript
const App = () => {
  const navigate = useNavigate();

  return (
    <Sidebar collapsed={sidebarCollapsed} setCollapsed={setSidebarCollapsed} />
    <main>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/memoryCollection" element={<MemoryCollection />} />
        <Route path="/diskCollection" element={<DiskCollection />} />
        {/* ... more routes ... */}
      </Routes>
    </main>
  );
}
```

## URL Routes ที่มี (Available Routes)

### Main Pages
- `/` หรือ `/dashboard` - Dashboard หน้าหลัก
- `/cases` - รายการ Cases
- `/caseDetail` - รายละเอียด Case (ต้องเลือก case ก่อน)

### Forensics
- `/memoryAnalysis` - วิเคราะห์ Memory
- `/malwareAnalysis` - วิเคราะห์ Malware

### Triage
- `/registerClient` - ลงทะเบียน Client
- `/analysis` - Triage Analysis
- `/notebooks` - Jupyter Notebooks
- `/triageConfiguration` - ตั้งค่า Triage

### Evidence Collection
- `/memoryCollection` - Memory Collection (Windows & Linux)
- `/diskCollection` - Disk & Forensic Artifacts

### Tools
- `/fileBrowser` - File Browser

### Threat Intelligence
- `/threatNews` - Threat News
- `/vulnerabilities` - Vulnerabilities

## การทำงาน (How It Works)

### 1. เมื่อคลิกเมนู

```
User คลิก "Memory Collection"
  ↓
handleNavClick('memoryCollection', event)
  ↓
navigate('/memoryCollection')
  ↓
URL เปลี่ยนเป็น http://localhost:5173/memoryCollection
  ↓
React Router แสดง <MemoryCollection /> component
```

### 2. Active Menu Detection

Sidebar อ่าน URL ปัจจุบันจาก `useLocation()` และเปรียบเทียบกับ menu item ID เพื่อแสดง active state:

```javascript
const location = useLocation();
const activeItem = location.pathname.slice(1) || 'dashboard';

// Active class จะถูก apply เมื่อ activeItem === menuItem.id
<a className={`nav-link ${activeItem === item.id ? 'active' : ''}`}>
```

### 3. การ Navigate แบบ Programmatic

สำหรับการ navigate จาก code (เช่น callback functions):

```javascript
const navigate = useNavigate();

// Navigate to case detail
const handleCaseSelect = (caseId) => {
  setSelectedCaseId(caseId);
  navigate('/caseDetail');
};

// Navigate back
const handleBackToCases = () => {
  setSelectedCaseId(null);
  navigate('/cases');
};
```

## ประโยชน์ (Benefits)

### ✅ Bookmarkable URLs
Users สามารถ bookmark หน้าที่ต้องการและกลับมาใช้ภายหลัง

### ✅ Shareable Links
สามารถ share link ให้เพื่อนร่วมงานเพื่อเปิดหน้าเดียวกัน

### ✅ Browser Navigation
ปุ่ม Back/Forward ของ browser ทำงานได้ปกติ

### ✅ Deep Linking
สามารถเปิด URL โดยตรงเพื่อไปยังหน้าที่ต้องการ

### ✅ Better UX
User มี visual feedback จาก URL bar ว่าอยู่หน้าไหน

## ตัวอย่างการใช้งาน (Usage Examples)

### 1. การเข้าถึงหน้าโดยตรง

```
http://localhost:5173/memoryCollection
→ เปิดหน้า Memory Collection ทันที
```

### 2. การ Share Link

```
คุณ: "ดูหน้า Forensic Triage ที่ http://localhost:5173/diskCollection"
เพื่อนร่วมงาน: คลิก link → เปิดหน้า Disk Collection ทันที
```

### 3. การใช้ Browser Back/Forward

```
/dashboard → คลิก Memory → /memoryCollection
← กด Back → /dashboard
→ กด Forward → /memoryCollection
```

## Nested Routes (อนาคต)

ในอนาคตสามารถเพิ่ม nested routes สำหรับ sub-menus:

```javascript
<Route path="/forensics" element={<ForensicsLayout />}>
  <Route path="triage" element={<TriageLayout />}>
    <Route path="evidence-collection" element={<EvidenceLayout />}>
      <Route path="memory" element={<MemoryCollection />} />
      <Route path="disk" element={<DiskCollection />} />
    </Route>
  </Route>
</Route>
```

URL จะเป็น:
- `/forensics/triage/evidence-collection/memory`
- `/forensics/triage/evidence-collection/disk`

## Route Parameters (อนาคต)

สำหรับหน้าที่ต้องการ dynamic parameters:

```javascript
<Route path="/case/:caseId" element={<CaseDetail />} />

// Usage:
navigate(`/case/${caseId}`);

// In component:
const { caseId } = useParams();
```

URL จะเป็น: `/case/12345`

## Protected Routes (อนาคต)

สำหรับหน้าที่ต้อง login:

```javascript
const ProtectedRoute = ({ children }) => {
  const isAuthenticated = useAuth();
  return isAuthenticated ? children : <Navigate to="/login" />;
};

<Route path="/admin" element={
  <ProtectedRoute>
    <AdminPanel />
  </ProtectedRoute>
} />
```

## Troubleshooting

### ปัญหา: 404 เมื่อ refresh หน้า

**สาเหตุ**: Server ไม่รู้จัก route

**วิธีแก้** (สำหรับ production):

**Vite (ใน vite.config.js)**:
```javascript
export default {
  build: {
    rollupOptions: {
      output: {
        manualChunks: undefined
      }
    }
  },
  server: {
    historyApiFallback: true
  }
}
```

**Nginx**:
```nginx
location / {
  try_files $uri $uri/ /index.html;
}
```

**Apache (.htaccess)**:
```apache
RewriteEngine On
RewriteBase /
RewriteRule ^index\.html$ - [L]
RewriteCond %{REQUEST_FILENAME} !-f
RewriteCond %{REQUEST_FILENAME} !-d
RewriteRule . /index.html [L]
```

### ปัญหา: Active state ไม่ถูกต้อง

**สาเหตุ**: Path matching ไม่ตรง

**วิธีแก้**: ตรวจสอบ `getActiveItemFromPath()` logic

### ปัญหา: Nested menu ไม่ expand

**สาเหตุ**: URL เปลี่ยนแต่ `expandedMenus` state ไม่ update

**วิธีแก้**: เพิ่ม `useEffect` เพื่อ auto-expand parent menus:

```javascript
useEffect(() => {
  const path = location.pathname.slice(1);
  // Auto-expand parent menus based on current path
  if (path === 'memoryCollection' || path === 'diskCollection') {
    setExpandedMenus(new Set(['forensics', 'triage', 'evidenceCollection']));
  }
}, [location.pathname]);
```

## Migration Notes

การเปลี่ยนจาก state-based navigation เป็น URL routing:

### ก่อน (State-based):
```javascript
const [activeItem, setActiveItem] = useState('dashboard');
<button onClick={() => setActiveItem('memoryCollection')}>
```

### หลัง (URL routing):
```javascript
const navigate = useNavigate();
<button onClick={() => navigate('/memoryCollection')}>
```

### State ที่ยังคงใช้:
- `sidebarCollapsed` - UI state (ไม่เกี่ยวกับ routing)
- `selectedCaseId` - Temporary data (อาจย้ายเป็น route param ในอนาคต)
- `expandedMenus` - UI state (ควรใช้ sessionStorage ถ้าต้องการ persist)

## Related Files

- `src/main.jsx` - BrowserRouter wrapper
- `src/App.jsx` - Routes configuration และ navigation logic
- `package.json` - react-router-dom dependency

## ความแตกต่างจากเดิม (Before/After)

### เดิม (State-based Navigation)
- ❌ ไม่มี URL เปลี่ยน
- ❌ ไม่สามารถ bookmark
- ❌ ไม่สามารถ share link
- ❌ Browser back/forward ไม่ทำงาน
- ✅ ง่ายกว่า (ไม่ต้อง setup router)

### ใหม่ (URL Routing)
- ✅ URL เปลี่ยนตามหน้า
- ✅ Bookmarkable
- ✅ Shareable links
- ✅ Browser navigation ทำงาน
- ✅ Deep linking support
- ⚠️ ซับซ้อนกว่าเล็กน้อย (ต้อง setup router)

## สรุป (Conclusion)

การเพิ่ม React Router ทำให้แอพมี professional UX มากขึ้น โดย:
1. User สามารถ bookmark และ share links ได้
2. Browser navigation (back/forward) ทำงานตามคาดหวัง
3. แต่ละหน้ามี unique URL สำหรับ deep linking
4. รองรับการขยายเป็น nested routes และ protected routes ในอนาคต

URL routing เป็น best practice สำหรับ modern web applications และจำเป็นสำหรับ SEO (ถ้าต้อง deploy แบบ public)
