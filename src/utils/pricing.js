// src/utils/pricing.js
// Medivora SaaS subscription module catalog and pricing (PKR)

export const REGISTRATION_FEE = 2500; // One-time clinic registration fee

export const MODULE_CATALOG = [
  {
    key: 'core',
    label: 'Core Clinic Suite (incl. Inventory)',
    description: 'OPD Dashboard, Patients, Daily Records, Medicine Inventory (FEFO/Expiry/Shelf), Expenses & Financials',
    monthlyPrice: 2000,
    tabs: ['home', 'patientRecords', 'dailyRecords', 'inventory', 'expense', 'financials'],
  },
  {
    key: 'aiScanner',
    label: 'AI Camera Medicine Scanner',
    description: 'Real-time hands-free AI camera scanning of front & back medicine boxes (Name, Salt, Batch, Expiry, MRP)',
    monthlyPrice: 500,
    tabs: [], // Feature-gated inside Inventory
  },
  {
    key: 'billing',
    label: 'Standalone POS Billing',
    description: 'Quick 80mm thermal receipts, walk-in billing & saved bills archive',
    monthlyPrice: 500,
    tabs: ['billing'],
  },
  {
    key: 'insurance',
    label: 'Insurance & Claims Billing',
    description: 'Insurance claim forms, PDF exports & insurance bills ledger',
    monthlyPrice: 500,
    tabs: ['insurance', 'insuranceBills'],
  },
  {
    key: 'tbPatients',
    label: 'TB Patients Registry',
    description: 'Tuberculosis patient tracking, lab results & follow-up visits',
    monthlyPrice: 500,
    tabs: ['tbPatients'],
  },
];

export const DEFAULT_ENABLED_MODULES = {
  core: true,
  aiScanner: false,
  billing: false,
  insurance: false,
  tbPatients: false,
};

export const PLAN_PRESETS = [
  {
    id: 'basic',
    name: 'Basic',
    monthlyPrice: 2000,
    maxDevices: 2,
    description: 'Core Suite (incl. Inventory) • Up to 2 devices',
    modules: {
      core: true,
      aiScanner: false,
      billing: false,
      insurance: false,
      tbPatients: false,
    },
  },
  {
    id: 'basic_plus',
    name: 'Basic Plus',
    monthlyPrice: 2500,
    maxDevices: 3,
    description: 'Core + AI Camera Scanner • Up to 3 devices',
    modules: {
      core: true,
      aiScanner: true,
      billing: false,
      insurance: false,
      tbPatients: false,
    },
  },
  {
    id: 'pro',
    name: 'Pro',
    monthlyPrice: 3000,
    maxDevices: 4,
    description: 'All Modules (Core + AI Scanner + Billing + Insurance + TB) • Up to 4 devices',
    modules: {
      core: true,
      aiScanner: true,
      billing: true,
      insurance: true,
      tbPatients: true,
    },
  },
];

export function calculateMonthlySubscription(enabledModules = {}) {
  const rawSum = MODULE_CATALOG.reduce((sum, mod) => {
    return sum + (enabledModules[mod.key] ? mod.monthlyPrice : 0);
  }, 0);
  // Pro bundle cap: Core + AI Scanner + any/all remaining add-ons = Rs. 3,000/month
  if (enabledModules.core && rawSum > 3000) {
    return 3000;
  }
  return rawSum;
}

/**
 * Determine plan tier & concurrent device limit from a clinic's enabled modules:
 * - Basic (Rs. 2,000): max 2 devices
 * - Basic Plus (Rs. 2,500): max 3 devices
 * - Pro (Rs. 3,000): max 4 devices
 */
export function getClinicPlanInfo(clinicOrModules) {
  const modules = clinicOrModules?.modules ? clinicOrModules.modules : (clinicOrModules || {});
  const monthlyPrice = calculateMonthlySubscription(modules);
  const hasExtraAddons = Boolean(modules.billing || modules.insurance || modules.tbPatients);

  if (monthlyPrice >= 3000 || (modules.core && modules.aiScanner && hasExtraAddons)) {
    return { id: 'pro', name: 'Pro', monthlyPrice: Math.max(monthlyPrice, 3000), maxDevices: 4 };
  }
  if (monthlyPrice >= 2500 || (modules.core && modules.aiScanner)) {
    return { id: 'basic_plus', name: 'Basic Plus', monthlyPrice, maxDevices: 3 };
  }
  return { id: 'basic', name: 'Basic', monthlyPrice, maxDevices: 2 };
}

export function getModuleForTab(tabKey) {
  return MODULE_CATALOG.find((m) => m.tabs.includes(tabKey)) || null;
}

export function isTabAllowedForClinic(clinic, tabKey) {
  if (!tabKey || tabKey === 'settings') return true;
  const mod = getModuleForTab(tabKey);
  if (!mod) return true;
  return Boolean(clinic?.modules?.[mod.key]);
}

export function isFeatureAllowedForClinic(clinic, featureKey) {
  return Boolean(clinic?.modules?.[featureKey]);
}

export const GRACE_PERIOD_DAYS = 2; // 2-day unpaid alert grace period before auto-lock

/**
 * Compute detailed subscription & payment status for a clinic:
 * - 'overdue_locked': more than 2 days past due date (locked until paid)
 * - 'grace_alert': due today or 1-2 days overdue (2-day alert window to pay outstanding)
 * - 'month_end_due': due within 7 days (month-end pending reminder for admin & clinic)
 * - 'reg_pending': subscription active, but one-time Rs. 2,500 registration fee still unpaid
 * - 'paid_ok': all clear
 */
export function getSubscriptionPaymentStatus(clinic) {
  const monthlyFee = calculateMonthlySubscription(clinic?.modules);
  const regPending = clinic && clinic.registrationPaid === false ? REGISTRATION_FEE : 0;

  if (!clinic?.subscriptionEndDate) {
    return {
      state: regPending > 0 ? 'reg_pending' : 'paid_ok',
      daysLeft: null,
      graceDaysRemaining: null,
      monthlyFee,
      regPending,
      outstandingAmount: regPending,
      needsAttention: regPending > 0,
    };
  }

  const end = new Date(clinic.subscriptionEndDate);
  if (isNaN(end.getTime())) {
    return {
      state: regPending > 0 ? 'reg_pending' : 'paid_ok',
      daysLeft: null,
      graceDaysRemaining: null,
      monthlyFee,
      regPending,
      outstandingAmount: regPending,
      needsAttention: regPending > 0,
    };
  }

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const endStart = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  const daysLeft = Math.round((endStart.getTime() - todayStart.getTime()) / (1000 * 60 * 60 * 24));

  // Strictly more than 2 days overdue -> locked
  if (daysLeft < -GRACE_PERIOD_DAYS) {
    return {
      state: 'overdue_locked',
      daysLeft,
      graceDaysRemaining: 0,
      monthlyFee,
      regPending,
      outstandingAmount: monthlyFee + regPending,
      needsAttention: true,
    };
  }

  // Due today or within 2-day grace period (daysLeft is 0, -1, or -2) -> 2-day alert to pay outstanding!
  if (daysLeft <= 0) {
    const graceDaysRemaining = Math.max(0, GRACE_PERIOD_DAYS + daysLeft);
    return {
      state: 'grace_alert',
      daysLeft,
      graceDaysRemaining,
      monthlyFee,
      regPending,
      outstandingAmount: monthlyFee + regPending,
      needsAttention: true,
    };
  }

  // Month-end upcoming renewal (1 to 7 days left)
  if (daysLeft <= 7) {
    return {
      state: 'month_end_due',
      daysLeft,
      graceDaysRemaining: null,
      monthlyFee,
      regPending,
      outstandingAmount: monthlyFee + regPending,
      needsAttention: true,
    };
  }

  return {
    state: regPending > 0 ? 'reg_pending' : 'paid_ok',
    daysLeft,
    graceDaysRemaining: null,
    monthlyFee,
    regPending,
    outstandingAmount: regPending,
    needsAttention: regPending > 0,
  };
}

export function isSubscriptionExpired(clinic) {
  return getSubscriptionPaymentStatus(clinic).state === 'overdue_locked';
}
