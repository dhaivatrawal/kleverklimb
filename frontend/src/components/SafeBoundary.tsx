import { Component, type ReactNode } from "react";

/**
 * Catches render/runtime errors in a subtree (e.g. the WebGL 3D scene) so a
 * failure there can never blank the whole page — it just renders nothing
 * (or an optional fallback) and the rest of the app keeps working.
 */
export default class SafeBoundary extends Component<
  { children: ReactNode; fallback?: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    // Log for debugging; don't rethrow.
    console.error("SafeBoundary caught:", error);
  }

  render() {
    if (this.state.failed) return this.props.fallback ?? null;
    return this.props.children;
  }
}
