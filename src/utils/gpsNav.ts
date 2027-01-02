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
  source?: "photon" | "nominatim" | "google_maps" | "coords";
  googleMapsUrl?: string;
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

export function buildGoogleMapsSearchUrl(
  query: string,
  near?: { lat: number; lng: number } | null
): string {
  const clean = query.trim();
  if (!clean) {
    return near ? buildGoogleMapsLocationUrl(near) : "https://www.google.com/maps";
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(clean)}`;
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

export async function searchGoogleMapsGrounded(
  query: string,
  lang: AppLang,
  near?: { lat: number; lng: number } | null
): Promise<{
  places: GeoPlace[];
  links: Array<{ name: string; url: string }>;
  summary?: string;
  error?: string;
  quotaExceeded?: boolean;
}> {
  const clean = query.trim();
  if (clean.length < 2) return { places: [], links: [] };
  try {
    const res = await fetch("/api/geo/google-search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        q: clean,
        lang,
        lat: near?.lat,
        lng: near?.lng,
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      places?: GeoPlace[];
      links?: Array<{ name: string; url: string }>;
      summary?: string;
      error?: string;
      quotaExceeded?: boolean;
    };
    if (!res.ok) {
      return {
        places: [],
        links: [],
        quotaExceeded: res.status === 429 || Boolean(data.quotaExceeded),
        error:
          data.error ||
          (lang === "fr"
            ? "Recherche Google Maps indisponible actuellement."
            : "البحث المباشر عبر Google Maps غير متاح حالياً."),
      };
    }
    return {
      places: Array.isArray(data.places) ? data.places : [],
      links: Array.isArray(data.links) ? data.links : [],
      summary: data.summary,
    };
  } catch {
    return {
      places: [],
      links: [],
      error:
        lang === "fr"
          ? "Erreur réseau."
          : "خطأ في الاتصال بالشبكة.",
    };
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

function normalizeDigitAndPunct(raw: string): string {
  return raw
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٫/g, ".")
    .replace(/،/g, ",")
    .replace(/；/g, ";")
    .replace(/[′’]/g, "'")
    .replace(/[″”]/g, '"')
    .replace(/−/g, "-")
    .trim();
}

function isValidLatLng(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180
  );
}

function parseDmsPart(
  deg: string,
  min: string,
  sec: string,
  dir: string
): number | null {
  const d = Number(deg);
  const m = Number(min || "0");
  const s = Number(sec || "0");
  if (!Number.isFinite(d) || !Number.isFinite(m) || !Number.isFinite(s)) {
    return null;
  }
  let val = Math.abs(d) + m / 60 + s / 3600;
  const upper = dir.toUpperCase();
  if (upper === "S" || upper === "W") val = -val;
  return val;
}

export function extractCoordsFromTextOrUrl(
  rawInput: string
): { lat: number; lng: number } | null {
  const raw = normalizeDigitAndPunct(rawInput);
  if (!raw) return null;

  // 1. Decode URL safely if it looks URL-encoded
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    decoded = raw;
  }

  // 2. Google Maps exact pin format (!3d<lat>!4d<lng>) — highest precision!
  const pinMatch = decoded.match(
    /!3d(-?\d{1,2}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/
  );
  if (pinMatch) {
    const lat = Number(pinMatch[1]);
    const lng = Number(pinMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  // 3. OSM mlat / mlon query parameters
  const osmMatch = decoded.match(
    /[?&]mlat=(-?\d{1,2}(?:\.\d+)?)(?:&[^#]*)?[?&]mlon=(-?\d{1,3}(?:\.\d+)?)/i
  );
  if (osmMatch) {
    const lat = Number(osmMatch[1]);
    const lng = Number(osmMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  // 4. URL query parameters: q=, query=, ll=, destination=, origin=, center=, sll=, daddr=
  const queryParamMatch = decoded.match(
    /[?&](?:q|query|ll|destination|origin|center|sll|daddr)=(?:loc:)?\s*(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)/i
  );
  if (queryParamMatch) {
    const lat = Number(queryParamMatch[1]);
    const lng = Number(queryParamMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  // 5. Google Maps /@lat,lng,zoom format
  const atMatch = decoded.match(
    /@(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)/
  );
  if (atMatch) {
    const lat = Number(atMatch[1]);
    const lng = Number(atMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  // 6. OpenStreetMap hash format #map=zoom/lat/lng
  const hashMapMatch = decoded.match(
    /#map=\d+\/(-?\d{1,2}(?:\.\d+)?)\/(-?\d{1,3}(?:\.\d+)?)/i
  );
  if (hashMapMatch) {
    const lat = Number(hashMapMatch[1]);
    const lng = Number(hashMapMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  // 7. geo: URI scheme (geo:33.5731,-7.5898)
  const geoUriMatch = decoded.match(
    /^geo:\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)/i
  );
  if (geoUriMatch) {
    const lat = Number(geoUriMatch[1]);
    const lng = Number(geoUriMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  // 8. DMS format (e.g. 33°34'23.2"N 7°35'23.3"W)
  const dmsRegex =
    /(\d{1,3})[°\s]+(\d{1,2})['\s]+(\d{1,2}(?:\.\d+)?)["\s]*([NSns])[\s,;]+(\d{1,3})[°\s]+(\d{1,2})['\s]+(\d{1,2}(?:\.\d+)?)["\s]*([EWew])/;
  const dmsMatch = decoded.match(dmsRegex);
  if (dmsMatch) {
    const lat = parseDmsPart(dmsMatch[1], dmsMatch[2], dmsMatch[3], dmsMatch[4]);
    const lng = parseDmsPart(dmsMatch[5], dmsMatch[6], dmsMatch[7], dmsMatch[8]);
    if (lat !== null && lng !== null && isValidLatLng(lat, lng)) {
      return { lat, lng };
    }
  }

  // 9. Plain decimal pair: "33.5731, -7.5898", "(33.5731 -7.5898)", "lat: 33.5731 lng: -7.5898"
  const plainMatch = raw.match(
    /^\s*(?:lat(?:itude)?\s*[:=]\s*)?\(?(-?\d{1,2}\.\d+)\s*(?:[,;\s]+|(?:lon|lng|longitude)\s*[:=]\s*)(-?\d{1,3}\.\d+)\)?\s*$/i
  );
  if (plainMatch) {
    const lat = Number(plainMatch[1]);
    const lng = Number(plainMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  // 10. Slightly looser pair when user copies extra Google Maps text containing decimal coords
  const looseMatch = raw.match(
    /(?:^|[^\d.-])(-?\d{1,2}\.\d{3,})\s*[,;]\s*(-?\d{1,3}\.\d{3,})(?:$|[^\d.])/
  );
  if (looseMatch) {
    const lat = Number(looseMatch[1]);
    const lng = Number(looseMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  return null;
}

export function extractFirstHttpUrl(rawInput: string): string | null {
  const match = rawInput.trim().match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/i);
  return match ? match[0] : null;
}

export function isShortOrExternalMapUrl(rawInput: string): boolean {
  const urlStr = extractFirstHttpUrl(rawInput);
  if (!urlStr) return false;
  try {
    const parsed = new URL(urlStr);
    const host = parsed.hostname.toLowerCase();
    return (
      host === "maps.app.goo.gl" ||
      host === "goo.gl" ||
      host === "g.co" ||
      host === "maps.google.com" ||
      host === "www.google.com" ||
      host === "google.com" ||
      host === "waze.com" ||
      host === "www.waze.com" ||
      host === "ul.waze.com" ||
      host === "maps.apple.com" ||
      host === "www.openstreetmap.org" ||
      host === "osm.org"
    );
  } catch {
    return false;
  }
}

export async function resolveMapInputToPlace(
  rawInput: string,
  lang: AppLang
): Promise<{ place: GeoPlace | null; error?: string; matchedCoords: boolean }> {
  const direct = extractCoordsFromTextOrUrl(rawInput);
  if (direct) {
    const rev = await reverseGeocodeGps(direct.lat, direct.lng, lang);
    const coordLabel = `${direct.lat.toFixed(5)}, ${direct.lng.toFixed(5)}`;
    return {
      matchedCoords: true,
      place: {
        id: `coords:${direct.lat.toFixed(6)},${direct.lng.toFixed(6)}`,
        name: rev?.shortLabel || coordLabel,
        displayName: rev?.displayName || coordLabel,
        lat: direct.lat,
        lng: direct.lng,
      },
    };
  }

  const url = extractFirstHttpUrl(rawInput);
  if (url && isShortOrExternalMapUrl(url)) {
    try {
      const res = await fetch("/api/geo/resolve-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url, lang }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        lat?: number;
        lng?: number;
        name?: string;
        displayName?: string;
        error?: string;
      };
      if (
        res.ok &&
        typeof data.lat === "number" &&
        typeof data.lng === "number" &&
        isValidLatLng(data.lat, data.lng)
      ) {
        const coordLabel = `${data.lat.toFixed(5)}, ${data.lng.toFixed(5)}`;
        return {
          matchedCoords: true,
          place: {
            id: `coords:${data.lat.toFixed(6)},${data.lng.toFixed(6)}`,
            name: data.name || coordLabel,
            displayName: data.displayName || coordLabel,
            lat: data.lat,
            lng: data.lng,
          },
        };
      }
      return {
        matchedCoords: true,
        place: null,
        error:
          data.error ||
          (lang === "fr"
            ? "Impossible d'extraire les coordonnées de ce lien."
            : "تعذّر استخراج الإحداثيات من هذا الرابط. انسخ الإحداثيات الرقمية مباشرة."),
      };
    } catch {
      return {
        matchedCoords: true,
        place: null,
        error:
          lang === "fr"
            ? "Erreur réseau lors de la lecture du lien."
            : "تعذّر فتح الرابط حالياً.",
      };
    }
  }

  return { matchedCoords: false, place: null };
}

