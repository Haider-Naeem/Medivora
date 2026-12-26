// src/components/AdminPanel.jsx
// Medivora Super Admin Console: Manage Clinics, Subscriptions, Modules, Real-Time Block/Unblock & Passwords
import React, { useState, useEffect, useMemo } from 'react';
import {
  Building2,
  Plus,
  Search,
  ShieldBan,
  ShieldCheck,
  KeyRound,
  LogOut,
  Edit2,
  Trash2,
  CheckCircle2,
  X,
  DollarSign,
  Users,
  Calendar,
  Copy,
  RefreshCw,
  Database,
  Activity,
  HardDrive,
  BellRing,
  AlertTriangle,
  MonitorSmartphone,
  Loader2,
} from 'lucide-react';
import {
  db,
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  getDocs,
} from '../utils/firebase';
import { useAuth, hashPassword, generateSalt } from '../context/AuthContext';
import { useDialog } from '../context/DialogContext';
import {
  MODULE_CATALOG,
  PLAN_PRESETS,
  REGISTRATION_FEE,
  DEFAULT_ENABLED_MODULES,
  calculateMonthlySubscription,
  getClinicPlanInfo,
  isSubscriptionExpired,
  getSubscriptionPaymentStatus,
} from '../utils/pricing';
import {
  fetchClinicFirebaseStats,
  deleteClinicCompletely,
  FIREBASE_FREE_LIMITS,
} from '../utils/usageTracker';
import { formatDateDDMMMYYYY } from '../utils/dateUtils';
import DateInput from './DateInput';

const addMonthsISO = (months = 1, fromDate = new Date()) => {
  const d = new Date(fromDate);
  d.setMonth(d.getMonth() + months);
  return d.toISOString().split('T')[0];
};

const EMPTY_CLINIC_FORM = {
  clinicName: '',
  doctorName: '',
  licenseNumber: '',
  phone: '',
  address: '',
  email: '',
  username: '',
  password: '',
  modules: { ...DEFAULT_ENABLED_MODULES },
  registrationPaid: true,
  subscriptionEndDate: addMonthsISO(1),
};

export default function AdminPanel() {
  const { account } = useAuth();
  const { showAlert, showConfirm, toast } = useDialog();

  const [clinics, setClinics] = useState([]);
  const [accountsMap, setAccountsMap] = useState({});
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'active' | 'blocked' | 'expired'

  // Create / Edit Clinic Modal
  const [showClinicModal, setShowClinicModal] = useState(false);
  const [editingClinic, setEditingClinic] = useState(null);
  const [form, setForm] = useState(EMPTY_CLINIC_FORM);
  const [saving, setSaving] = useState(false);

  // Reset Password Modal
  const [passwordModalClinic, setPasswordModalClinic] = useState(null);
  const [newPassword, setNewPassword] = useState('');

  // Block Reason Modal
  const [blockModalClinic, setBlockModalClinic] = useState(null);
  const [blockReason, setBlockReason] = useState('');

  // Change Admin Password Modal
  const [showAdminPassModal, setShowAdminPassModal] = useState(false);
  const [adminNewPass, setAdminNewPass] = useState('');

  // Live Firebase Usage Stats per clinic (reads, writes, storage, today's patients)
  const [usageByClinic, setUsageByClinic] = useState({});
  const [loadingUsage, setLoadingUsage] = useState(false);
  const [deletingClinicId, setDeletingClinicId] = useState(null);

  // Real-time listeners on clinics & clinic accounts
  useEffect(() => {
    const unsubClinics = onSnapshot(collection(db, 'clinics'), (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      setClinics(list);
    });

    const unsubAccounts = onSnapshot(
      query(collection(db, 'saas_accounts'), where('role', '==', 'clinic')),
      (snap) => {
        const map = {};
        snap.docs.forEach((d) => {
          const data = { id: d.id, ...d.data() };
          if (data.clinicId) map[data.clinicId] = data;
        });
        setAccountsMap(map);
      }
    );

    return () => {
      unsubClinics();
      unsubAccounts();
    };
  }, []);

  const refreshFirebaseUsage = async (clinicList = clinics) => {
    if (!clinicList || clinicList.length === 0) return;
    setLoadingUsage(true);
    try {
      const results = await Promise.all(
        clinicList.map(async (c) => [c.id, await fetchClinicFirebaseStats(c.id)])
      );
      const map = {};
      results.forEach(([id, st]) => {
        map[id] = st;
      });
      setUsageByClinic(map);
    } catch (err) {
      console.error('Error fetching Firebase usage:', err);
    } finally {
      setLoadingUsage(false);
    }
  };

  // Auto-load live Firebase stats whenever clinic list changes
  useEffect(() => {
    if (clinics.length > 0) {
      refreshFirebaseUsage(clinics);
    }
  }, [clinics.length]);

  // Global Firebase Free-Tier Totals across all clinics
  const firebaseTotals = useMemo(() => {
    let todayPatients = 0;
    let todayReads = 0;
    let todayWrites = 0;
    let totalStorageKB = 0;
    let totalDocs = 0;

    Object.values(usageByClinic).forEach((u) => {
      if (!u) return;
      todayPatients += u.todayPatients || 0;
      todayReads += u.todayReads || 0;
      todayWrites += u.todayWrites || 0;
      totalStorageKB += u.storageKB || 0;
      totalDocs += u.totalDocs || 0;
    });

    return {
      todayPatients,
      todayReads,
      todayWrites,
      totalStorageKB,
      totalStorageMB: Number((totalStorageKB / 1024).toFixed(2)),
      totalDocs,
    };
  }, [usageByClinic]);

  // Month-End & Pending Payment Alerts list (sorted most urgent first)
  const pendingPaymentClinics = useMemo(() => {
    const priority = { overdue_locked: 0, grace_alert: 1, month_end_due: 2, reg_pending: 3 };
    return clinics
      .map((c) => ({ clinic: c, payment: getSubscriptionPaymentStatus(c) }))
      .filter(({ payment }) => payment.needsAttention)
      .sort((a, b) => {
        const pa = priority[a.payment.state] ?? 9;
        const pb = priority[b.payment.state] ?? 9;
        if (pa !== pb) return pa - pb;
        return (a.payment.daysLeft ?? 999) - (b.payment.daysLeft ?? 999);
      });
  }, [clinics]);

  const totalPendingAmount = useMemo(
    () => pendingPaymentClinics.reduce((sum, item) => sum + (item.payment.outstandingAmount || 0), 0),
    [pendingPaymentClinics]
  );

  // One-click Mark Paid (+1 Month) from Month-End Alerts
  const handleMarkPaid = async (clinicItem) => {
    const pay = getSubscriptionPaymentStatus(clinicItem);
    const ok = await showConfirm({
      title: `Mark ${clinicItem.clinicName} Paid?`,
      message:
        `Confirm receipt of Rs. ${pay.outstandingAmount.toLocaleString()}?\n\n` +
        `This will mark registration as paid, extend subscription by +1 month, and clear overdue payment alerts.`,
      confirmText: 'Mark Paid (+1 Month)',
    });
    if (!ok) return;

    // Extend from existing expiry if still in future, else from today
    const baseDate =
      clinicItem.subscriptionEndDate && new Date(clinicItem.subscriptionEndDate) > new Date()
        ? new Date(clinicItem.subscriptionEndDate)
        : new Date();
    const nextEndDate = addMonthsISO(1, baseDate);

    try {
      await updateDoc(doc(db, 'clinics', clinicItem.id), {
        registrationPaid: true,
        subscriptionEndDate: nextEndDate,
        paymentAlert: null,
        lastPaymentAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      toast(`${clinicItem.clinicName} marked paid! Extended until ${nextEndDate}.`, 'success');
    } catch (err) {
      showAlert({ title: 'Update Failed', message: err.message, type: 'error' });
    }
  };

  // Send instant real-time "Pay Outstanding" alert popup to a clinic
  const handleSendPaymentAlert = async (clinicItem) => {
    const pay = getSubscriptionPaymentStatus(clinicItem);
    const amount = pay.outstandingAmount || pay.monthlyFee;
    try {
      await updateDoc(doc(db, 'clinics', clinicItem.id), {
        paymentAlert: {
          sentAt: new Date().toISOString(),
          amount,
          message:
            `Payment Reminder: Your outstanding Medivora balance of Rs. ${amount.toLocaleString()} is due` +
            `${clinicItem.subscriptionEndDate ? ` (Expiry: ${clinicItem.subscriptionEndDate})` : ''}. ` +
            `Please clear your payment to continue uninterrupted clinic access.`,
        },
      });
      toast(`Payment alert sent live to ${clinicItem.clinicName}!`, 'info');
    } catch (err) {
      showAlert({ title: 'Failed to Send Alert', message: err.message, type: 'error' });
    }
  };

  // KPI Metrics
  const stats = useMemo(() => {
    let active = 0;
    let blocked = 0;
    let mrr = 0;
    let registrationTotal = 0;

    clinics.forEach((c) => {
      const expired = isSubscriptionExpired(c);
      if (c.isBlocked) blocked++;
      else if (!expired) {
        active++;
        mrr += calculateMonthlySubscription(c.modules);
      }
      if (c.registrationPaid) registrationTotal += REGISTRATION_FEE;
    });

    return {
      total: clinics.length,
      active,
      blocked,
      mrr,
      registrationTotal,
    };
  }, [clinics]);

  const filteredClinics = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clinics.filter((c) => {
      const acc = accountsMap[c.id];
      const matchesQuery =
        !q ||
        `${c.clinicName || ''} ${c.doctorName || ''} ${c.phone || ''} ${acc?.email || ''} ${acc?.username || ''}`
          .toLowerCase()
          .includes(q);
      if (!matchesQuery) return false;

      const expired = isSubscriptionExpired(c);
      if (statusFilter === 'blocked') return Boolean(c.isBlocked);
      if (statusFilter === 'expired') return !c.isBlocked && expired;
      if (statusFilter === 'active') return !c.isBlocked && !expired;
      return true;
    });
  }, [clinics, accountsMap, search, statusFilter]);

  const generateRandomPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789@#';
    let out = '';
    for (let i = 0; i < 10; i++) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
    return out;
  };

  const openCreateModal = () => {
    setEditingClinic(null);
    setForm({
      ...EMPTY_CLINIC_FORM,
      password: generateRandomPassword(),
      subscriptionEndDate: addMonthsISO(1),
    });
    setShowClinicModal(true);
  };

  const openEditModal = (clinicItem) => {
    const acc = accountsMap[clinicItem.id];
    setEditingClinic(clinicItem);
    setForm({
      clinicName: clinicItem.clinicName || '',
      doctorName: clinicItem.doctorName || clinicItem.doctors?.[0]?.name || '',
      licenseNumber: clinicItem.licenseNumber || clinicItem.doctors?.[0]?.licenseNo || '',
      phone: clinicItem.phone || '',
      address: clinicItem.address || '',
      email: acc?.email || clinicItem.email || '',
      username: acc?.username || '',
      password: '',
      modules: { ...DEFAULT_ENABLED_MODULES, ...(clinicItem.modules || {}) },
      registrationPaid: Boolean(clinicItem.registrationPaid),
      subscriptionEndDate: clinicItem.subscriptionEndDate || addMonthsISO(1),
    });
    setShowClinicModal(true);
  };

  const handleSaveClinic = async (e) => {
    e.preventDefault();
    const emailNorm = form.email.trim().toLowerCase();
    const usernameNorm = (form.username || '').trim().toLowerCase();

    if (!form.clinicName.trim()) {
      return showAlert({ title: 'Missing Clinic Name', message: 'Please enter the clinic name.', type: 'warning' });
    }
    if (!emailNorm) {
      return showAlert({ title: 'Missing Login Email', message: 'Please enter a login email for this clinic.', type: 'warning' });
    }
    if (!editingClinic && form.password.trim().length < 6) {
      return showAlert({
        title: 'Weak Password',
        message: 'Password must be at least 6 characters.',
        type: 'warning',
      });
    }

    setSaving(true);
    try {
      const planInfo = getClinicPlanInfo(form.modules);
      const monthlyFee = planInfo.monthlyPrice;
      const maxDevices = planInfo.maxDevices;

      if (editingClinic) {
        const clinicRef = doc(db, 'clinics', editingClinic.id);
        await setDoc(
          clinicRef,
          {
            clinicName: form.clinicName.trim(),
            doctorName: form.doctorName.trim(),
            licenseNumber: form.licenseNumber.trim(),
            phone: form.phone.trim(),
            address: form.address.trim(),
            email: emailNorm,
            modules: form.modules,
            planName: planInfo.name,
            maxDevices,
            monthlyFee,
            registrationPaid: form.registrationPaid,
            subscriptionEndDate: form.subscriptionEndDate,
            updatedAt: new Date().toISOString(),
          },
          { merge: true }
        );

        const acc = accountsMap[editingClinic.id];
        if (acc) {
          const existingSessions = Array.isArray(acc.activeSessions) ? acc.activeSessions : [];
          await updateDoc(doc(db, 'saas_accounts', acc.id), {
            email: emailNorm,
            username: usernameNorm || emailNorm.split('@')[0],
            name: form.clinicName.trim(),
            maxDevices,
            activeSessions: existingSessions.slice(-maxDevices),
          });
        }

        toast(`Updated! ${planInfo.name} Plan (Max ${maxDevices} devices) applied live.`, 'success');
      } else {
        // Ensure email is unique
        const dupSnap = await getDocs(
          query(collection(db, 'saas_accounts'), where('email', '==', emailNorm))
        );
        if (!dupSnap.empty) {
          setSaving(false);
          return showAlert({
            title: 'Email Already Exists',
            message: `An account with "${emailNorm}" already exists. Please use a different email.`,
            type: 'error',
          });
        }

        const clinicId = `clinic_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const accountId = `acc_${clinicId}`;
        const salt = generateSalt();
        const passwordHash = await hashPassword(form.password.trim(), salt);

        const primaryDoctor = {
          id: `dr_${Date.now()}`,
          name: form.doctorName.trim() || 'Dr. Owner',
          licenseNo: form.licenseNumber.trim(),
          specialty: 'General Physician',
          isDefault: true,
        };

        await setDoc(doc(db, 'clinics', clinicId), {
          clinicName: form.clinicName.trim(),
          doctorName: primaryDoctor.name,
          licenseNumber: primaryDoctor.licenseNo,
          phone: form.phone.trim(),
          address: form.address.trim(),
          email: emailNorm,
          doctors: [primaryDoctor],
          modules: form.modules,
          planName: planInfo.name,
          maxDevices,
          monthlyFee,
          registrationFee: REGISTRATION_FEE,
          registrationPaid: form.registrationPaid,
          subscriptionStartDate: new Date().toISOString().split('T')[0],
          subscriptionEndDate: form.subscriptionEndDate,
          isBlocked: false,
          blockReason: '',
          createdAt: new Date().toISOString(),
        });

        await setDoc(doc(db, 'saas_accounts', accountId), {
          email: emailNorm,
          username: usernameNorm || emailNorm.split('@')[0],
          name: form.clinicName.trim(),
          role: 'clinic',
          clinicId,
          maxDevices,
          salt,
          passwordHash,
          isBlocked: false,
          blockReason: '',
          activeSessionId: '',
          activeSessions: [],
          createdAt: new Date().toISOString(),
        });

        const credsText = `Medivora Clinic Login\nClinic: ${form.clinicName.trim()}\nEmail: ${emailNorm}\nPassword: ${form.password.trim()}`;
        if (navigator.clipboard) {
          navigator.clipboard.writeText(credsText).catch(() => {});
        }
        toast('Clinic created! Login credentials copied to clipboard.', 'success');
      }

      setShowClinicModal(false);
    } catch (err) {
      console.error(err);
      showAlert({ title: 'Save Failed', message: err.message, type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  // Real-time Block / Unblock
  const handleConfirmBlock = async () => {
    if (!blockModalClinic) return;
    const acc = accountsMap[blockModalClinic.id];
    const reason =
      blockReason.trim() ||
      'Your clinic account has been suspended due to subscription status. Please contact Medivora Admin.';

    try {
      await updateDoc(doc(db, 'clinics', blockModalClinic.id), {
        isBlocked: true,
        blockReason: reason,
        updatedAt: new Date().toISOString(),
      });
      if (acc) {
        await updateDoc(doc(db, 'saas_accounts', acc.id), {
          isBlocked: true,
          blockReason: reason,
          activeSessionId: '',
          activeSessions: [],
        });
      }
      toast(`${blockModalClinic.clinicName} blocked — active session logged out immediately.`, 'warning');
      setBlockModalClinic(null);
      setBlockReason('');
    } catch (err) {
      showAlert({ title: 'Block Failed', message: err.message, type: 'error' });
    }
  };

  const handleUnblock = async (clinicItem) => {
    const ok = await showConfirm({
      title: `Unblock ${clinicItem.clinicName}?`,
      message: 'This clinic will immediately be able to log back into Medivora.',
      confirmText: 'Unblock Account',
    });
    if (!ok) return;

    const acc = accountsMap[clinicItem.id];
    try {
      await updateDoc(doc(db, 'clinics', clinicItem.id), {
        isBlocked: false,
        blockReason: '',
        updatedAt: new Date().toISOString(),
      });
      if (acc) {
        await updateDoc(doc(db, 'saas_accounts', acc.id), {
          isBlocked: false,
          blockReason: '',
        });
      }
      toast(`${clinicItem.clinicName} unblocked!`, 'success');
    } catch (err) {
      showAlert({ title: 'Unblock Failed', message: err.message, type: 'error' });
    }
  };

  // Force Logout all active devices in real time
  const handleForceLogout = async (clinicItem) => {
    const acc = accountsMap[clinicItem.id];
    if (!acc) return;
    const ok = await showConfirm({
      title: 'Force Logout All Devices?',
      message: `This will immediately sign out all devices currently logged into ${clinicItem.clinicName}.`,
      confirmText: 'Logout All Devices',
    });
    if (!ok) return;
    try {
      await updateDoc(doc(db, 'saas_accounts', acc.id), {
        activeSessionId: `revoked_${Date.now()}`,
        activeSessions: [],
      });
      toast(`All active devices signed out for ${clinicItem.clinicName}.`, 'info');
    } catch (err) {
      showAlert({ title: 'Error', message: err.message, type: 'error' });
    }
  };

  // Reset Clinic Password
  const handleResetPassword = async () => {
    if (!passwordModalClinic) return;
    if (newPassword.trim().length < 6) {
      return showAlert({ title: 'Invalid Password', message: 'Password must be at least 6 characters.', type: 'warning' });
    }
    const acc = accountsMap[passwordModalClinic.id];
    if (!acc) return;
    try {
      const salt = generateSalt();
      const passwordHash = await hashPassword(newPassword.trim(), salt);
      await updateDoc(doc(db, 'saas_accounts', acc.id), {
        salt,
        passwordHash,
        activeSessionId: `pwreset_${Date.now()}`,
        activeSessions: [],
      });
      if (navigator.clipboard) {
        navigator.clipboard
          .writeText(`Medivora Login\nEmail: ${acc.email}\nNew Password: ${newPassword.trim()}`)
          .catch(() => {});
      }
      toast('Password updated & copied to clipboard!', 'success');
      setPasswordModalClinic(null);
      setNewPassword('');
    } catch (err) {
      showAlert({ title: 'Reset Failed', message: err.message, type: 'error' });
    }
  };

  // Update Admin's own password
  const handleChangeAdminPassword = async () => {
    if (adminNewPass.trim().length < 6) {
      return showAlert({ title: 'Weak Password', message: 'Admin password must be at least 6 characters.', type: 'warning' });
    }
    try {
      const salt = generateSalt();
      const passwordHash = await hashPassword(adminNewPass.trim(), salt);
      await updateDoc(doc(db, 'saas_accounts', account.id), { salt, passwordHash });
      toast('Super Admin password updated!', 'success');
      setShowAdminPassModal(false);
      setAdminNewPass('');
    } catch (err) {
      showAlert({ title: 'Error', message: err.message, type: 'error' });
    }
  };

  // Single-button COMPLETE WIPE of clinic + ALL subcollection records in Firestore
  const handleDeleteClinic = async (clinicItem) => {
    const usage = usageByClinic[clinicItem.id];
    const docSummary = usage ? ` (~${usage.totalDocs} database records)` : '';
    const ok = await showConfirm({
      title: `Permanently Delete ALL Data for ${clinicItem.clinicName}?`,
      message:
        `This single action will permanently erase EVERYTHING for this clinic from Firebase${docSummary}:\n\n` +
        `• All Patient Records & Visits\n` +
        `• All Medicine Inventory & Batches\n` +
        `• All Bills, Expenses, Insurance & TB Records\n` +
        `• Clinic Profile & Login Account\n\n` +
        `This cannot be undone.`,
      confirmText: 'Delete All Clinic Records',
      danger: true,
    });
    if (!ok) return;

    setDeletingClinicId(clinicItem.id);
    try {
      const acc = accountsMap[clinicItem.id];
      const deletedCount = await deleteClinicCompletely(clinicItem.id, acc?.id);
      setUsageByClinic((prev) => {
        const copy = { ...prev };
        delete copy[clinicItem.id];
        return copy;
      });
      toast(`${clinicItem.clinicName} and all ${deletedCount} Firebase records deleted!`, 'success');
    } catch (err) {
      showAlert({ title: 'Delete Failed', message: err.message, type: 'error' });
    } finally {
      setDeletingClinicId(null);
    }
  };

  const formPlanInfo = getClinicPlanInfo(form.modules);
  const monthlyPreview = formPlanInfo.monthlyPrice;

  return (
    <div className="p-3 sm:p-5 lg:p-6 space-y-5">
      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
        <div className="bg-gradient-to-br from-[#0a4a6e] to-[#007c8c] text-white rounded-2xl p-4 shadow-md">
          <div className="flex justify-between items-center text-teal-100 text-xs font-semibold">
            <span>Total Clinics</span>
            <Building2 size={17} />
          </div>
          <div className="text-2xl sm:text-3xl font-black mt-1.5">{stats.total}</div>
        </div>

        <div className="bg-gradient-to-br from-emerald-600 to-teal-600 text-white rounded-2xl p-4 shadow-md">
          <div className="flex justify-between items-center text-emerald-100 text-xs font-semibold">
            <span>Active Clinics</span>
            <CheckCircle2 size={17} />
          </div>
          <div className="text-2xl sm:text-3xl font-black mt-1.5">{stats.active}</div>
        </div>

        <div className="bg-gradient-to-br from-rose-600 to-red-600 text-white rounded-2xl p-4 shadow-md">
          <div className="flex justify-between items-center text-rose-100 text-xs font-semibold">
            <span>Blocked</span>
            <ShieldBan size={17} />
          </div>
          <div className="text-2xl sm:text-3xl font-black mt-1.5">{stats.blocked}</div>
        </div>

        <div className="bg-gradient-to-br from-cyan-600 to-[#009999] text-white rounded-2xl p-4 shadow-md">
          <div className="flex justify-between items-center text-cyan-100 text-xs font-semibold">
            <span>Monthly Revenue</span>
            <DollarSign size={17} />
          </div>
          <div className="text-xl sm:text-2xl font-black mt-1.5">
            Rs. {stats.mrr.toLocaleString()}
          </div>
        </div>

        <div className="col-span-2 lg:col-span-1 bg-gradient-to-br from-[#073049] to-[#0a4a6e] text-white rounded-2xl p-4 shadow-md">
          <div className="flex justify-between items-center text-teal-200 text-xs font-semibold">
            <span>Reg. Collected</span>
            <Users size={17} />
          </div>
          <div className="text-xl sm:text-2xl font-black mt-1.5">
            Rs. {stats.registrationTotal.toLocaleString()}
          </div>
        </div>
      </div>

      {/* Live Firebase Daily Work & Free-Tier Usage Monitor */}
      <div className="bg-white rounded-2xl shadow-sm border border-teal-100 p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-teal-50 text-[#008b8b]">
              <Database size={18} />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-[#0a2e52]">
                Live Firebase Usage & Daily Clinic Activity
              </h3>
              <p className="text-[11px] text-slate-500">
                Direct Firestore counts & daily reads/writes across all clinics vs Spark Free Tier
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => refreshFirebaseUsage(clinics)}
            disabled={loadingUsage}
            className="px-3.5 py-2 rounded-xl bg-teal-50 hover:bg-teal-100 text-[#073049] text-xs font-bold flex items-center gap-1.5 self-start sm:self-auto disabled:opacity-60"
          >
            <RefreshCw size={14} className={loadingUsage ? 'animate-spin' : ''} />
            {loadingUsage ? 'Refreshing...' : 'Refresh Live Stats'}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Today's Total Patients */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="flex items-center justify-between text-xs font-bold text-slate-600">
              <span>Today&apos;s Patients (All)</span>
              <Activity size={14} className="text-[#009999]" />
            </div>
            <div className="text-xl font-black text-[#0a2e52] mt-1">
              {firebaseTotals.todayPatients.toLocaleString()}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {firebaseTotals.totalDocs.toLocaleString()} total docs in Firestore
            </div>
          </div>

          {/* Daily Reads */}
          {(() => {
            const pct = Math.min(100, (firebaseTotals.todayReads / FIREBASE_FREE_LIMITS.readsPerDay) * 100);
            return (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="flex items-center justify-between text-xs font-bold text-slate-600">
                  <span>Daily Reads</span>
                  <span className="text-[#008b8b]">{pct.toFixed(1)}%</span>
                </div>
                <div className="text-lg font-black text-[#0a2e52] mt-1">
                  {firebaseTotals.todayReads.toLocaleString()}{' '}
                  <span className="text-xs font-semibold text-slate-400">/ 50,000</span>
                </div>
                <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden mt-2">
                  <div
                    className={`h-full rounded-full ${
                      pct > 85 ? 'bg-rose-500' : pct > 60 ? 'bg-amber-500' : 'bg-[#009999]'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })()}

          {/* Daily Writes */}
          {(() => {
            const pct = Math.min(100, (firebaseTotals.todayWrites / FIREBASE_FREE_LIMITS.writesPerDay) * 100);
            return (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="flex items-center justify-between text-xs font-bold text-slate-600">
                  <span>Daily Writes</span>
                  <span className="text-[#0a4a6e]">{pct.toFixed(1)}%</span>
                </div>
                <div className="text-lg font-black text-[#0a2e52] mt-1">
                  {firebaseTotals.todayWrites.toLocaleString()}{' '}
                  <span className="text-xs font-semibold text-slate-400">/ 20,000</span>
                </div>
                <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden mt-2">
                  <div
                    className={`h-full rounded-full ${
                      pct > 85 ? 'bg-rose-500' : pct > 60 ? 'bg-amber-500' : 'bg-[#0a4a6e]'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })()}

          {/* Total Storage */}
          {(() => {
            const pct = Math.min(100, (firebaseTotals.totalStorageMB / FIREBASE_FREE_LIMITS.storageMB) * 100);
            const displayStorage =
              firebaseTotals.totalStorageKB >= 1024
                ? `${firebaseTotals.totalStorageMB} MB`
                : `${firebaseTotals.totalStorageKB.toFixed(1)} KB`;
            return (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="flex items-center justify-between text-xs font-bold text-slate-600">
                  <span className="flex items-center gap-1">
                    <HardDrive size={13} className="text-[#009999]" /> Est. Storage
                  </span>
                  <span className="text-emerald-700">{pct.toFixed(2)}%</span>
                </div>
                <div className="text-lg font-black text-[#0a2e52] mt-1">
                  {displayStorage}{' '}
                  <span className="text-xs font-semibold text-slate-400">/ 1 GB</span>
                </div>
                <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden mt-2">
                  <div
                    className={`h-full rounded-full ${
                      pct > 85 ? 'bg-rose-500' : pct > 60 ? 'bg-amber-500' : 'bg-emerald-500'
                    }`}
                    style={{ width: `${Math.max(1, pct)}%` }}
                  />
                </div>
              </div>
            );
          })()}
        </div>
      </div>

      {/* Month-End & Pending Payment Alerts Panel */}
      {pendingPaymentClinics.length > 0 && (
        <div className="bg-white rounded-2xl shadow-sm border-2 border-amber-200 overflow-hidden">
          <div className="bg-gradient-to-r from-amber-600 via-orange-600 to-rose-600 text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <AlertTriangle size={19} />
              <h3 className="text-sm sm:text-base font-extrabold">
                Month-End & Pending Payment Alerts ({pendingPaymentClinics.length})
              </h3>
            </div>
            <span className="px-3 py-1 rounded-full bg-white/20 text-xs font-extrabold">
              Total Outstanding: Rs. {totalPendingAmount.toLocaleString()}
            </span>
          </div>

          <div className="p-4 space-y-2.5">
            {pendingPaymentClinics.map(({ clinic: c, payment }) => {
              const badge =
                payment.state === 'overdue_locked'
                  ? { text: `Overdue ${Math.abs(payment.daysLeft)}d (Locked)`, cls: 'bg-rose-100 text-rose-800' }
                  : payment.state === 'grace_alert'
                  ? {
                      text:
                        payment.graceDaysRemaining > 0
                          ? `2-Day Grace Alert (${payment.graceDaysRemaining}d left)`
                          : 'Final Grace Day (Locks Tomorrow)',
                      cls: 'bg-orange-100 text-orange-800',
                    }
                  : payment.state === 'month_end_due'
                  ? { text: `Due in ${payment.daysLeft}d`, cls: 'bg-amber-100 text-amber-800' }
                  : { text: 'Registration Pending', cls: 'bg-sky-100 text-sky-800' };

              return (
                <div
                  key={c.id}
                  className="p-3.5 rounded-xl bg-amber-50/40 border border-amber-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-sm text-[#0a2e52]">{c.clinicName}</span>
                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${badge.cls}`}>
                        {badge.text}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-slate-600">
                      <span>
                        <strong>Outstanding:</strong>{' '}
                        <span className="font-extrabold text-rose-700">
                          Rs. {payment.outstandingAmount.toLocaleString()}
                        </span>
                        {payment.regPending > 0 && payment.monthlyFee > 0 && payment.state !== 'reg_pending'
                          ? ` (incl. Rs.${payment.regPending} reg)`
                          : ''}
                      </span>
                      {c.subscriptionEndDate && (
                        <span>
                          <strong>Due Date:</strong> <span dir="ltr">{formatDateDDMMMYYYY(c.subscriptionEndDate)}</span>
                        </span>
                      )}
                      {c.phone && (
                        <span>
                          <strong>Ph:</strong> {c.phone}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleSendPaymentAlert(c)}
                      className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5"
                    >
                      <BellRing size={13} /> Send Alert
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMarkPaid(c)}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5"
                    >
                      <CheckCircle2 size={13} /> Mark Paid (+1 Mo)
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Management Card */}
      <div className="bg-white rounded-2xl shadow-md border border-teal-100 overflow-hidden">
        <div className="bg-gradient-to-r from-[#0a4a6e] via-[#066d80] to-[#009999] text-white px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold">Clinic Subscriptions & Access Control</h2>
            <p className="text-xs text-teal-100">
              Basic Rs. 2,000 (2 devices) • Basic Plus Rs. 2,500 (3 devices) • Pro Rs. 3,000 (4 devices) • Reg: Rs. 2,500 one-time
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAdminPassModal(true)}
              className="px-3.5 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold flex items-center gap-1.5 transition"
            >
              <KeyRound size={15} /> Admin Password
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="px-4 py-2 rounded-xl bg-white text-[#073049] hover:bg-teal-50 text-xs sm:text-sm font-extrabold flex items-center gap-1.5 shadow-sm transition"
            >
              <Plus size={16} /> Add Clinic
            </button>
          </div>
        </div>

        {/* Search & Filter Bar */}
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search clinic, doctor, email, or phone..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-[#009999] outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {[
              { key: 'all', label: 'All' },
              { key: 'active', label: 'Active' },
              { key: 'blocked', label: 'Blocked' },
              { key: 'expired', label: 'Expired' },
            ].map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setStatusFilter(f.key)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold transition ${
                  statusFilter === f.key
                    ? 'bg-[#009999] text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Clinics Cards / Responsive Table */}
        <div className="p-4 space-y-3">
          {filteredClinics.length === 0 ? (
            <div className="text-center py-12 text-slate-400 text-sm">
              No clinics found. Click <span className="font-bold text-[#008b8b]">+ Add Clinic</span> to onboard your first clinic!
            </div>
          ) : (
            filteredClinics.map((c) => {
              const acc = accountsMap[c.id];
              const expired = isSubscriptionExpired(c);
              const planInfo = getClinicPlanInfo(c);
              const monthly = planInfo.monthlyPrice;
              const onlineDevices = Array.isArray(acc?.activeSessions)
                ? acc.activeSessions.length
                : acc?.activeSessionId
                ? 1
                : 0;
              const isDeleting = deletingClinicId === c.id;
              return (
                <div
                  key={c.id}
                  className={`rounded-2xl border-2 p-4 transition ${
                    c.isBlocked
                      ? 'border-rose-200 bg-rose-50/40'
                      : expired
                      ? 'border-amber-200 bg-amber-50/30'
                      : 'border-teal-100 bg-white hover:border-teal-300'
                  }`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    {/* Clinic Info */}
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-extrabold text-[#0a2e52]">{c.clinicName}</h3>
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-[#0a4a6e] text-white">
                          {planInfo.name}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-cyan-50 text-[#073049] border border-cyan-200 flex items-center gap-1">
                          <MonitorSmartphone size={11} /> {onlineDevices}/{planInfo.maxDevices} devices
                        </span>
                        {c.isBlocked ? (
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-700">
                            Blocked
                          </span>
                        ) : expired ? (
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">
                            Expired
                          </span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">
                            Active
                          </span>
                        )}
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            c.registrationPaid
                              ? 'bg-teal-100 text-[#073049]'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          Reg Rs.2,500: {c.registrationPaid ? 'Paid' : 'Pending'}
                        </span>
                      </div>

                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                        <span>
                          <strong>Login:</strong> {acc?.email || c.email}
                        </span>
                        {c.phone && (
                          <span>
                            <strong>Phone:</strong> {c.phone}
                          </span>
                        )}
                        <span>
                          <strong>Monthly:</strong>{' '}
                          <span className="font-extrabold text-[#008b8b]">Rs. {monthly.toLocaleString()}/mo</span>
                        </span>
                        <span className="flex items-center gap-1">
                          <Calendar size={12} />
                          <strong>Expires:</strong>{' '}
                          <span dir="ltr">{c.subscriptionEndDate ? formatDateDDMMMYYYY(c.subscriptionEndDate) : 'Not set'}</span>
                        </span>
                      </div>

                      {/* Enabled Module Pills */}
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {MODULE_CATALOG.map((m) => {
                          const enabled = Boolean(c.modules?.[m.key]);
                          return (
                            <span
                              key={m.key}
                              className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold border ${
                                enabled
                                  ? 'bg-teal-50 border-teal-200 text-[#073049]'
                                  : 'bg-slate-50 border-slate-200 text-slate-400 line-through'
                              }`}
                            >
                              {m.label.split(' ')[0]} ({m.monthlyPrice})
                            </span>
                          );
                        })}
                      </div>

                      {acc?.lastDevice && (
                        <div className="text-[11px] text-slate-400">
                          Last login: {acc.lastDevice}
                        </div>
                      )}

                      {/* Per-Clinic Live Firebase Daily Work & Usage Strip */}
                      {usageByClinic[c.id] && (
                        <div className="mt-2 pt-2 border-t border-slate-100 flex flex-wrap gap-2 text-[11px]">
                          <span className="px-2.5 py-1 rounded-lg bg-sky-50 text-[#0a4a6e] font-bold">
                            Today&apos;s Patients: {usageByClinic[c.id].todayPatients}
                          </span>
                          <span className="px-2.5 py-1 rounded-lg bg-teal-50 text-[#008b8b] font-bold">
                            Reads Today: {usageByClinic[c.id].todayReads.toLocaleString()}
                          </span>
                          <span className="px-2.5 py-1 rounded-lg bg-cyan-50 text-cyan-800 font-bold">
                            Writes Today: {usageByClinic[c.id].todayWrites.toLocaleString()}
                          </span>
                          <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 font-bold">
                            Storage:{' '}
                            {usageByClinic[c.id].storageKB >= 1024
                              ? `${usageByClinic[c.id].storageMB} MB`
                              : `${usageByClinic[c.id].storageKB} KB`}
                          </span>
                          <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 font-semibold">
                            {usageByClinic[c.id].totalRecords} visits • {usageByClinic[c.id].totalMedicines} meds
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Action Buttons */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditModal(c)}
                        className="px-3 py-2 rounded-xl bg-[#0a4a6e] hover:bg-[#073049] text-white text-xs font-bold flex items-center gap-1.5"
                      >
                        <Edit2 size={14} /> Modules / Plan
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setPasswordModalClinic(c);
                          setNewPassword(generateRandomPassword());
                        }}
                        className="px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex items-center gap-1.5"
                      >
                        <KeyRound size={14} /> Password
                      </button>

                      <button
                        type="button"
                        onClick={() => handleForceLogout(c)}
                        className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5"
                        title="Force logout active device"
                      >
                        <LogOut size={14} /> Kick
                      </button>

                      {c.isBlocked ? (
                        <button
                          type="button"
                          onClick={() => handleUnblock(c)}
                          className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5"
                        >
                          <ShieldCheck size={14} /> Unblock
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setBlockModalClinic(c);
                            setBlockReason('');
                          }}
                          className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-1.5"
                        >
                          <ShieldBan size={14} /> Block
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => handleDeleteClinic(c)}
                        className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
                        title="Permanently delete this clinic and ALL of its Firebase records"
                      >
                        {isDeleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                        {isDeleting ? 'Deleting...' : 'Delete All'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* ── CREATE / EDIT CLINIC MODAL ── */}
      {showClinicModal && (
        <div
          className="fixed inset-0 z-50 bg-[#073049]/65 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          onClick={() => setShowClinicModal(false)}
        >
          <div
            className="bg-white rounded-3xl shadow-2xl max-w-2xl w-full overflow-hidden my-auto max-h-[94vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="bg-gradient-to-r from-[#0a4a6e] to-[#009999] text-white px-6 py-4 flex items-center justify-between shrink-0">
              <h3 className="text-lg font-extrabold">
                {editingClinic ? `Edit Clinic — ${editingClinic.clinicName}` : 'Onboard New Clinic'}
              </h3>
              <button type="button" onClick={() => setShowClinicModal(false)} className="p-1.5 bg-white/15 rounded-lg">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveClinic} className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
              {/* Clinic & Credentials */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Clinic Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g., Al-Shifa Clinic"
                    value={form.clinicName}
                    onChange={(e) => setForm({ ...form, clinicName: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-[#009999] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Primary Doctor Name</label>
                  <input
                    type="text"
                    placeholder="e.g., Dr. Ahmed Khan"
                    value={form.doctorName}
                    onChange={(e) => setForm({ ...form, doctorName: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-[#009999] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">License / PMDC No.</label>
                  <input
                    type="text"
                    placeholder="e.g., 947956-01-M"
                    value={form.licenseNumber}
                    onChange={(e) => setForm({ ...form, licenseNumber: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-[#009999] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Phone</label>
                  <input
                    type="text"
                    placeholder="e.g., 0300-1234567"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-[#009999] outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">Clinic Address</label>
                  <input
                    type="text"
                    placeholder="Street, City..."
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-[#009999] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Login Email *</label>
                  <input
                    type="email"
                    required
                    placeholder="clinic@example.com"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-[#009999] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Username (optional)</label>
                  <input
                    type="text"
                    placeholder="e.g., alshifa"
                    value={form.username}
                    onChange={(e) => setForm({ ...form, username: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:ring-2 focus:ring-[#009999] outline-none"
                  />
                </div>

                {!editingClinic && (
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-slate-700 mb-1">Initial Password *</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        required
                        value={form.password}
                        onChange={(e) => setForm({ ...form, password: e.target.value })}
                        className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono focus:ring-2 focus:ring-[#009999] outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setForm({ ...form, password: generateRandomPassword() })}
                        className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1"
                      >
                        <RefreshCw size={14} /> New
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(`Email: ${form.email}\nPassword: ${form.password}`);
                          toast('Credentials copied!', 'info');
                        }}
                        className="px-3 py-2 rounded-xl bg-teal-50 hover:bg-teal-100 text-[#008b8b] text-xs font-bold flex items-center gap-1"
                      >
                        <Copy size={14} /> Copy
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Plan Presets + Module Subscription Selection */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-extrabold text-[#0a2e52]">Select Plan or Custom Modules</h4>
                  <span className="text-sm font-black text-[#008b8b]">
                    {formPlanInfo.name} • Rs. {monthlyPreview.toLocaleString()}/mo • Max {formPlanInfo.maxDevices} Devices
                  </span>
                </div>

                {/* Quick Plan Presets */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {PLAN_PRESETS.map((preset) => {
                    const isSelected = formPlanInfo.id === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setForm({ ...form, modules: { ...preset.modules } })}
                        className={`p-3 rounded-xl border-2 text-left transition ${
                          isSelected
                            ? 'border-[#009999] bg-teal-50 shadow-xs'
                            : 'border-slate-200 hover:border-teal-300 bg-white'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-extrabold text-[#0a2e52]">{preset.name}</span>
                          <span className="text-xs font-black text-[#008b8b]">Rs. {preset.monthlyPrice.toLocaleString()}</span>
                        </div>
                        <div className="text-[11px] font-bold text-slate-600 mt-1">
                          Max {preset.maxDevices} devices at once
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-2">
                  {MODULE_CATALOG.map((mod) => {
                    const checked = Boolean(form.modules?.[mod.key]);
                    return (
                      <label
                        key={mod.key}
                        className={`flex items-start justify-between gap-3 p-3 rounded-xl border-2 cursor-pointer transition ${
                          checked ? 'border-[#009999] bg-teal-50/50' : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                modules: { ...form.modules, [mod.key]: e.target.checked },
                              })
                            }
                            className="mt-1 h-4 w-4 accent-[#009999] rounded"
                          />
                          <div>
                            <div className="text-sm font-bold text-[#0a2e52]">{mod.label}</div>
                            <div className="text-xs text-slate-500">{mod.description}</div>
                          </div>
                        </div>
                        <span className="text-xs font-extrabold text-[#008b8b] whitespace-nowrap">
                          Rs. {mod.monthlyPrice.toLocaleString()}/mo
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Registration & Expiry */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 bg-slate-50 p-4 rounded-2xl border border-slate-200">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Subscription Expiry Date</label>
                  <DateInput
                    value={form.subscriptionEndDate}
                    onChange={(e) => setForm({ ...form, subscriptionEndDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  />
                  <div className="flex gap-1.5 mt-2">
                    {[
                      { label: '+1 Mo', months: 1 },
                      { label: '+3 Mo', months: 3 },
                      { label: '+1 Yr', months: 12 },
                    ].map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() =>
                          setForm({ ...form, subscriptionEndDate: addMonthsISO(opt.months) })
                        }
                        className="px-2.5 py-1 rounded-lg bg-teal-100 hover:bg-teal-200 text-[#073049] text-[11px] font-bold"
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col justify-center">
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.registrationPaid}
                      onChange={(e) => setForm({ ...form, registrationPaid: e.target.checked })}
                      className="h-4 w-4 accent-[#009999]"
                    />
                    <span className="text-sm font-bold text-[#0a2e52]">
                      One-Time Registration Paid (Rs. {REGISTRATION_FEE.toLocaleString()})
                    </span>
                  </label>
                  <p className="text-xs text-slate-500 mt-1.5">
                    First invoice total:{' '}
                    <strong>
                      Rs. {(monthlyPreview + (form.registrationPaid ? REGISTRATION_FEE : 0)).toLocaleString()}
                    </strong>
                  </p>
                </div>
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-[#0a4a6e] to-[#009999] hover:from-[#073049] hover:to-[#007f7f] text-white font-extrabold text-sm shadow-lg disabled:opacity-60"
              >
                {saving
                  ? 'Saving...'
                  : editingClinic
                  ? 'Save Changes (Updates Live)'
                  : 'Create Clinic Account'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ── BLOCK REASON MODAL ── */}
      {blockModalClinic && (
        <div
          className="fixed inset-0 z-50 bg-[#073049]/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setBlockModalClinic(null)}
        >
          <div
            className="bg-white rounded-3xl shadow-2xl max-w-md w-full p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-extrabold text-rose-700 flex items-center gap-2">
              <ShieldBan size={20} /> Block {blockModalClinic.clinicName}
            </h3>
            <p className="text-xs text-slate-600">
              Blocking immediately logs out any active device and displays this alert message to the clinic.
            </p>
            <textarea
              rows={3}
              placeholder="Reason shown to clinic (e.g., Monthly subscription overdue — please contact Medivora support)..."
              value={blockReason}
              onChange={(e) => setBlockReason(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm outline-none focus:ring-2 focus:ring-rose-500"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBlockModalClinic(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmBlock}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
              >
                Block & Logout Now
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── RESET CLINIC PASSWORD MODAL ── */}
      {passwordModalClinic && (
        <div
          className="fixed inset-0 z-50 bg-[#073049]/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPasswordModalClinic(null)}
        >
          <div
            className="bg-white rounded-3xl shadow-2xl max-w-md w-full p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-extrabold text-[#0a2e52]">
              Reset Password — {passwordModalClinic.clinicName}
            </h3>
            <input
              type="text"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Enter new password (min 6 chars)"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono outline-none focus:ring-2 focus:ring-[#009999]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPasswordModalClinic(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleResetPassword}
                className="px-4 py-2 rounded-xl bg-[#009999] hover:bg-[#007f7f] text-white text-xs font-bold"
              >
                Update & Copy Password
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── CHANGE ADMIN PASSWORD MODAL ── */}
      {showAdminPassModal && (
        <div
          className="fixed inset-0 z-50 bg-[#073049]/65 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowAdminPassModal(false)}
        >
          <div
            className="bg-white rounded-3xl shadow-2xl max-w-md w-full p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-lg font-extrabold text-[#0a2e52]">Change Super Admin Password</h3>
            <input
              type="password"
              value={adminNewPass}
              onChange={(e) => setAdminNewPass(e.target.value)}
              placeholder="New admin password (min 6 chars)"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm outline-none focus:ring-2 focus:ring-[#009999]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAdminPassModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleChangeAdminPassword}
                className="px-4 py-2 rounded-xl bg-[#0a4a6e] hover:bg-[#073049] text-white text-xs font-bold"
              >
                Save New Password
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
