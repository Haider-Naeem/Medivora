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
    <div className="min-h-[100dvh] w-full relative overflow-hidden [color-scheme:dark] bg-gradient-to-br from-[#041524] via-[#072438] to-[#042d3a] flex items-center justify-center px-4 py-6 sm:p-6 lg:p-10">
      {/* Clipped Ambient Background Orbs & Waves (never extends scroll height) */}
      <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden">
        <div className="absolute -top-24 -left-24 w-72 sm:w-96 h-72 sm:h-96 rounded-full bg-teal-400/15 blur-3xl" />
        <div className="absolute top-1/4 right-1/4 w-64 sm:w-80 h-64 sm:h-80 rounded-full bg-cyan-400/10 blur-3xl" />
        <div className="absolute -bottom-24 right-0 w-80 sm:w-[28rem] h-80 sm:h-[28rem] rounded-full bg-[#00a6a6]/15 blur-3xl" />

        {/* Bottom Decorative Teal Waves + Heartbeat */}
        <div className="absolute inset-x-0 bottom-0">
          <svg
            viewBox="0 0 1440 220"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="w-full h-24 sm:h-36 lg:h-48 object-cover"
            preserveAspectRatio="none"
          >
            <path
              d="M0 95C220 35 420 155 720 120C1020 85 1230 140 1440 175V220H0V95Z"
              fill="#14b8a6"
              fillOpacity="0.14"
            />
            <path
              d="M0 115C260 65 460 185 760 150C1060 115 1260 165 1440 190V220H0V115Z"
              fill="url(#medivoraDarkWaveGrad)"
              fillOpacity="0.45"
            />
            <defs>
              <linearGradient id="medivoraDarkWaveGrad" x1="0" y1="120" x2="1440" y2="220" gradientUnits="userSpaceOnUse">
                <stop stopColor="#064e5f" />
                <stop offset="0.55" stopColor="#008b8b" />
                <stop offset="1" stopColor="#0e7490" />
              </linearGradient>
            </defs>
          </svg>
          <HeartbeatLine className="hidden lg:block absolute bottom-5 left-8 w-44 text-teal-300/45" />
        </div>
      </div>

      {/* Main Content Container */}
      <div className="relative z-10 w-full max-w-md lg:max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-10 items-center">
        {/* ── DESKTOP LEFT HERO SECTION (hidden on mobile so Login is immediate & single-branded) ── */}
        <div className="hidden lg:block lg:col-span-7 space-y-6 text-left">
          <div className="flex justify-start">
            <MedivoraLogo dark size="lg" />
          </div>

          <div className="space-y-3">
            <h1 className="text-5xl xl:text-6xl font-black tracking-tight leading-[1.08]">
              <span className="text-white block">Your Health,</span>
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#2dd4bf] to-[#22d3ee] block">
                Our Priority
              </span>
            </h1>
            <p className="text-slate-300/90 text-lg max-w-md font-medium leading-relaxed">
              Manage patients, track medicines and stay connected – all in one place.
            </p>
          </div>

          {/* 3 Feature Tiles */}
          <div className="grid grid-cols-3 gap-4 max-w-md pt-2">
            <div className="bg-white/[0.06] backdrop-blur-md rounded-2xl p-4 shadow-lg shadow-black/20 border border-white/10 flex flex-col items-center text-center gap-2">
              <div className="w-11 h-11 rounded-xl bg-sky-500/15 border border-sky-400/20 text-sky-300 flex items-center justify-center">
                <Users size={22} />
              </div>
              <span className="text-xs font-bold text-slate-100 leading-tight">
                Patient Management
              </span>
            </div>

            <div className="bg-white/[0.06] backdrop-blur-md rounded-2xl p-4 shadow-lg shadow-black/20 border border-white/10 flex flex-col items-center text-center gap-2">
              <div className="w-11 h-11 rounded-xl bg-teal-500/15 border border-teal-400/20 text-teal-300 flex items-center justify-center">
                <Pill size={22} />
              </div>
              <span className="text-xs font-bold text-slate-100 leading-tight">
                Medicine Tracking
              </span>
            </div>

            <div className="bg-white/[0.06] backdrop-blur-md rounded-2xl p-4 shadow-lg shadow-black/20 border border-white/10 flex flex-col items-center text-center gap-2">
              <div className="w-11 h-11 rounded-xl bg-cyan-500/15 border border-cyan-400/20 text-cyan-300 flex items-center justify-center">
                <BarChart3 size={22} />
              </div>
              <span className="text-xs font-bold text-slate-100 leading-tight">
                Sales & Reports
              </span>
            </div>
          </div>
        </div>

        {/* ── LOGIN CARD (Primary focus on mobile, right column on desktop) ── */}
        <div className="lg:col-span-5 flex flex-col items-center w-full">
          <div className="w-full max-w-md bg-[#0a253a]/85 backdrop-blur-xl rounded-3xl sm:rounded-[2rem] shadow-2xl shadow-black/40 border border-teal-400/15 ring-1 ring-white/10 p-6 sm:p-8 lg:p-10">
            <MedivoraLogo dark centered size="md" />

            <div className="text-center mt-5 mb-5 sm:mt-6 sm:mb-6">
              <h2 className="text-xl sm:text-2xl lg:text-3xl font-extrabold text-white">Login</h2>
              <p className="text-xs sm:text-sm text-slate-300/80 mt-1 font-medium">
                Welcome back! Please sign in to continue.
              </p>
            </div>

            {!isFirebaseConfigured && (
              <div className="mb-4 sm:mb-5 p-3.5 rounded-2xl bg-amber-500/15 border border-amber-400/30 text-amber-100 text-xs flex items-start gap-2.5">
                <AlertTriangle size={18} className="text-amber-300 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">Firebase Web Config Needed</div>
                  <p className="mt-0.5 leading-relaxed text-amber-100/90">
                    Add your Web App <code className="font-mono font-bold">VITE_FIREBASE_API_KEY</code>,{' '}
                    <code className="font-mono font-bold">VITE_FIREBASE_MESSAGING_SENDER_ID</code>, and{' '}
                    <code className="font-mono font-bold">VITE_FIREBASE_APP_ID</code> for{' '}
                    <span className="font-bold">clinic-pos-250e0</span> in <code className="font-mono">.env</code>.
                  </p>
                </div>
              </div>
            )}

            {error && (
              <div className="mb-4 sm:mb-5 p-3.5 rounded-2xl bg-rose-500/15 border border-rose-400/30 text-rose-200 text-xs font-semibold flex items-start gap-2">
                <AlertTriangle size={16} className="text-rose-400 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5 sm:space-y-4">
              {/* Email or Username */}
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 sm:pl-4 flex items-center pointer-events-none text-slate-400">
                  <User size={18} />
                </div>
                <input
                  type="text"
                  autoComplete="username"
                  placeholder="Email or Username"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="w-full pl-10 sm:pl-11 pr-4 py-3 sm:py-3.5 rounded-xl border border-white/15 text-base sm:text-sm font-medium text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-400/80 focus:border-teal-400 bg-[#041827]/80 focus:bg-[#041827] transition"
                />
              </div>

              {/* Password */}
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 sm:pl-4 flex items-center pointer-events-none text-slate-400">
                  <Lock size={18} />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 sm:pl-11 pr-11 py-3 sm:py-3.5 rounded-xl border border-white/15 text-base sm:text-sm font-medium text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-400/80 focus:border-teal-400 bg-[#041827]/80 focus:bg-[#041827] transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-teal-300 transition"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>

              {/* Login Submit Button */}
              <button
                type="submit"
                disabled={submitting}
                className="w-full mt-2 py-3.5 rounded-xl bg-gradient-to-r from-[#00a6a6] to-[#0891b2] hover:from-[#00b8b8] hover:to-[#0ea5e9] text-white font-bold text-base shadow-lg shadow-teal-500/25 flex items-center justify-center gap-2 transition active:scale-[0.99] disabled:opacity-60"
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

            <p className="text-center text-[11px] text-slate-400 mt-5 sm:mt-6 font-medium leading-relaxed">
              Need clinic credentials? Contact your Medivora administrator.
            </p>
          </div>

          {/* Compact Feature Strip for Mobile & Tablet */}
          <div className="lg:hidden w-full max-w-md grid grid-cols-3 gap-2.5 mt-4">
            <div className="bg-white/[0.06] backdrop-blur-md rounded-2xl py-2.5 px-2 shadow-md shadow-black/20 border border-white/10 flex flex-col items-center text-center gap-1.5">
              <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-400/20 text-sky-300 flex items-center justify-center">
                <Users size={16} />
              </div>
              <span className="text-[11px] font-bold text-slate-200 leading-tight">
                Patients
              </span>
            </div>

            <div className="bg-white/[0.06] backdrop-blur-md rounded-2xl py-2.5 px-2 shadow-md shadow-black/20 border border-white/10 flex flex-col items-center text-center gap-1.5">
              <div className="w-8 h-8 rounded-lg bg-teal-500/15 border border-teal-400/20 text-teal-300 flex items-center justify-center">
                <Pill size={16} />
              </div>
              <span className="text-[11px] font-bold text-slate-200 leading-tight">
                Medicines
              </span>
            </div>

            <div className="bg-white/[0.06] backdrop-blur-md rounded-2xl py-2.5 px-2 shadow-md shadow-black/20 border border-white/10 flex flex-col items-center text-center gap-1.5">
              <div className="w-8 h-8 rounded-lg bg-cyan-500/15 border border-cyan-400/20 text-cyan-300 flex items-center justify-center">
                <BarChart3 size={16} />
              </div>
              <span className="text-[11px] font-bold text-slate-200 leading-tight">
                Reports
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
