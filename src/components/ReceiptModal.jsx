// src/components/ReceiptModal.jsx
import React, { useRef, useState } from 'react';
import { Printer, Image as ImageIcon, FileText, X } from 'lucide-react';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { useAuth } from '../context/AuthContext';
import { showCustomAlert } from '../context/DialogContext';
import { formatDateDDMMMYYYY } from '../utils/dateUtils';

// ── Clean Medicine Name (strip embedded types and parentheses) ───────────────
export const cleanMedicineNameOnly = (rawName) => {
  let name = (rawName || '').trim();
  // Strip parentheses like (Injection), (Syrup), (Tablet), (500mg Injection), etc.
  name = name.replace(/\s*\([^)]*\)/g, '').trim();
  // Strip trailing words like injection, syrup, capsule, tablet
  name = name.replace(/\s+(injection|syrup|capsule|tablet)$/i, '').trim();
  return name || 'Medicine';
};

// ── 80mm Thermal Print Styles ────────────────────────────────────────────────
export function PrintStyles() {
  return (
    <style>{`
      @media print {
        body * {
          visibility: hidden !important;
        }
        #receipt-print-area,
        #receipt-print-area * {
          visibility: visible !important;
        }
        #receipt-print-area {
          position: fixed !important;
          left: 0 !important;
          top: 0 !important;
          width: 80mm !important;
          padding: 0.5mm 3.5mm 3.5mm 3.5mm !important;
          margin: 0 !important;
          border: none !important;
          border-radius: 0 !important;
          box-shadow: none !important;
          font-family: 'Segoe UI', Arial, sans-serif !important;
          font-weight: 900 !important;
          color: #000 !important;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
          -webkit-text-stroke: 0.35px #000 !important;
        }
        #receipt-print-area * {
          font-family: 'Segoe UI', Arial, sans-serif !important;
          font-weight: 900 !important;
          color: #000 !important;
          -webkit-text-stroke: 0.25px #000 !important;
        }
        @page {
          size: 80mm auto;
          margin: 0;
        }
      }
    `}</style>
  );
}

// ── Format Date strictly as Left-to-Right DD-MMM-YYYY (e.g. 26-Dec-2026) ────
export const formatDDMMYYYY = (rawDate) => {
  if (!rawDate) {
    return formatDateDDMMMYYYY(new Date());
  }
  return formatDateDDMMMYYYY(rawDate);
};

// ── 80mm Thermal Receipt Component (Dynamic per Clinic & Active Doctor) ──────
export function Receipt({
  patientName,
  patientPhone,
  date,
  items = [],
  doctorFee = 0,
  billDiscount = 0,
  doctorName,
  pmdcNo,
  clinicName,
  clinicAddress,
  clinicPhone,
  receiptFooter,
  receiptRef,
}) {
  const { clinic, activeDoctor } = useAuth();
  const resolvedClinicName = (clinicName || clinic?.clinicName || 'MEDIVORA CLINIC').toUpperCase();
  const resolvedAddress = clinicAddress !== undefined ? clinicAddress : (clinic?.address || '');
  const resolvedPhone = clinicPhone !== undefined ? clinicPhone : (clinic?.phone || '');
  const resolvedDoctorName = doctorName || activeDoctor?.name || clinic?.doctorName || 'Doctor';
  const resolvedLicenseNo = pmdcNo !== undefined ? pmdcNo : (activeDoctor?.licenseNo || clinic?.licenseNumber || '');
  const resolvedFooter = receiptFooter || clinic?.receiptFooter || 'Have a Nice Day';

  const itemsSubtotal = items.reduce((sum, item) => sum + (parseFloat(item.total) || 0), 0);
  const generalDiscount = parseFloat(billDiscount) || 0;
  const drFee = parseFloat(doctorFee) || 0;
  const grandTotal = Math.max(0, itemsSubtotal - generalDiscount + drFee);

  const displayDate = formatDDMMYYYY(date);

  return (
    <div
      ref={receiptRef}
      id="receipt-print-area"
      className="bg-white mx-auto"
      style={{
        width: '80mm',
        fontFamily: "'Segoe UI', Arial, -apple-system, sans-serif",
        padding: '0.5mm 0.5mm 5mm 0.5mm',
        color: '#000',
        backgroundColor: '#fff',
        boxSizing: 'border-box',
        fontWeight: '900',
        border: 'none',
        borderRadius: '0',
        boxShadow: 'none',
      }}
    >
      {/* ── BOLD & CENTER-ALIGNED HEADING ── */}
      <div style={{ textAlign: 'center', marginBottom: '2.5mm', marginTop: '0', paddingTop: '0' }}>
        <div
          style={{
            fontSize: '20px',
            fontWeight: '900',
            lineHeight: 1.15,
            letterSpacing: '2.5px',
            textTransform: 'uppercase',
            color: '#000',
            margin: '0',
            padding: '0',
          }}
        >
          {resolvedClinicName}
        </div>
        {resolvedAddress && (
          <div
            style={{
              fontSize: '12px',
              fontWeight: '900',
              lineHeight: 1.35,
              letterSpacing: '0.6px',
              marginTop: '1mm',
              color: '#000',
              whiteSpace: 'pre-line',
            }}
          >
            {resolvedAddress}
          </div>
        )}
        {resolvedPhone && (
          <div style={{ fontSize: '13px', fontWeight: '900', letterSpacing: '1px', marginTop: '1mm', color: '#000' }}>
            Ph: {resolvedPhone}
          </div>
        )}
      </div>

      {/* Divider */}
      <div style={{ borderTop: '2px dotted #000', margin: '1.8mm 0' }} />

      {/* Doctor Info */}
      <div style={{ fontSize: '15px', fontWeight: '900', lineHeight: 1.45, color: '#000' }}>
        <div>DR. Name : {resolvedDoctorName}</div>
        {resolvedLicenseNo && <div>LICENSE / PMDC: {resolvedLicenseNo}</div>}
      </div>

      {/* Divider */}
      <div style={{ borderTop: '2px dotted #000', margin: '1.8mm 0' }} />

      {/* Patient Info */}
      <div style={{ fontSize: '13px', fontWeight: '900', lineHeight: 1.45, color: '#000' }}>
        <div>PATIENT: {patientName || '—'}</div>
        {patientPhone && <div>PHONE: {patientPhone}</div>}
        <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
          <span>DATE:</span>
          <span dir="ltr" style={{ direction: 'ltr', unicodeBidi: 'bidi-override' }}>{displayDate}</span>
        </div>
      </div>

      {/* Divider */}
      <div style={{ borderTop: '2px dotted #000', margin: '1.8mm 0' }} />

      {/* ── 5 COLUMNS HEADER: ITEM, QTY, RATE, DISC, AMT (NO TYPE) ── */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: '12.5px',
          fontWeight: '900',
          marginBottom: '1mm',
          color: '#000',
        }}
      >
        <span style={{ flex: 1.6, textAlign: 'left', fontWeight: '900' }}>ITEM</span>
        <span style={{ flex: 0.35, textAlign: 'center', fontWeight: '900' }}>QTY</span>
        <span style={{ flex: 0.5, textAlign: 'center', fontWeight: '900' }}>RATE</span>
        <span style={{ flex: 0.45, textAlign: 'center', fontWeight: '900' }}>DISC</span>
        <span style={{ flex: 0.65, textAlign: 'right', fontWeight: '900' }}>AMT</span>
      </div>

      <div style={{ borderTop: '2px solid #000', margin: '1mm 0' }} />

      {/* Items List */}
      {items.length > 0 ? (
        items.map((item, idx) => {
          const cleanName = cleanMedicineNameOnly(item.name || item.medicine);
          const qty = item.quantity || 1;
          const rate = parseFloat(item.pricePerUnit || item.retailRate || 0);
          const discPct = parseFloat(
            item.discountPercent !== undefined ? item.discountPercent : item.discount
          ) || 0;
          const amt = parseFloat(item.total !== undefined ? item.total : item.medicineTotal || 0);

          return (
            <div
              key={idx}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'baseline',
                fontSize: '13px',
                fontWeight: '900',
                lineHeight: 1.35,
                paddingTop: '0.8mm',
                paddingBottom: '0.8mm',
                color: '#000',
              }}
            >
              <span style={{ flex: 1.6, wordBreak: 'break-word', paddingRight: '1mm', fontWeight: '900' }}>
                {cleanName}
              </span>
              <span style={{ flex: 0.35, textAlign: 'center', fontWeight: '900' }}>{qty}</span>
              <span style={{ flex: 0.5, textAlign: 'center', fontWeight: '900' }}>{rate.toFixed(0)}</span>
              <span style={{ flex: 0.45, textAlign: 'center', fontWeight: '900' }}>
                {discPct > 0 ? `${discPct.toFixed(0)}%` : '-'}
              </span>
              <span style={{ flex: 0.65, textAlign: 'right', fontWeight: '900' }}>{amt.toFixed(0)}</span>
            </div>
          );
        })
      ) : (
        <div style={{ fontSize: '13px', textAlign: 'center', color: '#000', padding: '2mm 0', fontWeight: '900' }}>
          No medicines added
        </div>
      )}

      {/* Divider */}
      <div style={{ borderTop: '2px dashed #000', margin: '1.8mm 0' }} />

      {/* Subtotal */}
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13.5px', fontWeight: '900', lineHeight: 1.45, color: '#000' }}>
        <span>SUBTOTAL:</span>
        <span>Rs.{itemsSubtotal.toFixed(0)}</span>
      </div>

      {/* Bill Discount (if any) */}
      {generalDiscount > 0 && (
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13.5px', fontWeight: '900', lineHeight: 1.45, color: '#000' }}>
          <span>DISCOUNT:</span>
          <span>-Rs.{generalDiscount.toFixed(0)}</span>
        </div>
      )}

      {/* Doctor's Fee */}
      {drFee > 0 && (
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13.5px', fontWeight: '900', lineHeight: 1.45, color: '#000' }}>
          <span>DR'S FEE:</span>
          <span>Rs.{drFee.toFixed(0)}</span>
        </div>
      )}

      {/* Divider */}
      <div style={{ borderTop: '2.5px solid #000', margin: '1.8mm 0' }} />

      {/* Grand Total */}
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '18px', fontWeight: '900', lineHeight: 1.35, color: '#000' }}>
        <span>TOTAL:</span>
        <span>Rs.{grandTotal.toFixed(0)}</span>
      </div>

      {/* Divider */}
      <div style={{ borderTop: '2.5px solid #000', margin: '1.8mm 0' }} />

      {/* Footer */}
      <div style={{ textAlign: 'center', fontSize: '12px', fontWeight: '900', color: '#000', marginTop: '2mm' }}>
        {resolvedFooter}
      </div>
      <div style={{ textAlign: 'center', fontSize: '10px', fontWeight: '700', color: '#333', marginTop: '1mm' }}>
        Powered by Medivora
      </div>
    </div>
  );
}

// ── Shared Reusable Receipt Modal ─────────────────────────────────────────────
export default function ReceiptModal({
  isOpen,
  onClose,
  patientName,
  patientPhone,
  date,
  items = [],
  doctorFee = 0,
  billDiscount = 0,
  doctorName,
  pmdcNo,
}) {
  const receiptRef = useRef(null);
  const [isExporting, setIsExporting] = useState(false);

  if (!isOpen) return null;

  // Print directly
  const handlePrint = () => {
    window.print();
  };

  // Save as PNG Image
  const handleSaveImage = async () => {
    const el = receiptRef.current;
    if (!el) return;
    setIsExporting(true);
    try {
      const canvas = await html2canvas(el, {
        scale: 3,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
      });
      const link = document.createElement('a');
      const safeName = (patientName || 'Patient').replace(/[^a-zA-Z0-9_-]/g, '_');
      link.download = `Bill_${safeName}_${Date.now()}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    } catch (e) {
      console.error(e);
      showCustomAlert('Failed to save image: ' + e.message, 'Export Error', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  // Save as 80mm Thermal PDF
  const handleSavePDF = async () => {
    const el = receiptRef.current;
    if (!el) return;
    setIsExporting(true);
    try {
      const canvas = await html2canvas(el, {
        scale: 3,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
      });
      const imgData = canvas.toDataURL('image/png');
      const imgWidth = 80;
      const pageHeight = (canvas.height * imgWidth) / canvas.width;
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: [imgWidth, pageHeight],
      });
      pdf.addImage(imgData, 'PNG', 0, 0, imgWidth, pageHeight);
      const safeName = (patientName || 'Patient').replace(/[^a-zA-Z0-9_-]/g, '_');
      pdf.save(`Bill_${safeName}_${Date.now()}.pdf`);
    } catch (e) {
      console.error(e);
      showCustomAlert('Failed to save PDF: ' + e.message, 'Export Error', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-3 sm:p-4 backdrop-blur-sm overflow-y-auto"
      onClick={onClose}
    >
      <PrintStyles />
      <div
        className="bg-white rounded-2xl max-w-md w-full p-4 sm:p-6 shadow-2xl flex flex-col max-h-[95vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex justify-between items-center pb-3 mb-3 border-b">
          <div className="flex items-center gap-2">
            <Printer size={20} className="text-[#009999]" />
            <h3 className="text-base sm:text-lg font-bold text-[#0a2e52]">
              80mm Thermal Bill Preview
            </h3>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 p-1">
            <X size={20} />
          </button>
        </div>

        {/* Receipt Preview */}
        <div className="flex-1 overflow-y-auto py-2 bg-gray-50 rounded-xl p-3 flex justify-center items-start">
          <Receipt
            patientName={patientName}
            patientPhone={patientPhone}
            date={date}
            items={items}
            doctorFee={doctorFee}
            billDiscount={billDiscount}
            doctorName={doctorName}
            pmdcNo={pmdcNo}
            receiptRef={receiptRef}
          />
        </div>

        {/* Action Buttons */}
        <div className="mt-4 pt-3 border-t space-y-2">
          <button
            onClick={handlePrint}
            className="w-full bg-gradient-to-r from-[#0a4a6e] to-[#009999] hover:from-[#073049] hover:to-[#007f7f] text-white py-2.5 rounded-xl font-bold text-sm sm:text-base flex items-center justify-center gap-2 shadow-md transition-all active:scale-95"
          >
            <Printer size={18} /> Print Thermal Bill (80mm)
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={handleSaveImage}
              disabled={isExporting}
              className="bg-[#0a4a6e] hover:bg-[#073049] text-white py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all disabled:opacity-50"
            >
              <ImageIcon size={15} /> Save Image
            </button>
            <button
              onClick={handleSavePDF}
              disabled={isExporting}
              className="bg-[#009999] hover:bg-[#007f7f] text-white py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all disabled:opacity-50"
            >
              <FileText size={15} /> Save PDF
            </button>
          </div>

          <button
            onClick={onClose}
            className="w-full py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg text-xs font-semibold transition"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
