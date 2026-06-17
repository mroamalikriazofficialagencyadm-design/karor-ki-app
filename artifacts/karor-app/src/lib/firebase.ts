/**
 * Firebase client — Phone Auth only (100% free on Google Spark plan).
 *
 * Free limits (no credit card required):
 *   • 10,000 SMS verifications / month
 *   • Unlimited test phone numbers (use these in dev — no SMS cost)
 *
 * Setup (5 minutes, completely free):
 *   1. Go to console.firebase.google.com → New Project (free)
 *   2. Authentication → Sign-in method → Phone → Enable
 *   3. Project Settings → Your apps → Web → Register app → copy config
 *   4. Add to Replit Secrets:
 *        VITE_FIREBASE_API_KEY
 *        VITE_FIREBASE_PROJECT_ID
 *        VITE_FIREBASE_APP_ID
 *
 * Until those secrets are added, the app falls back to Email OTP automatically.
 */
import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";

const apiKey    = import.meta.env["VITE_FIREBASE_API_KEY"]    as string | undefined;
const projectId = import.meta.env["VITE_FIREBASE_PROJECT_ID"] as string | undefined;
const appId     = import.meta.env["VITE_FIREBASE_APP_ID"]     as string | undefined;

export const isFirebaseConfigured =
  Boolean(apiKey) && Boolean(projectId) && Boolean(appId);

let _app:  FirebaseApp | null = null;
let _auth: Auth        | null = null;

if (isFirebaseConfigured) {
  _app = getApps().length
    ? getApps()[0]!
    : initializeApp({
        apiKey,
        authDomain:  `${projectId}.firebaseapp.com`,
        projectId,
        appId,
      });
  _auth = getAuth(_app);
}

export const firebaseAuth = _auth;
