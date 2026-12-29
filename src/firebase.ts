import { initializeApp } from "firebase/app";
import {
  GoogleAuthProvider,
  getAuth,
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import firebaseConfig from "../firebase-applet-config.json";
import type { ConnectedLink, ConnectedLinkKind } from "./types";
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

export const LINK_LIMITS = {
  nameMax: 120,
  urlMin: 8,
  urlMax: 500,
  notesMax: 500,
} as const;

export function normalizeSafeLinkUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate =
    !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && trimmed.includes(".")
      ? `https://${trimmed}`
      : trimmed;
  if (candidate.length < LINK_LIMITS.urlMin || candidate.length > LINK_LIMITS.urlMax) {
    return null;
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    return parsed.toString().slice(0, LINK_LIMITS.urlMax);
  } catch {
    return null;
  }
}

function formatLinkTimestamp(ts: unknown): string {
  if (
    ts &&
    typeof ts === "object" &&
    "toDate" in ts &&
    typeof (ts as { toDate: () => Date }).toDate === "function"
  ) {
    return (ts as { toDate: () => Date }).toDate().toISOString().slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

export async function loadConnectedLinksFromFirestore(
  user: FirebaseUser
): Promise<ConnectedLink[]> {
  const colPath = `users/${user.uid}/links`;
  try {
    const q = query(
      collection(db, "users", user.uid, "links"),
      where("uid", "==", user.uid),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        name: typeof data.name === "string" ? data.name : "",
        url: typeof data.url === "string" ? data.url : "",
        kind: data.kind === "page" ? "page" : "app",
        notes: typeof data.notes === "string" ? data.notes : "",
        enabled: data.enabled !== false,
        date: formatLinkTimestamp(data.updatedAt ?? data.createdAt),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, colPath);
  }
}

export async function createConnectedLinkInFirestore(
  user: FirebaseUser,
  link: Omit<ConnectedLink, "date">
): Promise<void> {
  const safeId = link.id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 128);
  const name = link.name.trim().slice(0, LINK_LIMITS.nameMax);
  const url = normalizeSafeLinkUrl(link.url);
  const notes = link.notes.trim().slice(0, LINK_LIMITS.notesMax);
  const kind: ConnectedLinkKind = link.kind === "page" ? "page" : "app";
  if (!safeId || !name || !url) {
    throw new Error("Invalid connected link fields.");
  }

  const docPath = `users/${user.uid}/links/${safeId}`;
  try {
    await setDoc(doc(db, "users", user.uid, "links", safeId), {
      uid: user.uid,
      name,
      url,
      kind,
      notes,
      enabled: Boolean(link.enabled),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }
}

export async function updateConnectedLinkInFirestore(
  user: FirebaseUser,
  id: string,
  patch: {
    name: string;
    url: string;
    kind: ConnectedLinkKind;
    notes: string;
    enabled: boolean;
  }
): Promise<void> {
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 128);
  const name = patch.name.trim().slice(0, LINK_LIMITS.nameMax);
  const url = normalizeSafeLinkUrl(patch.url);
  const notes = patch.notes.trim().slice(0, LINK_LIMITS.notesMax);
  const kind: ConnectedLinkKind = patch.kind === "page" ? "page" : "app";
  if (!safeId || !name || !url) {
    throw new Error("Invalid connected link update fields.");
  }

  const docPath = `users/${user.uid}/links/${safeId}`;
  try {
    await updateDoc(doc(db, "users", user.uid, "links", safeId), {
      name,
      url,
      kind,
      notes,
      enabled: Boolean(patch.enabled),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function deleteConnectedLinkInFirestore(
  user: FirebaseUser,
  id: string
): Promise<void> {
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 128);
  if (!safeId) return;
  const docPath = `users/${user.uid}/links/${safeId}`;
  try {
    await deleteDoc(doc(db, "users", user.uid, "links", safeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}
