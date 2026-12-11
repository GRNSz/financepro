import { Injectable } from '@nestjs/common';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

@Injectable()
export class FirebaseService {
  private get app() {
    // Credenciais padrão do ambiente (Cloud Run) ou emuladores via variáveis FIREBASE_*_EMULATOR_HOST.
    return getApps()[0] ?? initializeApp({ projectId: process.env.GCLOUD_PROJECT ?? 'financeos-d033a' });
  }

  auth(): Auth {
    return getAuth(this.app);
  }

  db(): Firestore {
    return getFirestore(this.app);
  }
}
