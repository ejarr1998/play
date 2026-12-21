import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, onAuthStateChanged, signInAnonymously, type User } from 'firebase/auth';
import { connectDatabaseEmulator, getDatabase, onValue, ref } from 'firebase/database';

// Public web config: safe to ship. Access is enforced by database.rules.json.
const firebaseConfig = {
  apiKey: 'AIzaSyAMM9kuyMhxeVmZ5Brf0Wt74KicNiRVlnI',
  authDomain: 'play-f6b40.firebaseapp.com',
  databaseURL: import.meta.env.VITE_DATABASE_URL ?? 'https://play-f6b40-default-rtdb.firebaseio.com',
  projectId: 'play-f6b40',
  storageBucket: 'play-f6b40.firebasestorage.app',
  messagingSenderId: '755456685778',
  appId: '1:755456685778:web:45fb04df65994261021f0b',
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getDatabase(app);

// `npm run dev:emu` points the app at local emulators (see README).
if (import.meta.env.VITE_EMULATOR) {
  const host = location.hostname;
  connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true });
  connectDatabaseEmulator(db, host, 9000);
}

let userPromise: Promise<User> | null = null;

/** Signs in anonymously once. The uid survives reloads, so players rejoin as themselves. */
export function ensureUser(): Promise<User> {
  userPromise ??= new Promise<User>((resolve, reject) => {
    const stop = onAuthStateChanged(auth, (u) => {
      if (u) {
        stop();
        resolve(u);
      }
    });
    if (!auth.currentUser) signInAnonymously(auth).catch((e) => {
      userPromise = null;
      reject(e);
    });
  });
  return userPromise;
}

// Clock offset: server time ≈ Date.now() + offset. Used for timers and fair buzzing.
let offset = 0;
onValue(ref(db, '.info/serverTimeOffset'), (s) => {
  offset = s.val() ?? 0;
});

export function serverNow() {
  return Date.now() + offset;
}
