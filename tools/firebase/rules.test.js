import { after, before, beforeEach, test } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails as no, assertSucceeds as yes } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore';

let env;
const as = (uid, email, extra) => env.authenticatedContext(uid, { email, email_verified: true, ...extra }).firestore();
const P = (role, name = '') => ({ role, name, addedAt: 1 });
before(async () => { env = await initializeTestEnvironment({ projectId: 'demo-gre', firestore: { host: '127.0.0.1', port: 8080, rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') } }); });
after(() => env.cleanup());
let admin, amy, bob, stranger, anon;
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async c => {
    const db = c.firestore();
    await setDoc(doc(db, 'members/boss@x.com'), { role: 'admin' });
    await setDoc(doc(db, 'members/amy@x.com'), P('student'));
    await setDoc(doc(db, 'members/bob@x.com'), P('student'));
    await setDoc(doc(db, 'corrections/QB'), { q: { a: '{}' } });
    await setDoc(doc(db, 'flags/amy'), { q: { a: 1 } });
    await setDoc(doc(db, 'users/amy/attempts/M1'), { finished: 1, data: '{}' });
  });
  admin = as('boss', 'Boss@X.com'); amy = as('amy', 'amy@x.com'); bob = as('bob', 'bob@x.com');
  stranger = as('eve', 'eve@x.com'); anon = env.unauthenticatedContext().firestore();
});

test('nobody can give themselves a role', async () => {
  for (const [db, me] of [[amy, 'amy@x.com'], [stranger, 'eve@x.com'], [anon, 'eve@x.com']]) {
    await no(setDoc(doc(db, 'members', me), P('admin')));
    await no(setDoc(doc(db, 'members/new@x.com'), P('student')));
    await no(deleteDoc(doc(db, 'members/boss@x.com')));
  }
  await no(updateDoc(doc(amy, 'members/amy@x.com'), { role: 'admin' }));
});
test('an unverified email gets nothing, even one on the list', async () => {
  const fake = as('fake', 'boss@x.com', { email_verified: false });
  await no(getDoc(doc(fake, 'members/boss@x.com'))); await no(setDoc(doc(fake, 'members/fake@x.com'), P('admin'))); await no(getDoc(doc(fake, 'corrections/QB')));
});
test('admin adds, changes and removes people, but not their own entry', async () => {
  await yes(getDocs(collection(admin, 'members')));
  await yes(setDoc(doc(admin, 'members/new@x.com'), P('student', 'New'))); await yes(setDoc(doc(admin, 'members/new@x.com'), P('admin'))); await yes(deleteDoc(doc(admin, 'members/new@x.com')));
  await no(deleteDoc(doc(admin, 'members/boss@x.com'))); await no(setDoc(doc(admin, 'members/boss@x.com'), P('student')));
  await no(setDoc(doc(admin, 'members/Caps@x.com'), P('student'))); await no(setDoc(doc(admin, 'members/nope'), P('student'))); await no(setDoc(doc(admin, 'members/z@x.com'), P('owner')));
});
test('people see only their own entry', async () => {
  await yes(getDoc(doc(amy, 'members/amy@x.com'))); await yes(getDoc(doc(stranger, 'members/eve@x.com')));
  await no(getDoc(doc(amy, 'members/bob@x.com'))); await no(getDocs(collection(amy, 'members'))); await no(getDocs(collection(stranger, 'members')));
});
test('corrections: members read, admins write', async () => {
  await yes(getDocs(collection(amy, 'corrections'))); await yes(setDoc(doc(admin, 'corrections/QB'), { q: { b: '{}' } }, { merge: true }));
  await no(setDoc(doc(amy, 'corrections/QB'), { q: { b: '{}' } }, { merge: true })); await no(getDocs(collection(stranger, 'corrections'))); await no(getDocs(collection(anon, 'corrections')));
});
test('flags: own only, admin reads all', async () => {
  await yes(setDoc(doc(amy, 'flags/amy'), { q: { b: 2 } })); await yes(getDoc(doc(bob, 'flags/bob'))); await yes(getDocs(collection(admin, 'flags')));
  await no(setDoc(doc(amy, 'flags/bob'), { q: {} })); await no(getDoc(doc(bob, 'flags/amy'))); await no(getDocs(collection(bob, 'flags')));
  await no(setDoc(doc(amy, 'flags/amy'), { q: {}, junk: 1 })); await no(setDoc(doc(stranger, 'flags/eve'), { q: {} }));
});
test('progress is private, from admins too', async () => {
  const a = { finished: 2, data: '{}' };
  await yes(setDoc(doc(amy, 'users/amy/attempts/M1'), a)); await yes(getDocs(collection(amy, 'users/amy/attempts'))); await yes(setDoc(doc(amy, 'users/amy'), { exam: '2027-02-10', examAt: 5 }));
  for (const db of [bob, admin, stranger, anon]) { await no(getDocs(collection(db, 'users/amy/attempts'))); await no(setDoc(doc(db, 'users/amy/attempts/M1'), a)); }
  await no(setDoc(doc(stranger, 'users/eve/attempts/M1'), a)); await no(setDoc(doc(amy, 'users/amy/attempts/M2'), { finished: 1, data: 'x'.repeat(300001) }));
});
test('a removed student loses access at once', async () => {
  await yes(deleteDoc(doc(admin, 'members/amy@x.com')));
  await no(getDocs(collection(amy, 'users/amy/attempts'))); await no(getDoc(doc(amy, 'corrections/QB')));
});
test('anything not listed is closed', async () => { await no(setDoc(doc(admin, 'other/x'), { a: 1 })); await no(getDoc(doc(admin, 'other/x'))); });
