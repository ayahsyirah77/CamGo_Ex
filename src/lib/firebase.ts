import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  initializeFirestore,
  getFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  getDocFromServer,
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

// Single Source of Truth: Initialize Firebase only once across entire applet
export const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

console.log('[Firebase] Single source of truth initialized for project:', firebaseConfig.projectId);

export const auth = getAuth(app);

// Auto-detect long-polling (Fetch streaming / WebChannel first, auto-fallback only when a proxy blocks streaming)
// + IndexedDB offline persistence with resilient single-tab / memory cache fallbacks
const firestoreSettings = {
  experimentalAutoDetectLongPolling: true,
  ignoreUndefinedProperties: true,
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
};

const singleTabFirestoreSettings = {
  experimentalAutoDetectLongPolling: true,
  ignoreUndefinedProperties: true,
  localCache: persistentLocalCache(),
};

const fallbackFirestoreSettings = {
  experimentalAutoDetectLongPolling: true,
  ignoreUndefinedProperties: true,
};

export const db = (() => {
  const dbId = (firebaseConfig as any).firestoreDatabaseId;
  try {
    return dbId
      ? initializeFirestore(app, firestoreSettings, dbId)
      : initializeFirestore(app, firestoreSettings);
  } catch (e) {
    try {
      return dbId
        ? initializeFirestore(app, singleTabFirestoreSettings, dbId)
        : initializeFirestore(app, singleTabFirestoreSettings);
    } catch (singleTabErr) {
      try {
        return dbId
          ? initializeFirestore(app, fallbackFirestoreSettings, dbId)
          : initializeFirestore(app, fallbackFirestoreSettings);
      } catch (innerErr) {
        console.warn('[Firebase] initializeFirestore already called, falling back to getFirestore:', innerErr || singleTabErr || e);
        return dbId ? getFirestore(app, dbId) : getFirestore(app);
      }
    }
  }
})();

async function testFirestoreConnection() {
  if (typeof window === 'undefined' || !db) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const onOnline = () => {
      window.removeEventListener('online', onOnline);
      void testFirestoreConnection();
    };
    window.addEventListener('online', onOnline, { once: true });
    return;
  }
  try {
    await getDocFromServer(doc(db, 'places', '_connection_probe'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('[Firebase] Firestore client offline; operating with local cache until connection resumes.');
    }
  }
}
void testFirestoreConnection();

export const googleProvider = new GoogleAuthProvider();
export const storage = getStorage(app);
export { firebaseConfig };