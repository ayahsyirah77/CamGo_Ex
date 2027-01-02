import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  initializeFirestore,
  getFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  persistentSingleTabManager,
  memoryLocalCache,
  doc,
  getDocFromServer,
  type Firestore,
  type FirestoreSettings,
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

// Single Source of Truth: Initialize Firebase only once across entire applet
export const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

console.log('[Firebase] Single source of truth initialized for project:', firebaseConfig.projectId);

export const auth = getAuth(app);

const isBrowser = typeof window !== 'undefined' && typeof document !== 'undefined';

// Force long-polling in browser/iframe/proxy environments so Watch streams do not hang 10s on WebChannel streaming probes
const baseBrowserSettings: FirestoreSettings = {
  experimentalForceLongPolling: true,
  experimentalLongPollingOptions: { timeoutSeconds: 20 },
  ignoreUndefinedProperties: true,
};

function initDbWithSettings(settings: FirestoreSettings, dbId?: string): Firestore {
  return dbId ? initializeFirestore(app, settings, dbId) : initializeFirestore(app, settings);
}

export const db: Firestore = (() => {
  const dbId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId;

  if (!isBrowser) {
    try {
      return initDbWithSettings(
        { ignoreUndefinedProperties: true, localCache: memoryLocalCache() },
        dbId
      );
    } catch {
      return dbId ? getFirestore(app, dbId) : getFirestore(app);
    }
  }

  const settingCandidates: FirestoreSettings[] = [
    {
      ...baseBrowserSettings,
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
    },
    {
      ...baseBrowserSettings,
      localCache: persistentLocalCache({ tabManager: persistentSingleTabManager({}) }),
    },
    {
      ...baseBrowserSettings,
      localCache: memoryLocalCache(),
    },
  ];

  for (const candidate of settingCandidates) {
    try {
      return initDbWithSettings(candidate, dbId);
    } catch (err: unknown) {
      const msg = String((err as { message?: string })?.message || err || '');
      // If Firestore was already initialized in this app instance, reuse it cleanly
      if (msg.includes('already been called')) {
        return dbId ? getFirestore(app, dbId) : getFirestore(app);
      }
      // Otherwise try the next cache tier (e.g., restricted iframe IndexedDB or multi-tab lock issue)
    }
  }

  return dbId ? getFirestore(app, dbId) : getFirestore(app);
})();

export async function validateFirestoreConnection(): Promise<boolean> {
  if (!isBrowser || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return false;
  }
  try {
    await getDocFromServer(doc(db, 'settings', 'visual_backgrounds'));
    return true;
  } catch (err: unknown) {
    const msg = String((err as { message?: string })?.message || err || '');
    if (msg.toLowerCase().includes('client is offline')) {
      console.warn('[Firebase] Firestore operating in offline cache mode until connectivity recovers.');
    } else {
      console.warn('[Firebase] Non-blocking Firestore connectivity probe notice:', msg);
    }
    return false;
  }
}

if (isBrowser) {
  void validateFirestoreConnection();
}

export const googleProvider = new GoogleAuthProvider();
export const storage = getStorage(app);
export { firebaseConfig };