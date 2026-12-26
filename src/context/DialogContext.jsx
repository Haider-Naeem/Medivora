// src/context/DialogContext.jsx
// Custom Medivora alerts, confirmations, and toast notifications (zero browser system dialogs!)
import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Info,
  X,
  ShieldAlert,
} from 'lucide-react';

const DialogContext = (import.meta.hot && import.meta.hot.data.DialogContext) || createContext(null);
if (import.meta.hot) {
  import.meta.hot.dispose((data) => {
    data.DialogContext = DialogContext;
  });
}

// Imperative bridge for utility functions outside React components (e.g. calculations.js)
export const globalDialog = {
  alert: null,
  confirm: null,
  toast: null,
};

export function showCustomAlert(message, title = 'Notice', type = 'info') {
  if (globalDialog.alert) {
    return globalDialog.alert({ title, message, type });
  }
  console.warn('[Medivora Alert]', title, message);
  return Promise.resolve();
}

export function showCustomConfirm(message, options = {}) {
  if (globalDialog.confirm) {
    return globalDialog.confirm({ message, ...options });
  }
  return Promise.resolve(false);
}

export function showToast(message, type = 'success') {
  if (globalDialog.toast) {
    globalDialog.toast(message, type);
  }
}

export function DialogProvider({ children }) {
  const [modal, setModal] = useState(null); // { kind: 'alert'|'confirm', title, message, type, confirmText, cancelText, danger, resolve }
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback((message, type = 'success') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const showAlert = useCallback(({ title = 'Notice', message = '', type = 'info', buttonText = 'OK' }) => {
    return new Promise((resolve) => {
      setModal({
        kind: 'alert',
        title,
        message,
        type,
        confirmText: buttonText,
        resolve,
      });
    });
  }, []);

  const showConfirm = useCallback(
    ({
      title = 'Confirm Action',
      message = '',
      confirmText = 'Confirm',
      cancelText = 'Cancel',
      danger = false,
    }) => {
      return new Promise((resolve) => {
        setModal({
          kind: 'confirm',
          title,
          message,
          type: danger ? 'danger' : 'warning',
          confirmText,
          cancelText,
          danger,
          resolve,
        });
      });
    },
    []
  );

  useEffect(() => {
    globalDialog.alert = showAlert;
    globalDialog.confirm = showConfirm;
    globalDialog.toast = addToast;
    return () => {
      globalDialog.alert = null;
      globalDialog.confirm = null;
      globalDialog.toast = null;
    };
  }, [showAlert, showConfirm, addToast]);

  const handleClose = (result) => {
    if (modal?.resolve) modal.resolve(result);
    setModal(null);
  };

  const getIcon = (type) => {
    switch (type) {
      case 'success':
        return <CheckCircle2 className="text-emerald-600" size={26} />;
      case 'error':
      case 'danger':
        return <XCircle className="text-rose-600" size={26} />;
      case 'blocked':
        return <ShieldAlert className="text-rose-600" size={26} />;
      case 'warning':
        return <AlertTriangle className="text-amber-600" size={26} />;
      default:
        return <Info className="text-[#008b8b]" size={26} />;
    }
  };

  const getIconBg = (type) => {
    switch (type) {
      case 'success':
        return 'bg-emerald-50 border-emerald-200';
      case 'error':
      case 'danger':
      case 'blocked':
        return 'bg-rose-50 border-rose-200';
      case 'warning':
        return 'bg-amber-50 border-amber-200';
      default:
        return 'bg-teal-50 border-teal-200';
    }
  };

  return (
    <DialogContext.Provider value={{ showAlert, showConfirm, toast: addToast }}>
      {children}

      {/* Custom Toast Stack: bottom-centered on mobile so it never covers header/logo, top-right on desktop */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 sm:bottom-auto sm:top-4 sm:left-auto sm:right-4 sm:translate-x-0 z-[90] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start gap-2.5 px-4 py-3 rounded-2xl shadow-xl border backdrop-blur-md text-sm font-semibold animate-in fade-in slide-in-from-top-2 duration-200 ${
              t.type === 'error'
                ? 'bg-rose-50/95 border-rose-200 text-rose-900'
                : t.type === 'warning'
                ? 'bg-amber-50/95 border-amber-200 text-amber-900'
                : t.type === 'info'
                ? 'bg-teal-50/95 border-teal-200 text-[#073049]'
                : 'bg-emerald-50/95 border-emerald-200 text-emerald-900'
            }`}
          >
            <span className="shrink-0 mt-0.5">
              {t.type === 'error' ? (
                <XCircle size={18} className="text-rose-600" />
              ) : t.type === 'warning' ? (
                <AlertTriangle size={18} className="text-amber-600" />
              ) : t.type === 'info' ? (
                <Info size={18} className="text-[#008b8b]" />
              ) : (
                <CheckCircle2 size={18} className="text-emerald-600" />
              )}
            </span>
            <span className="flex-1 leading-snug whitespace-pre-line">{t.message}</span>
            <button
              type="button"
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              className="opacity-60 hover:opacity-100 p-0.5"
            >
              <X size={15} />
            </button>
          </div>
        ))}
      </div>

      {/* Custom Modal Dialog (Alert / Confirm) */}
      {modal && (
        <div
          className="fixed inset-0 z-[100] bg-[#073049]/60 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => (modal.kind === 'confirm' ? handleClose(false) : handleClose(true))}
        >
          <div
            className="bg-white rounded-3xl shadow-2xl border border-teal-100 max-w-md w-full overflow-hidden animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Top accent bar */}
            <div
              className={`h-1.5 w-full ${
                modal.type === 'error' || modal.type === 'danger' || modal.type === 'blocked'
                  ? 'bg-gradient-to-r from-rose-500 to-red-600'
                  : modal.type === 'warning'
                  ? 'bg-gradient-to-r from-amber-500 to-orange-500'
                  : modal.type === 'success'
                  ? 'bg-gradient-to-r from-emerald-500 to-teal-500'
                  : 'bg-gradient-to-r from-[#0a4a6e] to-[#009999]'
              }`}
            />

            <div className="p-6">
              <div className="flex items-start gap-3.5">
                <div className={`p-2.5 rounded-2xl border shrink-0 ${getIconBg(modal.type)}`}>
                  {getIcon(modal.type)}
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-lg font-extrabold text-[#073049] leading-tight">
                    {modal.title}
                  </h3>
                  <p className="text-sm text-slate-600 mt-1.5 whitespace-pre-line leading-relaxed">
                    {modal.message}
                  </p>
                </div>
              </div>

              <div className="mt-6 flex items-center justify-end gap-2.5">
                {modal.kind === 'confirm' && (
                  <button
                    type="button"
                    onClick={() => handleClose(false)}
                    className="px-4 py-2.5 rounded-xl text-sm font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 transition"
                  >
                    {modal.cancelText || 'Cancel'}
                  </button>
                )}
                <button
                  type="button"
                  autoFocus
                  onClick={() => handleClose(true)}
                  className={`px-5 py-2.5 rounded-xl text-sm font-bold text-white shadow-md transition active:scale-95 ${
                    modal.danger || modal.type === 'error' || modal.type === 'blocked'
                      ? 'bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-700 hover:to-red-700'
                      : 'bg-gradient-to-r from-[#0a4a6e] to-[#009999] hover:from-[#073049] hover:to-[#007f7f]'
                  }`}
                >
                  {modal.confirmText || 'OK'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </DialogContext.Provider>
  );
}

export function useDialog() {
  const ctx = useContext(DialogContext);
  if (!ctx) throw new Error('useDialog must be used inside DialogProvider');
  return ctx;
}
