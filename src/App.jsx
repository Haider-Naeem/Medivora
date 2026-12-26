// src/App.jsx
import React, { useState, useEffect } from 'react';
import { onSnapshot, clinicCollection, isFirebaseConfigured } from './utils/firebase';
import { trackClinicUsage } from './utils/usageTracker';
import { DialogProvider } from './context/DialogContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { isTabAllowedForClinic, isSubscriptionExpired } from './utils/pricing';
import { calculateOverallTotals } from './utils/calculations';

import Login from './components/Login';
import AppShell from './components/AppShell';
import AdminPanel from './components/AdminPanel';
import Settings from './components/Settings';
import LockedModuleView from './components/LockedModuleView';
import { PinLockGate, FirstTimePinSetupModal, isTabPinLocked } from './components/PinLockGate';
import Home from './components/Home';
import Inventory from './components/Inventory';
import PatientRecords from './components/PatientRecords';
import DailyRecords from './components/DailyRecords';
import Expense from './components/Expense';
import Insurance from './components/Insurance';
import InsuranceBills from './components/InsuranceBills';
import TBPatients from './components/TBPatients';
import Financials from './components/Financials';
import Billing from './components/Billing';
import { MedivoraIcon } from './components/MedivoraLogo';

function MedivoraAppInner() {
  const { isAuthenticated, isAdmin, clinic, clinicId, authLoading } = useAuth();
  const [currentTab, setCurrentTab] = useState('home');
  const [unlockedTab, setUnlockedTab] = useState(null);
  const [inventory, setInventory] = useState([]);
  const [records, setRecords] = useState([]);

  // Automatically re-lock PIN-protected tab whenever user switches away
  const handleTabChange = (nextTab) => {
    if (nextTab !== currentTab) {
      setUnlockedTab(null);
    }
    setCurrentTab(nextTab);
  };

  // Subscribe to this clinic's isolated Firestore collections in real time (non-blocking for instant UI!)
  useEffect(() => {
    if (!isAuthenticated || isAdmin || !clinicId || !isFirebaseConfigured) {
      setInventory([]);
      setRecords([]);
      return;
    }

    const unsubInv = onSnapshot(
      clinicCollection(clinicId, 'medicines'),
      (snap) => {
        setInventory(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        if (!snap.metadata.fromCache) {
          trackClinicUsage(clinicId, { reads: Math.max(1, snap.docChanges().length) });
        }
      },
      (err) => console.error('Inventory listener error:', err)
    );

    const unsubRec = onSnapshot(
      clinicCollection(clinicId, 'patientRecords'),
      (snap) => {
        setRecords(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
        if (!snap.metadata.fromCache) {
          trackClinicUsage(clinicId, { reads: Math.max(1, snap.docChanges().length) });
        }
      },
      (err) => console.error('Records listener error:', err)
    );

    return () => {
      unsubInv();
      unsubRec();
    };
  }, [isAuthenticated, isAdmin, clinicId]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#eaf6fa] to-[#d9f0f5] flex items-center justify-center p-4">
        <div className="text-center space-y-3">
          <div className="w-16 h-16 rounded-2xl bg-white shadow-lg flex items-center justify-center mx-auto animate-pulse">
            <MedivoraIcon size={40} strokeColor="#009999" />
          </div>
          <p className="text-sm font-bold text-[#0a2e52]">Loading Medivora...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Login />;
  }

  // Super Admin Portal
  if (isAdmin) {
    return (
      <AppShell currentTab="admin" setCurrentTab={setCurrentTab}>
        <AdminPanel />
      </AppShell>
    );
  }

  const overallTotals = calculateOverallTotals(records);
  const expired = isSubscriptionExpired(clinic);
  const tabAllowed = isTabAllowedForClinic(clinic, currentTab);
  const needsPinUnlock = isTabPinLocked(clinic, currentTab) && unlockedTab !== currentTab;
  const showFirstTimePinPrompt = Boolean(clinic?.id && clinic.securityLocks?.pinSetupDone !== true);

  const renderPage = () => {
    if (expired && currentTab !== 'settings') {
      return (
        <LockedModuleView
          tabKey={currentTab}
          isExpired
          onBack={() => handleTabChange('settings')}
        />
      );
    }

    if (!tabAllowed) {
      return (
        <LockedModuleView
          tabKey={currentTab}
          onBack={() => handleTabChange('settings')}
        />
      );
    }

    if (needsPinUnlock) {
      return (
        <PinLockGate
          clinic={clinic}
          tabKey={currentTab}
          onUnlock={() => setUnlockedTab(currentTab)}
          onCancel={currentTab !== 'home' ? () => handleTabChange('home') : null}
        />
      );
    }

    if (currentTab === 'settings') {
      return <Settings />;
    }

    switch (currentTab) {
      case 'home':
        return (
          <Home
            setCurrentPage={handleTabChange}
            inventory={inventory}
            setInventory={setInventory}
            records={records}
            setRecords={setRecords}
            overallTotals={overallTotals}
          />
        );
      case 'inventory':
        return (
          <Inventory
            inventory={inventory}
            setInventory={setInventory}
            setCurrentPage={handleTabChange}
          />
        );
      case 'patientRecords':
        return (
          <PatientRecords
            records={records}
            setRecords={setRecords}
            inventory={inventory}
            setInventory={setInventory}
            setCurrentPage={handleTabChange}
          />
        );
      case 'dailyRecords':
        return <DailyRecords records={records} setCurrentPage={handleTabChange} />;
      case 'expense':
        return <Expense records={records} setCurrentPage={handleTabChange} />;
      case 'insurance':
        return <Insurance records={records} setCurrentPage={handleTabChange} />;
      case 'insuranceBills':
        return <InsuranceBills setCurrentPage={handleTabChange} />;
      case 'tbPatients':
        return <TBPatients setCurrentPage={handleTabChange} />;
      case 'financials':
        return (
          <Financials
            setCurrentPage={handleTabChange}
            records={records}
            inventory={inventory}
          />
        );
      case 'billing':
        return (
          <Billing
            setCurrentPage={handleTabChange}
            records={records}
            inventory={inventory}
          />
        );
      default:
        return (
          <Home
            setCurrentPage={handleTabChange}
            inventory={inventory}
            setInventory={setInventory}
            records={records}
            setRecords={setRecords}
            overallTotals={overallTotals}
          />
        );
    }
  };

  return (
    <AppShell currentTab={currentTab} setCurrentTab={handleTabChange}>
      {renderPage()}
      {showFirstTimePinPrompt && (
        <FirstTimePinSetupModal clinicId={clinic.id} clinicName={clinic.clinicName} />
      )}
    </AppShell>
  );
}

export default function MedicalRecordsApp() {
  return (
    <DialogProvider>
      <AuthProvider>
        <MedivoraAppInner />
      </AuthProvider>
    </DialogProvider>
  );
}
