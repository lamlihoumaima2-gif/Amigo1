export const OPEN_PROFILE_EVENT = "amigo:open-profile";
export const SMART_GUARD_CHANGE_EVENT = "amigo:smart-guard-change";

const PROFILE_STORAGE_KEY = "amigo_account_profile";
const GUARD_STORAGE_KEY = "amigo_smart_guard_state";

export type SaveLocation = "phone" | "cloud" | "both";
export type AppCodeFormat = "at_hash" | "hash_at";
export type ProtectionMode = "off" | "junior" | "senior" | "app_code";

export interface AccountProfile {
  uid?: string;
  email: string;
  fullName: string;
  phone: string;
  postalCode?: string;
  postalAddress: string;
  country?: string;
  saveLocation?: SaveLocation;
  photoDataUrl?: string;
}

export interface SmartGuardState {
  enabled: boolean;
  paused?: boolean;
  locked: boolean;
  pinHash: string;
  salt: string;
  failedAttempts: number;
  protectionMode: ProtectionMode;
  appCodeFormat: AppCodeFormat;
  appCodeHash: string;
  appCodeSalt: string;
  qrAccessCode: string;
  qrLockEnabled: boolean;
  biometricEnabled: boolean;
  biometricCredentialId: string;
  gpsEnabled: boolean;
  gpsLat: number | null;
  gpsLng: number | null;
  gpsRadiusKm: number;
}

const DEFAULT_PROFILE: AccountProfile = {
  email: "",
  fullName: "",
  phone: "",
  postalCode: "",
  postalAddress: "",
  country: "",
  saveLocation: "phone",
  photoDataUrl: "",
};

const DEFAULT_GUARD: SmartGuardState = {
  enabled: false,
  paused: false,
  locked: false,
  pinHash: "",
  salt: "",
  failedAttempts: 0,
  protectionMode: "off",
  appCodeFormat: "at_hash",
  appCodeHash: "",
  appCodeSalt: "",
  qrAccessCode: "",
  qrLockEnabled: false,
  biometricEnabled: false,
  biometricCredentialId: "",
  gpsEnabled: false,
  gpsLat: null,
  gpsLng: null,
  gpsRadiusKm: 5,
};

function generateHexSalt(byteLen = 16): string {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function generateQrAccessCode(): string {
  const chars = "0123456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const pick = (n: number) => {
    const bytes = new Uint8Array(n);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => chars[b % chars.length]).join("");
  };
  return `AMG-${pick(4)}-${pick(4)}-${pick(4)}`;
}

export function formatAppCodeDisplay(
  digits: string,
  format: AppCodeFormat
): string {
  return format === "at_hash" ? `@${digits}#` : `#${digits}@`;
}

export function loadAccountProfile(): AccountProfile {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PROFILE };
    const parsed = JSON.parse(raw) as Partial<AccountProfile>;
    const saveLocation: SaveLocation =
      parsed.saveLocation === "cloud" || parsed.saveLocation === "both"
        ? parsed.saveLocation
        : "phone";
    return {
      uid: typeof parsed.uid === "string" ? parsed.uid : undefined,
      email: typeof parsed.email === "string" ? parsed.email : "",
      fullName: typeof parsed.fullName === "string" ? parsed.fullName : "",
      phone: typeof parsed.phone === "string" ? parsed.phone : "",
      postalCode: typeof parsed.postalCode === "string" ? parsed.postalCode : "",
      postalAddress:
        typeof parsed.postalAddress === "string" ? parsed.postalAddress : "",
      country: typeof parsed.country === "string" ? parsed.country : "",
      saveLocation,
      photoDataUrl:
        typeof parsed.photoDataUrl === "string" &&
        parsed.photoDataUrl.startsWith("data:image/")
          ? parsed.photoDataUrl
          : "",
    };
  } catch {
    return { ...DEFAULT_PROFILE };
  }
}

export function saveAccountProfile(profile: AccountProfile): void {
  try {
    localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

export function hasConfiguredProtection(state: SmartGuardState): boolean {
  return Boolean(
    (state.pinHash && state.salt) ||
      (state.appCodeHash && state.appCodeSalt) ||
      (state.qrLockEnabled && state.qrAccessCode) ||
      state.protectionMode !== "off"
  );
}

export function loadSmartGuardState(): SmartGuardState {
  try {
    const raw = localStorage.getItem(GUARD_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_GUARD };
    const parsed = JSON.parse(raw) as Partial<SmartGuardState>;
    const hasPin = Boolean(parsed.pinHash && parsed.salt);
    const hasAppCode = Boolean(parsed.appCodeHash && parsed.appCodeSalt);
    const qrLockEnabled = Boolean(parsed.qrLockEnabled && parsed.qrAccessCode);
    const protectionMode: ProtectionMode =
      parsed.protectionMode === "junior" ||
      parsed.protectionMode === "senior" ||
      parsed.protectionMode === "app_code"
        ? parsed.protectionMode
        : "off";
    const appCodeFormat: AppCodeFormat =
      parsed.appCodeFormat === "hash_at" ? "hash_at" : "at_hash";
    const paused = Boolean(parsed.paused);
    const configured = Boolean(
      hasPin || hasAppCode || qrLockEnabled || protectionMode !== "off"
    );
    const enabled = configured && !paused;

    return {
      enabled,
      paused,
      locked: Boolean(enabled && parsed.locked),
      pinHash: typeof parsed.pinHash === "string" ? parsed.pinHash : "",
      salt: typeof parsed.salt === "string" ? parsed.salt : "",
      failedAttempts:
        typeof parsed.failedAttempts === "number" ? parsed.failedAttempts : 0,
      protectionMode,
      appCodeFormat,
      appCodeHash:
        typeof parsed.appCodeHash === "string" ? parsed.appCodeHash : "",
      appCodeSalt:
        typeof parsed.appCodeSalt === "string" ? parsed.appCodeSalt : "",
      qrAccessCode:
        typeof parsed.qrAccessCode === "string" ? parsed.qrAccessCode : "",
      qrLockEnabled,
      biometricEnabled: Boolean(parsed.biometricEnabled),
      biometricCredentialId:
        typeof parsed.biometricCredentialId === "string"
          ? parsed.biometricCredentialId
          : "",
      gpsEnabled: Boolean(
        parsed.gpsEnabled &&
          typeof parsed.gpsLat === "number" &&
          typeof parsed.gpsLng === "number"
      ),
      gpsLat: typeof parsed.gpsLat === "number" ? parsed.gpsLat : null,
      gpsLng: typeof parsed.gpsLng === "number" ? parsed.gpsLng : null,
      gpsRadiusKm:
        typeof parsed.gpsRadiusKm === "number" && parsed.gpsRadiusKm > 0
          ? parsed.gpsRadiusKm
          : 5,
    };
  } catch {
    return { ...DEFAULT_GUARD };
  }
}

export function saveSmartGuardState(state: SmartGuardState): void {
  try {
    localStorage.setItem(GUARD_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
  window.dispatchEvent(new CustomEvent(SMART_GUARD_CHANGE_EVENT));
}

export async function hashPin(pin: string, salt: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(`${salt}:${pin}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0")
  ).join("");
}

function recomputeEnabled(s: SmartGuardState): boolean {
  return Boolean(
    (s.pinHash && s.salt) ||
      (s.appCodeHash && s.appCodeSalt) ||
      (s.qrLockEnabled && s.qrAccessCode) ||
      s.protectionMode !== "off"
  );
}

export async function setSmartGuardPin(pin: string): Promise<SmartGuardState> {
  const prev = loadSmartGuardState();
  const salt = generateHexSalt();
  const pinHash = await hashPin(pin, salt);
  const next: SmartGuardState = {
    ...prev,
    pinHash,
    salt,
    enabled: true,
    paused: false,
    locked: false,
    failedAttempts: 0,
  };
  saveSmartGuardState(next);
  return next;
}

export async function clearSmartGuardPin(): Promise<SmartGuardState> {
  const prev = loadSmartGuardState();
  const next: SmartGuardState = {
    ...prev,
    pinHash: "",
    salt: "",
    failedAttempts: 0,
  };
  next.enabled = recomputeEnabled(next);
  if (!next.enabled) next.locked = false;
  saveSmartGuardState(next);
  return next;
}

export async function setAppCode(
  digits: string,
  format: AppCodeFormat
): Promise<SmartGuardState> {
  const prev = loadSmartGuardState();
  const appCodeSalt = generateHexSalt();
  const normalized = formatAppCodeDisplay(digits, format);
  const appCodeHash = await hashPin(normalized, appCodeSalt);
  const next: SmartGuardState = {
    ...prev,
    appCodeFormat: format,
    appCodeHash,
    appCodeSalt,
    enabled: true,
    paused: false,
    locked: false,
    failedAttempts: 0,
  };
  saveSmartGuardState(next);
  return next;
}

export function setAppCodeFormat(format: AppCodeFormat): SmartGuardState {
  const prev = loadSmartGuardState();
  const next: SmartGuardState = { ...prev, appCodeFormat: format };
  saveSmartGuardState(next);
  return next;
}

export function setProtectionMode(mode: ProtectionMode): SmartGuardState {
  const prev = loadSmartGuardState();
  const next: SmartGuardState = {
    ...prev,
    protectionMode: mode,
    paused: mode === "off" ? prev.paused : false,
  };
  next.enabled = recomputeEnabled(next) && !next.paused;
  if (!next.enabled) next.locked = false;
  saveSmartGuardState(next);
  return next;
}

export function ensureQrAccessCode(): SmartGuardState {
  const prev = loadSmartGuardState();
  if (prev.qrAccessCode) return prev;
  const next: SmartGuardState = {
    ...prev,
    qrAccessCode: generateQrAccessCode(),
  };
  saveSmartGuardState(next);
  return next;
}

export function regenerateQrAccessCode(): SmartGuardState {
  const prev = loadSmartGuardState();
  const next: SmartGuardState = {
    ...prev,
    qrAccessCode: generateQrAccessCode(),
  };
  saveSmartGuardState(next);
  return next;
}

export function setQrLockEnabled(qrLockEnabled: boolean): SmartGuardState {
  const prev = loadSmartGuardState();
  const code = prev.qrAccessCode || generateQrAccessCode();
  const next: SmartGuardState = {
    ...prev,
    qrAccessCode: code,
    qrLockEnabled,
    paused: qrLockEnabled ? false : prev.paused,
  };
  next.enabled = recomputeEnabled(next) && !next.paused;
  if (!next.enabled) next.locked = false;
  saveSmartGuardState(next);
  return next;
}

export function setSmartGuardActive(active: boolean): SmartGuardState {
  const prev = loadSmartGuardState();
  const configured = hasConfiguredProtection(prev);
  const next: SmartGuardState = {
    ...prev,
    paused: !active,
    enabled: configured && active,
    locked: active ? prev.locked : false,
  };
  saveSmartGuardState(next);
  return next;
}

export function setBiometricEnabled(
  biometricEnabled: boolean,
  biometricCredentialId = ""
): SmartGuardState {
  const prev = loadSmartGuardState();
  const next: SmartGuardState = {
    ...prev,
    biometricEnabled,
    biometricCredentialId: biometricEnabled ? biometricCredentialId : "",
  };
  saveSmartGuardState(next);
  return next;
}

export function setGpsZone(
  gpsLat: number,
  gpsLng: number,
  gpsRadiusKm: number
): SmartGuardState {
  const prev = loadSmartGuardState();
  const next: SmartGuardState = {
    ...prev,
    gpsEnabled: true,
    gpsLat,
    gpsLng,
    gpsRadiusKm,
  };
  saveSmartGuardState(next);
  return next;
}

export function setGpsRadius(gpsRadiusKm: number): SmartGuardState {
  const prev = loadSmartGuardState();
  const next: SmartGuardState = { ...prev, gpsRadiusKm };
  saveSmartGuardState(next);
  return next;
}

export function disableGpsZone(): SmartGuardState {
  const prev = loadSmartGuardState();
  const next: SmartGuardState = {
    ...prev,
    gpsEnabled: false,
    gpsLat: null,
    gpsLng: null,
  };
  saveSmartGuardState(next);
  return next;
}

export async function verifySmartGuardPin(secret: string): Promise<boolean> {
  const state = loadSmartGuardState();
  if (!state.enabled) return true;
  const trimmed = secret.trim();

  // Check 4/6-digit PIN
  if (state.pinHash && state.salt) {
    const pinCandidate = await hashPin(trimmed, state.salt);
    if (pinCandidate === state.pinHash) {
      saveSmartGuardState({ ...state, locked: false, failedAttempts: 0 });
      return true;
    }
  }

  // Check formatted App Code (@1234# or #1234@) or raw digits
  if (state.appCodeHash && state.appCodeSalt) {
    const formatted =
      trimmed.startsWith("@") || trimmed.startsWith("#")
        ? trimmed
        : formatAppCodeDisplay(trimmed, state.appCodeFormat);
    const appCodeCandidate = await hashPin(formatted, state.appCodeSalt);
    if (appCodeCandidate === state.appCodeHash) {
      saveSmartGuardState({ ...state, locked: false, failedAttempts: 0 });
      return true;
    }
  }

  // Check personal QR / barcode pass code
  if (
    state.qrLockEnabled &&
    state.qrAccessCode &&
    trimmed.toUpperCase() === state.qrAccessCode.toUpperCase()
  ) {
    saveSmartGuardState({ ...state, locked: false, failedAttempts: 0 });
    return true;
  }

  saveSmartGuardState({ ...state, failedAttempts: state.failedAttempts + 1 });
  return false;
}

export function lockSmartGuard(): void {
  const state = loadSmartGuardState();
  if (!state.enabled) return;
  saveSmartGuardState({ ...state, locked: true });
}

export function disableSmartGuard(): void {
  const prev = loadSmartGuardState();
  saveSmartGuardState({
    ...DEFAULT_GUARD,
    qrAccessCode: prev.qrAccessCode,
  });
}

export function triggerOpenProfileModal(): void {
  window.dispatchEvent(new CustomEvent(OPEN_PROFILE_EVENT));
}
