// src/components/AppShell.jsx
// Unified Medivora Dark Navy/Teal Fixed Sidebar + Clean Top Bar + 2-Day Payment Grace Alerts
import React, { useState, useRef, useEffect } from 'react';
import {
  Home,
  Users,
  CalendarDays,
  Pill,
  Wallet,
  BarChart3,
  Receipt,
  FileText,
  FolderCheck,
  Activity,
  Settings,
  LogOut,
  Menu,
  X,
  Lock,
  ChevronDown,
  Stethoscope,
  ShieldCheck,
  Bell,
  AlertTriangle,
  KeyRound,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useDialog } from '../context/DialogContext';
import { MedivoraLogo, HeartbeatLine } from './MedivoraLogo';
import { isTabAllowedForClinic, getSubscriptionPaymentStatus } from '../utils/pricing';
import { isTabPinLocked } from './PinLockGate';
import { formatDateDDMMMYYYY } from '../utils/dateUtils';

const SIDEBAR_ITEMS = [
  { key: 'home', label: 'Dashboard', icon: Home },
  { key: 'patientRecords', label: 'Patients', icon: Users },
  { key: 'dailyRecords', label: 'Daily Records', icon: CalendarDays },
  { key: 'inventory', label: 'Medicines', icon: Pill },
  { key: 'expense', label: 'Expenses', icon: Wallet },
  { key: 'financials', label: 'Sales & Reports', icon: BarChart3 },
  { key: 'billing', label: 'POS Billing', icon: Receipt },
  { key: 'insurance', label: 'Insurance Form', icon: FileText },
  { key: 'insuranceBills', label: 'Insurance Bills', icon: FolderCheck },
  { key: 'tbPatients', label: 'TB Patients', icon: Activity },
  { key: 'settings', label: 'Settings', icon: Settings },
];

export default function AppShell({ currentTab, setCurrentTab, children }) {
  const { clinic, activeDoctor, activeDoctorId, setActiveDoctorId, logout, isAdmin } = useAuth();
  const { showConfirm, showAlert } = useDialog();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [drMenuOpen, setDrMenuOpen] = useState(false);
  const drMenuRef = useRef(null);
  const lastAlertTsRef = useRef('');

  useEffect(() => {
    const handleOutside = (e) => {
      if (drMenuRef.current && !drMenuRef.current.contains(e.target)) {
        setDrMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const paymentStatus = getSubscriptionPaymentStatus(clinic);

  // Automatic 2-day unpaid grace alert popup (once per day) + instant Admin "Send Payment Alert" popup
  useEffect(() => {
    if (isAdmin || !clinic?.id) return;

    // 1. Instant real-time payment reminder pushed by Admin
    const adminAlertTs = clinic.paymentAlert?.sentAt;
    if (adminAlertTs && adminAlertTs !== lastAlertTsRef.current) {
      const seenKey = `medivora_seen_payalert_${clinic.id}`;
      if (localStorage.getItem(seenKey) !== adminAlertTs) {
        lastAlertTsRef.current = adminAlertTs;
        localStorage.setItem(seenKey, adminAlertTs);
        showAlert({
          title: 'Payment Reminder — Medivora',
          message:
            clinic.paymentAlert.message ||
            `Your outstanding subscription balance of Rs. ${paymentStatus.outstandingAmount.toLocaleString()} is due. Please clear payment promptly to avoid service interruption.`,
          type: 'warning',
        });
        return;
      }
    }

    // 2. Automatic 2-day grace-period outstanding payment popup (shown once per day)
    if (paymentStatus.state === 'grace_alert' && paymentStatus.outstandingAmount > 0) {
      const todayKey = new Date().toISOString().split('T')[0];
      const shownKey = `medivora_grace_alert_${clinic.id}_${todayKey}`;
      if (!sessionStorage.getItem(shownKey)) {
        sessionStorage.setItem(shownKey, '1');
        const daysTxt =
          paymentStatus.graceDaysRemaining > 0
            ? `within ${paymentStatus.graceDaysRemaining} day(s)`
            : 'today (final day of grace period)';
        showAlert({
          title: 'Outstanding Payment Due',
          message:
            `Your monthly Medivora subscription is overdue.\n\n` +
            `Outstanding Balance: Rs. ${paymentStatus.outstandingAmount.toLocaleString()}\n` +
            `Due Date: ${formatDateDDMMMYYYY(clinic.subscriptionEndDate)}\n\n` +
            `Please clear your payment ${daysTxt} to avoid automatic account lock.`,
          type: 'warning',
        });
      }
    }
  }, [isAdmin, clinic?.id, clinic?.paymentAlert?.sentAt, clinic?.subscriptionEndDate, paymentStatus.state, paymentStatus.outstandingAmount, paymentStatus.graceDaysRemaining, showAlert]);

  const handleLogoutClick = async () => {
    const ok = await showConfirm({
      title: 'Sign Out of Medivora?',
      message: 'You will be logged out of this device.',
      confirmText: 'Logout',
      cancelText: 'Stay Signed In',
    });
    if (ok) logout();
  };

  const handleNavClick = (key) => {
    setCurrentTab(key);
    setMobileMenuOpen(false);
  };

  const doctors = clinic?.doctors || [];

  const sidebarContent = (
    <div className="h-full w-full flex flex-col bg-gradient-to-b from-[#073049] via-[#054a5c] to-[#036978] text-white select-none">
      {/* Brand Header */}
      <div className="px-4 pt-4 pb-3 flex items-center justify-between lg:justify-center border-b border-white/10 shrink-0">
        <MedivoraLogo dark centered size="sm" />
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white"
        >
          <X size={18} />
        </button>
      </div>

      {/* Navigation Links (properly scrollable with min-h-0 so nothing overlaps footer!) */}
      <nav className="flex-1 min-h-0 overflow-y-auto px-2.5 py-2.5 space-y-0.5 no-scrollbar">
        {isAdmin ? (
          <button
            type="button"
            onClick={() => handleNavClick('admin')}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-bold bg-gradient-to-r from-[#00a3a3] to-[#0891b2] text-white shadow-md"
          >
            <ShieldCheck size={17} />
            <span>Admin Panel</span>
          </button>
        ) : (
          SIDEBAR_ITEMS.map(({ key, label, icon: Icon }) => {
            const allowed = isTabAllowedForClinic(clinic, key);
            const pinLocked = allowed && isTabPinLocked(clinic, key);
            const active = currentTab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => handleNavClick(key)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13px] font-semibold transition-all ${
                  active
                    ? 'bg-gradient-to-r from-[#00a6a6] to-[#00909e] text-white shadow-md shadow-teal-950/30'
                    : allowed
                    ? 'text-teal-50/85 hover:bg-white/10 hover:text-white'
                    : 'text-teal-100/45 hover:bg-white/5'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon size={16} className="shrink-0" />
                  <span className="truncate">{label}</span>
                </span>
                {!allowed ? (
                  <Lock size={12} className="shrink-0 opacity-75" />
                ) : pinLocked ? (
                  <KeyRound size={12} className="shrink-0 text-amber-300" title="PIN Protected" />
                ) : null}
              </button>
            );
          })
        )}

        {/* Red Logout Button */}
        <button
          type="button"
          onClick={handleLogoutClick}
          className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-[13px] font-bold bg-rose-600/90 hover:bg-rose-600 text-white shadow-sm transition-all mt-2"
        >
          <LogOut size={16} />
          <span>Logout</span>
        </button>
      </nav>

      {/* Bottom Heartbeat Graphic + Tagline (compact, shrink-0, never overlaps nav!) */}
      <div className="px-4 py-3 border-t border-white/10 text-center shrink-0 bg-[#035c6b]/40">
        <HeartbeatLine className="w-28 mx-auto text-teal-300/65 mb-1" />
        <p className="text-[10px] font-semibold text-teal-100/75 leading-tight">
          Better Care • Brighter Tomorrow
        </p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen w-full bg-[#eef6f8]">
      {/* Desktop Fixed Full-Height Sidebar (never cuts off on scroll!) */}
      <aside className="hidden lg:block fixed inset-y-0 left-0 w-56 xl:w-60 z-30 shadow-xl">
        {sidebarContent}
      </aside>

      {/* Mobile Slide-Out Sidebar */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden bg-[#073049]/60 backdrop-blur-xs flex"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div className="w-64 h-full shadow-2xl" onClick={(e) => e.stopPropagation()}>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content Wrapper offset by sidebar width on desktop */}
      <div className="min-w-0 flex flex-col min-h-screen lg:pl-56 xl:pl-60">
        {/* Clean Top Bar (no extra subtitle clutter) */}
        <header className="sticky top-0 z-20 bg-gradient-to-r from-white/95 via-[#f2fafb]/95 to-[#e3f3f6]/95 backdrop-blur-md border-b border-teal-100 px-3 sm:px-5 py-2.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-xl bg-[#073049] text-white shadow-sm shrink-0"
              aria-label="Open menu"
            >
              <Menu size={19} />
            </button>
            <h1 className="text-base sm:text-xl font-extrabold text-[#0a2e52] truncate flex items-center gap-1.5">
              <span>👋</span>
              <span className="truncate">
                {isAdmin
                  ? 'Medivora Admin'
                  : `Welcome back, ${activeDoctor?.name || 'Doctor'}!`}
              </span>
            </h1>
          </div>

          {/* Right Controls: Renewal Pill + Active Doctor Switcher */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {!isAdmin && paymentStatus.needsAttention && (
              <button
                type="button"
                onClick={() => setCurrentTab('settings')}
                className={`hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border ${
                  paymentStatus.state === 'overdue_locked' || paymentStatus.state === 'grace_alert'
                    ? 'bg-rose-50 border-rose-200 text-rose-700'
                    : 'bg-amber-50 border-amber-200 text-amber-800'
                }`}
              >
                <Bell size={13} />
                {paymentStatus.state === 'overdue_locked'
                  ? 'Subscription Locked'
                  : paymentStatus.state === 'grace_alert'
                  ? `Pay Rs. ${paymentStatus.outstandingAmount.toLocaleString()} (${paymentStatus.graceDaysRemaining}d left)`
                  : paymentStatus.state === 'month_end_due'
                  ? `Renews in ${paymentStatus.daysLeft}d`
                  : `Reg. Due: Rs. ${paymentStatus.regPending.toLocaleString()}`}
              </button>
            )}

            {!isAdmin && (
              <div className="relative" ref={drMenuRef}>
                <button
                  type="button"
                  onClick={() => setDrMenuOpen(!drMenuOpen)}
                  className="flex items-center gap-2 bg-white hover:bg-teal-50/60 border border-teal-200/80 rounded-full pl-1.5 pr-3 py-1 shadow-xs transition"
                >
                  <div className="w-8 h-8 rounded-full bg-gradient-to-br from-[#0a4a6e] to-[#009999] text-white flex items-center justify-center font-bold text-xs shadow-sm">
                    <Stethoscope size={15} />
                  </div>
                  <div className="hidden sm:block text-left leading-tight">
                    <div className="text-xs font-bold text-[#0a2e52] max-w-[140px] truncate">
                      {activeDoctor?.name || 'Doctor'}
                    </div>
                    {activeDoctor?.licenseNo && (
                      <div className="text-[10px] text-slate-500 font-medium">
                        Lic: {activeDoctor.licenseNo}
                      </div>
                    )}
                  </div>
                  <ChevronDown size={14} className="text-slate-500" />
                </button>

                {drMenuOpen && (
                  <div className="absolute right-0 mt-2 w-64 bg-white rounded-2xl shadow-2xl border border-teal-100 overflow-hidden z-50">
                    <div className="px-3.5 py-2.5 bg-gradient-to-r from-[#0a4a6e] to-[#009999] text-white">
                      <div className="text-xs font-bold truncate">
                        {clinic?.clinicName || 'Clinic Profile'}
                      </div>
                      <div className="text-[10px] text-teal-100">Switch Consulting Doctor</div>
                    </div>
                    <div className="p-1.5 max-h-56 overflow-y-auto">
                      {doctors.length > 0 ? (
                        doctors.map((dr) => (
                          <button
                            key={dr.id}
                            type="button"
                            onClick={() => {
                              setActiveDoctorId(dr.id);
                              setDrMenuOpen(false);
                            }}
                            className={`w-full text-left px-3 py-2 rounded-xl text-xs flex items-center justify-between transition ${
                              dr.id === activeDoctorId
                                ? 'bg-teal-50 text-[#073049] font-bold'
                                : 'text-slate-700 hover:bg-slate-50 font-medium'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="truncate">{dr.name}</div>
                              {dr.licenseNo && (
                                <div className="text-[10px] text-slate-400">
                                  License: {dr.licenseNo}
                                </div>
                              )}
                            </div>
                            {dr.id === activeDoctorId && (
                              <span className="w-2 h-2 rounded-full bg-[#009999] shrink-0" />
                            )}
                          </button>
                        ))
                      ) : (
                        <div className="px-3 py-2 text-xs text-slate-500">
                          No doctors added yet.
                        </div>
                      )}
                    </div>
                    <div className="p-1.5 border-t border-slate-100 space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          setDrMenuOpen(false);
                          setCurrentTab('settings');
                        }}
                        className="w-full px-3 py-2 rounded-xl text-xs font-bold text-[#008b8b] hover:bg-teal-50 flex items-center gap-2"
                      >
                        <Settings size={14} /> Manage Doctors & Settings
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDrMenuOpen(false);
                          handleLogoutClick();
                        }}
                        className="w-full px-3 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white flex items-center gap-2 transition"
                      >
                        <LogOut size={14} /> Logout
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </header>

        {/* Persistent 2-Day Grace Period Outstanding Payment Alert Banner for Clinic */}
        {!isAdmin && paymentStatus.state === 'grace_alert' && (
          <div className="bg-gradient-to-r from-rose-600 via-red-600 to-amber-600 text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm font-bold shadow">
            <div className="flex items-center gap-2">
              <AlertTriangle size={17} className="shrink-0" />
              <span>
                Outstanding Payment Due: Rs. {paymentStatus.outstandingAmount.toLocaleString()} (Due{' '}
                <span dir="ltr">{formatDateDDMMMYYYY(clinic?.subscriptionEndDate)}</span>) —{' '}
                {paymentStatus.graceDaysRemaining > 0
                  ? `${paymentStatus.graceDaysRemaining} day(s) remaining before account locks.`
                  : 'Final day before automatic account lock! Please pay today.'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setCurrentTab('settings')}
              className="px-3 py-1 rounded-lg bg-white/20 hover:bg-white/30 text-white text-xs font-extrabold shrink-0"
            >
              View Plan
            </button>
          </div>
        )}

        {/* Page Body */}
        <div className="flex-1 min-w-0">{children}</div>
      </div>
    </div>
  );
}
