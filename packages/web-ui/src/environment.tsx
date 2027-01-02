/** Whose data this app shows. A built app that wasn't told counts as production, the strictest. */
export const environment = () => process.env.APP_ENV || (process.env.NODE_ENV === "production" ? "production" : "development");
/** A strip on every page outside production, so nobody mistakes sample startups and pretend money for real ones. */
export function EnvironmentStrip() {
  const e = environment();
  return e === "production" ? null : <p className="envstrip" role="note"><b>{e[0]!.toUpperCase() + e.slice(1)}.</b> Sample data, no real money</p>;
}
