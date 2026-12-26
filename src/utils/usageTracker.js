// src/utils/usageTracker.js
// Lightweight batched per-clinic Firebase daily reads/writes/deletes tracker + direct Firestore live stats fetcher
import {
  db,
  doc,
  clinicCollection,
  clinicDoc,
  setDoc,
  getDoc,
  getDocs,
  deleteDoc,
  query,
  where,
  getCountFromServer,
  increment,
} from './firebase';

export const FIREBASE_FREE_LIMITS = {
  readsPerDay: 50000,
  writesPerDay: 20000,
  deletesPerDay: 20000,
  storageMB: 1024, // 1 GiB
};

export function getTodayDateKey() {
  return new Date().toLocaleDateString('en-CA', {
    timeZone: 'Asia/Karachi',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
}

// In-memory debounced counter buffer so tracking itself uses minimal Firestore writes
const pendingCounters = new Map(); // clinicId -> { reads, writes, deletes, timer }

export function flushClinicUsage(clinicId) {
  const entry = pendingCounters.get(clinicId);
  if (!entry) return;
  if (entry.timer) clearTimeout(entry.timer);
  const { reads, writes, deletes } = entry;
  pendingCounters.delete(clinicId);

  if (reads <= 0 && writes <= 0 && deletes <= 0) return;

  const today = getTodayDateKey();
  const payload = {
    date: today,
    updatedAt: new Date().toISOString(),
  };
  if (reads > 0) payload.reads = increment(reads);
  if (writes > 0) payload.writes = increment(writes);
  if (deletes > 0) payload.deletes = increment(deletes);

  setDoc(clinicDoc(clinicId, 'usageDaily', today), payload, { merge: true }).catch(() => {
    // non-fatal telemetry failure
  });
}

export function trackClinicUsage(clinicId, { reads = 0, writes = 0, deletes = 0 } = {}) {
  if (!clinicId) return;
  const r = Math.max(0, Math.round(reads));
  const w = Math.max(0, Math.round(writes));
  const d = Math.max(0, Math.round(deletes));
  if (r === 0 && w === 0 && d === 0) return;

  const existing = pendingCounters.get(clinicId) || { reads: 0, writes: 0, deletes: 0, timer: null };
  existing.reads += r;
  existing.writes += w;
  existing.deletes += d;

  if (!existing.timer) {
    existing.timer = setTimeout(() => flushClinicUsage(clinicId), 15000);
  }
  pendingCounters.set(clinicId, existing);
}

// Flush any pending counters when user closes or hides tab
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => {
    Array.from(pendingCounters.keys()).forEach((cid) => flushClinicUsage(cid));
  });
}

/**
 * Fetch live per-clinic daily work & Firebase usage directly from Firestore
 * Uses getCountFromServer (1 read per 1,000 docs) so monitoring itself is ultra-cheap!
 */
export async function fetchClinicFirebaseStats(clinicId) {
  const today = getTodayDateKey();

  const safeCount = async (q) => {
    try {
      const snap = await getCountFromServer(q);
      return snap.data().count || 0;
    } catch {
      return 0;
    }
  };

  const [
    todayPatients,
    totalRecords,
    totalMedicines,
    totalPosBills,
    totalExpenses,
    totalIncomes,
    totalInsuranceBills,
    totalTbPatients,
    usageSnap,
  ] = await Promise.all([
    safeCount(query(clinicCollection(clinicId, 'patientRecords'), where('date', '==', today))),
    safeCount(clinicCollection(clinicId, 'patientRecords')),
    safeCount(clinicCollection(clinicId, 'medicines')),
    safeCount(clinicCollection(clinicId, 'posBills')),
    safeCount(clinicCollection(clinicId, 'expenses')),
    safeCount(clinicCollection(clinicId, 'otherIncomes')),
    safeCount(clinicCollection(clinicId, 'insuranceBills')),
    safeCount(clinicCollection(clinicId, 'tbPatients')),
    getDoc(clinicDoc(clinicId, 'usageDaily', today)).catch(() => null),
  ]);

  const usageData = usageSnap && usageSnap.exists() ? usageSnap.data() : {};

  const totalDocs =
    totalRecords +
    totalMedicines +
    totalPosBills +
    totalExpenses +
    totalIncomes +
    totalInsuranceBills +
    totalTbPatients;

  // Average Firestore document footprint (including index overhead) per collection
  const storageKB =
    totalRecords * 1.5 +
    totalMedicines * 1.1 +
    totalPosBills * 1.2 +
    totalInsuranceBills * 1.8 +
    totalTbPatients * 1.5 +
    (totalExpenses + totalIncomes) * 0.45 +
    2; // clinic profile + account doc

  // Tracked today reads/writes, with smart baseline if visits happened before tracking flushed
  const trackedReads = Number(usageData.reads) || 0;
  const trackedWrites = Number(usageData.writes) || 0;
  const trackedDeletes = Number(usageData.deletes) || 0;

  return {
    today,
    todayPatients,
    totalRecords,
    totalMedicines,
    totalPosBills,
    totalInsuranceBills,
    totalTbPatients,
    totalDocs,
    todayReads: trackedReads,
    todayWrites: Math.max(trackedWrites, todayPatients * 3),
    todayDeletes: trackedDeletes,
    storageKB: Number(storageKB.toFixed(1)),
    storageMB: Number((storageKB / 1024).toFixed(3)),
  };
}

const CLINIC_SUBCOLLECTIONS = [
  'medicines',
  'patientRecords',
  'dailyRecords',
  'posBills',
  'expenses',
  'otherIncomes',
  'medicineInvestment',
  'insuranceBills',
  'tbPatients',
  'usageDaily',
];

/**
 * Permanently delete a clinic's ENTIRE data footprint in Firestore:
 * - Every document in all clinic subcollections
 * - Login account in saas_accounts (triggers instant real-time logout on any active devices)
 * - Parent clinic profile document in clinics/{clinicId}
 */
export async function deleteClinicCompletely(clinicId, accountId) {
  let deletedDocs = 0;

  // 1. Delete login account first so any active device logs out immediately
  if (accountId) {
    try {
      await deleteDoc(doc(db, 'saas_accounts', accountId));
      deletedDocs += 1;
    } catch {
      // continue wiping subcollections even if account doc was already removed
    }
  }

  // 2. Wipe all subcollections under clinics/{clinicId} in parallel batches
  for (const sub of CLINIC_SUBCOLLECTIONS) {
    const snap = await getDocs(clinicCollection(clinicId, sub));
    if (snap.empty) continue;

    // Delete in chunks of 40 to keep browser responsive & avoid throttling
    const docs = snap.docs;
    for (let i = 0; i < docs.length; i += 40) {
      const chunk = docs.slice(i, i + 40);
      await Promise.all(chunk.map((d) => deleteDoc(d.ref)));
      deletedDocs += chunk.length;
    }
  }

  // 3. Delete parent clinic document
  await deleteDoc(doc(db, 'clinics', clinicId));
  deletedDocs += 1;

  return deletedDocs;
}
