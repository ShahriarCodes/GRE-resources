// Everything the app needs from Firebase, bundled to vendor/firebase/firebase.js with `npm run build`.
import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signInWithCredential, signOut as authSignOut } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, collection, deleteDoc, deleteField, doc, getDoc, getDocs, setDoc, writeBatch } from 'firebase/firestore/lite';

let auth, db;
export function init(config) {
  const { emulator, ...real } = config, app = initializeApp(real);
  auth = getAuth(app); db = getFirestore(app);
  if (emulator) { connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); connectFirestoreEmulator(db, '127.0.0.1', 8080); }
}
const uid = () => auth.currentUser.uid;
const all = async path => Object.fromEntries((await getDocs(collection(db, path))).docs.map(d => [d.id, d.data()]));

export const onUser = fn => onAuthStateChanged(auth, fn);
export function signIn() { const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' }); return signInWithPopup(auth, p); }
export const signInEmulator = claims => signInWithCredential(auth, GoogleAuthProvider.credential(JSON.stringify(claims)));
export const current = () => auth.currentUser;
export const signOut = () => authSignOut(auth);

// people. Document id = lowercase email
export const member = async email => (await getDoc(doc(db, 'members', email))).data() || null;
export const members = () => all('members');
export const setMember = (email, m) => setDoc(doc(db, 'members', email), m);
export const removeMember = email => deleteDoc(doc(db, 'members', email));

// corrections/{book} = { q: { questionId: json }, p: { anchorId: json } }. JSON strings, since Firestore has no nested arrays
export const corrections = () => all('corrections');
export function saveCorrections(books) {
  const b = writeBatch(db);
  for (const [book, d] of Object.entries(books)) {
    const out = {};
    for (const k of ['q', 'p']) if (d[k]) out[k] = Object.fromEntries(Object.entries(d[k]).map(([id, e]) => [id, e == null ? deleteField() : JSON.stringify(e)]));
    b.set(doc(db, 'corrections', book), out, { merge: true });
  }
  return b.commit();
}

// flags/{uid} = { q: { questionId: time } }
export const allFlags = () => all('flags');
export const myFlags = async () => (await getDoc(doc(db, 'flags', uid()))).data()?.q || {};
export const saveFlags = q => setDoc(doc(db, 'flags', uid()), { q });

// progress
export const attempts = () => all(`users/${uid()}/attempts`);
export const saveAttempt = a => setDoc(doc(db, 'users', uid(), 'attempts', a.id), { finished: a.finished, data: JSON.stringify(a) });
export const settings = async () => (await getDoc(doc(db, 'users', uid()))).data() || null;
export const saveSettings = s => setDoc(doc(db, 'users', uid()), s);
