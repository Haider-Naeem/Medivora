// src/context/AuthContext.jsx
import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  db,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  onSnapshot,
  query,
  where,
  isFirebaseConfigured,
} from '../utils/firebase';
import { getClinicPlanInfo } from '../utils/pricing';
import { useDialog } from './DialogContext';

const AuthContext = (import.meta.hot && import.meta.hot.data.AuthContext) || createContext(null);
if (import.meta.hot) {
  import.meta.hot.dispose((data) => {
    data.AuthContext = AuthContext;
  });
}

const SESSION_STORAGE_KEY = 'medivora_session_v1';
const ACTIVE_DR_STORAGE_PREFIX = 'medivora_active_dr_';

// Deterministic SHA-256 hashing with fallback for non-HTTPS local LAN testing
export async function hashPassword(password, salt) {
  const input = `${salt}::${password}::medivora_v1`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoder = new TextEncoder();
    const buf = await crypto.subtle.digest('SHA-256', encoder.encode(input));
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Fallback deterministic hash when crypto.subtle is unavailable (HTTP LAN)
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(16, '0');
}

export function generateSalt() {
  return `slt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function generateSessionId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sess_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

function getDeviceSummary() {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : 'Web';
  const isMobile = /Android|iPhone|iPad|Mobile/i.test(ua);
  return `${isMobile ? 'Mobile' : 'Desktop'} • ${new Date().toLocaleTimeString()}`;
}

export function AuthProvider({ children }) {
  const { showAlert, toast } = useDialog();

  const [session, setSession] = useState(() => {
    try {
      const saved = localStorage.getItem(SESSION_STORAGE_KEY);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [account, setAccount] = useState(null);
  const [clinic, setClinic] = useState(() => {
    try {
      const cached = localStorage.getItem('medivora_clinic_cache_v1');
      return cached ? JSON.parse(cached) : null;
    } catch {
      return null;
    }
  });
  const [authLoading, setAuthLoading] = useState(false);
  const [activeDoctorId, setActiveDoctorIdState] = useState('');

  const forcedLogoutRef = useRef(false);

  const clearLocalSession = useCallback(() => {
    localStorage.removeItem(SESSION_STORAGE_KEY);
    localStorage.removeItem('medivora_clinic_cache_v1');
    setSession(null);
    setAccount(null);
    setClinic(null);
    setAuthLoading(false);
  }, []);

  const logout = useCallback(
    async (silent = false) => {
      forcedLogoutRef.current = true;
      const currentSession = session;
      clearLocalSession();
      if (currentSession?.accountId && isFirebaseConfigured) {
        try {
          const accRef = doc(db, 'saas_accounts', currentSession.accountId);
          const snap = await getDoc(accRef);
          if (snap.exists()) {
            const existingSessions = Array.isArray(snap.data().activeSessions)
              ? snap.data().activeSessions
              : [];
            const remaining = existingSessions.filter(
              (s) => s.sessionId !== currentSession.sessionId
            );
            await updateDoc(accRef, {
              activeSessions: remaining,
              activeSessionId: remaining.length > 0 ? remaining[remaining.length - 1].sessionId : '',
            });
          }
        } catch {
          // ignore cleanup failure
        }
      }
      if (!silent) {
        toast('Signed out of Medivora.', 'info');
      }
    },
    [session, clearLocalSession, toast]
  );

  // Real-time listener on account doc: enforces single-device logout + instant admin block without blocking UI!
  useEffect(() => {
    if (!session?.accountId || !isFirebaseConfigured) {
      return;
    }

    forcedLogoutRef.current = false;

    const accRef = doc(db, 'saas_accounts', session.accountId);
    const unsubAcc = onSnapshot(
      accRef,
      (snap) => {
        if (forcedLogoutRef.current) return;

        if (!snap.exists()) {
          forcedLogoutRef.current = true;
          clearLocalSession();
          showAlert({
            title: 'Account Removed',
            message: 'Your Medivora account is no longer active. Please contact the administrator.',
            type: 'blocked',
          });
          return;
        }

        const data = { id: snap.id, ...snap.data() };

        // 1. Real-time Admin Block enforcement
        if (data.isBlocked) {
          forcedLogoutRef.current = true;
          clearLocalSession();
          showAlert({
            title: 'Account Suspended',
            message:
              data.blockReason ||
              'Your clinic account has been blocked by Medivora Admin. Please contact support to restore access.',
            type: 'blocked',
          });
          return;
        }

        // 2. Real-time Multi-Device Session Limit enforcement (Basic: 2, Basic Plus: 3, Pro: 4)
        if (data.role === 'clinic') {
          const sessions = Array.isArray(data.activeSessions) ? data.activeSessions : null;
          const isKicked = sessions
            ? !sessions.some((s) => s.sessionId === session.sessionId)
            : Boolean(data.activeSessionId && data.activeSessionId !== session.sessionId);

          if (isKicked) {
            forcedLogoutRef.current = true;
            clearLocalSession();
            const maxDev = data.maxDevices || 2;
            showAlert({
              title: 'Logged Out — Device Limit Reached',
              message:
                `Your session was signed out because another device logged in (or Admin forced logout).\n\nYour current plan allows up to ${maxDev} active devices at once.`,
              type: 'warning',
            });
            return;
          }
        }

        setAccount(data);
      },
      (err) => {
        console.error('Account listener error:', err);
      }
    );

    return () => unsubAcc();
  }, [session?.accountId, session?.sessionId, clearLocalSession, showAlert]);

  // Real-time listener on clinic document (settings, doctors, modules, subscription)
  useEffect(() => {
    if (!session?.clinicId || session.role !== 'clinic' || !isFirebaseConfigured) {
      if (!session?.clinicId) setClinic(null);
      return;
    }

    const clinicRef = doc(db, 'clinics', session.clinicId);
    const unsubClinic = onSnapshot(
      clinicRef,
      (snap) => {
        if (forcedLogoutRef.current) return;
        if (snap.exists()) {
          const data = { id: snap.id, ...snap.data() };
          if (data.isBlocked) {
            forcedLogoutRef.current = true;
            clearLocalSession();
            showAlert({
              title: 'Clinic Account Suspended',
              message:
                data.blockReason ||
                'Your clinic subscription has been suspended by Medivora Admin. Please contact support.',
              type: 'blocked',
            });
            return;
          }
          setClinic(data);
          try {
            localStorage.setItem('medivora_clinic_cache_v1', JSON.stringify(data));
          } catch {
            // ignore storage quota
          }
        }
      },
      (err) => {
        console.error('Clinic listener error:', err);
      }
    );

    return () => unsubClinic();
  }, [session?.clinicId, session?.role, clearLocalSession, showAlert]);

  // Sync active doctor selection per clinic
  useEffect(() => {
    if (!clinic?.id) {
      setActiveDoctorIdState('');
      return;
    }
    const doctors = clinic.doctors || [];
    if (doctors.length === 0) {
      setActiveDoctorIdState('');
      return;
    }
    const savedDrId = localStorage.getItem(`${ACTIVE_DR_STORAGE_PREFIX}${clinic.id}`);
    if (savedDrId && doctors.some((d) => d.id === savedDrId)) {
      setActiveDoctorIdState(savedDrId);
    } else {
      const defDr = doctors.find((d) => d.isDefault) || doctors[0];
      setActiveDoctorIdState(defDr.id);
    }
  }, [clinic?.id, clinic?.doctors]);

  const setActiveDoctorId = useCallback(
    (drId) => {
      setActiveDoctorIdState(drId);
      if (clinic?.id) {
        localStorage.setItem(`${ACTIVE_DR_STORAGE_PREFIX}${clinic.id}`, drId);
      }
    },
    [clinic?.id]
  );

  const activeDoctor = useMemo(() => {
    const doctors = clinic?.doctors || [];
    const found = doctors.find((d) => d.id === activeDoctorId) || doctors.find((d) => d.isDefault) || doctors[0];
    if (found) return found;
    return {
      id: 'default',
      name: clinic?.doctorName || 'Doctor',
      licenseNo: clinic?.licenseNumber || '',
      specialty: 'General Physician',
    };
  }, [clinic, activeDoctorId]);

  // Ensure initial Super Admin exists in Firestore if user signs in with env Super Admin credentials
  const ensureSuperAdminSeeded = useCallback(async (identifier, password) => {
    const envEmail = (import.meta.env.VITE_SUPER_ADMIN_EMAIL || 'admin@medivora.app').trim().toLowerCase();
    const envPass = (import.meta.env.VITE_SUPER_ADMIN_PASSWORD || 'Medivora@2026').trim();

    const matchesAdminId = identifier === envEmail || identifier === 'admin';
    if (!matchesAdminId || password !== envPass) return null;

    // Check if ANY admin exists already
    const existingAdminSnap = await getDocs(
      query(collection(db, 'saas_accounts'), where('role', '==', 'admin'))
    );
    if (!existingAdminSnap.empty) return null;

    const salt = generateSalt();
    const passwordHash = await hashPassword(envPass, salt);
    const adminId = 'super_admin_main';
    const adminDoc = {
      email: envEmail,
      username: 'admin',
      name: 'Medivora Super Admin',
      role: 'admin',
      salt,
      passwordHash,
      isBlocked: false,
      activeSessionId: '',
      createdAt: new Date().toISOString(),
    };
    await setDoc(doc(db, 'saas_accounts', adminId), adminDoc);
    return { id: adminId, ...adminDoc };
  }, []);

  // Login handler (email or username + password)
  const login = useCallback(
    async (identifierRaw, password) => {
      if (!isFirebaseConfigured) {
        throw new Error(
          'Firebase Web App config is not set in .env yet. Please add VITE_FIREBASE_API_KEY, VITE_FIREBASE_MESSAGING_SENDER_ID, and VITE_FIREBASE_APP_ID for project clinic-pos-250e0.'
        );
      }

      const identifier = (identifierRaw || '').trim().toLowerCase();
      if (!identifier || !password) {
        throw new Error('Please enter both Email/Username and Password.');
      }

      const withTimeout = (promise, ms = 12000) =>
        Promise.race([
          promise,
          new Promise((_, reject) =>
            setTimeout(
              () =>
                reject(
                  new Error(
                    'Connection timed out. Please check your internet connection and verify Firestore Database is created in Firebase Console (clinic-pos-250e0).'
                  )
                ),
              ms
            )
          ),
        ]);

      let snap;
      try {
        // Single targeted query: email if it contains '@', else username
        const field = identifier.includes('@') ? 'email' : 'username';
        snap = await withTimeout(
          getDocs(query(collection(db, 'saas_accounts'), where(field, '==', identifier)))
        );
      } catch (fbErr) {
        if (fbErr?.code === 'permission-denied') {
          throw new Error(
            'Firestore permission denied! Open Firebase Console -> Firestore Database -> Rules, and allow read/write on saas_accounts and clinics.'
          );
        }
        throw fbErr;
      }

      let accData = null;
      if (!snap.empty) {
        const d = snap.docs[0];
        accData = { id: d.id, ...d.data() };
      } else {
        // First-time Super Admin bootstrap
        accData = await withTimeout(ensureSuperAdminSeeded(identifier, password));
      }

      if (!accData) {
        throw new Error('Invalid email/username or password.');
      }

      if (accData.isBlocked) {
        throw new Error(
          accData.blockReason ||
            'Your account has been suspended by Medivora Admin. Please contact support.'
        );
      }

      const computedHash = await hashPassword(password, accData.salt || '');
      if (computedHash !== accData.passwordHash) {
        throw new Error('Invalid email/username or password.');
      }

      const newSessionId = generateSessionId();
      const nextSession = {
        accountId: accData.id,
        role: accData.role,
        clinicId: accData.clinicId || null,
        email: accData.email,
        sessionId: newSessionId,
      };

      // Determine plan device limit (Basic: 2, Basic Plus: 3, Pro: 4)
      let maxDevices = 2;
      if (accData.role === 'clinic' && accData.clinicId) {
        try {
          const clinicSnap = await withTimeout(getDoc(doc(db, 'clinics', accData.clinicId)));
          if (clinicSnap.exists()) {
            const cData = clinicSnap.data();
            maxDevices = getClinicPlanInfo(cData).maxDevices;
          }
        } catch {
          maxDevices = accData.maxDevices || 2;
        }
      } else if (accData.role === 'admin') {
        maxDevices = 5;
      }

      const deviceSummary = getDeviceSummary();
      const existingSessions = Array.isArray(accData.activeSessions)
        ? accData.activeSessions.filter((s) => s && s.sessionId && s.sessionId !== newSessionId)
        : [];
      const updatedSessions = [
        ...existingSessions,
        {
          sessionId: newSessionId,
          device: deviceSummary,
          loginAt: new Date().toISOString(),
        },
      ].slice(-maxDevices); // Keeps newest `maxDevices` sessions; evicts oldest in real time!

      await withTimeout(
        updateDoc(doc(db, 'saas_accounts', accData.id), {
          activeSessionId: newSessionId,
          activeSessions: updatedSessions,
          maxDevices,
          lastLoginAt: new Date().toISOString(),
          lastDevice: deviceSummary,
        })
      );

      localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(nextSession));
      forcedLogoutRef.current = false;
      setSession(nextSession);
      setAccount({
        ...accData,
        activeSessionId: newSessionId,
        activeSessions: updatedSessions,
        maxDevices,
      });
      return nextSession;
    },
    [ensureSuperAdminSeeded]
  );

  const value = useMemo(
    () => ({
      session,
      account,
      clinic,
      clinicId: session?.clinicId || null,
      isAdmin: session?.role === 'admin',
      isAuthenticated: Boolean(session?.accountId),
      authLoading,
      activeDoctor,
      activeDoctorId,
      setActiveDoctorId,
      login,
      logout,
    }),
    [session, account, clinic, authLoading, activeDoctor, activeDoctorId, setActiveDoctorId, login, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
