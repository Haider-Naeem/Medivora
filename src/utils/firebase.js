// src/utils/firebase.js
import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  initializeFirestore,
  getFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  collection,
  getDocs,
  addDoc,
  deleteDoc,
  doc,
  setDoc,
  updateDoc,
  getDoc,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  getCountFromServer,
  increment,
} from 'firebase/firestore';

const apiKey = (import.meta.env.VITE_FIREBASE_API_KEY || '').trim();
const projectId = (import.meta.env.VITE_FIREBASE_PROJECT_ID || '').trim();

export const isFirebaseConfigured = Boolean(
  apiKey &&
    projectId &&
    !apiKey.startsWith('REPLACE_WITH')
);

const firebaseConfig = {
  apiKey: apiKey || 'missing-api-key',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || `${projectId || 'clinic-pos-250e0'}.firebaseapp.com`,
  projectId: projectId || 'clinic-pos-250e0',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || `${projectId || 'clinic-pos-250e0'}.firebasestorage.app`,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
  ...(import.meta.env.VITE_FIREBASE_MEASUREMENT_ID
    ? { measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID }
    : {}),
};

const existingApps = getApps();
const app = existingApps.length ? getApp() : initializeApp(firebaseConfig);

// Fast Firestore setup: auto-detect long polling (prevents WebChannel hangs) + IndexedDB local cache for instant loads
let db;
try {
  db = initializeFirestore(app, {
    experimentalAutoDetectLongPolling: true,
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager(),
    }),
  });
} catch {
  // Fallback if Firestore was already initialized during Vite HMR
  db = getFirestore(app);
}

/**
 * Multi-tenant Firestore helpers: every clinic's data lives strictly under clinics/{clinicId}/{subcollection}
 */
export const clinicCollection = (clinicId, subcollection) => {
  if (!clinicId) throw new Error('Missing clinicId for multi-tenant query.');
  return collection(db, 'clinics', clinicId, subcollection);
};

export const clinicDoc = (clinicId, subcollection, docId) => {
  if (!clinicId) throw new Error('Missing clinicId for multi-tenant doc.');
  return doc(db, 'clinics', clinicId, subcollection, docId);
};

export {
  db,
  collection,
  getDocs,
  addDoc,
  deleteDoc,
  doc,
  setDoc,
  updateDoc,
  getDoc,
  onSnapshot,
  query,
  where,
  orderBy,
  limit,
  getCountFromServer,
  increment,
};
