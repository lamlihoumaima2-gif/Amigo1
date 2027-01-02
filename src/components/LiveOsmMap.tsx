import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Crosshair } from "lucide-react";
import type { AppLang } from "../types";

interface LiveOsmMapProps {
  lang: AppLang;
  origin: { lat: number; lng: number } | null;
  destination: { lat: number; lng: number } | null;
  gpsFix: { lat: number; lng: number } | null;
  routeCoordinates?: Array<[number, number]>;
  recenterSignal?: number;
}

function makeDotIcon(color: string, size: number, ringColor: string) {
  return L.divIcon({
    className: "",
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${color};border:3px solid #ffffff;box-shadow:0 0 0 4px ${ringColor},0 2px 8px rgba(15,23,42,0.45);"></div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
  });
}

export function LiveOsmMap({
  lang,
  origin,
  destination,
  gpsFix,
  routeCoordinates,
  recenterSignal = 0,
}: LiveOsmMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const routeLayerRef = useRef<L.Polyline | null>(null);
  const originMarkerRef = useRef<L.Marker | null>(null);
  const destMarkerRef = useRef<L.Marker | null>(null);
  const gpsMarkerRef = useRef<L.Marker | null>(null);
  const fittedKeyRef = useRef<string>("");

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const center: [number, number] = gpsFix
      ? [gpsFix.lat, gpsFix.lng]
      : origin
        ? [origin.lat, origin.lng]
        : destination
          ? [destination.lat, destination.lng]
          : [33.5731, -7.5898];

    const map = L.map(containerRef.current, {
      center,
      zoom: 14,
      zoomControl: false,
      attributionControl: true,
    });

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap",
    }).addTo(map);

    mapRef.current = map;

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
      routeLayerRef.current = null;
      originMarkerRef.current = null;
      destMarkerRef.current = null;
      gpsMarkerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Update markers and route polyline
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    // Origin marker (green)
    if (origin) {
      if (!originMarkerRef.current) {
        originMarkerRef.current = L.marker([origin.lat, origin.lng], {
          icon: makeDotIcon("#10b981", 16, "rgba(16,185,129,0.28)"),
        }).addTo(map);
      } else {
        originMarkerRef.current.setLatLng([origin.lat, origin.lng]);
      }
    } else if (originMarkerRef.current) {
      originMarkerRef.current.remove();
      originMarkerRef.current = null;
    }

    // Destination marker (red)
    if (destination) {
      if (!destMarkerRef.current) {
        destMarkerRef.current = L.marker([destination.lat, destination.lng], {
          icon: makeDotIcon("#e11d48", 18, "rgba(225,29,72,0.3)"),
        }).addTo(map);
      } else {
        destMarkerRef.current.setLatLng([destination.lat, destination.lng]);
      }
    } else if (destMarkerRef.current) {
      destMarkerRef.current.remove();
      destMarkerRef.current = null;
    }

    // Live GPS marker (pulsing blue)
    if (gpsFix) {
      if (!gpsMarkerRef.current) {
        gpsMarkerRef.current = L.marker([gpsFix.lat, gpsFix.lng], {
          icon: makeDotIcon("#2563eb", 16, "rgba(37,99,235,0.35)"),
          zIndexOffset: 500,
        }).addTo(map);
      } else {
        gpsMarkerRef.current.setLatLng([gpsFix.lat, gpsFix.lng]);
      }
    }

    // Route polyline
    if (routeCoordinates && routeCoordinates.length > 1) {
      if (!routeLayerRef.current) {
        routeLayerRef.current = L.polyline(routeCoordinates, {
          color: "#0284c7",
          weight: 5,
          opacity: 0.92,
          lineJoin: "round",
          lineCap: "round",
        }).addTo(map);
      } else {
        routeLayerRef.current.setLatLngs(routeCoordinates);
      }
      const key = `${routeCoordinates.length}:${routeCoordinates[0][0].toFixed(
        4
      )}:${routeCoordinates[routeCoordinates.length - 1][0].toFixed(4)}`;
      if (fittedKeyRef.current !== key) {
        fittedKeyRef.current = key;
        map.fitBounds(routeLayerRef.current.getBounds(), {
          padding: [42, 42],
          maxZoom: 16,
        });
      }
    } else if (routeLayerRef.current) {
      routeLayerRef.current.remove();
      routeLayerRef.current = null;
      if (destination && origin) {
        map.fitBounds(
          L.latLngBounds([origin.lat, origin.lng], [destination.lat, destination.lng]),
          { padding: [44, 44], maxZoom: 15 }
        );
      }
    } else if (gpsFix && fittedKeyRef.current === "") {
      fittedKeyRef.current = "gps-init";
      map.setView([gpsFix.lat, gpsFix.lng], 15);
    }
  }, [destination, gpsFix, origin, routeCoordinates]);

  // Manual recenter trigger
  useEffect(() => {
    const map = mapRef.current;
    if (!map || recenterSignal === 0) return;
    if (gpsFix) {
      map.setView([gpsFix.lat, gpsFix.lng], Math.max(map.getZoom(), 16));
    } else if (routeLayerRef.current) {
      map.fitBounds(routeLayerRef.current.getBounds(), { padding: [42, 42] });
    }
  }, [gpsFix, recenterSignal]);

  const handleRecenter = () => {
    const map = mapRef.current;
    if (!map) return;
    if (gpsFix) {
      map.setView([gpsFix.lat, gpsFix.lng], Math.max(map.getZoom(), 16));
    } else if (routeLayerRef.current) {
      map.fitBounds(routeLayerRef.current.getBounds(), { padding: [42, 42] });
    } else if (destination) {
      map.setView([destination.lat, destination.lng], 15);
    }
  };

  return (
    <div className="relative w-full h-full bg-slate-200">
      <div ref={containerRef} className="w-full h-full z-0" />
      <button
        type="button"
        onClick={handleRecenter}
        aria-label={lang === "fr" ? "Recentrer sur ma position" : "التركيز على موقعي"}
        title={lang === "fr" ? "Recentrer" : "التركيز على موقعي"}
        className="absolute bottom-3 end-3 z-[400] w-10 h-10 rounded-full bg-white text-slate-800 border border-slate-300 shadow-lg hover:bg-slate-50 flex items-center justify-center"
      >
        <Crosshair className="w-5 h-5 text-blue-700" />
      </button>
    </div>
  );
}
