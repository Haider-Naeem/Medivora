// src/components/Login.jsx
import React, { useState } from 'react';
import {
  User,
  Lock,
  Eye,
  EyeOff,
  ArrowRight,
  Users,
  Pill,
  BarChart3,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isFirebaseConfigured } from '../utils/firebase';
import { MedivoraLogo, HeartbeatLine } from './MedivoraLogo';

export default function Login() {
  const { login } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(identifier, password);
    } catch (err) {
      setError(err.message || 'Sign in failed. Please check your credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full relative overflow-hidden bg-gradient-to-br from-[#eaf6fa] via-[#f5fbfd] to-[#d9f0f5] flex items-center justify-center p-4 sm:p-6 lg:p-10">
      {/* Soft Clinical Background Orbs */}
      <div className="pointer-events-none absolute -top-24 -left-24 w-96 h-96 rounded-full bg-teal-300/20 blur-3xl" />
      <div className="pointer-events-none absolute top-1/4 right-1/3 w-80 h-80 rounded-full bg-cyan-200/30 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-24 right-0 w-[28rem] h-[28rem] rounded-full bg-[#009999]/15 blur-3xl" />

      {/* Bottom Decorative Teal Waves + Heartbeat (matching Medivora reference design) */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-0 overflow-hidden">
        <svg
          viewBox="0 0 1440 220"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="w-full h-32 sm:h-44 lg:h-52 object-cover"
          preserveAspectRatio="none"
        >
          <path
            d="M0 95C220 35 420 155 720 120C1020 85 1230 140 1440 175V220H0V95Z"
            fill="#00a8a8"
            fillOpacity="0.28"
          />
          <path
            d="M0 115C260 65 460 185 760 150C1060 115 1260 165 1440 190V220H0V115Z"
            fill="url(#medivoraWaveGrad)"
          />
          <defs>
            <linearGradient id="medivoraWaveGrad" x1="0" y1="120" x2="1440" y2="220" gradientUnits="userSpaceOnUse">
              <stop stopColor="#007f8c" />
              <stop offset="0.55" stopColor="#009999" />
              <stop offset="1" stopColor="#26c6da" />
            </linearGradient>
          </defs>
        </svg>
        <HeartbeatLine className="hidden sm:block absolute bottom-5 left-8 w-44 text-white/75" />
      </div>

      {/* Main Content Container */}
      <div className="relative z-10 w-full max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
        {/* ── LEFT HERO SECTION ── */}
        <div className="lg:col-span-7 space-y-6 text-center lg:text-left">
          <div className="flex justify-center lg:justify-start">
            <MedivoraLogo size="lg" />
          </div>

          <div className="space-y-3">
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-black tracking-tight leading-[1.08]">
              <span className="text-[#0a2e52] block">Your Health,</span>
              <span className="text-[#009999] block">Our Priority</span>
            </h1>
            <p className="text-slate-600 text-base sm:text-lg max-w-md mx-auto lg:mx-0 font-medium leading-relaxed">
              Manage patients, track medicines and stay connected – all in one place.
            </p>
          </div>

          {/* 3 Feature Tiles (Matching Screenshot) */}
          <div className="grid grid-cols-3 gap-3 sm:gap-4 max-w-md mx-auto lg:mx-0 pt-2">
            <div className="bg-white/90 backdrop-blur-sm rounded-2xl p-3.5 sm:p-4 shadow-md border border-teal-100/80 flex flex-col items-center text-center gap-2">
              <div className="w-11 h-11 rounded-xl bg-sky-50 text-[#0284c7] flex items-center justify-center">
                <Users size={22} />
              </div>
              <span className="text-xs font-bold text-[#0a2e52] leading-tight">
                Patient Management
              </span>
            </div>

            <div className="bg-white/90 backdrop-blur-sm rounded-2xl p-3.5 sm:p-4 shadow-md border border-teal-100/80 flex flex-col items-center text-center gap-2">
              <div className="w-11 h-11 rounded-xl bg-teal-50 text-[#009999] flex items-center justify-center">
                <Pill size={22} />
              </div>
              <span className="text-xs font-bold text-[#0a2e52] leading-tight">
                Medicine Tracking
              </span>
            </div>

            <div className="bg-white/90 backdrop-blur-sm rounded-2xl p-3.5 sm:p-4 shadow-md border border-teal-100/80 flex flex-col items-center text-center gap-2">
              <div className="w-11 h-11 rounded-xl bg-cyan-50 text-[#0891b2] flex items-center justify-center">
                <BarChart3 size={22} />
              </div>
              <span className="text-xs font-bold text-[#0a2e52] leading-tight">
                Sales & Reports
              </span>
            </div>
          </div>
        </div>

        {/* ── RIGHT LOGIN CARD (NO Forgot Password per user request) ── */}
        <div className="lg:col-span-5 flex justify-center">
          <div className="w-full max-w-md bg-white/95 backdrop-blur-md rounded-[2rem] shadow-2xl shadow-teal-900/10 border border-white p-7 sm:p-10">
            <MedivoraLogo centered size="md" />

            <div className="text-center mt-6 mb-6">
              <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0a2e52]">Login</h2>
              <p className="text-sm text-slate-500 mt-1 font-medium">
                Welcome back! Please sign in to continue.
              </p>
            </div>

            {!isFirebaseConfigured && (
              <div className="mb-5 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start gap-2.5">
                <AlertTriangle size={18} className="text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">Firebase Web Config Needed</div>
                  <p className="mt-0.5 leading-relaxed">
                    Add your Web App <code className="font-mono font-bold">VITE_FIREBASE_API_KEY</code>,{' '}
                    <code className="font-mono font-bold">VITE_FIREBASE_MESSAGING_SENDER_ID</code>, and{' '}
                    <code className="font-mono font-bold">VITE_FIREBASE_APP_ID</code> for{' '}
                    <span className="font-bold">clinic-pos-250e0</span> in <code className="font-mono">.env</code>.
                  </p>
                </div>
              </div>
            )}

            {error && (
              <div className="mb-5 p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-start gap-2">
                <AlertTriangle size={16} className="text-rose-600 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Email or Username */}
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-slate-400">
                  <User size={18} />
                </div>
                <input
                  type="text"
                  autoComplete="username"
                  placeholder="Email or Username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="w-full pl-11 pr-4 py-3.5 rounded-xl border border-slate-300 text-sm font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#009999] focus:border-[#009999] bg-slate-50/40 focus:bg-white transition"
                />
              </div>

              {/* Password */}
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-4 flex items-center pointer-events-none text-slate-400">
                  <Lock size={18} />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-11 pr-11 py-3.5 rounded-xl border border-slate-300 text-sm font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#009999] focus:border-[#009999] bg-slate-50/40 focus:bg-white transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>

              {/* Login Submit Button */}
              <button
                type="submit"
                disabled={submitting}
                className="w-full mt-2 py-3.5 rounded-xl bg-gradient-to-r from-[#009999] to-[#00a8a8] hover:from-[#008282] hover:to-[#009494] text-white font-bold text-base shadow-lg shadow-teal-600/25 flex items-center justify-center gap-2 transition active:scale-[0.99] disabled:opacity-60"
              >
                {submitting ? (
                  <>
                    <Loader2 size={18} className="animate-spin" />
                    <span>Signing in...</span>
                  </>
                ) : (
                  <>
                    <span>Login</span>
                    <ArrowRight size={18} />
                  </>
                )}
              </button>
            </form>

            <p className="text-center text-[11px] text-slate-400 mt-6 font-medium">
              Need clinic credentials? Contact your Medivora administrator.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
