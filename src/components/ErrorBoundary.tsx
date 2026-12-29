import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import type { AppLang } from "../types";

interface ErrorBoundaryProps {
  lang: AppLang;
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable = error.message || "Unexpected error";
    try {
      const parsed = JSON.parse(error.message) as { error?: string };
      if (parsed && typeof parsed.error === "string") {
        readable = parsed.error;
      }
    } catch {
      // Keep raw message
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("AMIGO1 ErrorBoundary caught:", error, info.componentStack);
  }

  private handleReload = () => {
    this.setState({ hasError: false, message: "" });
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    const isFr = this.props.lang === "fr";
    return (
      <div
        dir={isFr ? "ltr" : "rtl"}
        className="min-h-dvh w-full bg-slate-100 flex items-center justify-center p-4"
      >
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4 shadow-sm">
          <div className="w-12 h-12 mx-auto rounded-xl bg-red-50 text-red-600 flex items-center justify-center">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-bold text-slate-900">
            {isFr ? "Une erreur est survenue" : "حدث خطأ غير متوقع"}
          </h1>
          <p className="text-sm text-slate-600 break-words">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={this.handleReload}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-sm font-medium rounded-lg transition-colors min-h-[44px]"
          >
            <RotateCcw className="w-4 h-4" />
            <span>{isFr ? "Recharger l'application" : "إعادة تحميل التطبيق"}</span>
          </button>
        </div>
      </div>
    );
  }
}
