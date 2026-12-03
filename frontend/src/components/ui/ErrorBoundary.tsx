import { Component, type ErrorInfo, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, errorMessage: "" };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, errorMessage: error.message || String(error) };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("SAAC UI Error:", error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-canvas-light p-6 dark:bg-canvas-dark">
          <div className="w-full max-w-md rounded-2xl border border-red-200 bg-surface-light p-6 text-center dark:border-red-900 dark:bg-surface-dark">
            <h2 className="text-base font-extrabold text-red-700 dark:text-red-300">
              Ocurrió un error inesperado en la interfaz
            </h2>
            <p className="mt-2 break-words text-xs text-stone-600 dark:text-stone-400">
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded-xl bg-pine-600 px-4 py-2 text-xs font-bold text-white hover:bg-pine-700"
            >
              Recargar aplicación
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
