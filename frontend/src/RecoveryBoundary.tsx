import { Component, Fragment, type ReactNode } from "react";

export async function reloadLatestApplication() {
  try {
    if ("serviceWorker" in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(
        registrations
          .filter((reg) => reg.scope.startsWith(window.location.origin + "/"))
          .map((reg) => reg.unregister()),
      );
    }
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith("busbd-"))
          .map((key) => caches.delete(key)),
      );
    }
  } catch {
    /* Reload still works when browser storage is unavailable. */
  }
  const url = new URL(window.location.href);
  url.searchParams.set("refresh", Date.now().toString());
  window.location.replace(url);
}

export default class RecoveryBoundary extends Component<
  { children: ReactNode; title?: string },
  { failed: boolean; attempt: number }
> {
  state = { failed: false, attempt: 0 };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed)
      return (
        <section className="recovery-card" role="alert">
          <span className="eyebrow">BusBD Intelligence</span>
          <h2>{this.props.title || "Let’s get your journey back on track."}</h2>
          <p>
            This view could not load. Your account and tickets are safe. Try
            again, or reload the latest version.
          </p>
          <div>
            <button
              className="primary-action"
              onClick={() =>
                this.setState((state) => ({
                  failed: false,
                  attempt: state.attempt + 1,
                }))
              }
            >
              Try again
            </button>
            <button
              className="secondary-action"
              onClick={() => {
                void reloadLatestApplication();
              }}
            >
              Reload latest version
            </button>
            <a href="/">Back to journeys</a>
          </div>
        </section>
      );
    return <Fragment key={this.state.attempt}>{this.props.children}</Fragment>;
  }
}
