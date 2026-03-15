/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect } from 'react';
import { 
  Users, 
  BarChart3, 
  ClipboardCheck, 
  Calendar, 
  Trophy, 
  ShieldAlert, 
  LayoutDashboard,
  Clock,
  Settings,
  Bell,
  Search,
  ChevronRight,
  CheckCircle2,
  XCircle,
  Clock3,
  Plus,
  Filter,
  ArrowUpRight,
  History,
  UserPlus,
  FileSpreadsheet,
  TrendingUp,
  Award,
  Star,
  Zap,
  MoreVertical,
  Mail,
  Phone,
  LogIn,
  LogOut,
  Loader2,
  ShieldCheck,
  Globe,
  Moon,
  Sun
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  LineChart, 
  Line, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  AreaChart, 
  Area,
  BarChart,
  Bar
} from 'recharts';
import { Employee, QAReview, LeaveRequest, AuditEntry, ApprovalStatus, SystemSettings } from './types';
import BreakScheduleView from './components/BreakScheduleView';
import { 
  auth, 
  db, 
  loginWithGoogle, 
  loginWithCisco,
  logout, 
  logAudit, 
  handleFirestoreError, 
  OperationType,
  decryptData
} from './firebase';
import { importEmployeesFromCSV } from './utils/importData';
import { 
  onAuthStateChanged, 
  User 
} from 'firebase/auth';
import { 
  collection, 
  onSnapshot, 
  query, 
  orderBy, 
  addDoc, 
  updateDoc, 
  setDoc,
  doc, 
  where,
  limit
} from 'firebase/firestore';

// الهوية البصرية: The Golden Touch UI (Light Mode)
const COLORS = {
  bg: '#FFFFFF',
  card: '#FFFFFF',
  accent: '#FFD700',
  text: '#333333',
  muted: '#666666',
  border: 'rgba(0,0,0,0.05)',
  success: '#D4E157',
  warning: '#FF9800',
  danger: '#ef4444',
  pending: '#FDD835'
};

// Mock Data
const PERFORMANCE_DATA = [
  { name: 'الأحد', calls: 45, quality: 88 },
  { name: 'الاثنين', calls: 52, quality: 92 },
  { name: 'الثلاثاء', calls: 48, quality: 90 },
  { name: 'الأربعاء', calls: 61, quality: 95 },
  { name: 'الخميس', calls: 55, quality: 93 },
  { name: 'الجمعة', calls: 30, quality: 85 },
  { name: 'السبت', calls: 35, quality: 89 },
];

const MOCK_EMPLOYEES: Employee[] = [
  { id: '101', name: 'سارة محمد', number: 'EMP001', role: 'Agent', team: 'Team A' },
  { id: '102', name: 'خالد العتيبي', number: 'EMP002', role: 'Agent', team: 'Team B' },
  { id: '103', name: 'ريم عبدالله', number: 'EMP003', role: 'Senior Agent', team: 'Team A' },
  { id: '104', name: 'فهد سليمان', number: 'EMP004', role: 'Agent', team: 'Team C' },
  { id: '105', name: 'نورة علي', number: 'EMP005', role: 'Agent', team: 'Team B' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [lang, setLang] = useState<'ar' | 'en'>('ar');
  const [showQAModal, setShowQAModal] = useState(false);
  const [showEmployeeModal, setShowEmployeeModal] = useState(false);
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [selectedReview, setSelectedReview] = useState<QAReview | null>(null);
  
  // System Settings (Governance)
  const [settings, setSettings] = useState<SystemSettings>({
    modules: {
      dashboard: true,
      employees: true,
      performance: true,
      qa: true,
      leaves: true,
      gamification: true,
      audit: true,
      schedules: true
    },
    permissions: {
      'System Administrator': ['dashboard', 'employees', 'performance', 'qa', 'leaves', 'gamification', 'audit', 'admin', 'schedules'],
      'Admin/Director': ['dashboard', 'employees', 'performance', 'qa', 'leaves', 'gamification', 'audit', 'admin', 'schedules'],
      'Supervisor': ['dashboard', 'employees', 'performance', 'qa', 'leaves', 'schedules'],
      'Coordinator': ['dashboard', 'employees', 'performance', 'qa', 'leaves', 'schedules'],
      'Agent': ['dashboard', 'performance', 'gamification', 'schedules']
    }
  });

  // Apply Theme
  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme]);

  // Apply Language
  useEffect(() => {
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
  }, [lang]);

  // Firebase State
  const [user, setUser] = useState<any>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loginMode, setLoginMode] = useState<'google' | 'cisco'>('cisco');
  const [ciscoUsername, setCiscoUsername] = useState('');
  const [ciscoPassword, setCiscoPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [systemReady, setSystemReady] = useState<boolean | null>(null);
  const [importText, setImportText] = useState('');
  const [importing, setImporting] = useState(false);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [reviews, setReviews] = useState<QAReview[]>([]);
  const [leaves, setLeaves] = useState<LeaveRequest[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);

  // Settings Listener
  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(doc(db, 'system', 'settings'), (snapshot) => {
      if (snapshot.exists()) {
        setSettings(snapshot.data() as SystemSettings);
      }
    });
    return () => unsub();
  }, [user]);

  // System Readiness Check
  useEffect(() => {
    const q = query(collection(db, 'employees'), limit(1));
    const unsub = onSnapshot(q, (snapshot) => {
      setSystemReady(!snapshot.empty);
    }, (err) => {
      console.warn('Readiness check failed (likely rules):', err);
      // If we can't check, assume it might be ready or just don't show the warning
      setSystemReady(true); 
    });
    return () => unsub();
  }, []);

  // Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (u) => {
      if (u) {
        const superAdminEmails = ["rahmanyac@gmail.com", "aismail@gmail.com", "alsaber@gmail.com"];
        const superAdminUsernames = ["aismail", "alsaber"];

        if (u.isAnonymous) {
          const ciscoInfo = localStorage.getItem('cisco_user');
          if (ciscoInfo) {
            const parsed = JSON.parse(ciscoInfo);
            const isSuperAdmin = superAdminUsernames.includes(parsed.cisco_username);
            setUser({
              uid: u.uid,
              displayName: parsed.name,
              email: parsed.email,
              photoURL: parsed.avatar || `https://ui-avatars.com/api/?name=${parsed.name}`,
              isCisco: true,
              role: isSuperAdmin ? 'System Administrator' : parsed.role,
              ciscoUsername: parsed.cisco_username
            });
          } else {
            setUser(u);
          }
        } else {
          const isSuperAdmin = superAdminEmails.includes(u.email || '');
          if (isSuperAdmin) {
            setUser({
              ...u,
              role: 'System Administrator'
            });
          } else {
            setUser(u);
          }
        }
      } else {
        setUser(null);
        localStorage.removeItem('cisco_user');
      }
      setAuthReady(true);
      if (!u) setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // Data Listeners
  useEffect(() => {
    if (!user || !auth.currentUser) return;

    const unsubEmployees = onSnapshot(collection(db, 'employees'), (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Employee));
      setEmployees(data);
    }, (err) => handleFirestoreError(err, OperationType.LIST, 'employees'));

    const unsubReviews = onSnapshot(query(collection(db, 'quality_reviews'), orderBy('date', 'desc')), (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as QAReview));
      setReviews(data);
    }, (err) => handleFirestoreError(err, OperationType.LIST, 'quality_reviews'));

    const unsubLeaves = onSnapshot(collection(db, 'leave_requests'), (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as LeaveRequest));
      setLeaves(data);
    }, (err) => handleFirestoreError(err, OperationType.LIST, 'leave_requests'));

    const unsubAudit = onSnapshot(query(collection(db, 'audit_log'), orderBy('timestamp', 'desc'), limit(50)), (snapshot) => {
      const data = snapshot.docs.map(doc => ({ 
        id: doc.id, 
        ...doc.data(),
        timestamp: doc.data().timestamp?.toDate?.()?.toLocaleString() || ''
      } as AuditEntry));
      setAuditLogs(data);
      setLoading(false);
    }, (err) => handleFirestoreError(err, OperationType.LIST, 'audit_log'));

    return () => {
      unsubEmployees();
      unsubReviews();
      unsubLeaves();
      unsubAudit();
    };
  }, [user]);

  const handleCiscoLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    try {
      const userData = await loginWithCisco(ciscoUsername, ciscoPassword);
      
      // Link the anonymous UID to the employee record for security rules
      const empRef = doc(db, 'employees', userData.id);
      await updateDoc(empRef, { uid: userData.firebaseUid });
      
      // Also create a mapping for faster lookup in rules
      await setDoc(doc(db, 'employees_by_uid', userData.firebaseUid), {
        role: userData.role,
        cisco_username: userData.cisco_username,
        name: userData.name
      });

      localStorage.setItem('cisco_user', JSON.stringify(userData));
      
      // The onAuthStateChanged listener will handle the rest
    } catch (err: any) {
      let message = err.message || 'فشل تسجيل الدخول';
      if (message.includes('User not found')) {
        message = `اسم المستخدم غير موجود: ${ciscoUsername}. تأكد من استيراد البيانات أولاً.`;
      }
      setLoginError(message);
    }
  };

  const handleImport = async (mapping: any) => {
    if (!importText) return;
    setImporting(true);
    try {
      const result = await importEmployeesFromCSV(importText, mapping);
      if (result.success) {
        alert(`تمت العملية بنجاح:\n- تم استيراد/تحديث: ${result.count}\n- فشل/تخطى: ${result.skipped || 0}`);
        setImportText('');
      }
    } catch (err) {
      alert('فشل الاستيراد');
    } finally {
      setImporting(false);
    }
  };

  if (!authReady) {
    return (
      <div className="h-screen w-full flex items-center justify-center bg-[#191a1f]">
        <Loader2 className="animate-spin text-blue-500" size={48} />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="h-screen w-full flex flex-col items-center justify-center bg-[#191a1f] p-6">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md p-8 rounded-3xl bg-[#232429] border border-white/10 text-center space-y-6 shadow-2xl"
        >
          <div className="w-16 h-16 bg-blue-600 rounded-2xl flex items-center justify-center mx-auto shadow-lg shadow-blue-500/20">
            <LayoutDashboard size={32} />
          </div>
          <h1 className="text-2xl font-bold">CallCenter OS</h1>
          
          {systemReady === false && (
            <div className="p-4 bg-amber-500/10 border border-amber-500/20 rounded-2xl text-amber-400 text-xs text-right space-y-2" dir="rtl">
              <p className="font-bold">⚠️ النظام فارغ حالياً</p>
              <p>يرجى تسجيل الدخول بواسطة Google (للمدير) لاستيراد بيانات الموظفين وتفعيل النظام.</p>
            </div>
          )}

          <div className="flex p-1 bg-white/5 rounded-xl">
            <button 
              onClick={() => setLoginMode('cisco')}
              className={`flex-1 py-2 rounded-lg text-sm font-medium transition-all ${loginMode === 'cisco' ? 'bg-blue-600 text-white' : 'text-gray-400'}`}
            >
              Cisco Login
            </button>
            <button 
              onClick={() => setLoginMode('google')}
              className={`flex-1 py-2 rounded-lg text-sm font-medium transition-all ${loginMode === 'google' ? 'bg-blue-600 text-white' : 'text-gray-400'}`}
            >
              Google Login
            </button>
          </div>

          {loginMode === 'cisco' ? (
            <form onSubmit={handleCiscoLogin} className="space-y-4 text-right" dir="rtl">
              <div>
                <label className="block text-xs text-gray-400 mb-1 mr-1">اسم المستخدم (CISCO)</label>
                <input 
                  type="text" 
                  value={ciscoUsername}
                  onChange={(e) => setCiscoUsername(e.target.value)}
                  className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 focus:border-blue-500 outline-none transition-all"
                  placeholder="مثال: aismail"
                />
              </div>
              <div>
                <label className="block text-xs text-gray-400 mb-1 mr-1">كلمة المرور</label>
                <input 
                  type="password" 
                  value={ciscoPassword}
                  onChange={(e) => setCiscoPassword(e.target.value)}
                  className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 focus:border-blue-500 outline-none transition-all"
                  placeholder="••••••••"
                />
              </div>
              {loginError && <p className="text-red-400 text-xs text-center">{loginError}</p>}
              <button 
                type="submit"
                className="w-full bg-blue-600 text-white py-3 rounded-xl font-bold hover:bg-blue-700 transition-all shadow-lg shadow-blue-500/20"
              >
                دخول للنظام
              </button>
            </form>
          ) : (
            <button 
              onClick={loginWithGoogle}
              className="w-full flex items-center justify-center gap-3 bg-white text-black py-3 rounded-xl font-bold hover:bg-gray-200 transition-all"
            >
              <LogIn size={20} />
              تسجيل الدخول بواسطة Google
            </button>
          )}
          
          <p className="text-xs text-gray-500">كلمة المرور الافتراضية: Newpass@123</p>
        </motion.div>
      </div>
    );
  }

  const sidebarItems = [
    { id: 'dashboard', icon: LayoutDashboard, label: lang === 'ar' ? 'لوحة التحكم' : 'Dashboard' },
    { id: 'employees', icon: Users, label: lang === 'ar' ? 'الموظفين والفرق' : 'Employees' },
    { id: 'performance', icon: BarChart3, label: lang === 'ar' ? 'الأداء والـ KPIs' : 'Performance' },
    { id: 'qa', icon: ClipboardCheck, label: lang === 'ar' ? 'تقييم الجودة' : 'Quality Assurance' },
    { id: 'leaves', icon: Calendar, label: lang === 'ar' ? 'الإجازات والأذونات' : 'Leaves' },
    { id: 'schedules', icon: Clock, label: lang === 'ar' ? 'جدولة الاستراحات' : 'Break Schedule' },
    { id: 'gamification', icon: Trophy, label: lang === 'ar' ? 'نظام التحفيز' : 'Gamification' },
    { id: 'audit', icon: ShieldAlert, label: lang === 'ar' ? 'سجل التدقيق' : 'Audit Logs' },
    { id: 'admin', icon: Settings, label: lang === 'ar' ? 'الإدارة والاستيراد' : 'Administration' },
  ].filter(item => {
    const isModuleEnabled = settings.modules[item.id as keyof typeof settings.modules] !== false;
    const hasPermission = settings.permissions[user?.role || 'Agent']?.includes(item.id);
    return isModuleEnabled && hasPermission;
  });

  return (
    <div className={`flex h-screen overflow-hidden transition-colors duration-300 ${theme === 'dark' ? 'bg-[#121212] text-white' : 'bg-white text-[#333333]'}`} style={{ fontFamily: "'Tajawal', sans-serif" }}>
      {/* Sidebar */}
      <aside className={`w-64 flex flex-col border-l transition-colors duration-300 ${theme === 'dark' ? 'bg-[#1E1E1E] border-white/5' : 'bg-white border-gray-100'}`}>
        <div className={`p-6 flex items-center gap-3 border-b transition-colors duration-300 ${theme === 'dark' ? 'border-white/5' : 'border-gray-100'}`}>
          <div className="w-10 h-10 rounded-xl bg-gold flex items-center justify-center shadow-lg shadow-gold/30">
            <LayoutDashboard size={24} className="text-black" />
          </div>
          <h1 className="font-bold text-xl tracking-tight text-black dark:text-white">Golden Touch</h1>
        </div>
        
        <nav className="flex-1 p-4 space-y-2 overflow-y-auto">
          {sidebarItems.map((item) => (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all duration-200 ${
                activeTab === item.id 
                  ? 'bg-gold text-black shadow-md' 
                  : theme === 'dark' ? 'hover:bg-white/5 text-gray-400' : 'hover:bg-gray-50 text-gray-500'
              }`}
            >
              <item.icon size={20} />
              <span className="font-bold">{item.label}</span>
              {activeTab === item.id && <motion.div layoutId="active" className="ml-auto w-1.5 h-6 bg-black rounded-full" />}
            </button>
          ))}
        </nav>

        <div className={`p-4 border-t transition-colors duration-300 ${theme === 'dark' ? 'border-white/5' : 'border-gray-100'}`}>
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between px-2">
              <button 
                onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
                className={`p-2 rounded-lg transition-colors ${theme === 'dark' ? 'bg-white/5 text-gold' : 'bg-gray-100 text-gray-500'}`}
              >
                {theme === 'light' ? <Clock3 size={18} /> : <Zap size={18} />}
              </button>
              <button 
                onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${theme === 'dark' ? 'bg-white/5 text-gold' : 'bg-gray-100 text-gray-500'}`}
              >
                {lang === 'ar' ? 'EN' : 'AR'}
              </button>
            </div>
            <div className={`flex items-center gap-3 p-3 rounded-xl transition-colors ${theme === 'dark' ? 'bg-white/5 border-white/5' : 'bg-gray-50 border-gray-100'} border`}>
              <img 
                src={user.photoURL || `https://ui-avatars.com/api/?name=${user.displayName}`} 
                className="w-10 h-10 rounded-full border-2 border-gold" 
                referrerPolicy="no-referrer"
              />
              <div className="flex-1 overflow-hidden">
                <p className="text-sm font-bold truncate text-black dark:text-white">{user.displayName}</p>
                <p className="text-xs text-gray-500 truncate">{user.email}</p>
              </div>
              <button onClick={logout} className="text-gray-400 hover:text-red-500 transition-colors">
                <LogOut size={18} />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col overflow-hidden">
        {/* Header */}
        <header className={`h-20 flex items-center justify-between px-8 border-b transition-colors duration-300 ${theme === 'dark' ? 'bg-[#1E1E1E] border-white/5' : 'bg-white border-gray-100'}`}>
          <div className="flex items-center gap-4 flex-1">
            <div className="relative w-96">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
              <input 
                type="text" 
                placeholder={lang === 'ar' ? "بحث عن موظف، طلب إجازة، أو تقييم..." : "Search for employee, leave, or review..."}
                className={`w-full border rounded-xl py-2.5 pl-10 pr-4 text-sm focus:ring-2 focus:ring-gold outline-none transition-all ${
                  theme === 'dark' ? 'bg-black/20 border-white/5 text-white' : 'bg-gray-50 border-gray-100 text-black'
                }`}
              />
            </div>
          </div>
          <div className="flex items-center gap-4">
            <button className={`p-2.5 rounded-xl relative transition-colors ${theme === 'dark' ? 'hover:bg-white/5' : 'hover:bg-gray-50'}`}>
              <Bell size={22} className="text-gray-500" />
              <span className="absolute top-2.5 right-2.5 w-2.5 h-2.5 bg-red-500 rounded-full border-2 border-white dark:border-[#1E1E1E]" />
            </button>
            <div className={`h-8 w-px mx-2 ${theme === 'dark' ? 'bg-white/5' : 'bg-gray-100'}`} />
            <button 
              onClick={() => setShowQAModal(true)}
              className="golden-button flex items-center gap-2 shadow-lg shadow-gold/20"
            >
              <Plus size={20} />
              {lang === 'ar' ? 'إضافة تقييم جديد' : 'Add New Review'}
            </button>
          </div>
        </header>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto p-8 space-y-8">
          {loading ? (
            <div className="h-full w-full flex items-center justify-center">
              <Loader2 className="animate-spin text-blue-500" size={32} />
            </div>
          ) : (
            <AnimatePresence mode="wait">
            {activeTab === 'dashboard' && <DashboardView reviews={reviews} leaves={leaves} />}
            {activeTab === 'employees' && <EmployeesView employees={employees} onAddClick={() => setShowEmployeeModal(true)} />}
            {activeTab === 'performance' && <PerformanceView />}
            {activeTab === 'qa' && <QAView reviews={reviews} onReviewClick={(r) => setSelectedReview(r)} />}
            {activeTab === 'leaves' && <LeavesView leaves={leaves} onRequestClick={() => setShowLeaveModal(true)} />}
            {activeTab === 'schedules' && <BreakScheduleView employees={employees} theme={theme} lang={lang} />}
            {activeTab === 'gamification' && <GamificationView />}
            {activeTab === 'audit' && <AuditView logs={auditLogs} />}
            {activeTab === 'admin' && (
              <AdminView 
                importText={importText} 
                setImportText={setImportText} 
                onImport={handleImport} 
                importing={importing} 
                employees={employees}
                settings={settings}
                onUpdateSettings={async (newSettings: SystemSettings) => {
                  try {
                    await setDoc(doc(db, 'system', 'settings'), newSettings);
                    setSettings(newSettings);
                  } catch (err) {
                    console.error('Failed to update settings:', err);
                  }
                }}
                lang={lang}
                theme={theme}
              />
            )}
            </AnimatePresence>
          )}
        </div>
      </main>

      {/* Modals */}
      {showQAModal && <QAModal onClose={() => setShowQAModal(false)} employees={employees} />}
      {showEmployeeModal && <EmployeeModal onClose={() => setShowEmployeeModal(false)} />}
      {showLeaveModal && <LeaveModal onClose={() => setShowLeaveModal(false)} />}
    </div>
  );
}

// --- Admin View ---
const AdminView = ({ importText, setImportText, onImport, importing, employees, settings, onUpdateSettings, lang, theme }: any) => {
  const [mapping, setMapping] = useState<any>({
    cisco_username: 'User in CISCO',
    name: 'Name in CISCO',
    email: 'Email',
    phone: 'Phone',
    section: 'Section',
    position: 'Position'
  });

  const toggleModule = (moduleId: string) => {
    const newSettings = {
      ...settings,
      modules: {
        ...settings.modules,
        [moduleId]: !settings.modules[moduleId as keyof typeof settings.modules]
      }
    };
    onUpdateSettings(newSettings);
  };

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-black dark:text-white">
          {lang === 'ar' ? 'لوحة تحكم المدير الخارق' : 'Super Admin Dashboard'}
        </h2>
      </div>

      {/* Governance Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 golden-card p-6 space-y-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-xl bg-gold/10 text-gold-dark flex items-center justify-center">
              <ShieldAlert size={20} />
            </div>
            <h3 className="text-lg font-bold text-black dark:text-white">
              {lang === 'ar' ? 'تفعيل/تعطيل الوحدات (Module Toggles)' : 'Module Activation Control'}
            </h3>
          </div>
          
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {Object.entries(settings.modules).map(([id, enabled]) => (
              <div key={id} className={`p-4 rounded-2xl border transition-all flex items-center justify-between ${theme === 'dark' ? 'bg-white/5 border-white/5' : 'bg-gray-50 border-gray-100'}`}>
                <div className="flex items-center gap-3">
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${enabled ? 'bg-gold/20 text-gold-dark' : 'bg-gray-200 text-gray-400'}`}>
                    {id === 'dashboard' && <LayoutDashboard size={16} />}
                    {id === 'employees' && <Users size={16} />}
                    {id === 'performance' && <BarChart3 size={16} />}
                    {id === 'qa' && <ClipboardCheck size={16} />}
                    {id === 'leaves' && <Calendar size={16} />}
                    {id === 'gamification' && <Trophy size={16} />}
                    {id === 'audit' && <ShieldAlert size={16} />}
                  </div>
                  <span className="font-bold text-sm capitalize">{id}</span>
                </div>
                <button 
                  onClick={() => toggleModule(id)}
                  className={`w-12 h-6 rounded-full transition-all relative ${enabled ? 'bg-gold' : 'bg-gray-300'}`}
                >
                  <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${lang === 'ar' ? (enabled ? 'left-1' : 'left-7') : (enabled ? 'right-1' : 'right-7')}`} />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="golden-card p-6 space-y-4">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 flex items-center justify-center">
              <Lock size={20} />
            </div>
            <h3 className="text-lg font-bold text-black dark:text-white">
              {lang === 'ar' ? 'الأمن والتحقق' : 'Security & MFA'}
            </h3>
          </div>
          <div className="space-y-3">
            <div className={`p-4 rounded-2xl border flex items-center justify-between ${theme === 'dark' ? 'bg-white/5 border-white/5' : 'bg-gray-50 border-gray-100'}`}>
              <div>
                <p className="font-medium">MFA (2FA)</p>
                <p className="text-xs text-gray-500">Mandatory for Admins</p>
              </div>
              <div className="w-10 h-5 bg-emerald-100 dark:bg-emerald-500/20 rounded-full flex items-center px-1">
                <div className="w-3 h-3 bg-emerald-500 rounded-full" />
              </div>
            </div>
            <div className={`p-4 rounded-2xl border flex items-center justify-between ${theme === 'dark' ? 'bg-white/5 border-white/5' : 'bg-gray-50 border-gray-100'}`}>
              <div>
                <p className="font-medium">Encryption</p>
                <p className="text-xs text-gray-500">AES-256 Enabled</p>
              </div>
              <ShieldCheck className="text-emerald-500" size={20} />
            </div>
          </div>
        </div>
      </div>

      {/* Import Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="golden-card p-6 space-y-4">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-10 h-10 rounded-xl bg-gold/10 text-gold-dark flex items-center justify-center">
              <Plus size={20} />
            </div>
            <h3 className="text-lg font-bold text-black dark:text-white">
              {lang === 'ar' ? 'استيراد البيانات (Hybrid Data Engine)' : 'Hybrid Data Engine'}
            </h3>
          </div>
          
          <div className="space-y-4">
            <div className={`p-4 rounded-2xl border ${theme === 'dark' ? 'bg-white/5 border-white/5' : 'bg-gray-50 border-gray-100'}`}>
              <p className="text-xs font-bold text-gray-500 mb-3 uppercase tracking-wider">Field Mapping (Manual/Auto)</p>
              <div className="grid grid-cols-2 gap-3">
                {Object.entries(mapping).map(([key, val]: any) => (
                  <div key={key} className="space-y-1">
                    <label className="text-[10px] text-gray-400 uppercase">{key}</label>
                    <input 
                      value={val}
                      onChange={(e) => setMapping({...mapping, [key]: e.target.value})}
                      className={`w-full text-xs p-2 rounded-lg border ${theme === 'dark' ? 'bg-black/20 border-white/10' : 'bg-white border-gray-200'}`}
                    />
                  </div>
                ))}
              </div>
            </div>

            <textarea
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder="Paste CSV content here..."
              className={`w-full h-48 border rounded-2xl p-4 text-sm font-mono outline-none transition-all ${
                theme === 'dark' ? 'bg-black/20 border-white/5 text-white' : 'bg-gray-50 border-gray-100 text-black'
              }`}
              dir="ltr"
            />
            
            <button
              onClick={() => onImport(mapping)}
              disabled={importing || !importText}
              className="w-full py-3 golden-button font-bold flex items-center justify-center gap-2"
            >
              {importing ? <Loader2 className="animate-spin" size={20} /> : <Plus size={20} />}
              {lang === 'ar' ? 'بدء عملية الاستيراد' : 'Start Import Process'}
            </button>
          </div>
        </div>

        <div className="golden-card p-6 space-y-4">
          <div className="flex items-center justify-between mb-2">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-500/10 text-blue-600 flex items-center justify-center">
                <Zap size={20} />
              </div>
              <h3 className="text-lg font-bold text-black dark:text-white">API Integration Ready</h3>
            </div>
            <span className="px-3 py-1 bg-blue-100 text-blue-600 text-[10px] font-bold rounded-full uppercase">Middleware</span>
          </div>
          <p className="text-sm text-gray-500">
            النظام مهيأ لاستقبال البيانات تلقائياً من Cisco و Teleopti عبر Webhooks.
          </p>
          <div className="space-y-3">
            <div className={`p-4 rounded-2xl border flex items-center justify-between opacity-50 ${theme === 'dark' ? 'bg-white/5 border-white/5' : 'bg-gray-50 border-gray-100'}`}>
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-white dark:bg-white/10 flex items-center justify-center shadow-sm">
                  <img src="https://www.cisco.com/c/dam/assets/swa/img/navigation/cisco-logo-black.svg" className="w-5 h-5" alt="Cisco" />
                </div>
                <span className="font-bold text-sm">Cisco Finesse API</span>
              </div>
              <span className="text-[10px] font-bold text-gray-400">DISCONNECTED</span>
            </div>
            <div className={`p-4 rounded-2xl border flex items-center justify-between opacity-50 ${theme === 'dark' ? 'bg-white/5 border-white/5' : 'bg-gray-50 border-gray-100'}`}>
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-white dark:bg-white/10 flex items-center justify-center shadow-sm">
                  <BarChart3 size={16} className="text-blue-500" />
                </div>
                <span className="font-bold text-sm">Teleopti WFM API</span>
              </div>
              <span className="text-[10px] font-bold text-gray-400">DISCONNECTED</span>
            </div>
          </div>
        </div>
      </div>

      {/* Employees List for Debugging */}
      <div className="golden-card p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-black dark:text-white">الموظفون المستوردون ({employees.length})</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-right" dir="rtl">
            <thead>
              <tr className="text-gray-500 text-sm border-b border-gray-100 dark:border-white/5">
                <th className="pb-3 pr-4">الاسم</th>
                <th className="pb-3">اسم مستخدم Cisco</th>
                <th className="pb-3">القسم</th>
                <th className="pb-3">الدور</th>
              </tr>
            </thead>
            <tbody>
              {employees.slice(0, 10).map((emp: any) => (
                <tr key={emp.id} className="border-b border-gray-100 dark:border-white/5 hover:bg-gray-50 dark:hover:bg-white/5 transition-all">
                  <td className="py-3 pr-4 font-medium">{emp.name}</td>
                  <td className="py-3 font-mono text-blue-400">{emp.cisco_username}</td>
                  <td className="py-3 text-sm text-gray-400">{emp.section || emp.team}</td>
                  <td className="py-3 text-sm text-gray-400">{emp.role}</td>
                </tr>
              ))}
              {employees.length > 10 && (
                <tr>
                  <td colSpan={4} className="py-4 text-center text-gray-500 text-sm italic">
                    ... و {employees.length - 10} موظفين آخرين
                  </td>
                </tr>
              )}
              {employees.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-gray-500">
                    لا يوجد موظفون مستوردون حالياً.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// --- Views ---

function DashboardView({ reviews, leaves }: { reviews: QAReview[], leaves: LeaveRequest[] }) {
  const pendingLeaves = leaves.filter(l => 
    l.approvals.coordinator === 'Pending' || 
    l.approvals.supervisor === 'Pending' || 
    l.approvals.planning === 'Pending'
  ).slice(0, 2);

  const handleApprove = async (leave: LeaveRequest) => {
    try {
      const leaveRef = doc(db, 'leave_requests', leave.id);
      const newApprovals = { ...leave.approvals, supervisor: 'Approved' as ApprovalStatus };
      await updateDoc(leaveRef, { approvals: newApprovals });
      await logAudit('UPDATE', 'leave_requests', leave.id, leave.approvals, newApprovals);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `leave_requests/${leave.id}`);
    }
  };
  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="space-y-8"
    >
      <div className="flex items-end justify-between">
        <div>
          <h2 className="text-3xl font-bold tracking-tight text-black">مرحباً بك مجدداً</h2>
          <p className="text-gray-500 mt-1">إليك ملخص أداء الفريق لليوم، 14 مارس 2026</p>
        </div>
        <div className="flex gap-2">
          <button className="px-4 py-2 rounded-lg bg-gray-50 border border-gray-100 text-sm font-bold text-gray-600 hover:bg-gray-100 transition-colors">آخر 7 أيام</button>
          <button className="px-4 py-2 rounded-lg bg-gray-50 border border-gray-100 text-sm font-bold text-gray-600 hover:bg-gray-100 transition-colors">تصدير تقرير</button>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {[
          { label: 'متوسط الجودة', value: '94.2%', trend: '+2.1%', icon: ClipboardCheck, color: 'text-gold' },
          { label: 'الالتزام بالجدول', value: '98.5%', trend: '+0.4%', icon: Clock, color: 'text-gold' },
          { label: 'المكالمات المفقودة', value: '12', trend: '-5', icon: ShieldAlert, color: 'text-red-500' },
          { label: 'طلبات الإجازة', value: '4', trend: 'معلقة', icon: Calendar, color: 'text-gold' },
        ].map((stat, i) => (
          <div key={i} className="golden-card p-6 group">
            <div className="flex justify-between items-start mb-4">
              <div className={`p-3 rounded-xl bg-gold/10 ${stat.color} group-hover:scale-110 transition-transform`}>
                <stat.icon size={24} />
              </div>
              <span className={`text-xs font-bold px-2 py-1 rounded-full ${stat.trend.includes('+') ? 'bg-success/10 text-success' : 'bg-red-50 text-red-500'}`}>
                {stat.trend}
              </span>
            </div>
            <p className="text-gray-500 text-sm font-bold">{stat.label}</p>
            <h3 className="text-3xl font-bold mt-1 text-black">{stat.value}</h3>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 p-8 golden-card">
          <div className="flex items-center justify-between mb-8">
            <h3 className="text-xl font-bold text-black">اتجاه الأداء الأسبوعي</h3>
            <div className="flex items-center gap-2 text-gold font-bold bg-gold/5 px-3 py-1 rounded-lg border border-gold/10">
              <TrendingUp size={20} />
              <span>+12%</span>
            </div>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={PERFORMANCE_DATA}>
                <defs>
                  <linearGradient id="colorCalls" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#FFD700" stopOpacity={0.4}/>
                    <stop offset="95%" stopColor="#FFD700" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.05)" vertical={false} />
                <XAxis dataKey="name" stroke="#999" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="#999" fontSize={12} tickLine={false} axisLine={false} />
                <Tooltip 
                  contentStyle={{ backgroundColor: '#fff', border: '1px solid #eee', borderRadius: '16px', boxShadow: '0 10px 25px rgba(0,0,0,0.05)' }}
                  itemStyle={{ color: '#000', fontWeight: 'bold' }}
                />
                <Area type="monotone" dataKey="calls" stroke="#FFD700" fillOpacity={1} fill="url(#colorCalls)" strokeWidth={4} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="p-8 golden-card">
          <h3 className="text-xl font-bold mb-8 text-black">طلبات الإجازة المعلقة</h3>
          <div className="space-y-5">
            {pendingLeaves.map((leave, i) => (
              <div key={leave.id} className="p-5 rounded-2xl bg-gray-50 space-y-4 border border-gray-100 transition-all hover:border-gold/30">
                <div className="flex justify-between items-start">
                  <div>
                    <p className="font-bold text-black">طلب إجازة #{leave.id.slice(-4)}</p>
                    <p className="text-xs text-gray-500 font-medium">{leave.type} • {leave.reason}</p>
                  </div>
                  <span className="text-[10px] px-2.5 py-1 rounded-lg bg-gold/20 text-gold-dark font-bold uppercase">
                    {leave.approvals.supervisor}
                  </span>
                </div>
                <div className="flex gap-2">
                  <button 
                    onClick={() => handleApprove(leave)}
                    className="flex-1 py-2.5 rounded-xl bg-gold text-black text-xs font-bold transition-all hover:bg-gold-dark shadow-lg shadow-gold/10"
                  >
                    موافقة
                  </button>
                  <button className="flex-1 py-2.5 rounded-xl bg-red-50 text-red-500 text-xs font-bold transition-all hover:bg-red-100">رفض</button>
                </div>
              </div>
            ))}
            {pendingLeaves.length === 0 && (
              <div className="text-center py-12 space-y-3">
                <div className="w-16 h-16 bg-gray-50 rounded-full flex items-center justify-center mx-auto">
                  <Calendar className="text-gray-300" size={32} />
                </div>
                <p className="text-gray-400 text-sm font-medium">لا توجد طلبات معلقة</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
}

function EmployeesView({ employees, onAddClick }: { employees: Employee[], onAddClick: () => void }) {
  return (
    <motion.div 
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      className="space-y-6"
    >
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold text-black">إدارة الموظفين والفرق</h2>
          <p className="text-gray-500 text-sm">إجمالي الموظفين: {employees.length} موظف</p>
        </div>
        <button 
          onClick={onAddClick}
          className="golden-button flex items-center gap-2 shadow-lg shadow-gold/20"
        >
          <UserPlus size={18} />
          إضافة موظف
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {employees.map((emp) => (
          <div key={emp.id} className="golden-card p-6 group">
            <div className="flex justify-between items-start mb-4">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-gold to-gold-dark flex items-center justify-center text-2xl font-bold text-black shadow-lg shadow-gold/20">
                {emp.name[0]}
              </div>
              <button className="p-2 text-gray-400 hover:text-gold transition-colors">
                <MoreVertical size={20} />
              </button>
            </div>
            <h3 className="text-xl font-bold text-black">{emp.name}</h3>
            <p className="text-gold-dark text-sm font-bold">{emp.role}</p>
            <div className="mt-6 pt-6 border-t border-gray-50 flex items-center justify-between">
              <div className="flex items-center gap-2 text-gray-500 text-xs font-bold">
                <Users size={14} />
                <span>{emp.team}</span>
              </div>
              <div className="flex gap-2">
                <button className="p-2.5 rounded-xl bg-gray-50 text-gray-400 hover:text-gold transition-colors border border-gray-100 hover:border-gold/20"><Mail size={18} /></button>
                <button className="p-2.5 rounded-xl bg-gray-50 text-gray-400 hover:text-gold transition-colors border border-gray-100 hover:border-gold/20"><Phone size={18} /></button>
              </div>
            </div>
          </div>
        ))}
        {employees.length === 0 && (
          <div className="col-span-full py-20 text-center text-gray-500">لا يوجد موظفين مسجلين حالياً</div>
        )}
      </div>
    </motion.div>
  );
}

function PerformanceView() {
  return (
    <motion.div 
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.98 }}
      className="space-y-8"
    >
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-bold text-black">تحليل الأداء والـ KPIs</h2>
        <div className="flex gap-2">
          <button className="px-4 py-2 rounded-lg bg-gray-50 border border-gray-100 text-sm font-bold text-gray-600 hover:bg-gray-100 transition-colors">يومي</button>
          <button className="px-4 py-2 rounded-lg bg-gold text-black text-sm font-bold shadow-sm">أسبوعي</button>
          <button className="px-4 py-2 rounded-lg bg-gray-50 border border-gray-100 text-sm font-bold text-gray-600 hover:bg-gray-100 transition-colors">شهري</button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="golden-card p-6">
          <h3 className="font-bold mb-6 text-black">معدل جودة المكالمات (%)</h3>
          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={PERFORMANCE_DATA}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.05)" vertical={false} />
                <XAxis dataKey="name" stroke="#999" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="#999" fontSize={12} tickLine={false} axisLine={false} domain={[0, 100]} />
                <Tooltip 
                  contentStyle={{ backgroundColor: '#FFFFFF', border: '1px solid rgba(0,0,0,0.05)', borderRadius: '12px', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                />
                <Line type="monotone" dataKey="quality" stroke="#FFD700" strokeWidth={4} dot={{ r: 6, fill: '#FFD700', strokeWidth: 2, stroke: '#FFFFFF' }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="golden-card p-6">
          <h3 className="font-bold mb-6 text-black">عدد المكالمات المستلمة</h3>
          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={PERFORMANCE_DATA}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.05)" vertical={false} />
                <XAxis dataKey="name" stroke="#999" fontSize={12} tickLine={false} axisLine={false} />
                <YAxis stroke="#999" fontSize={12} tickLine={false} axisLine={false} />
                <Tooltip 
                  cursor={{ fill: 'rgba(0,0,0,0.02)' }}
                  contentStyle={{ backgroundColor: '#FFFFFF', border: '1px solid rgba(0,0,0,0.05)', borderRadius: '12px', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                />
                <Bar dataKey="calls" fill="#FFD700" radius={[6, 6, 0, 0]} barSize={30} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

function GamificationView() {
  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="space-y-8"
    >
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-bold text-black">نظام التحفيز والإنجازات</h2>
        <div className="flex items-center gap-2 text-gold-dark bg-gold/10 px-4 py-2 rounded-full border border-gold/20">
          <Star size={18} fill="currentColor" />
          <span className="font-bold">متصدر الأسبوع: سارة محمد</span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {[
          { label: 'أوسمة الفريق', value: '42', icon: Award, color: 'text-purple-600', bg: 'bg-purple-50' },
          { label: 'نقاط الخبرة', value: '12,450', icon: Zap, color: 'text-gold-dark', bg: 'bg-gold/10' },
          { label: 'تحديات مكتملة', value: '8', icon: Trophy, color: 'text-blue-600', bg: 'bg-blue-50' },
          { label: 'موظف الشهر', value: 'سارة', icon: Star, color: 'text-emerald-600', bg: 'bg-emerald-50' },
        ].map((item, i) => (
          <div key={i} className="golden-card p-6 text-center">
            <div className={`w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-4 ${item.bg} ${item.color}`}>
              <item.icon size={24} />
            </div>
            <p className="text-gray-500 text-sm font-medium">{item.label}</p>
            <h3 className="text-xl font-bold mt-1 text-black">{item.value}</h3>
          </div>
        ))}
      </div>

      <div className="golden-card p-6">
        <h3 className="font-bold mb-6 text-black">قائمة المتصدرين (Leaderboard)</h3>
        <div className="space-y-4">
          {[
            { rank: 1, name: 'سارة محمد', points: 2450, badges: 12 },
            { rank: 2, name: 'ريم عبدالله', points: 2120, badges: 9 },
            { rank: 3, name: 'خالد العتيبي', points: 1980, badges: 8 },
            { rank: 4, name: 'نورة علي', points: 1850, badges: 7 },
          ].map((user) => (
            <div key={user.rank} className="flex items-center justify-between p-4 rounded-xl bg-gray-50 border border-transparent hover:border-gold/20 transition-all">
              <div className="flex items-center gap-4">
                <span className={`w-8 h-8 rounded-full flex items-center justify-center font-bold ${
                  user.rank === 1 ? 'bg-gold text-black' : 
                  user.rank === 2 ? 'bg-gray-300 text-white' : 
                  user.rank === 3 ? 'bg-amber-700 text-white' : 'bg-gray-100 text-gray-500'
                }`}>
                  {user.rank}
                </span>
                <div className="w-10 h-10 rounded-full bg-gold/20 flex items-center justify-center text-gold-dark font-bold">
                  {user.name[0]}
                </div>
                <p className="font-bold text-black">{user.name}</p>
              </div>
              <div className="flex items-center gap-8">
                <div className="text-right">
                  <p className="font-bold text-gold-dark">{user.points}</p>
                  <p className="text-[10px] text-gray-500 uppercase tracking-wider">Points</p>
                </div>
                <div className="text-right">
                  <p className="font-bold text-blue-600">{user.badges}</p>
                  <p className="text-[10px] text-gray-500 uppercase tracking-wider">Badges</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </motion.div>
  );
}

function QAView({ reviews, onReviewClick }: { reviews: QAReview[], onReviewClick: (r: QAReview) => void }) {
  return (
    <motion.div 
      initial={{ opacity: 0, x: 20 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: -20 }}
      className="space-y-6"
    >
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold text-black">إدارة تقييمات الجودة</h2>
          <p className="text-gray-500 text-sm">مراجعة وتحليل أداء المكالمات</p>
        </div>
        <div className="flex gap-3">
          <div className="flex bg-gray-50 rounded-lg p-1 border border-gray-100">
            <button className="px-4 py-1.5 rounded-md bg-gold text-black text-sm font-bold shadow-sm">الكل</button>
            <button className="px-4 py-1.5 rounded-md text-sm font-medium text-gray-400 hover:text-black transition-colors">معلق</button>
            <button className="px-4 py-1.5 rounded-md text-sm font-medium text-gray-400 hover:text-black transition-colors">مرفوض</button>
          </div>
          <button className="p-2 rounded-lg bg-white border border-gray-100 text-gray-400 hover:text-gold-dark transition-colors shadow-sm">
            <Filter size={20} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4">
        {reviews.map((review) => (
          <div 
            key={review.id} 
            onClick={() => onReviewClick(review)}
            className="golden-card p-5 hover:border-gold/50 transition-all flex items-center gap-6 group cursor-pointer"
          >
            <div className="w-12 h-12 rounded-xl bg-gold/10 flex items-center justify-center text-gold-dark font-bold text-lg">
              {review.score}
            </div>
            <div className="flex-1 grid grid-cols-4 gap-4">
              <div>
                <p className="text-xs text-gray-400 uppercase tracking-wider mb-1">الموظف ID</p>
                <p className="font-bold text-black">{review.employeeId}</p>
              </div>
              <div>
                <p className="text-xs text-gray-400 uppercase tracking-wider mb-1">التاريخ</p>
                <p className="font-medium text-gray-700">
                  {review.date && typeof (review.date as any).toDate === 'function' 
                    ? (review.date as any).toDate().toLocaleDateString() 
                    : (review.date ? new Date(review.date).toLocaleDateString() : '')}
                </p>
              </div>
              <div>
                <p className="text-xs text-gray-400 uppercase tracking-wider mb-1">النوع</p>
                <p className="font-medium text-gray-700">{review.type}</p>
              </div>
              <div>
                <p className="text-xs text-gray-400 uppercase tracking-wider mb-1">الدرجة</p>
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                    <div className="h-full bg-gold" style={{ width: `${review.score}%` }} />
                  </div>
                  <span className={`font-bold ${review.score >= 90 ? 'text-emerald-600' : review.score >= 70 ? 'text-gold-dark' : 'text-red-600'}`}>
                    {review.score}%
                  </span>
                </div>
              </div>
            </div>
            <button className="p-2 rounded-lg bg-gray-50 opacity-0 group-hover:opacity-100 transition-opacity">
              <ArrowUpRight size={20} className="text-gold-dark" />
            </button>
          </div>
        ))}
        {reviews.length === 0 && (
          <div className="py-20 text-center text-gray-500">لا توجد تقييمات مسجلة حالياً</div>
        )}
      </div>
    </motion.div>
  );
}

function LeavesView({ leaves, onRequestClick }: { leaves: LeaveRequest[], onRequestClick: () => void }) {
  const handleApprove = async (leave: LeaveRequest) => {
    try {
      const leaveRef = doc(db, 'leave_requests', leave.id);
      const newApprovals = { ...leave.approvals, supervisor: 'Approved' as ApprovalStatus };
      await updateDoc(leaveRef, { approvals: newApprovals });
      await logAudit('UPDATE', 'leave_requests', leave.id, leave.approvals, newApprovals);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `leave_requests/${leave.id}`);
    }
  };

  return (
    <motion.div 
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.98 }}
      className="space-y-6"
    >
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-bold text-black">نظام الإجازات والأذونات</h2>
        <div className="flex gap-3">
          <button 
            onClick={onRequestClick}
            className="golden-button px-4 py-2 text-sm flex items-center gap-2"
          >
            <Plus size={18} />
            طلب جديد
          </button>
          <button className="flex items-center gap-2 bg-white hover:bg-gray-50 px-4 py-2 rounded-lg border border-gray-100 text-sm font-bold transition-all text-gray-600 shadow-sm">
            <FileSpreadsheet size={18} />
            سجل الأرصدة
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {[
          { label: 'معلق', count: leaves.filter(l => l.approvals.supervisor === 'Pending').length, color: 'text-gold-dark' },
          { label: 'موافق عليه', count: leaves.filter(l => l.approvals.supervisor === 'Approved').length, color: 'text-emerald-600' },
          { label: 'مرفوض', count: leaves.filter(l => l.approvals.supervisor === 'Rejected').length, color: 'text-red-600' },
          { label: 'قيد التنفيذ', count: 0, color: 'text-blue-600' },
        ].map((item, i) => (
          <div key={i} className="golden-card p-4 text-center">
            <p className="text-gray-400 text-xs font-bold uppercase mb-1">{item.label}</p>
            <p className={`text-2xl font-bold ${item.color}`}>{item.count}</p>
          </div>
        ))}
      </div>

      <div className="golden-card overflow-hidden">
        <div className="p-6 border-b border-gray-50 flex justify-between items-center">
          <h3 className="font-bold text-black">طلبات تحتاج إلى إجراء</h3>
          <span className="text-xs text-gold-dark font-bold px-2 py-1 bg-gold/10 rounded">
            {leaves.filter(l => l.approvals.supervisor === 'Pending').length} طلبات جديدة
          </span>
        </div>
        <div className="divide-y divide-gray-50">
          {leaves.filter(l => l.approvals.supervisor === 'Pending').map((leave) => (
            <div key={leave.id} className="p-6 hover:bg-gray-50 transition-colors">
              <div className="flex justify-between items-start mb-4">
                <div className="flex gap-4">
                  <div className="w-12 h-12 rounded-full bg-gold/10 flex items-center justify-center text-gold-dark">
                    <Calendar size={24} />
                  </div>
                  <div>
                    <h4 className="font-bold text-lg text-black">{leave.type} - {leave.employeeId}</h4>
                    <p className="text-sm text-gray-500">{leave.reason}</p>
                    <p className="text-xs text-gray-400 mt-1">{leave.startDate} إلى {leave.endDate}</p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <button 
                    onClick={() => handleApprove(leave)}
                    className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold transition-all shadow-sm"
                  >
                    موافقة
                  </button>
                  <button className="px-4 py-2 rounded-lg bg-red-50 hover:bg-red-100 text-red-600 text-sm font-bold transition-all border border-red-100">رفض</button>
                </div>
              </div>
              
              {/* Approval Timeline */}
              <div className="flex items-center gap-4 pt-4 border-t border-gray-50">
                {[
                  { label: 'Coordinator', status: leave.approvals.coordinator },
                  { label: 'Supervisor', status: leave.approvals.supervisor },
                  { label: 'Planning', status: leave.approvals.planning }
                ].map((step, idx) => (
                  <React.Fragment key={idx}>
                    <div className="flex items-center gap-2">
                      <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold ${
                        step.status === 'Approved' ? 'bg-emerald-500 text-white' : 
                        step.status === 'Pending' ? 'bg-gold text-black' : 'bg-gray-100 text-gray-400'
                      }`}>
                        {step.status === 'Approved' ? <CheckCircle2 size={14} /> : idx + 1}
                      </div>
                      <span className={`text-xs font-bold ${step.status === 'Pending' ? 'text-gold-dark' : step.status === 'Approved' ? 'text-emerald-600' : 'text-gray-400'}`}>{step.label}</span>
                    </div>
                    {idx < 2 && <div className="flex-1 h-px bg-gray-100 max-w-[40px]" />}
                  </React.Fragment>
                ))}
              </div>
            </div>
          ))}
          {leaves.filter(l => l.approvals.supervisor === 'Pending').length === 0 && (
            <div className="py-20 text-center text-gray-500">لا توجد طلبات معلقة حالياً</div>
          )}
        </div>
      </div>
    </motion.div>
  );
}

function AuditView({ logs }: { logs: AuditEntry[] }) {
  const [expandedLog, setExpandedLog] = useState<string | null>(null);

  const safeDecrypt = (data: any) => {
    if (!data || typeof data !== 'string') return data;
    try {
      const decrypted = decryptData(data);
      return JSON.parse(decrypted);
    } catch (e) {
      return data;
    }
  };

  return (
    <motion.div 
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="space-y-6"
    >
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold text-black dark:text-white">سجل التدقيق (Audit Log)</h2>
          <p className="text-gray-500 text-sm">تتبع كافة التغييرات والعمليات في النظام</p>
        </div>
        <div className="flex gap-2">
          <button className="flex items-center gap-2 bg-white dark:bg-white/5 hover:bg-gray-50 dark:hover:bg-white/10 px-4 py-2 rounded-lg border border-gray-100 dark:border-white/5 text-sm font-bold transition-all text-gray-600 dark:text-gray-300 shadow-sm">
            <History size={18} />
            تصدير السجل
          </button>
        </div>
      </div>
      
      <div className="golden-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right">
            <thead>
              <tr className="bg-gray-50 dark:bg-white/5 text-gray-400 text-xs uppercase tracking-wider">
                <th className="px-6 py-4 font-bold">المستخدم</th>
                <th className="px-6 py-4 font-bold">العملية</th>
                <th className="px-6 py-4 font-bold">الجدول</th>
                <th className="px-6 py-4 font-bold">IP</th>
                <th className="px-6 py-4 font-bold">التوقيت</th>
                <th className="px-6 py-4 font-bold">التفاصيل</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50 dark:divide-white/5">
              {logs.map((log) => (
                <React.Fragment key={log.id}>
                  <tr className="hover:bg-gray-50 dark:hover:bg-white/5 transition-colors group">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-gold/10 flex items-center justify-center text-xs font-bold text-gold-dark">{log.user[0]}</div>
                        <span className="font-medium text-black dark:text-white">{log.user}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className={`text-[10px] px-2 py-1 rounded font-bold ${
                        log.action === 'UPDATE' ? 'bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-400' : 
                        log.action === 'INSERT' ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400' : 'bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-400'
                      }`}>
                        {log.action}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-gray-400 font-mono text-xs">{log.table}</td>
                    <td className="px-6 py-4 text-gray-400 font-mono text-xs">{log.ip || '0.0.0.0'}</td>
                    <td className="px-6 py-4 text-gray-400 text-xs">
                      {log.timestamp && typeof log.timestamp.toDate === 'function' ? log.timestamp.toDate().toLocaleString('ar-SA') : String(log.timestamp)}
                    </td>
                    <td className="px-6 py-4">
                      <button 
                        onClick={() => setExpandedLog(expandedLog === log.id ? null : log.id)}
                        className="text-gold-dark hover:underline text-xs font-bold"
                      >
                        {expandedLog === log.id ? 'إخفاء' : 'عرض'}
                      </button>
                    </td>
                  </tr>
                  {expandedLog === log.id && (
                    <tr className="bg-gray-50/50 dark:bg-white/2">
                      <td colSpan={6} className="px-6 py-4">
                        <div className="grid grid-cols-2 gap-4 text-xs">
                          <div className="space-y-2">
                            <p className="font-bold text-gray-500 uppercase">القيمة السابقة:</p>
                            <pre className="bg-white dark:bg-black/20 p-3 rounded-lg border border-gray-100 dark:border-white/5 overflow-auto max-h-40 text-gray-600 dark:text-gray-400">
                              {JSON.stringify(safeDecrypt(log.oldValue), null, 2)}
                            </pre>
                          </div>
                          <div className="space-y-2">
                            <p className="font-bold text-gray-500 uppercase">القيمة الجديدة:</p>
                            <pre className="bg-white dark:bg-black/20 p-3 rounded-lg border border-gray-100 dark:border-white/5 overflow-auto max-h-40 text-gray-600 dark:text-gray-400">
                              {JSON.stringify(safeDecrypt(log.newValue), null, 2)}
                            </pre>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
              {logs.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-6 py-20 text-center text-gray-500">لا توجد سجلات حالياً</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </motion.div>
  );
}

// --- Modals ---

function EmployeeModal({ onClose }: { onClose: () => void }) {
  const [formData, setFormData] = useState({ name: '', number: '', role: 'Agent', team: 'Team A', email: '' });
  const [isSaving, setIsSaving] = useState(false);

  const handleSave = async () => {
    if (!formData.name || !formData.number) return alert('يرجى ملء الحقول المطلوبة');
    setIsSaving(true);
    try {
      const docRef = await addDoc(collection(db, 'employees'), formData);
      await logAudit('INSERT', 'employees', docRef.id, null, formData);
      onClose();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'employees');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/40 backdrop-blur-sm">
      <motion.div 
        initial={{ opacity: 0, scale: 0.9, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="w-full max-w-md rounded-3xl border border-gray-100 shadow-2xl overflow-hidden bg-white"
      >
        <div className="p-6 border-b border-gray-50 flex justify-between items-center bg-gray-50/50">
          <h3 className="text-xl font-bold text-black">إضافة موظف جديد</h3>
          <button onClick={onClose} className="p-2 hover:bg-gray-100 rounded-full transition-colors"><XCircle size={24} className="text-gray-400" /></button>
        </div>

        <div className="p-8 space-y-4">
          <div className="space-y-2">
            <label className="text-sm font-bold text-gray-600">الاسم الكامل</label>
            <input 
              type="text"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="w-full bg-gray-50 border border-gray-100 rounded-xl p-3 text-sm outline-none focus:ring-2 focus:ring-gold/50 text-black"
            />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-bold text-gray-600">الرقم الوظيفي</label>
            <input 
              type="text"
              value={formData.number}
              onChange={(e) => setFormData({ ...formData, number: e.target.value })}
              className="w-full bg-gray-50 border border-gray-100 rounded-xl p-3 text-sm outline-none focus:ring-2 focus:ring-gold/50 text-black"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-sm font-bold text-gray-600">الدور</label>
              <select 
                value={formData.role}
                onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                className="w-full bg-gray-50 border border-gray-100 rounded-xl p-3 text-sm outline-none focus:ring-2 focus:ring-gold/50 text-black"
              >
                <option value="Agent">Agent</option>
                <option value="Senior Agent">Senior Agent</option>
                <option value="Supervisor">Supervisor</option>
                <option value="Admin">Admin</option>
              </select>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-bold text-gray-600">الفريق</label>
              <select 
                value={formData.team}
                onChange={(e) => setFormData({ ...formData, team: e.target.value })}
                className="w-full bg-gray-50 border border-gray-100 rounded-xl p-3 text-sm outline-none focus:ring-2 focus:ring-gold/50 text-black"
              >
                <option value="Team A">Team A</option>
                <option value="Team B">Team B</option>
                <option value="Team C">Team C</option>
              </select>
            </div>
          </div>
          <div className="space-y-2">
            <label className="text-sm font-bold text-gray-600">البريد الإلكتروني</label>
            <input 
              type="email"
              value={formData.email}
              onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              className="w-full bg-gray-50 border border-gray-100 rounded-xl p-3 text-sm outline-none focus:ring-2 focus:ring-gold/50 text-black"
            />
          </div>
        </div>

        <div className="p-6 border-t border-gray-50 flex gap-3 bg-gray-50/50">
          <button onClick={onClose} className="flex-1 py-3 rounded-xl bg-gray-100 hover:bg-gray-200 font-bold transition-all text-gray-600">إلغاء</button>
          <button 
            onClick={handleSave}
            disabled={isSaving}
            className="flex-[2] py-3 rounded-xl golden-button font-bold flex items-center justify-center gap-2"
          >
            {isSaving && <Loader2 className="animate-spin" size={18} />}
            حفظ الموظف
          </button>
        </div>
      </motion.div>
    </div>
  );
}

function LeaveModal({ onClose }: { onClose: () => void }) {
  const [formData, setFormData] = useState({ type: 'سنوية', startDate: '', endDate: '', reason: '' });
  const [isSaving, setIsSaving] = useState(false);

  const handleSave = async () => {
    if (!formData.startDate || !formData.endDate) return alert('يرجى تحديد التواريخ');
    setIsSaving(true);
    try {
      const leaveData = {
        employeeId: auth.currentUser?.uid || 'unknown',
        ...formData,
        approvals: {
          coordinator: 'Pending',
          supervisor: 'Pending',
          planning: 'Pending'
        }
      };
      const docRef = await addDoc(collection(db, 'leave_requests'), leaveData);
      await logAudit('INSERT', 'leave_requests', docRef.id, null, leaveData);
      onClose();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'leave_requests');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/40 backdrop-blur-sm">
      <motion.div 
        initial={{ opacity: 0, scale: 0.9, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="w-full max-w-md rounded-3xl border border-gray-100 shadow-2xl overflow-hidden bg-white"
      >
        <div className="p-6 border-b border-gray-50 flex justify-between items-center bg-gray-50/50">
          <h3 className="text-xl font-bold text-black">طلب إجازة جديد</h3>
          <button onClick={onClose} className="p-2 hover:bg-gray-100 rounded-full transition-colors"><XCircle size={24} className="text-gray-400" /></button>
        </div>

        <div className="p-8 space-y-4">
          <div className="space-y-2">
            <label className="text-sm font-bold text-gray-600">نوع الإجازة</label>
            <select 
              value={formData.type}
              onChange={(e) => setFormData({ ...formData, type: e.target.value })}
              className="w-full bg-gray-50 border border-gray-100 rounded-xl p-3 text-sm outline-none focus:ring-2 focus:ring-gold/50 text-black"
            >
              <option value="سنوية">سنوية</option>
              <option value="مرضية">مرضية</option>
              <option value="خروج مبكر">خروج مبكر</option>
              <option value="تأخير">تأخير</option>
              <option value="طوارئ">طوارئ</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-sm font-bold text-gray-600">من تاريخ</label>
              <input 
                type="date"
                value={formData.startDate}
                onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                className="w-full bg-gray-50 border border-gray-100 rounded-xl p-3 text-sm outline-none focus:ring-2 focus:ring-gold/50 text-black"
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-bold text-gray-600">إلى تاريخ</label>
              <input 
                type="date"
                value={formData.endDate}
                onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
                className="w-full bg-gray-50 border border-gray-100 rounded-xl p-3 text-sm outline-none focus:ring-2 focus:ring-gold/50 text-black"
              />
            </div>
          </div>
          <div className="space-y-2">
            <label className="text-sm font-bold text-gray-600">السبب</label>
            <textarea 
              value={formData.reason}
              onChange={(e) => setFormData({ ...formData, reason: e.target.value })}
              placeholder="اكتب سبب الطلب..." 
              className="w-full bg-gray-50 border border-gray-100 rounded-xl p-4 text-sm outline-none focus:ring-2 focus:ring-gold/50 text-black h-24 resize-none"
            />
          </div>
        </div>

        <div className="p-6 border-t border-gray-50 flex gap-3 bg-gray-50/50">
          <button onClick={onClose} className="flex-1 py-3 rounded-xl bg-gray-100 hover:bg-gray-200 font-bold transition-all text-gray-600">إلغاء</button>
          <button 
            onClick={handleSave}
            disabled={isSaving}
            className="flex-[2] py-3 rounded-xl golden-button font-bold flex items-center justify-center gap-2"
          >
            {isSaving && <Loader2 className="animate-spin" size={18} />}
            إرسال الطلب
          </button>
        </div>
      </motion.div>
    </div>
  );
}
function QAModal({ onClose, employees }: { onClose: () => void, employees: Employee[] }) {
  const [selectedEmpId, setSelectedEmpId] = useState('');
  const [scores, setScores] = useState({ greeting: 10, problemSolving: 10, softSkills: 10, closure: 10 });
  const [notes, setNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const totalScore = useMemo(() => {
    const values = Object.values(scores) as number[];
    const sum = values.reduce((a, b) => a + b, 0);
    return Math.round((sum / 40) * 100);
  }, [scores]);

  const handleSave = async () => {
    if (!selectedEmpId) return alert('يرجى اختيار موظف');
    setIsSaving(true);
    try {
      const reviewData = {
        employeeId: selectedEmpId,
        reviewerId: auth.currentUser?.uid || 'unknown',
        date: new Date().toISOString(),
        score: totalScore,
        type: 'Random',
        status: 'Approved',
        notes,
        criteria: scores
      };
      const docRef = await addDoc(collection(db, 'quality_reviews'), reviewData);
      await logAudit('INSERT', 'quality_reviews', docRef.id, null, reviewData);
      onClose();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'quality_reviews');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/40 backdrop-blur-sm">
      <motion.div 
        initial={{ opacity: 0, scale: 0.9, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        className="w-full max-w-2xl rounded-3xl border border-gray-100 shadow-2xl overflow-hidden bg-white"
      >
        <div className="p-6 border-b border-gray-50 flex justify-between items-center bg-gray-50/50">
          <div>
            <h3 className="text-xl font-bold text-black">تقييم جودة جديد</h3>
            <p className="text-xs text-gray-500 mt-1">الدرجة الحالية: <span className="text-gold-dark font-bold">{totalScore}%</span></p>
          </div>
          <button onClick={onClose} className="p-2 hover:bg-gray-100 rounded-full transition-colors"><XCircle size={24} className="text-gray-400" /></button>
        </div>

        <div className="p-8 space-y-6 overflow-y-auto max-h-[70vh]">
          <div className="space-y-2">
            <label className="text-sm font-bold text-gray-600">اختر الموظف</label>
            <select 
              value={selectedEmpId}
              onChange={(e) => setSelectedEmpId(e.target.value)}
              className="w-full bg-gray-50 border border-gray-100 rounded-xl p-3 text-sm outline-none focus:ring-2 focus:ring-gold/50 text-black"
            >
              <option value="">-- اختر موظف --</option>
              {employees.map(emp => (
                <option key={emp.id} value={emp.id}>{emp.name} ({emp.number})</option>
              ))}
            </select>
          </div>

          {/* Criteria Inputs */}
          <div className="space-y-6">
            {[
              { id: 'greeting', label: 'التحية والترحيب', max: 10 },
              { id: 'problemSolving', label: 'حل المشكلة / دقة المعلومات', max: 10 },
              { id: 'softSkills', label: 'مهارات التواصل واللباقة', max: 10 },
              { id: 'closure', label: 'إنهاء المكالمة والتوثيق', max: 10 },
            ].map((criterion) => (
              <div key={criterion.id} className="space-y-3">
                <div className="flex justify-between text-sm">
                  <label className="font-bold text-gray-600">{criterion.label}</label>
                  <span className="font-mono text-gold-dark">{scores[criterion.id as keyof typeof scores]} / {criterion.max}</span>
                </div>
                <input 
                  type="range" 
                  min="0" 
                  max={criterion.max} 
                  value={scores[criterion.id as keyof typeof scores]}
                  onChange={(e) => setScores({ ...scores, [criterion.id]: parseInt(e.target.value) })}
                  className="w-full h-1.5 bg-gray-100 rounded-full appearance-none cursor-pointer accent-gold"
                />
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <label className="text-sm font-bold text-gray-600">ملاحظات إضافية</label>
            <textarea 
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="اكتب ملاحظاتك هنا..." 
              className="w-full bg-gray-50 border border-gray-100 rounded-xl p-4 text-sm outline-none focus:ring-2 focus:ring-gold/50 text-black h-24 resize-none"
            />
          </div>
        </div>

        <div className="p-6 border-t border-gray-50 flex gap-3 bg-gray-50/50">
          <button onClick={onClose} className="flex-1 py-3 rounded-xl bg-gray-100 hover:bg-gray-200 font-bold transition-all text-gray-600">إلغاء</button>
          <button 
            onClick={handleSave}
            disabled={isSaving}
            className="flex-[2] py-3 rounded-xl golden-button font-bold flex items-center justify-center gap-2"
          >
            {isSaving && <Loader2 className="animate-spin" size={18} />}
            حفظ التقييم
          </button>
        </div>
      </motion.div>
    </div>
  );
}
