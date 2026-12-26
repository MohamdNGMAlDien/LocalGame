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

    watch: (code, cb) => fs.onSnapshot(ref(code), (snap) => cb(snap.exists() ? snap.data() : null), () => cb(null)),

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
