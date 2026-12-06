import React from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "./Button";

const CHUNK_RELOAD_KEY = "tf_chunk_reload_at";

export function isChunkLoadError(message: string): boolean {
  return /dynamically imported module|valid javascript mime type|importing a module script failed|loading chunk|chunkloaderror/i.test(
    message,
  );
}

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || "Unexpected interface error",
    };
  }

  componentDidCatch(error: Error): void {
    const msg = error.message || "";
    console.error("[TaskForge UI ErrorBoundary]", msg);
    if (isChunkLoadError(msg) && typeof window !== "undefined") {
      try {
        const lastReload = Number(window.sessionStorage.getItem(CHUNK_RELOAD_KEY) || "0");
        if (!lastReload || Date.now() - lastReload > 10000) {
          window.sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
          window.location.reload();
        }
      } catch {
        window.location.reload();
      }
    }
  }

  handleReset = () => {
    if (isChunkLoadError(this.state.message) && typeof window !== "undefined") {
      window.location.reload();
      return;
    }
    this.setState({ hasError: false, message: "" });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-canvas px-4 text-ink-primary">
          <div className="w-full max-w-md rounded-[12px] border border-danger/40 bg-surface-1 p-6 shadow-card">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[8px] border border-danger/40 bg-danger-soft text-danger">
                <AlertTriangle className="h-5 w-5" strokeWidth={1.5} />
              </div>
              <div className="space-y-1">
                <h1 className="text-[18px] font-semibold text-ink-primary">
                  Something went wrong
                </h1>
                <p className="text-[14px] leading-[22px] text-ink-secondary">
                  {this.state.message}
                </p>
              </div>
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Button onClick={this.handleReset} size="sm">
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>Try again</span>
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  this.handleReset();
                  window.location.assign("/app");
                }}
              >
                Return to Overview
              </Button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
