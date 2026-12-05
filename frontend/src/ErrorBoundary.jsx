import { Component } from "react";

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, info) {
    console.error("GeoTerminal UI ErrorBoundary caught:", error, info);
  }

  render() {
    if (this.state.hasError) {
      const message =
        this.state.error instanceof Error
          ? this.state.error.message
          : String(this.state.error || "Unknown rendering error");

      return (
        <div className="flex min-h-screen w-full items-center justify-center bg-[#090d16] p-6 text-slate-100">
          <div className="max-w-lg rounded-xl border border-rose-500/40 bg-[#0c1220] p-6 shadow-xl">
            <h1 className="text-base font-bold tracking-wide text-rose-300 uppercase">
              GeoTerminal Render Error
            </h1>
            <p className="mt-2 text-sm text-slate-300">
              A component crashed while rendering the dashboard.
            </p>
            <pre className="mt-3 overflow-x-auto rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-xs text-rose-200">
              {message}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 cursor-pointer rounded-md border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-500/25"
            >
              Reload Application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
