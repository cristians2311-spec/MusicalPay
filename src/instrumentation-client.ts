// Opt-in, loopback-only diagnostics. No telemetry is sent anywhere.
if (process.env.NEXT_PUBLIC_PERF_AUDIT === "1" && ["localhost", "127.0.0.1"].includes(location.hostname)) {
  void import("./lib/performance/local-audit");
}
