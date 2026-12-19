/**
 * AssetSource (ARCHITECTURE.md §5): hosted build fetches the GLB (with progress);
 * single-file build decodes the inlined base64 data URL — no fetch, so it works from file://.
 */
export async function loadModelBytes(src: string, onProgress: (f: number) => void): Promise<ArrayBuffer> {
  if (src.startsWith('data:')) {
    const comma = src.indexOf(',');
    const b64 = src.slice(comma + 1);
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    const CHUNK = 1 << 18;
    for (let i = 0; i < bin.length; i += CHUNK) {
      const end = Math.min(bin.length, i + CHUNK);
      for (let j = i; j < end; j++) out[j] = bin.charCodeAt(j);
      onProgress(end / bin.length);
      // yield so the progress bar can paint on slow phones
      if (end < bin.length) await new Promise((r) => setTimeout(r, 0));
    }
    return out.buffer;
  }
  const res = await fetch(src);
  if (!res.ok) throw new Error(`Could not load the model (${res.status})`);
  const total = Number(res.headers.get('content-length')) || 0;
  if (!res.body || !total) { const b = await res.arrayBuffer(); onProgress(1); return b; }
  const reader = res.body.getReader();
  const out = new Uint8Array(total);
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (got + value.length > out.length) { // content-length lied (e.g. compressed); fall back
      const chunks = [out.slice(0, got), value];
      for (;;) { const r = await reader.read(); if (r.done) break; chunks.push(r.value); }
      const size = chunks.reduce((a, c) => a + c.length, 0);
      const all = new Uint8Array(size); let o = 0;
      for (const c of chunks) { all.set(c, o); o += c.length; }
      onProgress(1);
      return all.buffer;
    }
    out.set(value, got);
    got += value.length;
    onProgress(got / total);
  }
  return out.buffer.slice(0, got);
}
