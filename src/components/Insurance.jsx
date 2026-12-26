// src/components/Insurance.jsx
import React, { useState, useEffect, useMemo } from 'react';
import { Plus, X, Trash2, FileText, ArrowLeft } from 'lucide-react';
import { addDoc, clinicCollection } from '../utils/firebase';
import { useAuth } from '../context/AuthContext';
import { useDialog } from '../context/DialogContext';
import { formatCNIC, formatPKPhone } from '../utils/dateUtils';
import DateInput from './DateInput';

const getCurrentDate = () =>
  new Date().toLocaleDateString('en-CA', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });

const generateInsuranceNumber = () => {
  const timestamp = Date.now();
  const random = Math.floor(Math.random() * 10000).toString().padStart(4, '0');
  return `INS-${timestamp}-${random}`;
};

export default function Insurance({ setCurrentPage, records }) {
  const { clinicId } = useAuth();
  const { showAlert, toast } = useDialog();
  const [formData, setFormData] = useState({
    insuranceNumber: generateInsuranceNumber(),
    patientName: '',
    patientAge: '',
    patientContact: '',
    patientCNIC: '',
    gender: 'Male',
    date: getCurrentDate(),
    diagnosis: '',
    medicinesPrescribed: [],
    labsOrdered: [],
    medicineTotal: '0',
    doctorFees: '0',
    totalAmount: '0',
  });

  const [showPatientSuggestions, setShowPatientSuggestions] = useState(false);
  const [filteredPatients, setFilteredPatients] = useState([]);

  // Get unique patient names from records for autocomplete
  const patientSuggestions = useMemo(() => {
    const nameMap = new Map();
    records.forEach((record) => {
      const name = record.patientName?.trim();
      if (!name) return;
      if (!nameMap.has(name)) {
        nameMap.set(name, { count: 1, lastVisit: record.date });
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

  const handlePatientNameChange = (e) => {
    const value = e.target.value;
    setFormData((prev) => ({ ...prev, patientName: value }));

    if (value.trim() === '') {
      setFilteredPatients([]);
      setShowPatientSuggestions(false);
      return;
    }

    const filtered = patientSuggestions.filter((item) =>
      item.name.toLowerCase().includes(value.toLowerCase())
    );

    setFilteredPatients(filtered);
    setShowPatientSuggestions(true);
  };

  const selectPatient = (name) => {
    setFormData((prev) => ({ ...prev, patientName: name }));
    setShowPatientSuggestions(false);
    setFilteredPatients([]);
  };

  // Auto-calculate total amount
  useEffect(() => {
    const medTotal = parseFloat(formData.medicineTotal || 0);
    const docFees = parseFloat(formData.doctorFees || 0);
    const total = medTotal + docFees;
    setFormData((prev) => ({ ...prev, totalAmount: total.toFixed(2) }));
  }, [formData.medicineTotal, formData.doctorFees]);

  const addMedicine = () => {
    setFormData((prev) => ({
      ...prev,
      medicinesPrescribed: [
        ...prev.medicinesPrescribed,
        { name: '', morning: '', daily: '', evening: '', dosage: '' },
      ],
    }));
  };

  const removeMedicine = (index) => {
    setFormData((prev) => ({
      ...prev,
      medicinesPrescribed: prev.medicinesPrescribed.filter((_, i) => i !== index),
    }));
  };

  const updateMedicine = (index, field, value) => {
    setFormData((prev) => ({
      ...prev,
      medicinesPrescribed: prev.medicinesPrescribed.map((med, i) =>
        i === index ? { ...med, [field]: value } : med
      ),
    }));
  };

  const addLab = () => {
    setFormData((prev) => ({
      ...prev,
      labsOrdered: [...prev.labsOrdered, { name: '' }],
    }));
  };

  const removeLab = (index) => {
    setFormData((prev) => ({
      ...prev,
      labsOrdered: prev.labsOrdered.filter((_, i) => i !== index),
    }));
  };

  const updateLab = (index, value) => {
    setFormData((prev) => ({
      ...prev,
      labsOrdered: prev.labsOrdered.map((lab, i) => (i === index ? { name: value } : lab)),
    }));
  };

  const resetForm = () => {
    setFormData({
      insuranceNumber: generateInsuranceNumber(),
      patientName: '',
      patientAge: '',
      patientContact: '',
      patientCNIC: '',
      gender: 'Male',
      date: getCurrentDate(),
      diagnosis: '',
      medicinesPrescribed: [],
      labsOrdered: [],
      medicineTotal: '0',
      doctorFees: '0',
      totalAmount: '0',
    });
    setShowPatientSuggestions(false);
    setFilteredPatients([]);
  };

  const saveInsuranceBill = async () => {
    try {
      if (!formData.patientName.trim()) return showAlert({ title: 'Required', message: 'Patient name is required.', type: 'warning' });
      if (!formData.patientAge.trim()) return showAlert({ title: 'Required', message: 'Patient age is required.', type: 'warning' });
      if (!formData.patientCNIC.trim()) return showAlert({ title: 'Required', message: 'Patient CNIC is required.', type: 'warning' });
      if (!formData.diagnosis.trim()) return showAlert({ title: 'Required', message: 'Diagnosis is required.', type: 'warning' });

      const billData = {
        ...formData,
        createdAt: new Date().toISOString(),
      };

      await addDoc(clinicCollection(clinicId, 'insuranceBills'), billData);
      toast(`Insurance bill ${formData.insuranceNumber} saved!`, 'success');

      resetForm();
      setCurrentPage('insuranceBills');
    } catch (error) {
      console.error('Error saving insurance bill:', error);
      showAlert({ title: 'Save Failed', message: 'Failed to save insurance bill: ' + error.message, type: 'error' });
    }
  };

  return (
    <div className="p-3 sm:p-5 lg:p-6">
      <div className="w-full bg-white rounded-2xl shadow-sm border border-teal-100 p-5 sm:p-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8 pb-5 border-b-2 border-teal-200">
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0a2e52] mb-1">
              Insurance Claim Bill
            </h1>
            <p className="text-xs sm:text-sm text-[#008b8b] font-bold">Insurance No: {formData.insuranceNumber}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setCurrentPage('insuranceBills')}
              className="bg-gradient-to-r from-[#0a4a6e] to-[#009999] text-white px-4 py-2.5 rounded-xl hover:shadow-md transition-all text-xs sm:text-sm font-bold flex items-center gap-2"
            >
              <FileText size={16} /> View Bills
            </button>
            <button
              onClick={resetForm}
              className="bg-slate-200 text-slate-700 px-4 py-2.5 rounded-xl hover:bg-slate-300 transition-all text-xs sm:text-sm font-bold flex items-center gap-2"
            >
              <X size={16} /> Clear
            </button>
          </div>
        </div>

        {/* Section 1: Patient Information */}
        <div className="bg-[#f4fbfc] rounded-2xl p-5 mb-5 border border-teal-200">
          <h2 className="text-base sm:text-lg font-extrabold text-[#0a2e52] mb-4">
            Patient Information
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="relative">
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Patient Name <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                placeholder="Enter patient name"
                value={formData.patientName}
                onChange={handlePatientNameChange}
                onFocus={() => {
                  if (patientSuggestions.length > 0) {
                    setShowPatientSuggestions(true);
                  }
                }}
                className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-[#009999] focus:border-[#009999] outline-none text-sm font-semibold"
              />
              {showPatientSuggestions && (
                <ul className="absolute z-20 w-full mt-1 bg-white border border-teal-200 rounded-xl shadow-2xl max-h-60 overflow-y-auto">
                  {filteredPatients.length > 0 ? (
                    filteredPatients.map((item, index) => (
                      <li
                        key={index}
                        className="px-4 py-2.5 hover:bg-teal-50 cursor-pointer transition-colors flex justify-between items-center text-sm font-semibold"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          selectPatient(item.name);
                        }}
                      >
                        <span>{item.name}</span>
                        <span className="text-xs text-slate-500">
                          {item.count > 1 ? `${item.count}x` : ''}
                        </span>
                      </li>
                    ))
                  ) : (
                    <li className="px-4 py-2.5 text-xs text-slate-500 italic">New patient</li>
                  )}
                </ul>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Age <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                inputMode="numeric"
                placeholder="Enter age"
                value={formData.patientAge}
                onChange={(e) => setFormData({ ...formData, patientAge: e.target.value.replace(/[^0-9]/g, '') })}
                className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-[#009999] focus:border-[#009999] outline-none text-sm font-semibold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Contact Number</label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={12}
                placeholder="03XX-XXXXXXX"
                value={formData.patientContact}
                onChange={(e) => setFormData({ ...formData, patientContact: formatPKPhone(e.target.value) })}
                className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-[#009999] focus:border-[#009999] outline-none text-sm font-semibold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                CNIC <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={15}
                placeholder="XXXXX-XXXXXXX-X"
                value={formData.patientCNIC}
                onChange={(e) => setFormData({ ...formData, patientCNIC: formatCNIC(e.target.value) })}
                className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-[#009999] focus:border-[#009999] outline-none text-sm font-semibold tracking-wide"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Gender</label>
              <select
                value={formData.gender}
                onChange={(e) => setFormData({ ...formData, gender: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-[#009999] focus:border-[#009999] outline-none text-sm font-semibold"
              >
                <option value="Male">Male</option>
                <option value="Female">Female</option>
                <option value="Other">Other</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">Date</label>
              <DateInput
                value={formData.date}
                onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus-within:ring-2 focus-within:ring-[#009999] focus-within:border-[#009999] text-sm"
              />
            </div>
          </div>
        </div>

        {/* Section 2: Diagnosis */}
        <div className="bg-[#f4fbfc] rounded-2xl p-5 mb-5 border border-teal-200">
          <h2 className="text-base sm:text-lg font-extrabold text-[#0a2e52] mb-3">
            Diagnosis <span className="text-rose-600">*</span>
          </h2>
          <textarea
            placeholder="Enter diagnosis details..."
            value={formData.diagnosis}
            onChange={(e) => setFormData({ ...formData, diagnosis: e.target.value })}
            className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-[#009999] focus:border-[#009999] outline-none text-sm font-semibold"
            rows={3}
          />
        </div>

        {/* Section 3: Medicines Prescribed */}
        <div className="bg-[#f4fbfc] rounded-2xl p-5 mb-5 border border-teal-200">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-base sm:text-lg font-extrabold text-[#0a2e52]">
              Medicines Prescribed
            </h2>
            <button
              onClick={addMedicine}
              className="bg-[#009999] hover:bg-[#007f7f] text-white px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-xs"
            >
              <Plus size={16} /> Add Medicine
            </button>
          </div>

          {formData.medicinesPrescribed.length === 0 ? (
            <p className="text-slate-400 text-xs text-center py-3 font-medium">
              No medicines added yet
            </p>
          ) : (
            <div className="space-y-3">
              {formData.medicinesPrescribed.map((med, index) => (
                <div
                  key={index}
                  className="bg-white rounded-xl p-3.5 border border-teal-200"
                >
                  <div className="grid grid-cols-1 md:grid-cols-6 gap-2.5 items-end">
                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold text-slate-700 mb-1">Medicine Name</label>
                      <input
                        type="text"
                        placeholder="Medicine name"
                        value={med.name}
                        onChange={(e) => updateMedicine(index, 'name', e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#009999] outline-none text-sm font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Dosage</label>
                      <input
                        type="text"
                        placeholder="500mg"
                        value={med.dosage}
                        onChange={(e) => updateMedicine(index, 'dosage', e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#009999] outline-none text-sm font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Morning</label>
                      <input
                        type="text"
                        placeholder="1"
                        value={med.morning}
                        onChange={(e) => updateMedicine(index, 'morning', e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#009999] outline-none text-sm font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">Evening</label>
                      <input
                        type="text"
                        placeholder="1"
                        value={med.daily}
                        onChange={(e) => updateMedicine(index, 'daily', e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#009999] outline-none text-sm font-semibold"
                      />
                    </div>
                    <div className="flex gap-2 items-end">
                      <div className="flex-1">
                        <label className="block text-xs font-bold text-slate-700 mb-1">Night</label>
                        <input
                          type="text"
                          placeholder="1"
                          value={med.evening}
                          onChange={(e) => updateMedicine(index, 'evening', e.target.value)}
                          className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#009999] outline-none text-sm font-semibold"
                        />
                      </div>
                      <button
                        onClick={() => removeMedicine(index)}
                        className="p-2.5 bg-rose-600 text-white rounded-lg hover:bg-rose-700 shrink-0"
                        title="Remove"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Section 4: Labs Ordered */}
        <div className="bg-[#f4fbfc] rounded-2xl p-5 mb-5 border border-teal-200">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-base sm:text-lg font-extrabold text-[#0a2e52]">
              Labs Ordered
            </h2>
            <button
              onClick={addLab}
              className="bg-[#0a4a6e] hover:bg-[#073049] text-white px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow-xs"
            >
              <Plus size={16} /> Add Lab
            </button>
          </div>

          {formData.labsOrdered.length === 0 ? (
            <p className="text-slate-400 text-xs text-center py-3 font-medium">No labs ordered yet</p>
          ) : (
            <div className="space-y-2.5">
              {formData.labsOrdered.map((lab, index) => (
                <div
                  key={index}
                  className="bg-white rounded-xl p-3 border border-teal-200 flex gap-2.5"
                >
                  <input
                    type="text"
                    placeholder="Lab test name (e.g., CBC, Lipid Profile)"
                    value={lab.name}
                    onChange={(e) => updateLab(index, e.target.value)}
                    className="flex-1 px-3 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-[#009999] outline-none text-sm font-semibold"
                  />
                  <button
                    onClick={() => removeLab(index)}
                    className="px-3 py-2 bg-rose-600 text-white rounded-lg hover:bg-rose-700 font-bold text-xs flex items-center gap-1"
                  >
                    <Trash2 size={14} /> Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Section 5: Billing */}
        <div className="bg-[#f4fbfc] rounded-2xl p-5 mb-5 border border-teal-200">
          <h2 className="text-base sm:text-lg font-extrabold text-[#0a2e52] mb-4">
            Billing Information
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Medicine Total (Rs.)
              </label>
              <input
                type="number"
                step="0.01"
                placeholder="0.00"
                value={formData.medicineTotal}
                onChange={(e) => setFormData({ ...formData, medicineTotal: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-[#009999] outline-none font-bold text-base"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Doctor Fees (Rs.)
              </label>
              <input
                type="number"
                step="0.01"
                placeholder="0.00"
                value={formData.doctorFees}
                onChange={(e) => setFormData({ ...formData, doctorFees: e.target.value })}
                className="w-full px-3.5 py-2.5 bg-white border border-slate-300 rounded-xl focus:ring-2 focus:ring-[#009999] outline-none font-bold text-base"
              />
            </div>
            <div className="bg-gradient-to-r from-[#0a4a6e] to-[#009999] text-white rounded-xl p-4 flex flex-col justify-center">
              <label className="block text-xs font-bold text-teal-100">Total Amount</label>
              <p className="text-2xl font-black mt-0.5">Rs. {parseFloat(formData.totalAmount).toFixed(2)}</p>
            </div>
          </div>
        </div>

        {/* Save Button */}
        <button
          onClick={saveInsuranceBill}
          disabled={
            !formData.patientName.trim() ||
            !formData.patientAge.trim() ||
            !formData.patientCNIC.trim() ||
            !formData.diagnosis.trim()
          }
          className="w-full bg-gradient-to-r from-[#0a4a6e] to-[#009999] hover:from-[#073049] hover:to-[#007f7f] text-white px-6 py-3.5 rounded-xl shadow-md disabled:opacity-50 disabled:cursor-not-allowed transition-all font-extrabold text-base flex items-center justify-center gap-2"
        >
          <FileText size={20} /> Save Insurance Bill
        </button>
      </div>
    </div>
  );
}