import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";
import type { AppLang } from "../types";

export function OfflineIndicator({ lang }: { lang: AppLang }) {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      dir={lang === "fr" ? "ltr" : "rtl"}
      role="status"
      aria-live="polite"
      className="fixed bottom-20 lg:bottom-4 start-4 z-50 inline-flex items-center gap-2 rounded-lg bg-amber-600 px-3 py-2 text-xs font-medium text-white shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>
        {lang === "fr"
          ? "Mode hors ligne — Données en cache"
          : "وضع عدم الاتصال — يتم استخدام البيانات المحفوظة"}
      </span>
    </div>
  );
}
