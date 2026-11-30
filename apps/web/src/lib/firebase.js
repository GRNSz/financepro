import { initializeApp } from 'firebase/app';
import { getToken, initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut
} from 'firebase/auth';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
};

const configured = Object.values(firebaseConfig).every(Boolean);
const app = configured ? initializeApp(firebaseConfig) : null;
const auth = app ? getAuth(app) : null;
let appCheck = null;

if (app && import.meta.env.VITE_FIREBASE_RECAPTCHA_ENTERPRISE_SITE_KEY) {
  appCheck = initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(import.meta.env.VITE_FIREBASE_RECAPTCHA_ENTERPRISE_SITE_KEY),
    isTokenAutoRefreshEnabled: true
  });
}

export function isFirebaseConfigured() { return Boolean(auth); }
export function observeUser(callback) {
  if (!auth) {
    callback(null);
    return () => {};
  }
  return onAuthStateChanged(auth, callback);
}
export function loginWithGoogle() {
  if (!auth) throw new Error('Firebase ainda não foi configurado.');
  return signInWithPopup(auth, new GoogleAuthProvider());
}
export function loginWithEmail(email, password) {
  if (!auth) throw new Error('Firebase ainda não foi configurado.');
  return signInWithEmailAndPassword(auth, email.trim(), password);
}
export function registerWithEmail(email, password) {
  if (!auth) throw new Error('Firebase ainda não foi configurado.');
  return createUserWithEmailAndPassword(auth, email.trim(), password);
}
export function resetPassword(email) {
  if (!auth) throw new Error('Firebase ainda não foi configurado.');
  return sendPasswordResetEmail(auth, email.trim());
}
export function logout() { return auth ? signOut(auth) : Promise.resolve(); }
export async function identityHeaders() {
  if (!auth?.currentUser) throw new Error('Entre na sua conta para continuar.');
  const headers = { Authorization: `Bearer ${await auth.currentUser.getIdToken()}` };
  if (appCheck) headers['X-Firebase-AppCheck'] = await getToken(appCheck).then(({ token }) => token);
  return headers;
}
