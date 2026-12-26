// src/components/Inventory.jsx
import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Plus, Trash2, Download, Package, Edit2, X, Search, Home,
  ArrowUpDown, MapPin, Camera, Calendar, AlertTriangle,
  ChevronDown, ChevronUp, Layers, Lock,
} from 'lucide-react';
import {
  setDoc, addDoc, getDocs, deleteDoc, clinicCollection, clinicDoc,
} from '../utils/firebase';
import { useAuth } from '../context/AuthContext';
import { useDialog } from '../context/DialogContext';
import { isFeatureAllowedForClinic } from '../utils/pricing';
import { trackClinicUsage } from '../utils/usageTracker';
import MedicineScannerModal from './MedicineScannerModal';
import {
  normalizeBatches,
  sortBatchesFEFO,
  mergeOrAddBatch,
  computeMedicineSummaryFromBatches,
  getExpiryStatus,
  formatExpiryLabel,
  normalizeExpiryDate,
  calculateInventoryBatchTotals,
} from '../utils/batchUtils';

// ---------------------------------------------------------------
// SummaryCard
// ---------------------------------------------------------------
const SummaryCard = ({ title, value, icon, bgColor, onClick, active }) => (
  <div
    onClick={onClick}
    className={`${bgColor} rounded-2xl p-5 shadow-sm border border-teal-100/80 transition ${
      onClick ? 'cursor-pointer hover:shadow-md' : ''
    } ${active ? 'ring-2 ring-[#009999]' : ''}`}
  >
    <div className="flex items-center justify-between">
      <div>
        <p className="text-xs font-bold text-slate-600 uppercase tracking-wider mb-1">{title}</p>
        <p className="text-2xl font-extrabold text-[#0a2e52]">{value}</p>
      </div>
      <div className="text-3xl">{icon}</div>
    </div>
  </div>
);

const EMPTY_MEDICINE = {
  name: '',
  strength: '',
  salt: '',
  type: 'Tablet',
  shelf: '',
  batchNumber: '',
  expiryDate: '',
  mfgDate: '',
  packPurchaseRate: 0,
  packRetailRate: 0,
  unitsPerPack: 1,
  initialPacks: 0,
  initialLooseUnits: 0,
};

export default function Inventory({
  inventory: propInventory,
  setInventory: setPropInventory,
  setCurrentPage,
}) {
  const { clinicId, clinic } = useAuth();
  const { showAlert, showConfirm, toast } = useDialog();
  const hasAiScanner = isFeatureAllowedForClinic(clinic, 'aiScanner');

  const handleOpenScanner = () => {
    if (!hasAiScanner) {
      showAlert({
        title: 'AI Camera Scanner Add-On (Rs. 500/mo)',
        message:
          'Real-time AI Camera Medicine Scanning is an optional add-on module (Rs. 500 / month).\n\nContact your Medivora administrator to enable AI Scanner for your clinic—it unlocks immediately once approved!',
        type: 'info',
      });
      return;
    }
    setShowScanner(true);
  };
  // -------------------------------------------------------------
  // UI state
  // -------------------------------------------------------------
  const [showAddMedicine, setShowAddMedicine] = useState(false);
  const [showScanner, setShowScanner] = useState(false);
  const [editingMedicine, setEditingMedicine] = useState(null);
  const [inventorySearch, setInventorySearch] = useState('');
  const [expiryFilter, setExpiryFilter] = useState('all'); // 'all' | 'expired' | 'expiring_soon' | 'low_stock'
  const [sortConfig, setSortConfig] = useState({ key: null, direction: 'asc' });
  const [expandedMedIds, setExpandedMedIds] = useState({});

  const [newMedicine, setNewMedicine] = useState(EMPTY_MEDICINE);

  // Shelf autocomplete state
  const [showShelfSuggestions, setShowShelfSuggestions] = useState(false);
  const shelfInputRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (shelfInputRef.current && !shelfInputRef.current.contains(event.target)) {
        setShowShelfSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Unique shelves from existing medicines (sorted by frequency, then alphabetically)
  const shelfSuggestions = useMemo(() => {
    const shelfMap = new Map();
    propInventory
      .filter((m) => !m.isDeleted && m.shelf && m.shelf.trim())
      .forEach((m) => {
        const label = m.shelf.trim();
        const key = label.toLowerCase();
        if (shelfMap.has(key)) {
          shelfMap.get(key).count += 1;
        } else {
          shelfMap.set(key, { label, count: 1 });
        }
      });
    return Array.from(shelfMap.values()).sort(
      (a, b) => b.count - a.count || a.label.localeCompare(b.label)
    );
  }, [propInventory]);

  const filteredShelfSuggestions = useMemo(() => {
    const query = (newMedicine.shelf || '').trim().toLowerCase();
    if (!query) return shelfSuggestions;
    return shelfSuggestions.filter((s) => s.label.toLowerCase().includes(query));
  }, [shelfSuggestions, newMedicine.shelf]);

  // Detect if adding a medicine that already exists (for 2nd / 3rd shipment batch management)
  const matchedExistingMedicine = useMemo(() => {
    if (editingMedicine) return null;
    const n = (newMedicine.name || '').trim().toLowerCase();
    const s = (newMedicine.strength || '').trim().toLowerCase();
    if (!n || !s) return null;
    return (
      propInventory.find(
        (m) =>
          !m.isDeleted &&
          (m.name || '').trim().toLowerCase() === n &&
          (m.strength || '').trim().toLowerCase() === s &&
          (m.type || 'Tablet') === newMedicine.type
      ) || null
    );
  }, [editingMedicine, newMedicine.name, newMedicine.strength, newMedicine.type, propInventory]);

  // Inventory is synced in real time by App.jsx scoped to clinics/{clinicId}/medicines

  // -------------------------------------------------------------
  // HELPERS – totals & CSV
  // -------------------------------------------------------------
  const { totalPurchase, totalRetail, expiredCount, expiringSoonCount } = useMemo(
    () => calculateInventoryBatchTotals(propInventory),
    [propInventory]
  );

  const exportInventoryToCSV = (inv) => {
    const headers = [
      'Medicine Name', 'Strength', 'Salt', 'Type', 'Shelf', 'Nearest Expiry',
      'Active Batches', 'Pack Purchase Rate', 'Pack Retail Rate',
      'Units Per Pack', 'Total Packs', 'Total Units',
      'Purchase Per Unit', 'Retail Per Unit',
    ];
    const rows = inv
      .filter((m) => !m.isDeleted)
      .map((med) => {
        const batches = normalizeBatches(med);
        return [
          `"${(med.name || '').replace(/"/g, '""')}"`,
          `"${(med.strength || '').replace(/"/g, '""')}"`,
          `"${(med.salt || '').replace(/"/g, '""')}"`,
          med.type || '',
          `"${(med.shelf || '').replace(/"/g, '""')}"`,
          med.nearestExpiry || '',
          batches.length,
          med.packPurchaseRate || 0,
          med.packRetailRate || 0,
          med.unitsPerPack || 1,
          Math.floor((med.totalUnits || 0) / (med.unitsPerPack || 1)),
          med.totalUnits || 0,
          (med.purchasePerUnit || 0).toFixed(2),
          (med.retailPerUnit || 0).toFixed(2),
        ];
      });

    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `inventory_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // -------------------------------------------------------------
  // CAMERA SCANNER CALLBACK -> Auto-fills Add Medicine form
  // -------------------------------------------------------------
  const handleApplyScannedData = (scanned) => {
    setEditingMedicine(null);

    // Check if scanned medicine already exists so we can carry over shelf/salt/rates if missing
    const match = propInventory.find(
      (m) =>
        !m.isDeleted &&
        (m.name || '').trim().toLowerCase() === (scanned.name || '').trim().toLowerCase() &&
        (m.strength || '').trim().toLowerCase() === (scanned.strength || '').trim().toLowerCase()
    );

    setNewMedicine({
      name: scanned.name || '',
      strength: scanned.strength || '',
      salt: scanned.salt || match?.salt || '',
      type: scanned.type || match?.type || 'Tablet',
      shelf: match?.shelf || '',
      batchNumber: scanned.batchNumber || '',
      expiryDate: normalizeExpiryDate(scanned.expiryDate || ''),
      mfgDate: normalizeExpiryDate(scanned.mfgDate || ''),
      packPurchaseRate: match?.packPurchaseRate || 0,
      packRetailRate: scanned.packRetailRate || match?.packRetailRate || 0,
      unitsPerPack: scanned.unitsPerPack || match?.unitsPerPack || 1,
      initialPacks: 0,
      initialLooseUnits: 0,
    });
    setShowAddMedicine(true);
  };

  // Quick-open "Add New Batch" for an existing medicine row
  const openAddBatchForMedicine = (med) => {
    setEditingMedicine(null);
    setNewMedicine({
      name: med.name || '',
      strength: med.strength || '',
      salt: med.salt || '',
      type: med.type || 'Tablet',
      shelf: med.shelf || '',
      batchNumber: '',
      expiryDate: '',
      mfgDate: '',
      packPurchaseRate: med.packPurchaseRate || 0,
      packRetailRate: med.packRetailRate || 0,
      unitsPerPack: med.unitsPerPack || 1,
      initialPacks: 0,
      initialLooseUnits: 0,
    });
    setShowAddMedicine(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // -------------------------------------------------------------
  // SAVE / UPDATE MEDICINE (with multi-batch support)
  // -------------------------------------------------------------
  const saveMedicineToInventory = async () => {
    if (!newMedicine.name.trim() || !newMedicine.strength.trim()) {
      await showAlert({
        title: 'Missing Required Fields',
        message: 'Medicine name and strength are required.',
        type: 'warning',
      });
      return;
    }

    const unitsPerPack = Math.max(1, parseInt(newMedicine.unitsPerPack, 10) || 1);
    const packPurchaseRate = parseFloat(newMedicine.packPurchaseRate) || 0;
    const packRetailRate = parseFloat(newMedicine.packRetailRate) || 0;
    const purchasePerUnit = packPurchaseRate / unitsPerPack;
    const retailPerUnit = packRetailRate / unitsPerPack;
    const expiryDate = normalizeExpiryDate(newMedicine.expiryDate || '');
    const mfgDate = normalizeExpiryDate(newMedicine.mfgDate || '');

    const baseObj = {
      name: newMedicine.name.trim(),
      strength: newMedicine.strength.trim(),
      salt: (newMedicine.salt || '').trim(),
      type: newMedicine.type,
      shelf: (newMedicine.shelf || '').trim(),
      unitsPerPack,
      packPurchaseRate,
      packRetailRate,
      purchasePerUnit,
      retailPerUnit,
    };

    try {
      if (editingMedicine) {
        const existing = propInventory.find((m) => m.id === editingMedicine.id);
        const existingBatches = normalizeBatches(existing);

        // If 0 or 1 batch, keep its rates/expiry in sync with edited fields
        let updatedBatches = existingBatches;
        if (existingBatches.length === 1) {
          updatedBatches = [
            {
              ...existingBatches[0],
              batchNumber: (newMedicine.batchNumber || '').trim() || existingBatches[0].batchNumber,
              expiryDate: expiryDate || existingBatches[0].expiryDate,
              packPurchaseRate,
              packRetailRate,
              unitsPerPack,
              purchasePerUnit,
              retailPerUnit,
            },
          ];
        }

        const summary =
          updatedBatches.length > 0
            ? computeMedicineSummaryFromBatches({ ...existing, ...baseObj }, updatedBatches)
            : {
                batches: [],
                totalUnits: existing.totalUnits || 0,
                totalPacks: Math.floor((existing.totalUnits || 0) / unitsPerPack),
                stockStatus:
                  (existing.totalUnits || 0) > 10
                    ? 'In Stock'
                    : (existing.totalUnits || 0) > 0
                    ? 'Low Stock'
                    : 'Out of Stock',
                nearestExpiry: expiryDate,
              };

        await setDoc(
          clinicDoc(clinicId, 'medicines', editingMedicine.id),
          {
            ...baseObj,
            ...summary,
          },
          { merge: true }
        );
        trackClinicUsage(clinicId, { writes: 1 });
        toast('Medicine details updated!', 'success');
      } else if (matchedExistingMedicine) {
        // Medicine already exists -> Add as a new batch (or merge if same batch/expiry/price)
        const addedUnits =
          (parseInt(newMedicine.initialPacks, 10) || 0) * unitsPerPack +
          (parseInt(newMedicine.initialLooseUnits, 10) || 0);

        if (addedUnits <= 0) {
          await showAlert({
            title: 'Enter Quantity',
            message: 'Please enter at least 1 pack or loose unit to add a new batch to this existing medicine.',
            type: 'warning',
          });
          return;
        }

        const existingBatches = normalizeBatches(matchedExistingMedicine);
        const updatedBatches = mergeOrAddBatch(existingBatches, {
          batchNumber: newMedicine.batchNumber,
          expiryDate,
          mfgDate,
          packPurchaseRate,
          packRetailRate,
          unitsPerPack,
          units: addedUnits,
        });

        const mergedMeta = {
          ...matchedExistingMedicine,
          salt: baseObj.salt || matchedExistingMedicine.salt || '',
          shelf: baseObj.shelf || matchedExistingMedicine.shelf || '',
          unitsPerPack,
        };
        const summary = computeMedicineSummaryFromBatches(mergedMeta, updatedBatches);

        await setDoc(
          clinicDoc(clinicId, 'medicines', matchedExistingMedicine.id),
          {
            salt: mergedMeta.salt,
            shelf: mergedMeta.shelf,
            unitsPerPack,
            ...summary,
          },
          { merge: true }
        );
        trackClinicUsage(clinicId, { writes: 1 });
        toast('New batch added to existing medicine!', 'success');
      } else {
        // Brand-new medicine
        const totalUnits =
          (parseInt(newMedicine.initialPacks, 10) || 0) * unitsPerPack +
          (parseInt(newMedicine.initialLooseUnits, 10) || 0);

        const initialBatches =
          totalUnits > 0
            ? mergeOrAddBatch([], {
                batchNumber: newMedicine.batchNumber,
                expiryDate,
                mfgDate,
                packPurchaseRate,
                packRetailRate,
                unitsPerPack,
                units: totalUnits,
              })
            : [];

        const summary = computeMedicineSummaryFromBatches(baseObj, initialBatches);

        await addDoc(clinicCollection(clinicId, 'medicines'), {
          ...baseObj,
          ...summary,
          createdAt: new Date().toISOString(),
        });
        trackClinicUsage(clinicId, { writes: 1 });
        toast('Medicine saved to inventory!', 'success');
      }

      setNewMedicine(EMPTY_MEDICINE);
      setShowShelfSuggestions(false);
      setEditingMedicine(null);
      setShowAddMedicine(false);
    } catch (e) {
      console.error(e);
      showAlert({ title: 'Save Failed', message: e.message, type: 'error' });
    }
  };

  // -------------------------------------------------------------
  // EDIT
  // -------------------------------------------------------------
  const editMedicine = (med) => {
    const fullPacks = Math.floor((med.totalUnits || 0) / (med.unitsPerPack || 1));
    const loose = (med.totalUnits || 0) % (med.unitsPerPack || 1);
    const batches = normalizeBatches(med);
    const leadBatch = sortBatchesFEFO(batches)[0];

    setEditingMedicine(med);
    setNewMedicine({
      name: med.name || '',
      strength: med.strength || '',
      salt: med.salt || '',
      type: med.type || 'Tablet',
      shelf: med.shelf || '',
      batchNumber: leadBatch?.batchNumber || '',
      expiryDate: leadBatch?.expiryDate || med.nearestExpiry || '',
      mfgDate: leadBatch?.mfgDate || '',
      packPurchaseRate: med.packPurchaseRate || 0,
      packRetailRate: med.packRetailRate || 0,
      unitsPerPack: med.unitsPerPack || 1,
      initialPacks: fullPacks,
      initialLooseUnits: loose,
    });
    setShowShelfSuggestions(false);
    setShowAddMedicine(true);
  };

  // -------------------------------------------------------------
  // UPDATE STOCK – MODAL (Batch-aware)
  // -------------------------------------------------------------
  const [showAdjustModal, setShowAdjustModal] = useState(false);
  const [selectedMed, setSelectedMed] = useState(null);
  const [selectedBatchId, setSelectedBatchId] = useState('');
  const [packsDelta, setPacksDelta] = useState('');
  const [looseDelta, setLooseDelta] = useState('');

  const openAdjustModal = (med) => {
    const batches = sortBatchesFEFO(normalizeBatches(med));
    setSelectedMed(med);
    setSelectedBatchId(batches[0]?.batchId || '');
    setPacksDelta('');
    setLooseDelta('');
    setShowAdjustModal(true);
  };

  const applyStockAdjustment = async () => {
    if (!selectedMed) return;

    const p = parseInt(packsDelta, 10) || 0;
    const l = parseInt(looseDelta, 10) || 0;
    const upp = Number(selectedMed.unitsPerPack) || 1;
    const deltaUnits = p * upp + l;

    if (deltaUnits === 0) {
      setShowAdjustModal(false);
      return;
    }

    try {
      const batches = normalizeBatches(selectedMed).map((b) => ({ ...b }));
      if (batches.length > 0) {
        const target =
          batches.find((b) => b.batchId === selectedBatchId) || batches[0];
        target.units = Math.max(0, (target.units || 0) + deltaUnits);
      } else if (deltaUnits > 0) {
        batches.push({
          batchId: `b_${Date.now()}`,
          batchNumber: 'Adjusted Stock',
          expiryDate: '',
          mfgDate: '',
          packPurchaseRate: Number(selectedMed.packPurchaseRate) || 0,
          packRetailRate: Number(selectedMed.packRetailRate) || 0,
          unitsPerPack: upp,
          purchasePerUnit: (Number(selectedMed.packPurchaseRate) || 0) / upp,
          retailPerUnit: (Number(selectedMed.packRetailRate) || 0) / upp,
          units: deltaUnits,
          addedAt: new Date().toISOString(),
        });
      }

      const summary = computeMedicineSummaryFromBatches(selectedMed, batches);

      await setDoc(clinicDoc(clinicId, 'medicines', selectedMed.id), summary, { merge: true });
      trackClinicUsage(clinicId, { writes: 1 });
      toast('Stock adjusted successfully!', 'success');
      setShowAdjustModal(false);
      setSelectedMed(null);
      setPacksDelta('');
      setLooseDelta('');
    } catch (e) {
      console.error(e);
      showAlert({ title: 'Update Failed', message: 'Failed to update stock.', type: 'error' });
    }
  };

  // Delete an individual batch from a medicine
  const deleteSingleBatch = async (med, batchId) => {
    const ok = await showConfirm({
      title: 'Remove Batch?',
      message: 'Remove this batch from stock?',
      confirmText: 'Remove',
      danger: true,
    });
    if (!ok) return;
    try {
      const remaining = normalizeBatches(med).filter((b) => b.batchId !== batchId);
      const summary = computeMedicineSummaryFromBatches(med, remaining);
      await setDoc(clinicDoc(clinicId, 'medicines', med.id), summary, { merge: true });
      toast('Batch removed.', 'info');
    } catch (e) {
      console.error(e);
      showAlert({ title: 'Remove Failed', message: 'Failed to remove batch.', type: 'error' });
    }
  };

  // -------------------------------------------------------------
  // CLEAR INVENTORY ONLY (Hard deletes ONLY `medicines` for this clinic)
  // Does NOT touch patientRecords, sales, insurance, or bills.
  // -------------------------------------------------------------
  const clearInventoryOnly = async () => {
    const ok = await showConfirm({
      title: 'Clear All Clinic Inventory?',
      message:
        'Are you sure you want to permanently delete ALL medicines from this clinic?\n\n' +
        'Your Patient Records, Sales, Daily Records, Insurance, and Bills will NOT be affected.',
      confirmText: 'Clear Inventory',
      danger: true,
    });
    if (!ok) return;

    try {
      const snap = await getDocs(clinicCollection(clinicId, 'medicines'));
      await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));
      setPropInventory([]);
      toast('All clinic inventory cleared cleanly!', 'success');
    } catch (e) {
      console.error('Error clearing inventory:', e);
      showAlert({ title: 'Error', message: 'Failed to clear inventory: ' + e.message, type: 'error' });
    }
  };

  // -------------------------------------------------------------
  // DELETE (SOFT DELETE)
  // -------------------------------------------------------------
  const deleteMedicine = async (id) => {
    const ok = await showConfirm({
      title: 'Delete Medicine?',
      message: 'This medicine will be removed from inventory but kept in past patient records.',
      confirmText: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      await setDoc(
        clinicDoc(clinicId, 'medicines', id),
        { isDeleted: true, deletedAt: new Date().toISOString() },
        { merge: true }
      );
      toast('Medicine deleted from inventory.', 'info');
    } catch (e) {
      console.error(e);
      showAlert({ title: 'Delete Failed', message: 'Failed to delete medicine.', type: 'error' });
    }
  };

  // -------------------------------------------------------------
  // FILTER + SORT
  // -------------------------------------------------------------
  const filteredAndSorted = useMemo(() => {
    const q = inventorySearch.toLowerCase();
    let list = propInventory.filter((m) => {
      if (m.isDeleted) return false;
      const batches = normalizeBatches(m);
      const batchNos = batches.map((b) => b.batchNumber).join(' ');
      const matchesSearch = `${m.name || ''} ${m.strength || ''} ${m.salt || ''} ${m.shelf || ''} ${batchNos}`
        .toLowerCase()
        .includes(q);
      if (!matchesSearch) return false;

      if (expiryFilter === 'expired') {
        return batches.some((b) => b.units > 0 && getExpiryStatus(b.expiryDate).status === 'expired');
      }
      if (expiryFilter === 'expiring_soon') {
        return batches.some((b) => b.units > 0 && getExpiryStatus(b.expiryDate).status === 'expiring_soon');
      }
      if (expiryFilter === 'low_stock') {
        return (m.totalUnits || 0) <= 10;
      }
      return true;
    });

    const statusWeight = (med) => {
      const units = med.totalUnits || 0;
      if (units <= 0) return 0;
      if (units <= 10) return 1;
      return 2;
    };

    if (sortConfig.key) {
      list.sort((a, b) => {
        let aVal = a[sortConfig.key];
        let bVal = b[sortConfig.key];

        if (sortConfig.key === 'stockStatus') {
          aVal = statusWeight(a);
          bVal = statusWeight(b);
        } else if (sortConfig.key === 'nearestExpiry') {
          aVal = a.nearestExpiry || '9999-99';
          bVal = b.nearestExpiry || '9999-99';
        } else if (['name', 'type', 'shelf'].includes(sortConfig.key)) {
          aVal = (aVal || '').toString().toLowerCase();
          bVal = (bVal || '').toString().toLowerCase();
        }

        if (aVal < bVal) return sortConfig.direction === 'asc' ? -1 : 1;
        if (aVal > bVal) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
      });
    }
    return list;
  }, [propInventory, inventorySearch, expiryFilter, sortConfig]);

  // -------------------------------------------------------------
  // SORT HANDLER
  // -------------------------------------------------------------
  const requestSort = (key) => {
    let direction = 'asc';
    if (sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  const getSortIcon = (column) => {
    if (sortConfig.key !== column) return null;
    return sortConfig.direction === 'asc' ? (
      <ArrowUpDown size={14} />
    ) : (
      <ArrowUpDown size={14} className="rotate-180" />
    );
  };

  const toggleExpandBatches = (id) => {
    setExpandedMedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // -------------------------------------------------------------
  // RENDER
  // -------------------------------------------------------------
  return (
    <div className="p-3 sm:p-5 lg:p-6">
      <div className="w-full bg-white rounded-2xl shadow-sm border border-teal-100 p-4 sm:p-6">

        {/* ---------- HEADER ---------- */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 mb-6">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-gradient-to-br from-[#0a4a6e] to-[#009999] text-white shadow-sm">
              <Package size={24} />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold text-[#0a2e52]">Medicine Inventory</h1>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => exportInventoryToCSV(propInventory)}
              className="bg-[#009999] text-white px-4 py-2 rounded-xl hover:bg-[#007f7f] flex items-center gap-2 text-xs sm:text-sm font-bold shadow-xs"
            >
              <Download size={16} /> Export CSV
            </button>
            <button
              onClick={clearInventoryOnly}
              className="bg-rose-600 text-white px-4 py-2 rounded-xl hover:bg-rose-700 flex items-center gap-2 text-xs sm:text-sm font-bold shadow-xs"
              title="Permanently delete all medicines from inventory only (sales & records untouched)"
            >
              <Trash2 size={16} /> Clear Inventory Only
            </button>
          </div>
        </div>

        {/* ---------- SUMMARY CARDS ---------- */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <SummaryCard
            title="Total Purchase Cost"
            value={`Rs. ${totalPurchase.toFixed(2)}`}
            icon={<Package className="text-[#0a4a6e]" />}
            bgColor="bg-sky-50/70"
          />
          <SummaryCard
            title="Total Retail Value"
            value={`Rs. ${totalRetail.toFixed(2)}`}
            icon={<Download className="text-[#009999]" />}
            bgColor="bg-teal-50/80"
          />
          <SummaryCard
            title="Expired Medicines"
            value={expiredCount}
            icon={<AlertTriangle className="text-rose-600" />}
            bgColor="bg-rose-50"
            onClick={() => setExpiryFilter(expiryFilter === 'expired' ? 'all' : 'expired')}
            active={expiryFilter === 'expired'}
          />
          <SummaryCard
            title="Expiring Soon (≤90d)"
            value={expiringSoonCount}
            icon={<Calendar className="text-amber-600" />}
            bgColor="bg-amber-50"
            onClick={() => setExpiryFilter(expiryFilter === 'expiring_soon' ? 'all' : 'expiring_soon')}
            active={expiryFilter === 'expiring_soon'}
          />
        </div>

        {/* ---------- SEARCH ---------- */}
        <div className="mb-4">
          <div className="relative">
            <Search className="absolute left-3.5 top-3 text-slate-400" size={19} />
            <input
              type="text"
              placeholder="Search medicines, salt, shelf, or batch no..."
              value={inventorySearch}
              onChange={(e) => setInventorySearch(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 border-2 border-teal-200 rounded-xl focus:ring-2 focus:ring-[#009999] focus:border-[#009999] outline-none text-sm"
            />
          </div>
        </div>

        {/* ---------- ACTION BAR + EXPIRY FILTERS ---------- */}
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={() => {
                setShowAddMedicine(!showAddMedicine);
                if (showAddMedicine) {
                  setEditingMedicine(null);
                  setShowShelfSuggestions(false);
                  setNewMedicine(EMPTY_MEDICINE);
                }
              }}
              className="bg-[#0a4a6e] text-white px-5 py-2.5 rounded-xl hover:bg-[#073049] flex items-center gap-2 text-sm font-bold shadow-sm"
            >
              {showAddMedicine ? <X size={18} /> : <Plus size={18} />}
              {showAddMedicine ? 'Cancel' : 'Add Medicine'}
            </button>

            <button
              onClick={handleOpenScanner}
              className={`px-5 py-2.5 rounded-xl flex items-center gap-2 text-sm font-bold shadow-sm transition ${
                hasAiScanner
                  ? 'bg-gradient-to-r from-[#009999] to-[#0891b2] text-white hover:from-[#007f7f] hover:to-[#0e7490]'
                  : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
              }`}
            >
              {hasAiScanner ? <Camera size={18} /> : <Lock size={16} />}
              Scan Medicine (AI Camera)
              {!hasAiScanner && <span className="text-[11px] bg-white/80 text-slate-700 px-1.5 py-0.5 rounded-md">Rs.500/mo</span>}
            </button>
          </div>

          {/* Quick Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { key: 'all', label: 'All' },
              { key: 'expired', label: `Expired (${expiredCount})` },
              { key: 'expiring_soon', label: `Expiring Soon (${expiringSoonCount})` },
              { key: 'low_stock', label: 'Low / Out of Stock' },
            ].map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setExpiryFilter(f.key)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold transition ${
                  expiryFilter === f.key
                    ? 'bg-[#009999] text-white shadow-sm'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* ---------- ADD / EDIT FORM ---------- */}
        {showAddMedicine && (
          <div className="bg-[#f3fafb] border-2 border-teal-200 rounded-2xl p-5 sm:p-6 mb-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <h3 className="font-extrabold text-lg text-[#0a2e52]">
                {editingMedicine
                  ? 'Edit Medicine Details'
                  : matchedExistingMedicine
                  ? 'Add New Batch to Existing Medicine'
                  : 'Add New Medicine'}
              </h3>
              {!editingMedicine && (
                <button
                  type="button"
                  onClick={handleOpenScanner}
                  className="text-xs bg-teal-100 hover:bg-teal-200 text-[#073049] font-bold px-3 py-1.5 rounded-lg flex items-center gap-1.5"
                >
                  {hasAiScanner ? <Camera size={14} /> : <Lock size={13} />} AI Camera Scan
                </button>
              )}
            </div>

            {/* Duplicate / Multi-Batch Notice */}
            {matchedExistingMedicine && !editingMedicine && (
              <div className="mb-4 p-3.5 bg-teal-50 border-2 border-teal-200 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm text-[#073049]">
                <div className="flex items-start gap-2">
                  <Layers size={18} className="text-[#009999] shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">Existing medicine detected:</span>{' '}
                    {matchedExistingMedicine.name} {matchedExistingMedicine.strength} currently has{' '}
                    <span className="font-bold">{matchedExistingMedicine.totalUnits || 0} units</span> across{' '}
                    <span className="font-bold">
                      {normalizeBatches(matchedExistingMedicine).length} batch(es)
                    </span>
                    . Saving will add this shipment as a separate batch (preserving batch no., expiry, and any price difference) for FEFO sales.
                  </div>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-4">
              {/* Name */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Medicine Name *</label>
                <input
                  type="text"
                  value={newMedicine.name}
                  onChange={(e) => setNewMedicine({ ...newMedicine, name: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-purple-500"
                />
              </div>

              {/* Strength */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Strength *</label>
                <input
                  type="text"
                  value={newMedicine.strength}
                  onChange={(e) => setNewMedicine({ ...newMedicine, strength: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-purple-500"
                />
              </div>

              {/* Salt / Generic */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Salt / Generic Formula</label>
                <input
                  type="text"
                  placeholder="e.g., Azithromycin, Paracetamol..."
                  value={newMedicine.salt}
                  onChange={(e) => setNewMedicine({ ...newMedicine, salt: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-purple-500"
                />
              </div>

              {/* Type */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Type</label>
                <select
                  value={newMedicine.type}
                  onChange={(e) => setNewMedicine({ ...newMedicine, type: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-purple-500"
                >
                  <option value="Tablet">Tablet</option>
                  <option value="Capsule">Capsule</option>
                  <option value="Syrup">Syrup</option>
                  <option value="Injection">Injection</option>
                  <option value="Drops">Drops</option>
                  <option value="Cream">Cream</option>
                  <option value="Ointment">Ointment</option>
                </select>
              </div>

              {/* Shelf / Location with Autocomplete Suggestions */}
              <div className="relative" ref={shelfInputRef}>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Shelf / Location
                </label>
                <div className="relative">
                  <MapPin
                    size={16}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-purple-400 pointer-events-none"
                  />
                  <input
                    type="text"
                    placeholder="e.g., Shelf A-1, Rack 2..."
                    value={newMedicine.shelf}
                    onChange={(e) => {
                      setNewMedicine({ ...newMedicine, shelf: e.target.value });
                      setShowShelfSuggestions(true);
                    }}
                    onFocus={() => setShowShelfSuggestions(true)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') setShowShelfSuggestions(false);
                    }}
                    className="w-full pl-9 pr-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-purple-500"
                  />
                </div>
                {showShelfSuggestions && filteredShelfSuggestions.length > 0 && (
                  <ul className="absolute z-50 w-full mt-1 bg-white border border-purple-200 rounded-md shadow-lg max-h-48 overflow-y-auto divide-y divide-gray-100">
                    {filteredShelfSuggestions.map((item) => (
                      <li
                        key={item.label}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setNewMedicine({ ...newMedicine, shelf: item.label });
                          setShowShelfSuggestions(false);
                        }}
                        className="px-3 py-2 hover:bg-purple-50 cursor-pointer flex items-center justify-between text-sm transition-colors"
                      >
                        <span className="font-medium text-gray-800 flex items-center gap-1.5">
                          <MapPin size={13} className="text-purple-500" />
                          {item.label}
                        </span>
                        <span className="text-xs text-purple-600 bg-purple-100 px-2 py-0.5 rounded-full font-medium">
                          {item.count} {item.count === 1 ? 'med' : 'meds'}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {/* Batch Number */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Batch No.</label>
                <input
                  type="text"
                  placeholder="e.g., B2409A"
                  value={newMedicine.batchNumber}
                  onChange={(e) => setNewMedicine({ ...newMedicine, batchNumber: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-purple-500"
                />
              </div>

              {/* Expiry Date */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Expiry Date</label>
                <input
                  type="month"
                  value={newMedicine.expiryDate}
                  onChange={(e) => setNewMedicine({ ...newMedicine, expiryDate: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-purple-500"
                />
              </div>

              {/* Units Per Pack */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Units Per Pack</label>
                <input
                  type="number"
                  min="1"
                  value={newMedicine.unitsPerPack}
                  onChange={(e) =>
                    setNewMedicine({
                      ...newMedicine,
                      unitsPerPack: parseInt(e.target.value, 10) || 1,
                    })
                  }
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-purple-500"
                />
              </div>

              {/* Pack Purchase Rate */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Pack Purchase Rate</label>
                <input
                  type="number"
                  step="0.01"
                  value={newMedicine.packPurchaseRate}
                  onChange={(e) =>
                    setNewMedicine({
                      ...newMedicine,
                      packPurchaseRate: parseFloat(e.target.value) || 0,
                    })
                  }
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-purple-500"
                />
              </div>

              {/* Pack Retail Rate */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Pack Retail Rate</label>
                <input
                  type="number"
                  step="0.01"
                  value={newMedicine.packRetailRate}
                  onChange={(e) =>
                    setNewMedicine({
                      ...newMedicine,
                      packRetailRate: parseFloat(e.target.value) || 0,
                    })
                  }
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-purple-500"
                />
              </div>

              {/* Initial Packs (hidden when editing existing medicine details) */}
              {!editingMedicine && (
                <>
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      {matchedExistingMedicine ? 'Batch Packs to Add' : 'Initial Packs'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      value={newMedicine.initialPacks}
                      onChange={(e) =>
                        setNewMedicine({
                          ...newMedicine,
                          initialPacks: parseInt(e.target.value, 10) || 0,
                        })
                      }
                      className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-purple-500"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-1">
                      {matchedExistingMedicine ? 'Batch Loose Units' : 'Initial Loose Units'}
                    </label>
                    <input
                      type="number"
                      min="0"
                      max={Math.max(0, (newMedicine.unitsPerPack || 1) - 1)}
                      value={newMedicine.initialLooseUnits}
                      onChange={(e) =>
                        setNewMedicine({
                          ...newMedicine,
                          initialLooseUnits: Math.min(
                            parseInt(e.target.value, 10) || 0,
                            Math.max(0, (newMedicine.unitsPerPack || 1) - 1)
                          ),
                        })
                      }
                      className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-purple-500"
                    />
                  </div>
                </>
              )}

              {/* SAVE */}
              <div className="col-span-1 sm:col-span-2 lg:col-span-4 flex items-end">
                <button
                  onClick={saveMedicineToInventory}
                  className="w-full bg-green-600 text-white px-4 py-2.5 rounded-md hover:bg-green-700 font-semibold"
                >
                  {editingMedicine
                    ? 'Update Details'
                    : matchedExistingMedicine
                    ? 'Add Batch to Existing Medicine'
                    : 'Save Medicine'}
                </button>
              </div>
            </div>

            {editingMedicine && (
              <div className="mt-2 text-sm text-gray-600 italic">
                Note: Editing updates medicine details. Use “Adjust Stock” or “+ Batch” to change quantity or add a new batch.
              </div>
            )}
          </div>
        )}

        {/* ---------- TABLE (ALL HEADERS & DATA CENTER-ALIGNED) ---------- */}
        <div className="overflow-x-auto rounded-xl border border-teal-100">
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-gradient-to-r from-[#0a4a6e] via-[#066d80] to-[#009999] text-white">
                <th className="p-3 text-center cursor-pointer" onClick={() => requestSort('name')}>
                  <div className="inline-flex items-center justify-center gap-1">
                    Medicine {getSortIcon('name')}
                  </div>
                </th>
                <th className="p-3 text-center cursor-pointer" onClick={() => requestSort('type')}>
                  <div className="inline-flex items-center justify-center gap-1">
                    Type {getSortIcon('type')}
                  </div>
                </th>
                <th className="p-3 text-center cursor-pointer" onClick={() => requestSort('shelf')}>
                  <div className="inline-flex items-center justify-center gap-1">
                    Shelf {getSortIcon('shelf')}
                  </div>
                </th>
                <th className="p-3 text-center cursor-pointer" onClick={() => requestSort('nearestExpiry')}>
                  <div className="inline-flex items-center justify-center gap-1">
                    Expiry / Batches {getSortIcon('nearestExpiry')}
                  </div>
                </th>
                <th className="p-3 text-center cursor-pointer" onClick={() => requestSort('packPurchaseRate')}>
                  <div className="inline-flex items-center justify-center gap-1">
                    Purchase/Pack {getSortIcon('packPurchaseRate')}
                  </div>
                </th>
                <th className="p-3 text-center cursor-pointer" onClick={() => requestSort('packRetailRate')}>
                  <div className="inline-flex items-center justify-center gap-1">
                    Retail/Pack {getSortIcon('packRetailRate')}
                  </div>
                </th>
                <th className="p-3 text-center cursor-pointer" onClick={() => requestSort('unitsPerPack')}>
                  <div className="inline-flex items-center justify-center gap-1">
                    Units/Pack {getSortIcon('unitsPerPack')}
                  </div>
                </th>
                <th className="p-3 text-center">Total Packs</th>
                <th className="p-3 text-center cursor-pointer" onClick={() => requestSort('totalUnits')}>
                  <div className="inline-flex items-center justify-center gap-1">
                    Total Units {getSortIcon('totalUnits')}
                  </div>
                </th>
                <th className="p-3 text-center cursor-pointer" onClick={() => requestSort('stockStatus')}>
                  <div className="inline-flex items-center justify-center gap-1">
                    Status {getSortIcon('stockStatus')}
                  </div>
                </th>
                <th className="p-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredAndSorted.map((med, idx) => {
                const upp = med.unitsPerPack || 1;
                const fullPacks = Math.floor((med.totalUnits || 0) / upp);
                const status =
                  (med.totalUnits || 0) > 10
                    ? 'In Stock'
                    : (med.totalUnits || 0) > 0
                    ? 'Low Stock'
                    : 'Out of Stock';

                const batches = sortBatchesFEFO(normalizeBatches(med));
                const isExpanded = !!expandedMedIds[med.id];
                const nearestExp = med.nearestExpiry || batches.find((b) => b.expiryDate)?.expiryDate || '';
                const expInfo = getExpiryStatus(nearestExp);

                const distinctPrices = new Set(
                  batches.map((b) => `${Number(b.packPurchaseRate).toFixed(2)}-${Number(b.packRetailRate).toFixed(2)}`)
                );
                const hasMultipleRates = distinctPrices.size > 1;

                return (
                  <React.Fragment key={med.id}>
                    <tr className={idx % 2 === 0 ? 'bg-gray-50' : 'bg-white'}>
                      <td className="p-3 text-center">
                        <div className="font-semibold text-gray-900">{med.name}</div>
                        <div className="text-sm text-gray-600">{med.strength}</div>
                        {med.salt && (
                          <div className="text-xs text-[#008b8b] font-medium mt-0.5">{med.salt}</div>
                        )}
                      </td>
                      <td className="p-3 text-center">{med.type}</td>
                      <td className="p-3 text-center">
                        {med.shelf ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-teal-100 text-[#073049]">
                            <MapPin size={12} />
                            {med.shelf}
                          </span>
                        ) : (
                          <span className="text-gray-400 text-sm">—</span>
                        )}
                      </td>
                      <td className="p-3 text-center">
                        <div className="flex flex-col items-center gap-1">
                          {nearestExp ? (
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${
                                expInfo.status === 'expired'
                                  ? 'bg-red-100 text-red-700'
                                  : expInfo.status === 'expiring_soon'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-emerald-100 text-emerald-700'
                              }`}
                            >
                              <Calendar size={11} />
                              {formatExpiryLabel(nearestExp)}
                              {expInfo.status === 'expired' && ' (Exp)'}
                            </span>
                          ) : (
                            <span className="text-gray-400 text-xs">No expiry</span>
                          )}

                          {batches.length > 0 && (
                            <button
                              type="button"
                              onClick={() => toggleExpandBatches(med.id)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700 hover:text-indigo-900 bg-indigo-50 hover:bg-indigo-100 px-2 py-0.5 rounded-full transition"
                            >
                              <Layers size={11} />
                              {batches.length} {batches.length === 1 ? 'batch' : 'batches'}
                              {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="p-3 text-center">
                        <div>Rs. {(med.packPurchaseRate || 0).toFixed(2)}</div>
                        {hasMultipleRates && (
                          <div className="text-[10px] text-indigo-600 font-semibold">FEFO rate</div>
                        )}
                      </td>
                      <td className="p-3 text-center">
                        <div>Rs. {(med.packRetailRate || 0).toFixed(2)}</div>
                        {hasMultipleRates && (
                          <div className="text-[10px] text-indigo-600 font-semibold">FEFO rate</div>
                        )}
                      </td>
                      <td className="p-3 text-center">{upp}</td>
                      <td className="p-3 text-center">{fullPacks}</td>
                      <td className="p-3 text-center font-semibold">{med.totalUnits || 0}</td>
                      <td className="p-3 text-center">
                        <span
                          className={`px-2 py-1 rounded-full text-xs font-semibold ${
                            status === 'In Stock'
                              ? 'bg-green-200 text-green-800'
                              : status === 'Low Stock'
                              ? 'bg-yellow-200 text-yellow-800'
                              : 'bg-red-200 text-red-800'
                          }`}
                        >
                          {status}
                        </span>
                      </td>
                      <td className="p-3 text-center">
                        <div className="flex gap-1.5 justify-center">
                          <button
                            onClick={() => editMedicine(med)}
                            className="p-2 bg-blue-500 text-white rounded hover:bg-blue-600"
                            title="Edit Details"
                          >
                            <Edit2 size={15} />
                          </button>

                          <button
                            onClick={() => openAddBatchForMedicine(med)}
                            className="p-2 bg-[#009999] text-white rounded hover:bg-[#007f7f]"
                            title="Add New Batch"
                          >
                            <Plus size={15} />
                          </button>

                          <button
                            onClick={() => openAdjustModal(med)}
                            className="p-2 bg-green-500 text-white rounded hover:bg-green-600"
                            title="Adjust Stock"
                          >
                            <Package size={15} />
                          </button>

                          <button
                            onClick={() => deleteMedicine(med.id)}
                            className="p-2 bg-red-500 text-white rounded hover:bg-red-600"
                            title="Delete"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>

                    {/* Expandable FEFO Batch Breakdown Row */}
                    {isExpanded && batches.length > 0 && (
                      <tr className="bg-indigo-50/60 border-b border-indigo-200">
                        <td colSpan={11} className="p-3">
                          <div className="max-w-5xl mx-auto bg-white rounded-lg border border-indigo-200 overflow-hidden shadow-xs">
                            <div className="px-4 py-2 bg-indigo-100/80 flex items-center justify-between text-xs font-bold text-indigo-900">
                              <span className="flex items-center gap-1.5">
                                <Layers size={14} />
                                Batches for {med.name} {med.strength} (Ordered by FEFO — First Expired, First Out)
                              </span>
                              <button
                                type="button"
                                onClick={() => openAddBatchForMedicine(med)}
                                className="bg-indigo-600 hover:bg-indigo-700 text-white px-2.5 py-1 rounded text-[11px] flex items-center gap-1"
                              >
                                <Plus size={12} /> Add Batch
                              </button>
                            </div>
                            <table className="w-full text-xs">
                              <thead className="bg-gray-50 text-gray-600 border-b">
                                <tr>
                                  <th className="p-2 text-center">FEFO Priority</th>
                                  <th className="p-2 text-center">Batch No.</th>
                                  <th className="p-2 text-center">Expiry Date</th>
                                  <th className="p-2 text-center">Purchase/Pack</th>
                                  <th className="p-2 text-center">Retail/Pack</th>
                                  <th className="p-2 text-center">Units Left</th>
                                  <th className="p-2 text-center">Remove</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-gray-100">
                                {batches.map((b, bIdx) => {
                                  const bExp = getExpiryStatus(b.expiryDate);
                                  return (
                                    <tr key={b.batchId}>
                                      <td className="p-2 text-center">
                                        <span
                                          className={`px-2 py-0.5 rounded-full font-bold ${
                                            bIdx === 0
                                              ? 'bg-emerald-100 text-emerald-800'
                                              : 'bg-gray-100 text-gray-600'
                                          }`}
                                        >
                                          #{bIdx + 1} {bIdx === 0 ? 'Next Out' : ''}
                                        </span>
                                      </td>
                                      <td className="p-2 text-center font-semibold text-gray-800">
                                        {b.batchNumber || '—'}
                                      </td>
                                      <td className="p-2 text-center">
                                        {b.expiryDate ? (
                                          <span
                                            className={`px-2 py-0.5 rounded-full font-semibold ${
                                              bExp.status === 'expired'
                                                ? 'bg-red-100 text-red-700'
                                                : bExp.status === 'expiring_soon'
                                                ? 'bg-amber-100 text-amber-800'
                                                : 'bg-emerald-100 text-emerald-700'
                                            }`}
                                          >
                                            {formatExpiryLabel(b.expiryDate)}
                                            {bExp.status === 'expired'
                                              ? ' (Expired)'
                                              : bExp.status === 'expiring_soon'
                                              ? ` (${bExp.daysLeft}d)`
                                              : ''}
                                          </span>
                                        ) : (
                                          <span className="text-gray-400">No expiry</span>
                                        )}
                                      </td>
                                      <td className="p-2 text-center">
                                        Rs. {(b.packPurchaseRate || 0).toFixed(2)}
                                      </td>
                                      <td className="p-2 text-center font-medium text-emerald-700">
                                        Rs. {(b.packRetailRate || 0).toFixed(2)}
                                      </td>
                                      <td className="p-2 text-center font-bold">{b.units}</td>
                                      <td className="p-2 text-center">
                                        <button
                                          type="button"
                                          onClick={() => deleteSingleBatch(med, b.batchId)}
                                          className="text-red-500 hover:text-red-700 p-1"
                                          title="Remove this batch"
                                        >
                                          <Trash2 size={14} />
                                        </button>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>

          {filteredAndSorted.length === 0 && (
            <div className="text-center py-8 text-gray-500">
              No medicines found. Add or scan your first medicine to get started!
            </div>
          )}
        </div>

        {/* ---------- STOCK ADJUST MODAL (Batch-aware) ---------- */}
        {showAdjustModal && selectedMed && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
            <div className="bg-white rounded-2xl shadow-2xl p-6 max-w-md w-full">
              <h3 className="text-xl font-bold mb-4 flex items-center gap-2">
                <Package className="text-purple-600" />
                Adjust Stock – {selectedMed.name} {selectedMed.strength}
              </h3>

              <div className="space-y-4">
                {normalizeBatches(selectedMed).length > 0 && (
                  <div>
                    <label className="block text-sm font-semibold mb-1">
                      Select Batch (FEFO Order)
                    </label>
                    <select
                      value={selectedBatchId}
                      onChange={(e) => setSelectedBatchId(e.target.value)}
                      className="w-full px-3 py-2 border-2 border-purple-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500 text-sm"
                    >
                      {sortBatchesFEFO(normalizeBatches(selectedMed)).map((b) => (
                        <option key={b.batchId} value={b.batchId}>
                          {b.batchNumber || 'Batch'} | Exp: {formatExpiryLabel(b.expiryDate)} | {b.units} units (Rs.{(b.packRetailRate || 0).toFixed(0)}/pack)
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-sm font-semibold mb-1">
                    Packs (+/-)
                  </label>
                  <input
                    type="number"
                    placeholder="e.g. +2 or -1"
                    value={packsDelta}
                    onChange={(e) => setPacksDelta(e.target.value)}
                    className="w-full px-4 py-2 border-2 border-purple-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                </div>

                <div>
                  <label className="block text-sm font-semibold mb-1">
                    Loose Units (+/-)
                  </label>
                  <input
                    type="number"
                    placeholder="e.g. +5 or -3"
                    value={looseDelta}
                    onChange={(e) => setLooseDelta(e.target.value)}
                    className="w-full px-4 py-2 border-2 border-purple-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500"
                  />
                </div>
              </div>

              <div className="mt-6 flex gap-3">
                <button
                  onClick={applyStockAdjustment}
                  className="flex-1 bg-gradient-to-r from-green-600 to-emerald-600 text-white py-2 rounded-xl hover:from-green-700 hover:to-emerald-700 font-bold"
                >
                  Apply
                </button>
                <button
                  onClick={() => setShowAdjustModal(false)}
                  className="flex-1 bg-gradient-to-r from-gray-500 to-gray-600 text-white py-2 rounded-xl hover:from-gray-600 hover:to-gray-700 font-bold"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ---------- CAMERA SCANNER MODAL ---------- */}
        <MedicineScannerModal
          isOpen={showScanner}
          onClose={() => setShowScanner(false)}
          onApplyScannedData={handleApplyScannedData}
        />
      </div>
    </div>
  );
}
