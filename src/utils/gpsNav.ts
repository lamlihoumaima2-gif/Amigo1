import type { AppLang } from "../types";

export type NavMode = "driving" | "walking" | "cycling";

export interface GpsFix {
  lat: number;
  lng: number;
  accuracyMeters: number | null;
  speedKmh: number | null;
  headingDeg: number | null;
  timestamp: number;
}

export interface GeoPlace {
  id: string;
  name: string;
  displayName: string;
  lat: number;
  lng: number;
}

export interface NavRouteStep {
  instruction: string;
  distanceMeters: number;
  durationSeconds: number;
  lat?: number;
  lng?: number;
}

export interface NavRoute {
  distanceMeters: number;
  durationSeconds: number;
  summary: string;
  steps: NavRouteStep[];
  coordinates?: Array<[number, number]>;
  mode: NavMode;
}

export function formatDistance(meters: number, lang: AppLang): string {
  if (!Number.isFinite(meters) || meters < 0) return "—";
  if (meters < 1000) {
    return lang === "fr" ? `${Math.round(meters)} m` : `${Math.round(meters)} م`;
  }
  const km = meters / 1000;
  const fixed = km < 10 ? km.toFixed(1) : Math.round(km).toString();
  return lang === "fr" ? `${fixed} km` : `${fixed} كم`;
}

export function formatDuration(seconds: number, lang: AppLang): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "—";
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) {
    return lang === "fr" ? `${mins} min` : `${mins} د`;
  }
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (lang === "fr") return m > 0 ? `${h}h ${m}m` : `${h}h`;
  return m > 0 ? `${h} س ${m} د` : `${h} س`;
}

export function headingToCardinal(deg: number | null, lang: AppLang): string {
  if (deg === null || !Number.isFinite(deg)) return "";
  const normalized = ((deg % 360) + 360) % 360;
  const idx = Math.round(normalized / 45) % 8;
  const ar = ["شمال", "شمال شرق", "شرق", "جنوب شرق", "جنوب", "جنوب غرب", "غرب", "شمال غرب"];
  const fr = ["N", "NE", "E", "SE", "S", "SO", "O", "NO"];
  return lang === "fr" ? fr[idx] : ar[idx];
}

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function buildGoogleMapsDirectionsUrl(
  dest: { lat: number; lng: number },
  origin?: { lat: number; lng: number } | null,
  mode: NavMode = "driving"
): string {
  const travelmode =
    mode === "walking" ? "walking" : mode === "cycling" ? "bicycling" : "driving";
  const params = new URLSearchParams({
    api: "1",
    destination: `${dest.lat.toFixed(6)},${dest.lng.toFixed(6)}`,
    travelmode,
  });
  if (origin) {
    params.set("origin", `${origin.lat.toFixed(6)},${origin.lng.toFixed(6)}`);
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function buildGoogleMapsLocationUrl(fix: { lat: number; lng: number }): string {
  return `https://www.google.com/maps/search/?api=1&query=${fix.lat.toFixed(6)},${fix.lng.toFixed(6)}`;
}

export function buildWazeNavigateUrl(dest: { lat: number; lng: number }): string {
  return `https://waze.com/ul?ll=${dest.lat.toFixed(6)},${dest.lng.toFixed(6)}&navigate=yes`;
}

export function buildOpenStreetMapUrl(
  dest: { lat: number; lng: number },
  origin?: { lat: number; lng: number } | null,
  mode: NavMode = "driving"
): string {
  if (origin) {
    const engine =
      mode === "walking"
        ? "fossgis_osrm_foot"
        : mode === "cycling"
          ? "fossgis_osrm_bike"
          : "fossgis_osrm_car";
    return `https://www.openstreetmap.org/directions?engine=${engine}&route=${origin.lat.toFixed(
      5
    )},${origin.lng.toFixed(5)};${dest.lat.toFixed(5)},${dest.lng.toFixed(5)}`;
  }
  return `https://www.openstreetmap.org/?mlat=${dest.lat.toFixed(5)}&mlon=${dest.lng.toFixed(
    5
  )}#map=16/${dest.lat.toFixed(5)}/${dest.lng.toFixed(5)}`;
}

export async function reverseGeocodeGps(
  lat: number,
  lng: number,
  lang: AppLang
): Promise<{ displayName: string; shortLabel: string } | null> {
  try {
    const res = await fetch(
      `/api/geo/reverse?lat=${encodeURIComponent(lat)}&lng=${encodeURIComponent(
        lng
      )}&lang=${encodeURIComponent(lang)}`
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      displayName?: string;
      shortLabel?: string;
    };
    if (!data.displayName && !data.shortLabel) return null;
    return {
      displayName: data.displayName || data.shortLabel || "",
      shortLabel: data.shortLabel || data.displayName || "",
    };
  } catch {
    return null;
  }
}

export async function searchGeoPlaces(
  query: string,
  lang: AppLang,
  near?: { lat: number; lng: number } | null
): Promise<GeoPlace[]> {
  const clean = query.trim();
  if (clean.length < 2) return [];
  try {
    const params = new URLSearchParams({ q: clean, lang });
    if (near) {
      params.set("lat", String(near.lat));
      params.set("lng", String(near.lng));
    }
    const res = await fetch(`/api/geo/search?${params.toString()}`);
    if (!res.ok) return [];
    const data = (await res.json()) as { places?: GeoPlace[] };
    return Array.isArray(data.places) ? data.places : [];
  } catch {
    return [];
  }
}

export async function fetchOsrmRoute(params: {
  fromLat: number;
  fromLng: number;
  toLat: number;
  toLng: number;
  mode: NavMode;
  lang: AppLang;
}): Promise<{ route: NavRoute | null; error?: string }> {
  try {
    const res = await fetch("/api/geo/route", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });
    const data = (await res.json().catch(() => ({}))) as Partial<NavRoute> & {
      error?: string;
    };
    if (!res.ok || !Array.isArray(data.steps)) {
      return {
        route: null,
        error:
          data.error ||
          (params.lang === "fr"
            ? "Itinéraire indisponible."
            : "تعذّر حساب المسار حالياً."),
      };
    }
    return {
      route: {
        distanceMeters: Number(data.distanceMeters) || 0,
        durationSeconds: Number(data.durationSeconds) || 0,
        summary: data.summary || "",
        steps: data.steps,
        coordinates: Array.isArray(data.coordinates) ? data.coordinates : [],
        mode: data.mode || params.mode,
      },
    };
  } catch {
    return {
      route: null,
      error:
        params.lang === "fr"
          ? "Erreur réseau."
          : "خطأ في الاتصال بالشبكة.",
    };
  }
}

export function formatGpsForContext(
  fix: GpsFix | null,
  address: string,
  destination: GeoPlace | null,
  lang: AppLang
): string {
  if (!fix) return "";
  const speedText =
    fix.speedKmh !== null ? `${Math.round(fix.speedKmh)} km/h` : "";
  const headingText = headingToCardinal(fix.headingDeg, lang);
  const accText =
    fix.accuracyMeters !== null ? `±${Math.round(fix.accuracyMeters)}m` : "";
  const parts = [
    lang === "fr"
      ? `Position GPS en direct : ${fix.lat.toFixed(5)}, ${fix.lng.toFixed(5)}`
      : `موقع المستخدم الحي (GPS): ${fix.lat.toFixed(5)}, ${fix.lng.toFixed(5)}`,
    address ? (lang === "fr" ? `Adresse : ${address}` : `العنوان: ${address}`) : "",
    speedText ? (lang === "fr" ? `Vitesse : ${speedText}` : `السرعة: ${speedText}`) : "",
    headingText ? (lang === "fr" ? `Cap : ${headingText}` : `الاتجاه: ${headingText}`) : "",
    accText ? (lang === "fr" ? `Précision : ${accText}` : `الدقة: ${accText}`) : "",
    destination
      ? lang === "fr"
        ? `Destination active : ${destination.name} (${destination.lat.toFixed(5)}, ${destination.lng.toFixed(5)})`
        : `الوجهة النشطة: ${destination.name}`
      : "",
    lang === "fr"
      ? `Liens navigation : Google Maps (${buildGoogleMapsLocationUrl(fix)}) | Waze (${buildWazeNavigateUrl(destination ?? fix)})`
      : `روابط الملاحة: Google Maps (${buildGoogleMapsLocationUrl(fix)}) | Waze (${buildWazeNavigateUrl(destination ?? fix)})`,
  ];
  return parts.filter(Boolean).join(" | ");
}
