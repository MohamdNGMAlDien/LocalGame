// The online accounts, with Firebase (sign-in + the Firestore database). Loaded only when needed.
// Data: collection "users", one document per player (its id is the player's id): { name, merit, played, wins }.
import { getFirebase } from './firebaseCore.js';
import { newProfile } from './accounts.js';

export async function createFirebaseBackend() {
  const { auth, fs, authService, db } = await getFirebase();
  const toUser = (u) => (u ? { id: u.uid, name: u.displayName || (u.email ? u.email.split('@')[0] : '') } : null);
  const ref = (id) => fs.doc(db, 'users', id);

  return {
    watch: (cb) => auth.onAuthStateChanged(authService, (u) => cb(toUser(u))),

    async signUp(name, email, password) {
      const cred = await auth.createUserWithEmailAndPassword(authService, email, password);
      await auth.updateProfile(cred.user, { displayName: name });
      await fs.setDoc(ref(cred.user.uid), newProfile(name));
      return toUser({ ...cred.user, displayName: name });
    },

    async signIn(email, password) {
      return toUser((await auth.signInWithEmailAndPassword(authService, email, password)).user);
    },

    async signInGoogle() {
      return toUser((await auth.signInWithPopup(authService, new auth.GoogleAuthProvider())).user);
    },

    resetPassword: (email) => auth.sendPasswordResetEmail(authService, email),

    signOut: () => auth.signOut(authService),

    async load(id, name) {
      const snap = await fs.getDoc(ref(id));
      if (snap.exists()) return snap.data();
      const created = newProfile(name);
      await fs.setDoc(ref(id), created);
      return created;
    },

    async update(id, patch, current) {
      await fs.updateDoc(ref(id), patch);
      return { ...current, ...patch };
    },

    async apply(id, change, current) {
      await fs.updateDoc(ref(id), { played: fs.increment(change.played), wins: fs.increment(change.wins), merit: fs.increment(change.merit) });
      return { ...current, played: current.played + change.played, wins: current.wins + change.wins, merit: current.merit + change.merit };
    },
  };
}
