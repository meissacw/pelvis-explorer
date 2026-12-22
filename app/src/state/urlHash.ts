import type { CameraSpec, ClipPlane, ViewState } from '../data/contract';

const PLANES: ClipPlane[] = ['sagittal', 'coronal', 'axial', 'axialUp'];
const CAMS = ['front', 'side', 'top', 'below', 'focus'];

/** Serialise the shareable part of the state. Contains no personal data. */
export function toHash(s: ViewState): string {
  const p = new URLSearchParams();
  if (s.select) p.set('sel', s.select);
  if (s.fade) p.set('fade', '1');
  if (s.peel) p.set('peel', String(s.peel));
  if (s.hideBones) p.set('bones', '0');
  if (s.clip) p.set('clip', `${s.clip.plane}:${+s.clip.offset.toFixed(3)}`);
  if (typeof s.camera === 'string' && s.camera !== 'front') p.set('cam', s.camera);
  if (s.hide?.length) p.set('hide', s.hide.join(','));
  if (s.show?.length) p.set('show', s.show.join(','));
  const str = p.toString();
  return str ? `#${str}` : '';
}

export function fromHash(hash: string): ViewState {
  const p = new URLSearchParams(hash.replace(/^#/, ''));
  const s: ViewState = {};
  const sel = p.get('sel');
  if (sel && /^[a-z][a-z0-9_]*$/.test(sel)) s.select = sel;
  if (p.get('fade') === '1') s.fade = true;
  const peel = Number(p.get('peel'));
  if (peel >= 1 && peel <= 3) s.peel = peel as 1 | 2 | 3;
  if (p.get('bones') === '0') s.hideBones = true;
  const clip = p.get('clip');
  if (clip) {
    const [plane, off] = clip.split(':');
    const offset = Number(off);
    if (PLANES.includes(plane as ClipPlane) && Number.isFinite(offset)) s.clip = { plane: plane as ClipPlane, offset: Math.max(-1, Math.min(1, offset)) };
  }
  const cam = p.get('cam');
  if (cam && CAMS.includes(cam)) s.camera = cam as CameraSpec;
  const ids = (k: string) => (p.get(k) ?? '').split(',').filter((x) => /^[a-z][a-z0-9_]*$/.test(x));
  if (p.get('hide')) s.hide = ids('hide');
  if (p.get('show')) s.show = ids('show');
  return s;
}
