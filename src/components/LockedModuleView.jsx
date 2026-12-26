// src/components/LockedModuleView.jsx
import React from 'react';
import { Lock, ShieldAlert, ArrowLeft, CheckCircle2 } from 'lucide-react';
import { getModuleForTab, MODULE_CATALOG } from '../utils/pricing';

export default function LockedModuleView({ tabKey, isExpired = false, onBack }) {
  const mod = getModuleForTab(tabKey);

  return (
    <div className="p-4 sm:p-8 flex items-center justify-center min-h-[70vh]">
      <div className="max-w-lg w-full bg-white rounded-3xl shadow-xl border border-teal-100 overflow-hidden text-center">
        <div
          className={`p-6 text-white ${
            isExpired
              ? 'bg-gradient-to-r from-rose-600 to-red-600'
              : 'bg-gradient-to-r from-[#0a4a6e] via-[#066d80] to-[#009999]'
          }`}
        >
          <div className="w-16 h-16 rounded-2xl bg-white/15 mx-auto flex items-center justify-center mb-3">
            {isExpired ? <ShieldAlert size={34} /> : <Lock size={34} />}
          </div>
          <h2 className="text-xl sm:text-2xl font-extrabold">
            {isExpired ? 'Subscription Expired' : `${mod?.label || 'Module'} Locked`}
          </h2>
          <p className="text-xs sm:text-sm text-white/85 mt-1">
            {isExpired
              ? 'Your clinic subscription has expired. Please renew with Medivora Admin to continue.'
              : `This module is not included in your clinic's active subscription plan.`}
          </p>
        </div>

        <div className="p-6 space-y-5">
          {!isExpired && mod && (
            <div className="p-4 rounded-2xl bg-[#f3fafb] border border-teal-200 space-y-1.5">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Add-on Subscription Rate
              </div>
              <div className="text-3xl font-black text-[#008b8b]">
                Rs. {mod.monthlyPrice.toLocaleString()}
                <span className="text-sm font-semibold text-slate-500"> / month</span>
              </div>
              <p className="text-xs text-slate-600 pt-1">{mod.description}</p>
            </div>
          )}

          <div className="text-left space-y-2 bg-slate-50 p-4 rounded-2xl border border-slate-200">
            <div className="text-xs font-extrabold text-[#0a2e52] uppercase tracking-wider">
              Medivora Module Pricing
            </div>
            {MODULE_CATALOG.map((m) => (
              <div key={m.key} className="flex items-center justify-between text-xs text-slate-600">
                <span className="flex items-center gap-1.5 font-medium">
                  <CheckCircle2 size={13} className="text-[#009999]" />
                  {m.label}
                </span>
                <span className="font-bold text-[#0a2e52]">Rs. {m.monthlyPrice.toLocaleString()}/mo</span>
              </div>
            ))}
          </div>

          <p className="text-xs text-slate-500">
            Contact your <strong>Medivora Administrator</strong> to activate this module—access unlocks instantly in real time once approved.
          </p>

          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-[#0a4a6e] to-[#009999] hover:from-[#073049] hover:to-[#007f7f] text-white font-bold text-sm flex items-center justify-center gap-2 shadow"
            >
              <ArrowLeft size={16} /> Back to Settings
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
