import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

export const FIREBASE_PROJECT_ID = 'advrt-verse';

if (!getApps().length) {
  initializeApp({
    projectId: FIREBASE_PROJECT_ID,
  });
}

export const adminAuth = getAuth();
export const ADMIN_EMAIL = 'sevenjoel326@gmail.com';
