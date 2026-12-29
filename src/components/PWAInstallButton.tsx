import { useState } from "react";
import { Download, Share, Smartphone, X } from "lucide-react";
import { usePWAInstall } from "../hooks/usePWAInstall";
import type { AppLang } from "../types";

interface PWAInstallButtonProps {
  lang: AppLang;
  variant?: "primary" | "row";
}

export function PWAInstallButton({
  lang,
  variant = "primary",
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const isFr = lang === "fr";

  if (isInstalled) return null;

  if (!isInstallable && !isIOS) return null;

  const label = isInstallable
    ? isFr
      ? "Installer AMIGO1"
      : "تثبيت تطبيق AMIGO1"
    : isFr
      ? "Installer sur iPhone / iPad"
      : "التثبيت على iPhone / iPad";

  const handleClick = () => {
    if (isInstallable) {
      void install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      {variant === "row" ? (
        <div className="py-3.5 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-800">
              {isFr ? "Application mobile" : "تطبيق الهاتف"}
            </p>
            <p className="text-xs text-slate-500 mt-0.5">
              {isFr
                ? "Installer AMIGO1 sur votre écran d'accueil."
                : "ثبّت AMIGO1 على الشاشة الرئيسية كـتطبيق مستقل."}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClick}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg shrink-0 min-h-[40px] transition-colors"
          >
            {isInstallable ? (
              <Download className="w-3.5 h-3.5" />
            ) : (
              <Smartphone className="w-3.5 h-3.5" />
            )}
            <span>{isFr ? "Installer" : "تثبيت"}</span>
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-xl transition-colors min-h-[44px]"
        >
          {isInstallable ? (
            <Download className="w-4 h-4" />
          ) : (
            <Smartphone className="w-4 h-4" />
          )}
          <span>{label}</span>
        </button>
      )}

      {showIOSGuide && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => setShowIOSGuide(false)}
        >
          <div
            dir={isFr ? "ltr" : "rtl"}
            className="w-full max-w-sm bg-white text-slate-900 border border-slate-200 rounded-2xl p-6 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-base font-bold text-slate-900">
                {isFr
                  ? "Installer sur iPhone / iPad"
                  : "تثبيت AMIGO1 على iPhone / iPad"}
              </h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                aria-label={isFr ? "Fermer" : "إغلاق"}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 min-h-[36px] min-w-[36px] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ol className="space-y-2.5 text-sm text-slate-600 leading-relaxed list-decimal list-inside">
              <li>
                {isFr ? (
                  <>
                    Appuyez sur le bouton{" "}
                    <strong className="inline-flex items-center gap-1 text-slate-900">
                      <Share className="w-3.5 h-3.5" /> Partager
                    </strong>{" "}
                    dans Safari.
                  </>
                ) : (
                  <>
                    اضغط على زر{" "}
                    <strong className="inline-flex items-center gap-1 text-slate-900">
                      <Share className="w-3.5 h-3.5" /> مشاركة
                    </strong>{" "}
                    في متصفح Safari.
                  </>
                )}
              </li>
              <li>
                {isFr ? (
                  <>
                    Choisissez{" "}
                    <strong className="text-slate-900">
                      Sur l&apos;écran d&apos;accueil
                    </strong>
                    .
                  </>
                ) : (
                  <>
                    اختر{" "}
                    <strong className="text-slate-900">
                      إضافة إلى الشاشة الرئيسية
                    </strong>
                    .
                  </>
                )}
              </li>
              <li>
                {isFr ? (
                  <>
                    Appuyez sur <strong className="text-slate-900">Ajouter</strong>.
                  </>
                ) : (
                  <>
                    اضغط على <strong className="text-slate-900">إضافة</strong>.
                  </>
                )}
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full py-2.5 text-sm font-medium bg-blue-700 hover:bg-blue-800 text-white rounded-xl transition-colors min-h-[42px]"
            >
              {isFr ? "Compris" : "حسناً"}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
