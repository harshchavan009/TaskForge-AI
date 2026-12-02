import React from "react";

interface Forge3DErrorBoundaryProps {
  fallback: React.ReactNode;
  children: React.ReactNode;
}

interface Forge3DErrorBoundaryState {
  hasError: boolean;
}

/**
 * Error boundary around lazy-loaded WebGL canvases so WebGL context failures
 * or chunk errors degrade gracefully to the static/video fallback without crashing the page.
 */
export class Forge3DErrorBoundary extends React.Component<
  Forge3DErrorBoundaryProps,
  Forge3DErrorBoundaryState
> {
  constructor(props: Forge3DErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): Forge3DErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error): void {
    // Log diagnostics without interrupting user flow
    console.warn("[Forge3D] Falling back to static pipeline illustration:", error.message);
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}
