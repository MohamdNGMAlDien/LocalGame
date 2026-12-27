// One shared connection to Firebase for the accounts and the online rooms. Loaded only when first needed.
import { firebaseConfig } from './config.js';

let connection = null;
export function getFirebase() {
  if (!connection) {
    connection = (async () => {
      const [{ initializeApp }, auth, fs] = await Promise.all([import('firebase/app'), import('firebase/auth'), import('firebase/firestore')]);
      const app = initializeApp(firebaseConfig);
      // long-polling fallback: some mobile networks block the live connection, then plain requests are used instead
      const db = fs.initializeFirestore(app, { experimentalAutoDetectLongPolling: true });
      return { auth, fs, authService: auth.getAuth(app), db };
    })();
    connection.catch(() => { connection = null; }); // try again next time (e.g. when the internet comes back)
  }
  return connection;
}
