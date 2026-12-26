// src/components/PinLockGate.jsx
// Clinic Owner PIN Lock system: First-time PIN setup modal + per-section PIN gate
import React, { useState } from 'react';
import { Lock, ShieldCheck, KeyRound, Eye, EyeOff, CheckCircle2 } from 'lucide-react';
import { db, doc, setDoc } from '../utils/firebase';
import { hashPassword, generateSalt } from '../context/AuthContext';
import { useDialog } from '../context/DialogContext';

export const LOCKABLE_SECTIONS = [
  { key: 'settings', label: 'Settings', description: 'Clinic details, doctors & security locks' },
  { key: 'expense', label: 'Expenses', description: 'Other income & clinic expenses' },
  { key: 'inventory', label: 'Medicines / Inventory', description: 'Stock, purchase costs & batches' },
  { key: 'financials', label: 'Sales & Reports', description: 'Profit, revenue & capital overview' },
];

export function isTabPinLocked(clinic, tabKey) {
  const locks = clinic?.securityLocks;
  if (!locks?.pinHash) return false;
  return Boolean(locks.lockedTabs?.[tabKey]);
}

// ── PIN Unlock Screen shown when opening a PIN-locked tab ────────────────────
export function PinLockGate({ clinic, tabKey, onUnlock, onCancel }) {
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  const section = LOCKABLE_SECTIONS.find((s) => s.key === tabKey);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!pin.trim()) {
      setError('Please enter your clinic PIN.');
      return;
    }
    setChecking(true);
    try {
      const locks = clinic?.securityLocks;
      const computed = await hashPassword(pin.trim(), locks?.pinSalt || '');
      if (computed === locks?.pinHash) {
        onUnlock();
      } else {
        setError('Incorrect PIN. Please try again.');
        setPin('');
      }
    } catch {
      setError('Could not verify PIN.');
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="p-4 sm:p-8 flex items-center justify-center min-h-[70vh]">
      <div className="max-w-sm w-full bg-white rounded-3xl shadow-xl border border-teal-100 overflow-hidden">
        <div className="bg-gradient-to-r from-[#0a4a6e] via-[#066d80] to-[#009999] text-white p-6 text-center">
          <div className="w-14 h-14 rounded-2xl bg-white/15 mx-auto flex items-center justify-center mb-3">
            <Lock size={28} />
          </div>
          <h2 className="text-lg font-extrabold">{section?.label || 'Protected Section'}</h2>
          <p className="text-xs text-teal-100 mt-1">
            Enter your Clinic Owner PIN to access this page
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold text-center">
              {error}
            </div>
          )}

          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
              <KeyRound size={17} />
            </div>
            <input
              type={showPin ? 'text' : 'password'}
              inputMode="numeric"
              autoFocus
              maxLength={8}
              placeholder="Enter PIN (4–6 digits)"
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/[^0-9]/g, ''))}
              className="w-full pl-10 pr-10 py-3 rounded-xl border-2 border-slate-200 focus:border-[#009999] focus:ring-2 focus:ring-[#009999]/25 outline-none text-center text-lg font-extrabold tracking-[0.35em] text-[#0a2e52]"
            />
            <button
              type="button"
              onClick={() => setShowPin(!showPin)}
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600"
            >
              {showPin ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>

          <button
            type="submit"
            disabled={checking || !pin}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-[#0a4a6e] to-[#009999] hover:from-[#073049] hover:to-[#007f7f] text-white font-extrabold text-sm shadow disabled:opacity-50"
          >
            {checking ? 'Verifying...' : 'Unlock Section'}
          </button>

          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold text-xs"
            >
              Back to Dashboard
            </button>
          )}
        </form>
      </div>
    </div>
  );
}

// ── First-Time PIN Setup Modal (Prompted on initial clinic open) ─────────────
export function FirstTimePinSetupModal({ clinicId, clinicName }) {
  const { toast, showAlert } = useDialog();
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [lockedTabs, setLockedTabs] = useState({
    settings: true,
    expense: false,
    inventory: false,
    financials: true,
  });
  const [saving, setSaving] = useState(false);

  const handleSave = async (e) => {
    e.preventDefault();
    if (pin.length < 4) {
      return showAlert({
        title: 'PIN Too Short',
        message: 'Please enter a 4 to 6 digit numeric PIN.',
        type: 'warning',
      });
    }
    if (pin !== confirmPin) {
      return showAlert({
        title: 'PIN Mismatch',
        message: 'PIN and Confirm PIN do not match.',
        type: 'warning',
      });
    }

    setSaving(true);
    try {
      const pinSalt = generateSalt();
      const pinHash = await hashPassword(pin, pinSalt);
      await setDoc(
        doc(db, 'clinics', clinicId),
        {
          securityLocks: {
            pinSetupDone: true,
            pinSalt,
            pinHash,
            lockedTabs,
            updatedAt: new Date().toISOString(),
          },
        },
        { merge: true }
      );
      toast('Clinic PIN & section locks saved!', 'success');
    } catch (err) {
      showAlert({ title: 'Save Failed', message: err.message, type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleSkip = async () => {
    setSaving(true);
    try {
      await setDoc(
        doc(db, 'clinics', clinicId),
        {
          securityLocks: {
            pinSetupDone: true,
            pinSalt: '',
            pinHash: '',
            lockedTabs: {
              settings: false,
              expense: false,
              inventory: false,
              financials: false,
            },
            updatedAt: new Date().toISOString(),
          },
        },
        { merge: true }
      );
      toast('You can set up section PIN locks anytime in Settings.', 'info');
    } catch (err) {
      showAlert({ title: 'Error', message: err.message, type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[85] bg-[#073049]/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full overflow-hidden my-auto">
        <div className="bg-gradient-to-r from-[#0a4a6e] via-[#066d80] to-[#009999] text-white p-5 flex items-center gap-3">
          <div className="p-2.5 bg-white/15 rounded-2xl shrink-0">
            <ShieldCheck size={24} />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-extrabold leading-tight">
              Set Clinic Owner PIN
            </h3>
            <p className="text-xs text-teal-100 mt-0.5">
              Lock sensitive sections for {clinicName || 'your clinic'}
            </p>
          </div>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                New PIN (4–6 digits) *
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                placeholder="••••"
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/[^0-9]/g, ''))}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-center text-base font-extrabold tracking-[0.3em] focus:ring-2 focus:ring-[#009999] outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Confirm PIN *
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                placeholder="••••"
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value.replace(/[^0-9]/g, ''))}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-center text-base font-extrabold tracking-[0.3em] focus:ring-2 focus:ring-[#009999] outline-none"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-extrabold text-[#0a2e52] uppercase tracking-wider">
              Select Sections to Lock
            </div>
            {LOCKABLE_SECTIONS.map((sec) => {
              const checked = Boolean(lockedTabs[sec.key]);
              return (
                <label
                  key={sec.key}
                  className={`flex items-center justify-between gap-3 p-2.5 rounded-xl border cursor-pointer transition ${
                    checked ? 'border-[#009999] bg-teal-50/60' : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        setLockedTabs({ ...lockedTabs, [sec.key]: e.target.checked })
                      }
                      className="h-4 w-4 accent-[#009999]"
                    />
                    <div>
                      <div className="text-xs font-bold text-[#0a2e52]">{sec.label}</div>
                      <div className="text-[11px] text-slate-500">{sec.description}</div>
                    </div>
                  </div>
                  {checked && <CheckCircle2 size={15} className="text-[#009999] shrink-0" />}
                </label>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <button
              type="button"
              disabled={saving}
              onClick={handleSkip}
              className="sm:w-1/3 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-bold"
            >
              Skip for Now
            </button>
            <button
              type="submit"
              disabled={saving}
              className="sm:flex-1 py-2.5 rounded-xl bg-gradient-to-r from-[#0a4a6e] to-[#009999] hover:from-[#073049] hover:to-[#007f7f] text-white text-xs sm:text-sm font-extrabold shadow"
            >
              {saving ? 'Saving...' : 'Save PIN & Locks'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
