// Lab measurements exposed to local browser tooling without recording user data.
export {};
const metrics = { lcpMs: 0, cls: 0, longTasks: 0, longTaskMs: 0, interactionMaxMs: 0, contentReadyMs: 0 };
const supportedEntryTypes = typeof PerformanceObserver === "undefined" ? [] : PerformanceObserver.supportedEntryTypes;
let sessionStart = 0;
let sessionEnd = 0;
let sessionValue = 0;
let navigationStarted = 0;
let navigationFrom = location.pathname;
const transitions: { path: string; ms: number }[] = [];

function publish() {
  const main = document.querySelector("main");
  const ready = Boolean(main?.querySelector("h1")) && !main?.querySelector(".loading-screen");
  if (ready && !metrics.contentReadyMs) metrics.contentReadyMs = performance.now();
  if (ready && navigationStarted && location.pathname !== navigationFrom) {
    transitions.push({ path: location.pathname, ms: performance.now() - navigationStarted });
    navigationStarted = 0;
  }
  const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  const resources = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
  document.documentElement.dataset.mpPerf = JSON.stringify({
    ...metrics, path: location.pathname, transitions, supportedEntryTypes,
    ttfbMs: nav?.responseStart, documentMs: nav?.responseEnd, documentBytes: nav?.encodedBodySize,
    paints: performance.getEntriesByType("paint").map(({ name, startTime }) => ({ name, ms: startTime })),
    resources: resources.map((entry) => ({ path: new URL(entry.name).pathname, type: entry.initiatorType, startMs: entry.startTime, ms: entry.duration, bytes: entry.encodedBodySize, transferBytes: entry.transferSize })),
  });
}

function observe(type: string, callback: (entry: PerformanceEntry) => void) {
  if (!supportedEntryTypes.includes(type)) return;
  new PerformanceObserver((list) => { list.getEntries().forEach(callback); publish(); }).observe({ type, buffered: true, ...(type === "event" ? { durationThreshold: 16 } : {}) });
}

observe("largest-contentful-paint", (entry) => { metrics.lcpMs = entry.startTime; });
observe("layout-shift", (entry) => {
  const shift = entry as PerformanceEntry & { hadRecentInput: boolean; value: number };
  if (shift.hadRecentInput) return;
  if (shift.startTime - sessionEnd > 1000 || shift.startTime - sessionStart > 5000) { sessionStart = shift.startTime; sessionValue = 0; }
  sessionEnd = shift.startTime;
  sessionValue += shift.value;
  metrics.cls = Math.max(metrics.cls, sessionValue);
});
observe("longtask", (entry) => { metrics.longTasks++; metrics.longTaskMs += entry.duration; });
observe("event", (entry) => {
  if ((entry as PerformanceEntry & { interactionId?: number }).interactionId) metrics.interactionMaxMs = Math.max(metrics.interactionMaxMs, entry.duration);
});
observe("resource", () => {});
addEventListener("click", (event) => {
  const link = (event.target as Element | null)?.closest("a");
  if (link && link.origin === location.origin && link.pathname !== location.pathname) { navigationStarted = performance.now(); navigationFrom = location.pathname; }
}, { capture: true });
new MutationObserver(publish).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
addEventListener("load", publish, { once: true });
publish();
