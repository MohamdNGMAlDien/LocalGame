// The rooms in Firebase (Firestore collection "rooms", one document per room; the document id is the room code).
import { getFirebase } from '../account/firebaseCore.js';
import { makeCode, newRoom } from './rooms.js';

const fail = (code) => Object.assign(new Error(code), { code });

export async function createFirebaseRooms() {
  const { fs, db } = await getFirebase();
  const ref = (code) => fs.doc(db, 'rooms', code);

  return {
    async create(user) {
      for (let attempt = 0; attempt < 6; attempt++) {
        const code = makeCode();
        try {
          await fs.runTransaction(db, async (tx) => {
            if ((await tx.get(ref(code))).exists()) throw fail('taken');
            tx.set(ref(code), { ...newRoom(user, Math.floor(Math.random() * 2 ** 31)), createdAt: Date.now() });
          });
          return { code };
        } catch (e) {
          if (e.code !== 'taken') throw e;
        }
      }
      throw fail('room/busy');
    },

    async join(code, user) {
      let room = null;
      await fs.runTransaction(db, async (tx) => {
        const snap = await tx.get(ref(code));
        if (!snap.exists()) throw fail('room/not-found');
        room = snap.data();
        if (room.host.id === user.id) throw fail('room/own');
        if (room.guest && room.guest.id !== user.id) throw fail('room/full');
        if (!room.guest) {
          tx.update(ref(code), { guest: user, status: 'playing' });
          room = { ...room, guest: user, status: 'playing' };
        }
      });
      return room;
    },

    // The live connection can sleep (the page in the background, a weak network). So, besides listening, the room is also
    // re-read every few seconds while the page is visible, and at once when the page comes back or the internet returns.
    watch(code, cb) {
      let stopped = false;
      const pull = async () => {
        try {
          const snap = await fs.getDoc(ref(code));
          if (!stopped) cb(snap.exists() ? snap.data() : null);
        } catch {
          /* no connection right now: the next try will do */
        }
      };
      const unlisten = fs.onSnapshot(ref(code), (snap) => cb(snap.exists() ? snap.data() : null), () => {});
      const wake = () => { if (!document.hidden) pull(); };
      const timer = setInterval(wake, 4000);
      document.addEventListener('visibilitychange', wake);
      window.addEventListener('online', wake);
      window.addEventListener('focus', wake);
      return () => {
        stopped = true;
        unlisten();
        clearInterval(timer);
        document.removeEventListener('visibilitychange', wake);
        window.removeEventListener('online', wake);
        window.removeEventListener('focus', wake);
      };
    },

    async pushMove(code, ply, text) {
      await fs.runTransaction(db, async (tx) => {
        const snap = await tx.get(ref(code));
        const moves = snap.exists() ? snap.data().moves : null;
        if (!moves || moves.length !== ply) throw fail('room/out-of-sync');
        tx.update(ref(code), { moves: [...moves, text] });
      });
    },

    resign: (code, side) => fs.updateDoc(ref(code), { resigned: side, status: 'ended' }),
    cancel: (code) => fs.updateDoc(ref(code), { status: 'cancelled' }),
  };
}
