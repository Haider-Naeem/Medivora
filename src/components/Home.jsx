// src/components/Home.jsx
import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Plus, X, Calculator, Package, Download, TrendingUp,
  DollarSign, Wallet, FileText, Activity, Menu, ChevronDown,
  BarChart3, Receipt, User, Stethoscope, Heart, Droplets,
  Thermometer, Trash2, Search, Calendar, CheckCircle2, ShieldCheck
} from 'lucide-react';
import AddMedicineForm from './AddMedicineForm';
import { exportToCSV as exportRecordsToCSV, calculateRecordTotals } from '../utils/calculations';
import { addDoc, setDoc, getDoc, clinicCollection, clinicDoc } from '../utils/firebase';
import { useAuth } from '../context/AuthContext';
import { useDialog } from '../context/DialogContext';
import ReceiptModal, { cleanMedicineNameOnly } from './ReceiptModal';
import DateInput from './DateInput';
import { deductBatchesFEFO } from '../utils/batchUtils';
import { formatDateDDMMMYYYY } from '../utils/dateUtils';
import { trackClinicUsage } from '../utils/usageTracker';

const getCurrentDate = () =>
  new Date().toLocaleDateString('en-CA', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });

// ── Nav items config ──────────────────────────────────────────────────────────
const NAV_ITEMS = [
  { key: 'inventory', label: 'Inventory', icon: Package, color: 'bg-purple-600 hover:bg-purple-700' },
  { key: 'patientRecords', label: 'Patient Records', icon: Calculator, color: 'bg-blue-600 hover:bg-blue-700' },
  { key: 'dailyRecords', label: 'Daily Records', icon: Calculator, color: 'bg-green-600 hover:bg-green-700' },
  { key: 'expense', label: 'Expense', icon: Wallet, color: 'bg-orange-600 hover:bg-orange-700' },
  { key: 'financials', label: 'Financials', icon: BarChart3, color: 'bg-emerald-600 hover:bg-emerald-700' },
  { key: 'billing', label: 'Billing', icon: Receipt, color: 'bg-cyan-600 hover:bg-cyan-700' },
  { key: 'insurance', label: 'Insurance', icon: FileText, color: 'bg-teal-600 hover:bg-teal-700' },
  { key: 'tbPatients', label: 'TB Patients', icon: Activity, color: 'bg-rose-600 hover:bg-rose-700' },
];

// ── Navigation Component ──────────────────────────────────────────────────────
function Navigation({ setCurrentPage }) {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef(null);

  // Close when clicking outside
  useEffect(() => {
    const handler = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleNav = (key) => {
    setCurrentPage(key);
    setIsOpen(false);
  };

  return (
    <div className="relative" ref={menuRef}>
      {/* Toggle Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-3.5 py-2 sm:px-4 sm:py-2.5 rounded-xl font-semibold shadow transition-all active:scale-95"
        title="Navigation Menu"
      >
        <Menu size={18} />
        <span className="hidden sm:inline text-xs font-bold uppercase tracking-wider">Menu</span>
        <ChevronDown
          size={16}
          className={`transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {/* Dropdown Menu */}
      {isOpen && (
        <div className="absolute right-0 top-full mt-2 w-52 bg-white rounded-2xl shadow-2xl border border-gray-100 overflow-hidden z-50 animate-in fade-in zoom-in-95 duration-100">
          <div className="p-1.5">
            {NAV_ITEMS.map(({ key, label, icon: Icon, color }) => (
              <button
                key={key}
                onClick={() => handleNav(key)}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-gray-50 transition-colors text-left group"
              >
                <span className={`${color.split(' ')[0]} p-1.5 rounded-lg`}>
                  <Icon size={14} className="text-white" />
                </span>
                <span className="text-sm font-medium text-gray-700 group-hover:text-gray-900">
                  {label}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── StatsCard ─────────────────────────────────────────────────────────────────
function StatsCard({ title, value, isCurrency = false, icon: Icon, color = 'purple' }) {
  const colorClasses = {
    purple: 'from-purple-600 to-indigo-600',
    blue: 'from-blue-600 to-cyan-600',
    green: 'from-green-600 to-emerald-600',
    orange: 'from-orange-600 to-red-600',
    emerald: 'from-emerald-600 to-teal-600',
  };

  return (
    <div
      className={`bg-gradient-to-r ${colorClasses[color] || colorClasses.purple} rounded-xl shadow-md p-3.5 sm:p-4 text-white transition-all relative overflow-hidden`}
    >
      <div className="absolute inset-0 opacity-10 pointer-events-none">
        <div className="absolute -right-4 -top-4 w-20 h-20 bg-white rounded-full" />
        <div className="absolute -left-2 -bottom-2 w-16 h-16 bg-white rounded-full" />
      </div>
      <div className="relative z-10">
        <div className="flex justify-between items-start mb-1.5">
          <p className="text-white/80 text-xs sm:text-sm font-medium">{title}</p>
          {Icon && <Icon size={18} className="text-white/60" />}
        </div>
        <p className="text-xl sm:text-2xl font-bold mt-0.5">
          {isCurrency && '₨'}
          {isCurrency
            ? typeof value === 'number' ? value.toFixed(0) : value
            : value}
        </p>
      </div>
    </div>
  );
}

// ── Home ──────────────────────────────────────────────────────────────────────
export default function Home({
  setCurrentPage,
  inventory,
  setInventory,
  records,
  setRecords,
  overallTotals,
}) {
  const { clinicId, clinic, activeDoctor } = useAuth();
  const { showAlert, toast } = useDialog();
  const [currentRecord, setCurrentRecord] = useState({
    patientName: '',
    age: '',
    gender: 'Male',
    diagnosis: '',
    date: getCurrentDate(),
    medicines: [],
    doctorFees: '0',
    totalCashCollected: '0',
    bloodPressure: '',
    glucose: '',
    temperature: '',
    pulse: '',
  });

  // Patient Name Autocomplete
  const [showSuggestions, setShowSuggestions] = useState(false);
  const inputRef = useRef(null);

  // Left Column Scroll Container Ref (for desktop synchronized scroll)
  const leftColRef = useRef(null);

  // Receipt Modal State (for Save & Print Bill)
  const [receiptModalData, setReceiptModalData] = useState(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);

  const patientSuggestions = useMemo(() => {
    const nameMap = new Map();
    records.forEach((record) => {
      const name = record.patientName?.trim();
      if (!name) return;
      if (!nameMap.has(name)) {
        nameMap.set(name, {
          count: 1,
          lastVisit: record.date,
        });
      } else {
        const existing = nameMap.get(name);
        nameMap.set(name, {
          count: existing.count + 1,
          lastVisit:
            new Date(record.date) > new Date(existing.lastVisit)
              ? record.date
              : existing.lastVisit,
        });
      }
    });
    return Array.from(nameMap.entries())
      .map(([name, data]) => ({ name, ...data }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }, [records]);

  const [filteredSuggestions, setFilteredSuggestions] = useState([]);

  const handlePatientNameChange = (e) => {
    const value = e.target.value;
    setCurrentRecord((prev) => ({ ...prev, patientName: value }));
    if (value.trim() === '') {
      setFilteredSuggestions([]);
      setShowSuggestions(false);
      return;
    }
    const filtered = patientSuggestions.filter((item) =>
      item.name.toLowerCase().includes(value.toLowerCase())
    );
    setFilteredSuggestions(filtered);
    setShowSuggestions(true);
  };

  const selectPatient = (item) => {
    setCurrentRecord((prev) => ({
      ...prev,
      patientName: item.name,
    }));
    setShowSuggestions(false);
    setFilteredSuggestions([]);
  };

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (inputRef.current && !inputRef.current.contains(event.target)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Natural page scroll inside AppShell with sticky OPD Billing on desktop

  const resetForm = () => {
    setCurrentRecord({
      patientName: '',
      age: '',
      gender: 'Male',
      diagnosis: '',
      date: getCurrentDate(),
      medicines: [],
      doctorFees: '0',
      totalCashCollected: '0',
      bloodPressure: '',
      glucose: '',
      temperature: '',
      pulse: '',
    });
    setShowSuggestions(false);
    setFilteredSuggestions([]);
  };

  const medicineTotalAmount = currentRecord.medicines.reduce(
    (sum, m) => sum + (m.medicineTotal || 0),
    0
  );

  const calculatedDoctorFees = () => {
    const cash = parseFloat(currentRecord.totalCashCollected || 0);
    const fees = cash - medicineTotalAmount;
    return fees >= 0 ? fees : 0;
  };

  useEffect(() => {
    const fees = calculatedDoctorFees();
    setCurrentRecord((prev) => ({ ...prev, doctorFees: fees.toFixed(2) }));
  }, [currentRecord.totalCashCollected, medicineTotalAmount]);

  // Save Record (Multi-tenant clinic scoped + Custom Dialogs)
  const saveRecord = async (andPrint = false) => {
    try {
      if (!currentRecord.patientName.trim()) {
        return showAlert({ title: 'Required', message: 'Patient name is required.', type: 'warning' });
      }
      if (!currentRecord.diagnosis.trim()) {
        return showAlert({ title: 'Required', message: 'Diagnosis is required.', type: 'warning' });
      }
      if (!currentRecord.date) {
        return showAlert({ title: 'Required', message: 'Please select a valid date.', type: 'warning' });
      }

      const doctorFees = parseFloat(currentRecord.doctorFees || 0);
      const cashCollected = parseFloat(currentRecord.totalCashCollected || 0);

      if (isNaN(doctorFees)) {
        return showAlert({ title: 'Invalid Fee', message: 'Enter a valid doctor fee.', type: 'warning' });
      }
      if (isNaN(cashCollected)) {
        return showAlert({ title: 'Invalid Cash', message: 'Enter a valid cash collected amount.', type: 'warning' });
      }
      if (currentRecord.medicines.length === 0 && doctorFees === 0) {
        return showAlert({ title: 'Empty Record', message: 'Add at least one medicine or non-zero doctor fees.', type: 'warning' });
      }
      if (cashCollected < medicineTotalAmount) {
        return showAlert({
          title: 'Insufficient Cash',
          message: `Cash collected (Rs. ${cashCollected.toFixed(2)}) is less than medicine total (Rs. ${medicineTotalAmount.toFixed(2)}).`,
          type: 'warning',
        });
      }

      // Check Inventory Stock
      for (const med of currentRecord.medicines) {
        const invMed = inventory.find((m) => m.id === med.medicineId);
        if (!invMed) {
          return showAlert({ title: 'Missing Medicine', message: 'Medicine not found in inventory.', type: 'error' });
        }
        const totalUsed = currentRecord.medicines
          .filter((m) => m.medicineId === med.medicineId)
          .reduce((sum, m) => sum + m.quantity, 0);
        if (invMed.totalUnits < totalUsed) {
          return showAlert({
            title: 'Not Enough Stock',
            message: `Not enough stock for ${invMed.name}. Available: ${invMed.totalUnits}, Required: ${totalUsed}.`,
            type: 'warning',
          });
        }
      }

      const newRecord = {
        ...currentRecord,
        age: currentRecord.age || '',
        gender: currentRecord.gender || 'Male',
        doctorName: activeDoctor?.name || clinic?.doctorName || '',
        doctorLicense: activeDoctor?.licenseNo || clinic?.licenseNumber || '',
        doctorFees: doctorFees.toFixed(2),
        totalCashCollected: cashCollected.toFixed(2),
        createdAt: new Date().toISOString(),
        bloodPressure: currentRecord.bloodPressure || 'Not recorded',
        glucose: currentRecord.glucose || 'Not recorded',
        temperature: currentRecord.temperature || 'Not recorded',
        pulse: currentRecord.pulse || 'Not recorded',
      };

      // Deduct inventory locally (FEFO batch-aware)
      const updatedInventory = [...inventory];
      const medicineItemsMap = new Map();
      for (const med of newRecord.medicines) {
        if (!medicineItemsMap.has(med.medicineId)) {
          medicineItemsMap.set(med.medicineId, []);
        }
        medicineItemsMap.get(med.medicineId).push({
          batchId: med.batchId,
          quantity: med.quantity,
        });
      }
      for (const [medicineId, itemsForMed] of medicineItemsMap) {
        const idx = updatedInventory.findIndex((m) => m.id === medicineId);
        if (idx !== -1) {
          const updatedFields = deductBatchesFEFO(updatedInventory[idx], itemsForMed);
          updatedInventory[idx] = {
            ...updatedInventory[idx],
            ...updatedFields,
          };
        }
      }

      // Firestore writes scoped to clinicId
      const docRef = await addDoc(clinicCollection(clinicId, 'patientRecords'), newRecord);
      const recordWithId = { ...newRecord, id: docRef.id };
      await setDoc(clinicDoc(clinicId, 'patientRecords', docRef.id), { id: docRef.id }, { merge: true });

      const batchWrites = Array.from(medicineItemsMap.entries()).map(async ([medicineId, itemsForMed]) => {
        const medRef = clinicDoc(clinicId, 'medicines', medicineId);
        const snap = await getDoc(medRef);
        if (!snap.exists()) return;
        const fresh = snap.data();
        const updatedFields = deductBatchesFEFO(fresh, itemsForMed);
        return setDoc(medRef, updatedFields, { merge: true });
      });
      await Promise.all(batchWrites);
      trackClinicUsage(clinicId, {
        reads: medicineItemsMap.size,
        writes: 2 + medicineItemsMap.size,
      });

      setRecords((prev) => [...prev, recordWithId]);
      setInventory(updatedInventory);

      if (andPrint) {
        const printItems = (newRecord.medicines || []).map((m) => {
          const qty = parseInt(m.quantity, 10) || 1;
          const discPct = parseFloat(m.discount) || 0;
          const rate = parseFloat(m.retailRate || m.pricePerUnit || m.finalPrice) || 0;
          const amt = parseFloat(m.medicineTotal !== undefined ? m.medicineTotal : (rate * qty) * (1 - discPct / 100)) || 0;
          return {
            name: cleanMedicineNameOnly(m.medicine || m.fullName || m.name),
            quantity: qty,
            pricePerUnit: rate,
            discountPercent: discPct,
            total: Math.max(0, amt),
          };
        });

        setReceiptModalData({
          patientName: newRecord.patientName,
          date: newRecord.date,
          items: printItems,
          doctorFee: doctorFees,
          billDiscount: 0,
        });
        setShowReceiptModal(true);
      } else {
        toast(
          `Record saved! Meds: Rs. ${medicineTotalAmount.toFixed(0)} • Fee: Rs. ${doctorFees.toFixed(0)}`,
          'success'
        );
      }
      resetForm();
    } catch (error) {
      console.error('Error saving record:', error);
      showAlert({ title: 'Save Failed', message: 'Failed to save: ' + error.message, type: 'error' });
    }
  };

  const totalMedicineDiscounts = useMemo(() => {
    return currentRecord.medicines.reduce((sum, m) => {
      const qty = parseInt(m.quantity, 10) || 1;
      const rate = parseFloat(m.retailRate || m.pricePerUnit || 0);
      const discPct = parseFloat(m.discount) || 0;
      const discAmt = (rate * qty) * (discPct / 100);
      return sum + (discAmt > 0 ? discAmt : 0);
    }, 0);
  }, [currentRecord.medicines]);

  // Net total grand payable amount
  const grandPayableAmount = useMemo(() => {
    const cash = parseFloat(currentRecord.totalCashCollected || 0);
    if (cash > 0) return cash;
    return medicineTotalAmount + parseFloat(currentRecord.doctorFees || 0);
  }, [currentRecord.totalCashCollected, medicineTotalAmount, currentRecord.doctorFees]);

  // Enhanced overall totals across all patient records (Medical Only)
  const enhancedOverallTotals = useMemo(() => {
    let medicineCost = 0;
    let medicineSale = 0;
    let doctorFees = 0;
    records.forEach((record) => {
      const totals = calculateRecordTotals(record);
      medicineCost += totals.medicineCost || 0;
      medicineSale += totals.medicineSale || 0;
      doctorFees += parseFloat(record.doctorFees || 0);
    });
    const medicineProfit = medicineSale - medicineCost;
    const totalProfit = medicineProfit + doctorFees;
    return { medicineCost, medicineProfit, doctorFees, totalProfit };
  }, [records]);

  // Overall summary card with 4 stat cards (matching Image 2)
  const renderOverallSummary = () => {
    if (records.length === 0) return null;
    return (
      <div className="bg-white rounded-2xl border border-teal-100 shadow-sm overflow-hidden">
        <div className="bg-gradient-to-r from-[#0a4a6e] via-[#066d80] to-[#009999] text-white px-4 py-3 sm:px-5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="p-1.5 bg-white/15 rounded-lg">
              <BarChart3 size={16} />
            </div>
            <h2 className="text-xs sm:text-sm font-bold tracking-wide text-white">
              Overall Summary (Medical Only)
            </h2>
          </div>
          <button
            onClick={() => exportRecordsToCSV(records, clinic?.clinicName)}
            className="bg-white/15 hover:bg-white/25 text-white border border-white/20 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition active:scale-95 shadow-sm"
          >
            <Download size={14} />
            <span>Export to CSV</span>
          </button>
        </div>

        <div className="p-3.5 sm:p-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <StatsCard title="Medicine Cost" value={enhancedOverallTotals.medicineCost} isCurrency icon={Package} color="orange" />
            <StatsCard title="Medicine Profit" value={enhancedOverallTotals.medicineProfit} isCurrency icon={TrendingUp} color="emerald" />
            <StatsCard title="Doctor Fees" value={enhancedOverallTotals.doctorFees} isCurrency icon={Calculator} color="blue" />
            <StatsCard title="Total Profit" value={enhancedOverallTotals.totalProfit} isCurrency icon={DollarSign} color="purple" />
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="w-full p-3 sm:p-4 lg:p-5 text-slate-800">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-start">
        {/* ════ LEFT COLUMN (8 cols): Clinical Workflow ════ */}
        <div
          ref={leftColRef}
          className="lg:col-span-8 space-y-4 pb-2 lg:pb-8"
        >
          {/* 1. PATIENT REGISTRATION (Medivora Teal Header matching Image 2) */}
          <div className="bg-white rounded-2xl border border-teal-100 shadow-sm relative">
            <div className="bg-gradient-to-r from-[#0a4a6e] via-[#066d80] to-[#009999] text-white rounded-t-2xl px-4 py-3 sm:px-5 flex justify-between items-center">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-white/15 rounded-lg">
                  <User size={16} />
                </div>
                <h2 className="text-xs sm:text-sm font-bold tracking-wide text-white">
                  Patient Registration
                </h2>
              </div>
              <button
                type="button"
                onClick={resetForm}
                className="bg-white/15 hover:bg-white/25 text-white border border-white/20 px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition active:scale-95"
                title="Clear and reset form"
              >
                <X size={13} /> Clear Form
              </button>
            </div>

            <div className="p-3.5 sm:p-5 rounded-b-2xl">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                {/* Patient Name with autocomplete */}
                <div className="sm:col-span-8 relative" ref={inputRef}>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Patient Name <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400">
                      <User size={15} />
                    </div>
                    <input
                      type="text"
                      placeholder="Type or select patient name..."
                      value={currentRecord.patientName}
                      onChange={handlePatientNameChange}
                      onFocus={() => {
                        if (patientSuggestions.length > 0) setShowSuggestions(true);
                      }}
                      className="w-full pl-9 pr-3.5 py-2.5 border border-slate-300 rounded-xl focus:ring-2 focus:ring-[#009999] focus:border-[#009999] outline-none text-sm font-medium bg-slate-50/50 focus:bg-white transition"
                    />
                  </div>
                  {showSuggestions && (
                    <ul className="absolute z-50 w-full mt-1 bg-white border border-teal-200 rounded-xl shadow-2xl max-h-56 overflow-y-auto divide-y divide-gray-100">
                      {filteredSuggestions.length > 0 ? (
                        filteredSuggestions.map((item, index) => (
                          <li
                            key={index}
                            className="px-4 py-2.5 hover:bg-teal-50 cursor-pointer transition-colors flex justify-between items-center text-gray-800"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              selectPatient(item);
                            }}
                          >
                            <span className="font-semibold text-sm">{item.name}</span>
                            <span dir="ltr" className="text-xs text-gray-500">
                              {item.count > 1 ? `${item.count}x • ` : ''}
                              {formatDateDDMMMYYYY(item.lastVisit)}
                            </span>
                          </li>
                        ))
                      ) : currentRecord.patientName.trim().length > 1 ? (
                        <li className="px-4 py-3 text-xs text-gray-500 italic">
                          New patient – will be registered automatically
                        </li>
                      ) : null}
                    </ul>
                  )}
                </div>

                {/* Record Date (Strict LTR DD-MMM-YYYY e.g. 26-Dec-2026) */}
                <div className="sm:col-span-4">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Record Date <span className="text-red-500">*</span>
                  </label>
                  <DateInput
                    value={currentRecord.date || getCurrentDate()}
                    onChange={(e) => setCurrentRecord({ ...currentRecord, date: e.target.value })}
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl focus-within:ring-2 focus-within:ring-[#009999] focus-within:border-[#009999] text-sm bg-slate-50/50 hover:bg-white transition"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* 2. DIAGNOSIS & CLINICAL NOTES */}
          <div className="bg-white rounded-2xl border border-teal-100 shadow-sm relative">
            <div className="bg-gradient-to-r from-[#0a4a6e] via-[#066d80] to-[#009999] text-white rounded-t-2xl px-4 py-3 sm:px-5 flex justify-between items-center">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-white/15 rounded-lg">
                  <Stethoscope size={16} />
                </div>
                <h2 className="text-xs sm:text-sm font-bold tracking-wide text-white">
                  Diagnosis & Clinical Notes <span className="text-rose-300">*</span>
                </h2>
              </div>
            </div>

            <div className="p-3.5 sm:p-5 rounded-b-2xl">
              <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
                <span className="text-[11px] font-semibold text-slate-400 mr-1">Quick tags:</span>
                {['Viral Fever', 'Hypertension', 'Type 2 DM', 'URI / Cough', 'Gastritis'].map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => {
                      setCurrentRecord((prev) => ({
                        ...prev,
                        diagnosis: prev.diagnosis.trim() ? `${prev.diagnosis.trim()}, ${tag}` : tag,
                      }));
                    }}
                    className="text-[11px] font-semibold bg-teal-50/70 hover:bg-teal-100 text-[#073049] px-2.5 py-1 rounded-lg border border-teal-200/70 transition active:scale-95"
                  >
                    + {tag}
                  </button>
                ))}
              </div>

              <textarea
                rows={2}
                placeholder="Enter clinical assessment, symptoms and diagnosis..."
                value={currentRecord.diagnosis}
                onChange={(e) => setCurrentRecord({ ...currentRecord, diagnosis: e.target.value })}
                className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl focus:ring-2 focus:ring-[#009999] focus:border-[#009999] outline-none text-sm font-medium bg-slate-50/50 focus:bg-white transition"
              />
            </div>
          </div>

          {/* 3. VITAL SIGNS MEASUREMENT */}
          <div className="bg-white rounded-2xl border border-teal-100 shadow-sm relative">
            <div className="bg-gradient-to-r from-[#0a4a6e] via-[#066d80] to-[#009999] text-white rounded-t-2xl px-4 py-3 sm:px-5 flex justify-between items-center">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-white/15 rounded-lg">
                  <Activity size={16} />
                </div>
                <h2 className="text-xs sm:text-sm font-bold tracking-wide text-white">
                  Vital Signs Measurement
                </h2>
              </div>
            </div>

            <div className="p-3.5 sm:p-5 rounded-b-2xl">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
                {/* Blood Pressure */}
                <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-3 focus-within:border-[#009999] focus-within:bg-white transition">
                  <div className="flex items-center gap-1.5 mb-1">
                    <Heart size={14} className="text-sky-600" />
                    <label className="text-[11px] font-bold text-slate-700">Blood Pressure</label>
                  </div>
                  <input
                    type="text"
                    placeholder="120/80"
                    value={currentRecord.bloodPressure}
                    onChange={(e) => setCurrentRecord({ ...currentRecord, bloodPressure: e.target.value })}
                    className="w-full bg-transparent outline-none font-extrabold text-base text-[#0a2e52]"
                  />
                  <p className="text-[10px] text-slate-400 mt-0.5">mmHg</p>
                </div>

                {/* Glucose */}
                <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-3 focus-within:border-[#009999] focus-within:bg-white transition">
                  <div className="flex items-center gap-1.5 mb-1">
                    <Droplets size={14} className="text-rose-500" />
                    <label className="text-[11px] font-bold text-slate-700">Glucose</label>
                  </div>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="110"
                    value={currentRecord.glucose}
                    onChange={(e) => {
                      const val = e.target.value.replace(/[^0-9.]/g, '');
                      if ((val.match(/\./g) || []).length <= 1) {
                        setCurrentRecord({ ...currentRecord, glucose: val });
                      }
                    }}
                    className="w-full bg-transparent outline-none font-extrabold text-base text-[#0a2e52]"
                  />
                  <p className="text-[10px] text-slate-400 mt-0.5">mg/dL</p>
                </div>

                {/* Temperature */}
                <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-3 focus-within:border-[#009999] focus-within:bg-white transition">
                  <div className="flex items-center gap-1.5 mb-1">
                    <Thermometer size={14} className="text-amber-500" />
                    <label className="text-[11px] font-bold text-slate-700">Temperature</label>
                  </div>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="98.6"
                    value={currentRecord.temperature}
                    onChange={(e) => {
                      const val = e.target.value.replace(/[^0-9.]/g, '');
                      if ((val.match(/\./g) || []).length <= 1) {
                        setCurrentRecord({ ...currentRecord, temperature: val });
                      }
                    }}
                    className="w-full bg-transparent outline-none font-extrabold text-base text-[#0a2e52]"
                  />
                  <p className="text-[10px] text-slate-400 mt-0.5">°F</p>
                </div>

                {/* Pulse / SpO2 */}
                <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-3 focus-within:border-[#009999] focus-within:bg-white transition">
                  <div className="flex items-center gap-1.5 mb-1">
                    <Activity size={14} className="text-[#009999]" />
                    <label className="text-[11px] font-bold text-slate-700">Pulse / SpO2</label>
                  </div>
                  <input
                    type="text"
                    placeholder="78 / 98%"
                    value={currentRecord.pulse}
                    onChange={(e) => setCurrentRecord({ ...currentRecord, pulse: e.target.value })}
                    className="w-full bg-transparent outline-none font-extrabold text-base text-[#0a2e52]"
                  />
                  <p className="text-[10px] text-slate-400 mt-0.5">bpm / % Oxygen</p>
                </div>
              </div>
            </div>
          </div>

          {/* 4. MEDICINE */}
          <div className="bg-white rounded-2xl border border-teal-100 shadow-sm relative">
            <div className="bg-gradient-to-r from-[#0a4a6e] via-[#066d80] to-[#009999] text-white rounded-t-2xl px-4 py-3 sm:px-5 flex flex-wrap justify-between items-center gap-2">
              <div className="flex items-center gap-2">
                <div className="p-1.5 bg-white/15 rounded-lg">
                  <Package size={16} />
                </div>
                <h2 className="text-xs sm:text-sm font-bold tracking-wide text-white">
                  Medicine
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-white bg-white/15 border border-white/25 px-2.5 py-1 rounded-lg">
                  MEDS TOTAL: Rs. {medicineTotalAmount.toFixed(2)}
                </span>
                <span className="text-xs font-bold text-teal-100 bg-black/20 px-2.5 py-1 rounded-lg">
                  {currentRecord.medicines.length} {currentRecord.medicines.length === 1 ? 'item' : 'items'}
                </span>
              </div>
            </div>

            <div className="p-3.5 sm:p-5 rounded-b-2xl">
              <AddMedicineForm
                inventory={inventory}
                setInventory={setInventory}
                currentRecord={currentRecord}
                setCurrentRecord={setCurrentRecord}
              />
            </div>
          </div>

          {/* 5. OVERALL SUMMARY (Desktop) */}
          <div className="hidden lg:block">{renderOverallSummary()}</div>
        </div>

        {/* ════ RIGHT COLUMN (4 cols): OPD Billing Summary (Sticky on Desktop, Matching Image 2) ════ */}
        <div className="lg:col-span-4 space-y-4 lg:sticky lg:top-20">
          <div className="bg-white rounded-2xl border border-teal-100 shadow-md overflow-hidden">
            <div className="bg-gradient-to-r from-[#0a4a6e] via-[#066d80] to-[#00a6a6] text-white p-4 sm:p-5">
              <div className="flex items-center gap-2 text-xs font-bold text-teal-100 mb-2">
                <Receipt size={15} />
                <span>OPD Billing Summary</span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-black tracking-tight text-white">
                  Rs. {grandPayableAmount.toFixed(2)}
                </span>
                <span className="text-xs text-teal-100/80 font-semibold">(Total)</span>
              </div>
            </div>

            <div className="p-4 sm:p-5 space-y-4">
              {/* Total Cash Collected Input */}
              <div className="border-2 border-teal-200 bg-[#f4fbfc] rounded-xl p-3 focus-within:border-[#009999] focus-within:bg-white transition">
                <label className="block text-[11px] font-bold text-slate-600 mb-1">
                  Total Cash Collected (Rs.) <span className="text-red-500">*</span>
                </label>
                <div className="flex items-center text-2xl font-black text-[#0a2e52]">
                  <span className="text-slate-400 mr-1.5 font-semibold text-lg">Rs.</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="0.00"
                    value={currentRecord.totalCashCollected}
                    onChange={(e) => {
                      const val = e.target.value.replace(/[^0-9.]/g, '');
                      if ((val.match(/\./g) || []).length <= 1) {
                        setCurrentRecord({ ...currentRecord, totalCashCollected: val });
                      }
                    }}
                    className="w-full bg-transparent outline-none font-black text-2xl text-[#0a2e52]"
                  />
                </div>
              </div>

              {/* 4 Financial Stat Cards (2x2 Grid) */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <p className="text-[11px] font-bold text-slate-500">Medicine Total</p>
                  <p className="text-base sm:text-lg font-black text-[#0a2e52] mt-0.5">
                    Rs. {medicineTotalAmount.toFixed(2)}
                  </p>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <div className="flex justify-between items-center">
                    <p className="text-[11px] font-bold text-slate-500">Doctor Fee</p>
                    <span className="text-[9px] font-bold bg-teal-100 text-[#073049] px-1.5 py-0.5 rounded">Auto</span>
                  </div>
                  <p className="text-base sm:text-lg font-black text-[#0a4a6e] mt-0.5">
                    Rs. {calculatedDoctorFees().toFixed(2)}
                  </p>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <p className="text-[11px] font-bold text-slate-500">Total Discount</p>
                  <p className="text-base sm:text-lg font-black text-amber-600 mt-0.5">
                    Rs. {totalMedicineDiscounts.toFixed(2)}
                  </p>
                </div>

                <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3">
                  <p className="text-[11px] font-bold text-emerald-800">Balance / Change</p>
                  <p className="text-base sm:text-lg font-black text-emerald-700 mt-0.5">
                    Rs. {(parseFloat(currentRecord.totalCashCollected || 0) - medicineTotalAmount).toFixed(2)}
                  </p>
                </div>
              </div>

              {/* Action Buttons (Teal Save & Print matching Image 2) */}
              <div className="space-y-2.5 pt-1">
                <button
                  onClick={() => saveRecord(true)}
                  disabled={!currentRecord.patientName.trim() || !currentRecord.diagnosis.trim()}
                  className="w-full bg-gradient-to-r from-[#009999] to-[#00a8a8] hover:from-[#008282] hover:to-[#009090] text-white font-bold py-3.5 px-4 rounded-xl shadow-md shadow-teal-600/20 flex items-center justify-center gap-2 transition active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Receipt size={18} />
                  <span>Save & Print Bill</span>
                </button>

                <button
                  onClick={() => saveRecord(false)}
                  disabled={!currentRecord.patientName.trim() || !currentRecord.diagnosis.trim()}
                  className="w-full bg-slate-200 hover:bg-slate-300 text-[#0a2e52] font-bold py-3 px-4 rounded-xl shadow-xs flex items-center justify-center gap-2 transition active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <Calculator size={18} />
                  <span>Save Record Only</span>
                </button>
              </div>
            </div>
          </div>

          {/* 5. OVERALL SUMMARY (Mobile Only) */}
          <div className="block lg:hidden pb-8">{renderOverallSummary()}</div>
        </div>
      </div>

      {/* ── 80mm Thermal Receipt Modal ── */}
      {showReceiptModal && receiptModalData && (
        <ReceiptModal
          isOpen={showReceiptModal}
          onClose={() => setShowReceiptModal(false)}
          patientName={receiptModalData.patientName}
          date={receiptModalData.date}
          items={receiptModalData.items}
          doctorFee={receiptModalData.doctorFee}
          billDiscount={receiptModalData.billDiscount}
        />
      )}
    </div>
  );
}