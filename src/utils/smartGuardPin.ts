export const OPEN_PROFILE_EVENT = "amigo:open-profile";
export const SMART_GUARD_CHANGE_EVENT = "amigo:smart-guard-change";

const PROFILE_STORAGE_KEY = "amigo_account_profile";
const GUARD_STORAGE_KEY = "amigo_smart_guard_state";
const LAST_ACTIVITY_KEY = "amigo_smart_guard_last_activity";

export type SaveLocation = "phone" | "cloud" | "both";
export type AppCodeFormat = "at_hash" | "hash_at";
export type ProtectionMode = "off" | "junior" | "senior" | "app_code";
export type InstantCodeWindow = 30 | 40 | 50;
export type AfterUnlockBehavior = "keep_open" | "auto_10m";

export interface PhoneGuardChecks {
  postalCode: boolean;
  phoneLast3: boolean;
  instantCode: boolean;
  personalCode: boolean;
  triangleSlider: boolean;
}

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
  patternHash: string;
  patternSalt: string;
  gpsEnabled: boolean;
  gpsLat: number | null;
  gpsLng: number | null;
  gpsRadiusKm: number;
  afterUnlock: AfterUnlockBehavior;
  instantCodeSeconds: InstantCodeWindow;
  checks: PhoneGuardChecks;
}

export const DEFAULT_CHECKS: PhoneGuardChecks = {
  postalCode: true,
  phoneLast3: true,
  instantCode: true,
  personalCode: true,
  triangleSlider: true,
};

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
  patternHash: "",
  patternSalt: "",
  gpsEnabled: false,
  gpsLat: null,
  gpsLng: null,
  gpsRadiusKm: 2,
  afterUnlock: "auto_10m",
  instantCodeSeconds: 30,
  checks: { ...DEFAULT_CHECKS },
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

/** Deterministic local rotating 3-digit instant code for the active time window */
export function getInstantCodeInfo(
  windowSeconds: InstantCodeWindow = 30,
  nowMs = Date.now()
): { code: string; remainingSeconds: number; windowIndex: number } {
  const safeWindow =
    windowSeconds === 40 || windowSeconds === 50 ? windowSeconds : 30;
  const epochSeconds = Math.floor(nowMs / 1000);
  const windowIndex = Math.floor(epochSeconds / safeWindow);
  const remainingSeconds = safeWindow - (epochSeconds % safeWindow);

  // Simple deterministic mixer scoped to this window (no hardcoded PIN)
  let h = (windowIndex * 2654435761) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 2246822507) >>> 0;
  h ^= h >>> 13;
  const numeric = 100 + (h % 900);
  return {
    code: String(numeric),
    remainingSeconds,
    windowIndex,
  };
}

export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function touchSmartGuardActivity(nowMs = Date.now()): void {
  try {
    localStorage.setItem(LAST_ACTIVITY_KEY, String(nowMs));
  } catch {
    // Ignore storage errors
  }
}

export function getSmartGuardLastActivity(): number {
  try {
    const raw = localStorage.getItem(LAST_ACTIVITY_KEY);
    const num = raw ? Number(raw) : 0;
    return Number.isFinite(num) && num > 0 ? num : Date.now();
  } catch {
    return Date.now();
  }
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
      (state.patternHash && state.patternSalt) ||
      state.biometricEnabled ||
      state.protectionMode !== "off"
  );
}

export function loadSmartGuardState(): SmartGuardState {
  try {
    const raw = localStorage.getItem(GUARD_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_GUARD, checks: { ...DEFAULT_CHECKS } };
    const parsed = JSON.parse(raw) as Partial<SmartGuardState>;
    const hasPin = Boolean(parsed.pinHash && parsed.salt);
    const hasAppCode = Boolean(parsed.appCodeHash && parsed.appCodeSalt);
    const qrLockEnabled = Boolean(parsed.qrLockEnabled && parsed.qrAccessCode);
    const biometricEnabled = Boolean(parsed.biometricEnabled);
    const protectionMode: ProtectionMode =
      parsed.protectionMode === "junior" ||
      parsed.protectionMode === "senior" ||
      parsed.protectionMode === "app_code"
        ? parsed.protectionMode
        : "off";
    const appCodeFormat: AppCodeFormat =
      parsed.appCodeFormat === "hash_at" ? "hash_at" : "at_hash";
    const afterUnlock: AfterUnlockBehavior =
      parsed.afterUnlock === "keep_open" ? "keep_open" : "auto_10m";
    const instantCodeSeconds: InstantCodeWindow =
      parsed.instantCodeSeconds === 40 || parsed.instantCodeSeconds === 50
        ? parsed.instantCodeSeconds
        : 30;
    const rawChecks = (parsed.checks ?? {}) as Partial<PhoneGuardChecks>;
    const checks: PhoneGuardChecks = {
      postalCode:
        typeof rawChecks.postalCode === "boolean"
          ? rawChecks.postalCode
          : DEFAULT_CHECKS.postalCode,
      phoneLast3:
        typeof rawChecks.phoneLast3 === "boolean"
          ? rawChecks.phoneLast3
          : DEFAULT_CHECKS.phoneLast3,
      instantCode:
        typeof rawChecks.instantCode === "boolean"
          ? rawChecks.instantCode
          : DEFAULT_CHECKS.instantCode,
      personalCode:
        typeof rawChecks.personalCode === "boolean"
          ? rawChecks.personalCode
          : DEFAULT_CHECKS.personalCode,
      triangleSlider:
        typeof rawChecks.triangleSlider === "boolean"
          ? rawChecks.triangleSlider
          : DEFAULT_CHECKS.triangleSlider,
    };

    const paused = Boolean(parsed.paused);
    const hasPattern = Boolean(parsed.patternHash && parsed.patternSalt);
    const configured = Boolean(
      hasPin ||
        hasAppCode ||
        qrLockEnabled ||
        hasPattern ||
        biometricEnabled ||
        protectionMode !== "off"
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
      biometricEnabled,
      biometricCredentialId:
        typeof parsed.biometricCredentialId === "string"
          ? parsed.biometricCredentialId
          : "",
      patternHash:
        typeof parsed.patternHash === "string" ? parsed.patternHash : "",
      patternSalt:
        typeof parsed.patternSalt === "string" ? parsed.patternSalt : "",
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
          : 2,
      afterUnlock,
      instantCodeSeconds,
      checks,
    };
  } catch {
    return { ...DEFAULT_GUARD, checks: { ...DEFAULT_CHECKS } };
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
      (s.patternHash && s.patternSalt) ||
      s.biometricEnabled ||
      s.protectionMode !== "off"
  );
}

export function hasAgreedPersonalCode(state: SmartGuardState): boolean {
  return Boolean(
    (state.appCodeHash && state.appCodeSalt) || (state.pinHash && state.salt)
  );
}

export async function verifyAgreedPersonalCode(
  digitsOrFormatted: string,
  preferredFormat?: AppCodeFormat
): Promise<boolean> {
  const state = loadSmartGuardState();
  if (!hasAgreedPersonalCode(state)) return true;
  if (state.appCodeHash && state.appCodeSalt) {
    const ok = await verifyAppCodeSecret(digitsOrFormatted, preferredFormat);
    if (ok) return true;
  }
  if (state.pinHash && state.salt) {
    const cleaned = digitsOrFormatted.replace(/\D/g, "");
    if (cleaned) {
      const candidate = await hashPin(cleaned, state.salt);
      if (candidate === state.pinHash) return true;
    }
  }
  return false;
}

export function getAutoLockRemainingMs(
  state: SmartGuardState,
  nowMs = Date.now()
): number | null {
  if (!state.enabled || state.locked || state.afterUnlock !== "auto_10m") {
    return null;
  }
  const elapsed = nowMs - getSmartGuardLastActivity();
  return Math.max(0, 10 * 60 * 1000 - elapsed);
}

export async function setPatternLock(
  pattern: number[]
): Promise<SmartGuardState> {
  const prev = loadSmartGuardState();
  const patternSalt = generateHexSalt();
  const patternHash = await hashPin(pattern.join("-"), patternSalt);
  const next: SmartGuardState = {
    ...prev,
    patternHash,
    patternSalt,
    enabled: true,
    paused: false,
    locked: false,
    failedAttempts: 0,
  };
  touchSmartGuardActivity();
  saveSmartGuardState(next);
  return next;
}

export function clearPatternLock(): SmartGuardState {
  const prev = loadSmartGuardState();
  const next: SmartGuardState = {
    ...prev,
    patternHash: "",
    patternSalt: "",
  };
  next.enabled = recomputeEnabled(next) && !next.paused;
  if (!next.enabled) next.locked = false;
  saveSmartGuardState(next);
  return next;
}

export async function verifyPatternLock(pattern: number[]): Promise<boolean> {
  const state = loadSmartGuardState();
  if (!state.patternHash || !state.patternSalt) return false;
  const candidate = await hashPin(pattern.join("-"), state.patternSalt);
  return candidate === state.patternHash;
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
  touchSmartGuardActivity();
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
  next.enabled = recomputeEnabled(next) && !next.paused;
  if (!next.enabled) next.locked = false;
  saveSmartGuardState(next);
  return next;
}

export async function verifyAppCodeSecret(
  rawDigitsOrFormatted: string,
  preferredFormat?: AppCodeFormat
): Promise<boolean> {
  const state = loadSmartGuardState();
  if (!state.appCodeHash || !state.appCodeSalt) return false;
  const trimmed = rawDigitsOrFormatted.trim();
  if (!trimmed) return false;

  const fmt = preferredFormat ?? state.appCodeFormat;
  const digitsOnly = trimmed.replace(/\D/g, "");
  const candidates = new Set<string>([trimmed]);
  if (digitsOnly.length >= 4 && digitsOnly.length <= 6) {
    candidates.add(formatAppCodeDisplay(digitsOnly, fmt));
    candidates.add(formatAppCodeDisplay(digitsOnly, state.appCodeFormat));
  }

  for (const candidate of candidates) {
    const hash = await hashPin(candidate, state.appCodeSalt);
    if (hash === state.appCodeHash) {
      return true;
    }
  }
  return false;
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
  touchSmartGuardActivity();
  saveSmartGuardState(next);
  return next;
}

export async function changeAppCodeWithCheck(
  currentDigits: string,
  currentFormat: AppCodeFormat,
  newDigits: string,
  newFormat: AppCodeFormat
): Promise<{ ok: boolean; error?: "wrong_current" }> {
  const prev = loadSmartGuardState();
  if (prev.appCodeHash && prev.appCodeSalt) {
    const matches = await verifyAppCodeSecret(currentDigits, currentFormat);
    if (!matches) {
      return { ok: false, error: "wrong_current" };
    }
  }
  await setAppCode(newDigits, newFormat);
  return { ok: true };
}

export function setAppCodeFormat(format: AppCodeFormat): SmartGuardState {
  const prev = loadSmartGuardState();
  const next: SmartGuardState = { ...prev, appCodeFormat: format };
  saveSmartGuardState(next);
  return next;
}

export function setProtectionMode(mode: ProtectionMode): SmartGuardState {
  const prev = loadSmartGuardState();
  let checks = { ...prev.checks };
  let afterUnlock = prev.afterUnlock;

  if (mode === "junior") {
    checks = {
      postalCode: true,
      phoneLast3: true,
      instantCode: true,
      personalCode: true,
      triangleSlider: true,
    };
    afterUnlock = "auto_10m";
  } else if (mode === "senior") {
    checks = {
      postalCode: false,
      phoneLast3: false,
      instantCode: false,
      personalCode: false,
      triangleSlider: true,
    };
    afterUnlock = "keep_open";
  } else if (mode === "app_code") {
    checks = {
      postalCode: false,
      phoneLast3: false,
      instantCode: false,
      personalCode: true,
      triangleSlider: false,
    };
    afterUnlock = "auto_10m";
  }

  const next: SmartGuardState = {
    ...prev,
    protectionMode: mode,
    checks,
    afterUnlock,
    paused: mode === "off" ? true : false,
  };
  next.enabled = recomputeEnabled(next) && !next.paused;
  if (!next.enabled) next.locked = false;
  touchSmartGuardActivity();
  saveSmartGuardState(next);
  return next;
}

export function setPhoneGuardCheck(
  key: keyof PhoneGuardChecks,
  value: boolean
): SmartGuardState {
  const prev = loadSmartGuardState();
  const next: SmartGuardState = {
    ...prev,
    checks: { ...prev.checks, [key]: value },
  };
  saveSmartGuardState(next);
  return next;
}

export function setAfterUnlock(afterUnlock: AfterUnlockBehavior): SmartGuardState {
  const prev = loadSmartGuardState();
  const next: SmartGuardState = { ...prev, afterUnlock };
  touchSmartGuardActivity();
  saveSmartGuardState(next);
  return next;
}

export function setInstantCodeSeconds(
  instantCodeSeconds: InstantCodeWindow
): SmartGuardState {
  const prev = loadSmartGuardState();
  const next: SmartGuardState = { ...prev, instantCodeSeconds };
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
  const nextMode: ProtectionMode =
    active && prev.protectionMode === "off" ? "junior" : prev.protectionMode;
  const next: SmartGuardState = {
    ...prev,
    protectionMode: nextMode,
    paused: !active,
    enabled: active,
    locked: active ? prev.locked : false,
  };
  touchSmartGuardActivity();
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
  next.enabled = recomputeEnabled(next) && !next.paused;
  saveSmartGuardState(next);
  return next;
}

function base64UrlToUint8Array(base64Url: string): Uint8Array | null {
  try {
    const padded = base64Url.replace(/-/g, "+").replace(/_/g, "/");
    const padLen = (4 - (padded.length % 4)) % 4;
    const raw = atob(padded + "=".repeat(padLen));
    const arr = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) {
      arr[i] = raw.charCodeAt(i);
    }
    return arr;
  } catch {
    return null;
  }
}

export async function verifyBiometricUnlock(): Promise<{
  ok: boolean;
  reason?: "unsupported" | "not_registered" | "cancelled";
}> {
  const state = loadSmartGuardState();
  if (
    typeof window === "undefined" ||
    !window.PublicKeyCredential ||
    !navigator.credentials?.get
  ) {
    return { ok: false, reason: "unsupported" };
  }
  if (!state.biometricEnabled || !state.biometricCredentialId) {
    return { ok: false, reason: "not_registered" };
  }
  try {
    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);
    const credIdBytes = base64UrlToUint8Array(state.biometricCredentialId);
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        timeout: 60000,
        userVerification: "required",
        ...(credIdBytes
          ? {
              allowCredentials: [
                {
                  type: "public-key",
                  id: credIdBytes.buffer as ArrayBuffer,
                },
              ],
            }
          : {}),
      },
    });
    if (assertion) {
      unlockSmartGuardState();
      return { ok: true };
    }
    return { ok: false, reason: "cancelled" };
  } catch {
    return { ok: false, reason: "cancelled" };
  }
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

export function unlockSmartGuardState(): void {
  const state = loadSmartGuardState();
  touchSmartGuardActivity();
  saveSmartGuardState({ ...state, locked: false, failedAttempts: 0 });
}

export async function verifySmartGuardPin(secret: string): Promise<boolean> {
  const state = loadSmartGuardState();
  if (!state.enabled) return true;
  const trimmed = secret.trim();

  // Check 4/6-digit PIN
  if (state.pinHash && state.salt) {
    const pinCandidate = await hashPin(trimmed, state.salt);
    if (pinCandidate === state.pinHash) {
      unlockSmartGuardState();
      return true;
    }
  }

  // Check formatted App Code (@1234# or #1234@) or raw digits
  if (state.appCodeHash && state.appCodeSalt) {
    const ok = await verifyAppCodeSecret(trimmed);
    if (ok) {
      unlockSmartGuardState();
      return true;
    }
  }

  // Check personal QR / barcode pass code
  if (
    state.qrLockEnabled &&
    state.qrAccessCode &&
    trimmed.toUpperCase() === state.qrAccessCode.toUpperCase()
  ) {
    unlockSmartGuardState();
    return true;
  }

  saveSmartGuardState({ ...state, failedAttempts: state.failedAttempts + 1 });
  return false;
}

export function getActivePhoneGuardRequirements(
  state: SmartGuardState,
  profile: AccountProfile
): {
  needsPhoneLast3: boolean;
  expectedPhoneLast3: string;
  needsPostalCode: boolean;
  expectedPostalCode: string;
  needsInstantCode: boolean;
  needsPersonalCode: boolean;
  needsSlider: boolean;
} {
  const phoneDigits = (profile.phone || "").replace(/\D/g, "");
  const expectedPhoneLast3 = phoneDigits.length >= 3 ? phoneDigits.slice(-3) : "";
  const expectedPostalCode = (profile.postalCode || "").trim();
  const hasAppCode = Boolean(state.appCodeHash && state.appCodeSalt);

  return {
    needsPhoneLast3: Boolean(state.checks.phoneLast3 && expectedPhoneLast3),
    expectedPhoneLast3,
    needsPostalCode: Boolean(state.checks.postalCode && expectedPostalCode),
    expectedPostalCode,
    needsInstantCode: Boolean(state.checks.instantCode),
    needsPersonalCode: Boolean(state.checks.personalCode && hasAppCode),
    needsSlider: Boolean(state.checks.triangleSlider),
  };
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
    checks: { ...DEFAULT_CHECKS },
    qrAccessCode: prev.qrAccessCode,
  });
}

export function triggerOpenProfileModal(): void {
  window.dispatchEvent(new CustomEvent(OPEN_PROFILE_EVENT));
}
