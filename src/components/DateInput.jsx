// src/components/DateInput.jsx
// Clean left-to-right "DD-MMM-YYYY" (e.g. 26-Dec-2026) display with native calendar picker
import React, { useRef } from 'react';
import { Calendar } from 'lucide-react';
import { formatDateDDMMMYYYY } from '../utils/dateUtils';

export default function DateInput({
  value,
  onChange,
  className = '',
  placeholder = 'Select date',
}) {
  const inputRef = useRef(null);

  const openPicker = () => {
    const el = inputRef.current;
    if (!el) return;
    if (typeof el.showPicker === 'function') {
      try {
        el.showPicker();
      } catch {
        el.focus();
      }
    } else {
      el.focus();
    }
  };

  return (
    <div
      onClick={openPicker}
      className={`relative flex items-center justify-between cursor-pointer select-none ${className}`}
    >
      <span
        dir="ltr"
        style={{ direction: 'ltr', unicodeBidi: 'isolate' }}
        className={`truncate ${value ? 'text-[#0a2e52] font-semibold' : 'text-slate-400'}`}
      >
        {value ? formatDateDDMMMYYYY(value) : placeholder}
      </span>
      <Calendar size={16} className="text-slate-500 shrink-0 ml-2 pointer-events-none" />
      <input
        ref={inputRef}
        type="date"
        value={value || ''}
        onChange={onChange}
        className="absolute inset-0 opacity-0 w-full h-full cursor-pointer"
        aria-label="Select date"
      />
    </div>
  );
}
