import { getApps, initializeApp } from 'firebase-admin/app';
import { getAppCheck } from 'firebase-admin/app-check';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';

const app = getApps()[0] || initializeApp();

export const auth = getAuth(app);
export const db = getFirestore(app);
export const appCheck = getAppCheck(app);
export { FieldValue };
