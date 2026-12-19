/** ARCHITECTURE.md §7 — enforced by check:contract and the e2e budget test. */
export const BUDGETS = {
  trisTarget: 200_000,
  trisCap: 250_000,
  glbBytesTarget: 1.5 * 1024 * 1024,
  glbBytesCap: 2 * 1024 * 1024,
  drawCallsCap: 250,
  jsGzipTarget: 250 * 1024,
  jsGzipCap: 300 * 1024,
  singleHtmlTarget: 3.5 * 1024 * 1024,
  singleHtmlCap: 4 * 1024 * 1024,
  slowFrameMs: 28,
} as const;

export const ORGANISATIONAL_GROUPS = new Set(['context']);
