// src/components/Settings.jsx
// Per-clinic settings: Clinic Name, Address, Phone, Multiple Doctors + License Numbers, and Subscription Overview
import React, { useState, useEffect } from 'react';
import {
  Building2,
  Stethoscope,
  Plus,
  Trash2,
  Edit2,
  CheckCircle2,
  Save,
  ShieldCheck,
  Lock,
  Star,
  Calendar,
  X,
  KeyRound,
} from 'lucide-react';
import { db, doc, setDoc } from '../utils/firebase';
import { useAuth, hashPassword, generateSalt } from '../context/AuthContext';
import { useDialog } from '../context/DialogContext';
import { LOCKABLE_SECTIONS } from './PinLockGate';
import {
  MODULE_CATALOG,
  REGISTRATION_FEE,
  getClinicPlanInfo,
  isSubscriptionExpired,
} from '../utils/pricing';
import { formatDateDDMMMYYYY } from '../utils/dateUtils';

export default function Settings() {
  const { clinic, clinicId, activeDoctorId, setActiveDoctorId } = useAuth();
  const { showAlert, showConfirm, toast } = useDialog();

  const [clinicName, setClinicName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [receiptFooter, setReceiptFooter] = useState('Have a Nice Day');
  const [savingClinic, setSavingClinic] = useState(false);

  // Doctor Form State
  const [editingDrId, setEditingDrId] = useState(null);
  const [drName, setDrName] = useState('');
  const [drLicense, setDrLicense] = useState('');
  const [drSpecialty, setDrSpecialty] = useState('');
  const [savingDr, setSavingDr] = useState(false);

  // Clinic Security PIN & Individual Section Locks State
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [lockedTabs, setLockedTabs] = useState({
    settings: false,
    expense: false,
    inventory: false,
    financials: false,
  });
  const [savingLocks, setSavingLocks] = useState(false);

  useEffect(() => {
    if (!clinic) return;
    setClinicName(clinic.clinicName || '');
    setAddress(clinic.address || '');
    setPhone(clinic.phone || '');
    setReceiptFooter(clinic.receiptFooter || 'Have a Nice Day');
    if (clinic.securityLocks?.lockedTabs) {
      setLockedTabs({
        settings: false,
        expense: false,
        inventory: false,
        financials: false,
        ...clinic.securityLocks.lockedTabs,
      });
    }
  }, [clinic]);

  const hasPinSet = Boolean(clinic?.securityLocks?.pinHash);

  const handleSaveSecurityLocks = async (e) => {
    e.preventDefault();
    if (!clinicId) return;

    const anyLocked = Object.values(lockedTabs).some(Boolean);
    if (!hasPinSet && anyLocked && newPin.length < 4) {
      return showAlert({
        title: 'PIN Required',
        message: 'Please enter a 4–6 digit PIN before locking any section.',
        type: 'warning',
      });
    }
    if (newPin) {
      if (newPin.length < 4) {
        return showAlert({ title: 'PIN Too Short', message: 'PIN must be 4–6 digits.', type: 'warning' });
      }
      if (newPin !== confirmPin) {
        return showAlert({ title: 'PIN Mismatch', message: 'New PIN and Confirm PIN do not match.', type: 'warning' });
      }
    }

    setSavingLocks(true);
    try {
      let pinSalt = clinic?.securityLocks?.pinSalt || '';
      let pinHash = clinic?.securityLocks?.pinHash || '';

      if (newPin) {
        pinSalt = generateSalt();
        pinHash = await hashPassword(newPin, pinSalt);
      }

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
      setNewPin('');
      setConfirmPin('');
      toast('Section PIN locks updated!', 'success');
    } catch (err) {
      showAlert({ title: 'Save Failed', message: err.message, type: 'error' });
    } finally {
      setSavingLocks(false);
    }
  };

  const handleRemovePin = async () => {
    const ok = await showConfirm({
      title: 'Disable All PIN Locks?',
      message: 'This will remove your clinic PIN and unlock all sections.',
      confirmText: 'Remove PIN',
      danger: true,
    });
    if (!ok) return;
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
      setLockedTabs({ settings: false, expense: false, inventory: false, financials: false });
      toast('Clinic PIN removed and all sections unlocked.', 'info');
    } catch (err) {
      showAlert({ title: 'Error', message: err.message, type: 'error' });
    }
  };

  const doctors = clinic?.doctors || [];

  const handleSaveClinicProfile = async (e) => {
    e.preventDefault();
    if (!clinicId) return;
    if (!clinicName.trim()) {
      return showAlert({
        title: 'Clinic Name Required',
        message: 'Please enter your clinic name so it appears on headers and receipts.',
        type: 'warning',
      });
    }

    setSavingClinic(true);
    try {
      await setDoc(
        doc(db, 'clinics', clinicId),
        {
          clinicName: clinicName.trim(),
          address: address.trim(),
          phone: phone.trim(),
          receiptFooter: receiptFooter.trim() || 'Have a Nice Day',
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      toast('Clinic details saved! Receipts & headers updated.', 'success');
    } catch (err) {
      showAlert({ title: 'Save Failed', message: err.message, type: 'error' });
    } finally {
      setSavingClinic(false);
    }
  };

  const resetDrForm = () => {
    setEditingDrId(null);
    setDrName('');
    setDrLicense('');
    setDrSpecialty('');
  };

  const handleSaveDoctor = async (e) => {
    e.preventDefault();
    if (!clinicId) return;
    if (!drName.trim()) {
      return showAlert({
        title: 'Doctor Name Required',
        message: 'Please enter the doctor name.',
        type: 'warning',
      });
    }

    setSavingDr(true);
    try {
      let updatedDoctors = [...doctors];
      if (editingDrId) {
        updatedDoctors = updatedDoctors.map((d) =>
          d.id === editingDrId
            ? {
                ...d,
                name: drName.trim(),
                licenseNo: drLicense.trim(),
                specialty: drSpecialty.trim() || 'General Physician',
              }
            : d
        );
      } else {
        const newDr = {
          id: `dr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: drName.trim(),
          licenseNo: drLicense.trim(),
          specialty: drSpecialty.trim() || 'General Physician',
          isDefault: updatedDoctors.length === 0,
        };
        updatedDoctors.push(newDr);
      }

      const defaultDr = updatedDoctors.find((d) => d.isDefault) || updatedDoctors[0];
      await setDoc(
        doc(db, 'clinics', clinicId),
        {
          doctors: updatedDoctors,
          doctorName: defaultDr?.name || '',
          licenseNumber: defaultDr?.licenseNo || '',
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );

      toast(editingDrId ? 'Doctor updated!' : 'Doctor added to clinic!', 'success');
      resetDrForm();
    } catch (err) {
      showAlert({ title: 'Error', message: err.message, type: 'error' });
    } finally {
      setSavingDr(false);
    }
  };

  const handleSetDefaultDoctor = async (drId) => {
    if (!clinicId) return;
    const updatedDoctors = doctors.map((d) => ({ ...d, isDefault: d.id === drId }));
    const chosen = updatedDoctors.find((d) => d.id === drId);
    try {
      await setDoc(
        doc(db, 'clinics', clinicId),
        {
          doctors: updatedDoctors,
          doctorName: chosen?.name || '',
          licenseNumber: chosen?.licenseNo || '',
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      setActiveDoctorId(drId);
      toast(`${chosen?.name} set as primary & active doctor.`, 'success');
    } catch (err) {
      showAlert({ title: 'Error', message: err.message, type: 'error' });
    }
  };

  const handleDeleteDoctor = async (dr) => {
    if (doctors.length <= 1) {
      return showAlert({
        title: 'Cannot Remove Last Doctor',
        message: 'Your clinic must have at least one doctor profile for receipts and consultations.',
        type: 'warning',
      });
    }
    const ok = await showConfirm({
      title: `Remove ${dr.name}?`,
      message: 'This doctor will be removed from your clinic doctor list.',
      confirmText: 'Remove',
      danger: true,
    });
    if (!ok) return;

    const remaining = doctors.filter((d) => d.id !== dr.id);
    if (!remaining.some((d) => d.isDefault) && remaining.length > 0) {
      remaining[0] = { ...remaining[0], isDefault: true };
    }
    const defDr = remaining.find((d) => d.isDefault) || remaining[0];
    try {
      await setDoc(
        doc(db, 'clinics', clinicId),
        {
          doctors: remaining,
          doctorName: defDr?.name || '',
          licenseNumber: defDr?.licenseNo || '',
          updatedAt: new Date().toISOString(),
        },
        { merge: true }
      );
      toast('Doctor removed.', 'info');
    } catch (err) {
      showAlert({ title: 'Error', message: err.message, type: 'error' });
    }
  };

  const planInfo = getClinicPlanInfo(clinic);
  const monthlyTotal = planInfo.monthlyPrice;
  const expired = isSubscriptionExpired(clinic);

  return (
    <div className="p-3 sm:p-5 lg:p-6 space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* ── LEFT: CLINIC PROFILE + MULTIPLE DOCTORS (8 cols) ── */}
        <div className="lg:col-span-8 space-y-5">
          {/* 1. Clinic Details Card */}
          <div className="bg-white rounded-2xl shadow-sm border border-teal-100 overflow-hidden">
            <div className="bg-gradient-to-r from-[#0a4a6e] via-[#066d80] to-[#009999] text-white px-5 py-3.5 flex items-center gap-2.5">
              <div className="p-1.5 bg-white/15 rounded-lg">
                <Building2 size={17} />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-extrabold">Clinic Information & Receipt Header</h2>
                <p className="text-[11px] text-teal-100">
                  Shown on all 80mm thermal receipts, bills, and exported reports
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveClinicProfile} className="p-4 sm:p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Clinic Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g., Al-Shifa Medical Clinic"
                    value={clinicName}
                    onChange={(e) => setClinicName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-medium focus:ring-2 focus:ring-[#009999] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Clinic Phone Number</label>
                  <input
                    type="text"
                    placeholder="e.g., 0305-6802371"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-medium focus:ring-2 focus:ring-[#009999] outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">Clinic Address (multi-line supported for receipts)</label>
                  <textarea
                    rows={2}
                    placeholder="Street, Area, City..."
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-medium focus:ring-2 focus:ring-[#009999] outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-700 mb-1">Receipt Footer Note</label>
                  <input
                    type="text"
                    placeholder="e.g., Have a Nice Day"
                    value={receiptFooter}
                    onChange={(e) => setReceiptFooter(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-medium focus:ring-2 focus:ring-[#009999] outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingClinic}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#0a4a6e] to-[#009999] hover:from-[#073049] hover:to-[#007f7f] text-white font-bold text-sm shadow flex items-center gap-2 disabled:opacity-60"
                >
                  <Save size={16} />
                  {savingClinic ? 'Saving...' : 'Save Clinic Details'}
                </button>
              </div>
            </form>
          </div>

          {/* 2. Multiple Doctors Management Card */}
          <div className="bg-white rounded-2xl shadow-sm border border-teal-100 overflow-hidden">
            <div className="bg-gradient-to-r from-[#0a4a6e] via-[#066d80] to-[#009999] text-white px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 bg-white/15 rounded-lg">
                  <Stethoscope size={17} />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-extrabold">Clinic Doctors & License Numbers</h2>
                  <p className="text-[11px] text-teal-100">
                    Add multiple doctors — switch active doctor anytime from the top bar
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-white/15 text-xs font-bold">
                {doctors.length} {doctors.length === 1 ? 'Doctor' : 'Doctors'}
              </span>
            </div>

            <div className="p-4 sm:p-5 space-y-5">
              {/* Add / Edit Doctor Form */}
              <form
                onSubmit={handleSaveDoctor}
                className="p-4 rounded-2xl bg-[#f3fafb] border border-teal-200/80 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-[#073049]">
                    {editingDrId ? 'Edit Doctor Profile' : 'Add New Doctor'}
                  </h3>
                  {editingDrId && (
                    <button
                      type="button"
                      onClick={resetDrForm}
                      className="text-xs text-slate-500 hover:text-slate-700 flex items-center gap-1 font-semibold"
                    >
                      <X size={13} /> Cancel Edit
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Doctor Name *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g., Dr. Sara Ahmed"
                      value={drName}
                      onChange={(e) => setDrName(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:ring-2 focus:ring-[#009999] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">License / PMDC No.</label>
                    <input
                      type="text"
                      placeholder="e.g., 947956-01-M"
                      value={drLicense}
                      onChange={(e) => setDrLicense(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:ring-2 focus:ring-[#009999] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">Specialty</label>
                    <input
                      type="text"
                      placeholder="e.g., General Physician"
                      value={drSpecialty}
                      onChange={(e) => setDrSpecialty(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:ring-2 focus:ring-[#009999] outline-none"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingDr}
                    className="px-4 py-2 rounded-xl bg-[#009999] hover:bg-[#007f7f] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm"
                  >
                    <Plus size={15} />
                    {editingDrId ? 'Update Doctor' : 'Add Doctor'}
                  </button>
                </div>
              </form>

              {/* Doctors List */}
              <div className="space-y-2.5">
                {doctors.map((dr) => {
                  const isActive = dr.id === activeDoctorId;
                  return (
                    <div
                      key={dr.id}
                      className={`p-3.5 rounded-2xl border-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition ${
                        isActive ? 'border-[#009999] bg-teal-50/40' : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#0a4a6e] to-[#009999] text-white flex items-center justify-center shrink-0">
                          <Stethoscope size={18} />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-extrabold text-sm text-[#0a2e52]">{dr.name}</span>
                            {dr.isDefault && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-teal-100 text-[#073049]">
                                Primary
                              </span>
                            )}
                            {isActive && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                                Active Now
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {dr.specialty || 'General Physician'}
                            {dr.licenseNo ? ` • License/PMDC: ${dr.licenseNo}` : ''}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {!isActive && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveDoctorId(dr.id);
                              toast(`Switched active doctor to ${dr.name}`, 'info');
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-teal-50 hover:bg-teal-100 text-[#008b8b] text-xs font-bold"
                          >
                            Use Now
                          </button>
                        )}
                        {!dr.isDefault && (
                          <button
                            type="button"
                            onClick={() => handleSetDefaultDoctor(dr.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1"
                            title="Set as Primary Doctor"
                          >
                            <Star size={12} /> Primary
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingDrId(dr.id);
                            setDrName(dr.name || '');
                            setDrLicense(dr.licenseNo || '');
                            setDrSpecialty(dr.specialty || '');
                          }}
                          className="p-2 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700"
                          title="Edit Doctor"
                        >
                          <Edit2 size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteDoctor(dr)}
                          className="p-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600"
                          title="Remove Doctor"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
          {/* 3. Section PIN Locks Card (Clinic Admin Control) */}
          <div className="bg-white rounded-2xl shadow-sm border border-teal-100 overflow-hidden">
            <div className="bg-gradient-to-r from-[#0a4a6e] via-[#066d80] to-[#009999] text-white px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 bg-white/15 rounded-lg">
                  <KeyRound size={17} />
                </div>
                <h2 className="text-sm sm:text-base font-extrabold">Section PIN Locks</h2>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                  hasPinSet ? 'bg-emerald-400 text-slate-950' : 'bg-white/20 text-white'
                }`}
              >
                {hasPinSet ? 'PIN Active' : 'No PIN Set'}
              </span>
            </div>

            <form onSubmit={handleSaveSecurityLocks} className="p-4 sm:p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {LOCKABLE_SECTIONS.map((sec) => {
                  const checked = Boolean(lockedTabs[sec.key]);
                  return (
                    <label
                      key={sec.key}
                      className={`flex items-center justify-between gap-3 p-3 rounded-xl border-2 cursor-pointer transition ${
                        checked ? 'border-[#009999] bg-teal-50/50' : 'border-slate-200 hover:bg-slate-50'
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
                          <div className="text-xs sm:text-sm font-bold text-[#0a2e52]">{sec.label}</div>
                          <div className="text-[11px] text-slate-500">{sec.description}</div>
                        </div>
                      </div>
                      <Lock size={14} className={checked ? 'text-[#009999]' : 'text-slate-300'} />
                    </label>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    {hasPinSet ? 'Change PIN (optional)' : 'Set PIN (4–6 digits)'}
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="••••"
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value.replace(/[^0-9]/g, ''))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-bold tracking-[0.25em] focus:ring-2 focus:ring-[#009999] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Confirm PIN
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="••••"
                    value={confirmPin}
                    onChange={(e) => setConfirmPin(e.target.value.replace(/[^0-9]/g, ''))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-bold tracking-[0.25em] focus:ring-2 focus:ring-[#009999] outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                {hasPinSet ? (
                  <button
                    type="button"
                    onClick={handleRemovePin}
                    className="px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold"
                  >
                    Disable PIN Locks
                  </button>
                ) : (
                  <div />
                )}
                <button
                  type="submit"
                  disabled={savingLocks}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#0a4a6e] to-[#009999] hover:from-[#073049] hover:to-[#007f7f] text-white font-bold text-xs sm:text-sm shadow flex items-center gap-2 disabled:opacity-60"
                >
                  <Save size={15} />
                  {savingLocks ? 'Saving...' : 'Save PIN & Lock Settings'}
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* ── RIGHT: SUBSCRIPTION & MODULES SUMMARY (4 cols) ── */}
        <div className="lg:col-span-4 space-y-5">
          <div className="bg-white rounded-2xl shadow-sm border border-teal-100 overflow-hidden">
            <div className="bg-gradient-to-r from-[#073049] via-[#065d71] to-[#009999] text-white p-5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider bg-white/15 px-2.5 py-0.5 rounded-full flex items-center gap-1.5">
                  <ShieldCheck size={13} /> Subscription Plan
                </span>
                <span
                  className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                    expired ? 'bg-rose-500 text-white' : 'bg-emerald-400 text-slate-950'
                  }`}
                >
                  {expired ? 'Expired' : 'Active'}
                </span>
              </div>
              <div className="mt-3">
                <div className="text-3xl font-black">Rs. {monthlyTotal.toLocaleString()}</div>
                <div className="text-xs text-teal-100 mt-0.5">
                  {planInfo.name} Plan • Up to {planInfo.maxDevices} devices at once
                </div>
              </div>
            </div>

            <div className="p-4 sm:p-5 space-y-4">
              <div className="flex items-center justify-between text-xs p-3 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-slate-600 font-semibold flex items-center gap-1.5">
                  <Calendar size={14} className="text-[#009999]" /> Renewal Date
                </span>
                <span dir="ltr" className="font-extrabold text-[#0a2e52]">
                  {clinic?.subscriptionEndDate ? formatDateDDMMMYYYY(clinic.subscriptionEndDate) : 'Active'}
                </span>
              </div>

              <div className="flex items-center justify-between text-xs p-3 rounded-xl bg-slate-50 border border-slate-200">
                <span className="text-slate-600 font-semibold">
                  Registration (Rs. {REGISTRATION_FEE.toLocaleString()})
                </span>
                <span
                  className={`font-extrabold ${
                    clinic?.registrationPaid ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {clinic?.registrationPaid ? 'Paid ✓' : 'Pending'}
                </span>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                  Your Modules
                </div>
                {MODULE_CATALOG.map((mod) => {
                  const enabled = Boolean(clinic?.modules?.[mod.key]);
                  return (
                    <div
                      key={mod.key}
                      className={`p-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                        enabled
                          ? 'bg-teal-50/60 border-teal-200 text-[#073049]'
                          : 'bg-slate-50 border-slate-200 text-slate-400'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {enabled ? (
                          <CheckCircle2 size={15} className="text-[#009999] shrink-0" />
                        ) : (
                          <Lock size={14} className="text-slate-400 shrink-0" />
                        )}
                        <span className="font-bold truncate">{mod.label}</span>
                      </div>
                      <span className="font-bold shrink-0">Rs. {mod.monthlyPrice}/mo</span>
                    </div>
                  );
                })}
              </div>

              <p className="text-[11px] text-slate-500 leading-relaxed pt-1">
                To add or remove modules, or renew your clinic subscription, contact your Medivora administrator.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
