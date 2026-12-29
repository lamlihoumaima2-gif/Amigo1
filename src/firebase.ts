import { initializeApp } from "firebase/app";
import {
  GoogleAuthProvider,
  getAuth,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from "firebase/auth";
import {
  doc,
  getDoc,
  getDocFromServer,
  getFirestore,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import firebaseConfig from "../firebase-applet-config.json";
import type { AccountProfile } from "./utils/smartGuardPin";

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, "test", "connection"));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes("the client is offline")
    ) {
      console.error("Please check your Firebase configuration.");
    }
  }
}
void testConnection();

export const PROFILE_LIMITS = {
  fullNameMax: 120,
  phoneMax: 40,
  postalCodeMax: 24,
  postalAddressMax: 300,
  emailMax: 254,
} as const;

export interface ProfileEditableFields {
  fullName: string;
  phone: string;
  postalCode: string;
  postalAddress: string;
}

export async function signInWithGoogle(): Promise<FirebaseUser> {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  const cred = await signInWithPopup(auth, provider);
  return cred.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export async function loadUserProfileFromFirestore(
  user: FirebaseUser
): Promise<{ profile: AccountProfile; existsInCloud: boolean }> {
  const path = `users/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, "users", user.uid));
    if (!snap.exists()) {
      return {
        profile: {
          uid: user.uid,
          email: user.email ?? "",
          fullName: user.displayName ?? "",
          phone: "",
          postalCode: "",
          postalAddress: "",
        },
        existsInCloud: false,
      };
    }

    const data = snap.data();
    return {
      profile: {
        uid: user.uid,
        email: typeof data.email === "string" ? data.email : user.email ?? "",
        fullName:
          typeof data.fullName === "string"
            ? data.fullName
            : user.displayName ?? "",
        phone: typeof data.phone === "string" ? data.phone : "",
        postalCode:
          typeof data.postalCode === "string" ? data.postalCode : "",
        postalAddress:
          typeof data.postalAddress === "string" ? data.postalAddress : "",
      },
      existsInCloud: true,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserProfileToFirestore(
  user: FirebaseUser,
  fields: ProfileEditableFields,
  existsInCloud: boolean
): Promise<AccountProfile> {
  const path = `users/${user.uid}`;
  const fullName = fields.fullName.trim().slice(0, PROFILE_LIMITS.fullNameMax);
  const phone = fields.phone.trim().slice(0, PROFILE_LIMITS.phoneMax);
  const postalCode = fields.postalCode
    .trim()
    .slice(0, PROFILE_LIMITS.postalCodeMax);
  const postalAddress = fields.postalAddress
    .trim()
    .slice(0, PROFILE_LIMITS.postalAddressMax);
  const email = (user.email ?? "").trim().slice(0, PROFILE_LIMITS.emailMax);

  if (!fullName) {
    throw new Error("Full name is required.");
  }

  try {
    const docRef = doc(db, "users", user.uid);
    if (!existsInCloud) {
      await setDoc(docRef, {
        uid: user.uid,
        email,
        fullName,
        phone,
        postalCode,
        postalAddress,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(docRef, {
        fullName,
        phone,
        postalCode,
        postalAddress,
        updatedAt: serverTimestamp(),
      });
    }

    return {
      uid: user.uid,
      email,
      fullName,
      phone,
      postalCode,
      postalAddress,
    };
  } catch (error) {
    handleFirestoreError(
      error,
      existsInCloud ? OperationType.UPDATE : OperationType.CREATE,
      path
    );
  }
}
