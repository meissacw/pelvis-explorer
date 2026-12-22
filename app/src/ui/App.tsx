import { THEMES } from '../config/palette';
import { useEffect, useRef, useState } from 'preact/hooks';
import { signal } from '@preact/signals';
import { glb, isMock } from 'virtual:pelvis-data';
import { Engine } from '../engine/engine';
import { loadModelBytes } from '../data/assetSource';
import * as S from '../state/store';
import { bindEngine, getCatalog, installTestHook } from '../state/actions';
import type { Catalog } from '../data/catalog';
import { InfoCard } from './InfoCard';
import { Search } from './Search';
import { Tree } from './Tree';
import { Legend, Toolbar } from './Toolbar';
import { endQuiz, endTour, QuizPanel, QuizPlayer, ToursPanel, TourPlayer } from './Learn';
import { AboutBody, HelpBody, HintDot, LongPressMenu, Modal, Onboarding, onboardStep, SettingsBody, Toast, Tooltip } from './Overlays';
import { IconGear, IconHelp, IconInfo, IconMenu, IconPanel, IconQuiz, IconRoute } from './icons';

const mqCompact = matchMedia('(max-width: 899px)');
const mqShort = matchMedia('(max-height: 520px)');
const compact = signal(mqCompact.matches);
const vpWidth = signal(1200);
const short = signal(mqShort.matches);
mqCompact.addEventListener('change', (e) => { compact.value = e.matches; });
mqShort.addEventListener('change', (e) => { short.value = e.matches; });

function Loader() {
  const p = Math.round(S.loadProgress.value * 100);
  return (
    <div class="loader" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={p} aria-label="Loading the 3D model">
      <svg viewBox="0 0 120 80" width="160" aria-hidden="true" class="pelvis-outline">
        <path d="M60 70c-6 0-9-6-14-8-9-3-20-2-27-10C11 43 8 28 14 16c4-8 14-10 20-4 5 5 6 14 14 16 4 1 8-3 12-3s8 4 12 3c8-2 9-11 14-16 6-6 16-4 20 4 6 12 3 27-5 36-7 8-18 7-27 10-5 2-8 8-14 8Z" />
      </svg>
      {S.loadError.value ? (
        <p class="error">{S.loadError.value}</p>
      ) : (
        <>
          <div class="bar"><span style={{ width: `${p}%` }} /></div>
          <p class="muted">Loading the 3D model… {p}%</p>
        </>
      )}
    </div>
  );
}

function BottomSheet() {
  const st = S.sheet.value;
  const tab = S.sheetTab.value;
  const cat = getCatalog();
  const startY = useRef<number | null>(null);
  const order: ('peek' | 'half' | 'full')[] = ['peek', 'half', 'full'];
  const move = (dir: 1 | -1) => { const i = order.indexOf(st); S.sheet.value = order[Math.max(0, Math.min(2, i + dir))]; };
  const sel = S.selected.value;
  // tap on the handle: peek → half → peek (back to the model); full → half. Drag up from half for full height.
  const tapCycle = () => { S.sheet.value = st === 'peek' ? 'half' : st === 'half' ? 'peek' : 'half'; };
  return (
    <section class={`sheet ${st}`} aria-label="Details">
      <div
        class="grab"
        onPointerDown={(e) => { startY.current = e.clientY; (e.target as HTMLElement).setPointerCapture(e.pointerId); }}
        onPointerUp={(e) => {
          if (startY.current === null) return;
          const dy = e.clientY - startY.current; startY.current = null;
          if (Math.abs(dy) < 8) tapCycle(); else move(dy < 0 ? 1 : -1);
        }}
      >
        <button class="grab-handle" aria-label={st === 'peek' ? 'Expand panel' : 'Shrink panel'} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { tapCycle(); e.preventDefault(); } }} />
      </div>
      <div class="peek-row">
        <div class="peek-title" onClick={() => { if (st === 'peek') S.sheet.value = 'half'; }}>
          {st !== 'peek' ? null : sel ? <strong>{cat.name(sel)}</strong> : <span class="muted">{cat.ui('hint.tap')}</span>}
        </div>
        <div class="tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'info'} class={tab === 'info' ? 'on' : ''} onClick={() => { S.sheetTab.value = 'info'; if (st === 'peek') S.sheet.value = 'half'; }}>Info</button>
          <button role="tab" aria-selected={tab === 'parts'} class={tab === 'parts' ? 'on' : ''} onClick={() => { S.sheetTab.value = 'parts'; if (st === 'peek') S.sheet.value = 'half'; }}>Parts</button>
        </div>
      </div>
      <div class="sheet-body" role="tabpanel">
        {tab === 'info' ? <InfoCard compact /> : <Tree />}
      </div>
    </section>
  );
}

export function App({ cat }: { cat: Catalog }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelsRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const [leftOpen, setLeftOpen] = useState(!mqShort.matches);
  const [rightOpen, setRightOpen] = useState(!mqShort.matches);
  const [menu, setMenu] = useState(false);
  const [coach, setCoach] = useState(onboardStep);

  useEffect(() => {
    const engine = new Engine(canvasRef.current!, labelsRef.current!, cat, {
      reducedMotion: S.reducedMotion.value,
      onSlow: (tier) => { if (tier >= 2) S.lowQuality.value = true; },
    });
    (async () => {
      try {
        const bytes = await loadModelBytes(glb, (f) => { S.loadProgress.value = f * 0.9; });
        await engine.load(bytes);
        S.loadProgress.value = 1;
        bindEngine(engine, cat);
        if (location.search.includes('test')) installTestHook();
        S.ready.value = true;
        if (!location.hash && !location.search.includes('test')) engine.spinOnce();
      } catch (err) {
        console.error(err);
        S.loadError.value = `The 3D model could not be loaded. ${(err as Error).message ?? ''} Try reloading the page.`;
      }
    })();
    const ro = new ResizeObserver(() => { vpWidth.value = canvasRef.current?.parentElement?.clientWidth ?? 1200; });
    ro.observe(canvasRef.current!.parentElement!);
    engineRef.current = engine;
    return () => { ro.disconnect(); engine.dispose(); };
  }, []);

  // frame the model in the free band between the legend chips and the toolbar / phone sheet
  useEffect(() => {
    const e = engineRef.current;
    const vp = canvasRef.current?.parentElement;
    if (!e || !vp) return;
    const measure = () => {
      const r = vp.getBoundingClientRect();
      const legend = vp.querySelector('.legend')?.getBoundingClientRect();
      const top = legend && legend.height ? Math.max(0, legend.bottom - r.top + 6) : 0;
      let bottomEdge = r.bottom;
      const stack = vp.querySelector('.bottom-stack')?.getBoundingClientRect();
      if (stack && stack.height) bottomEdge = Math.min(bottomEdge, stack.top - 6);
      const sheet = document.querySelector('section.sheet')?.getBoundingClientRect();
      if (sheet && sheet.height && sheet.top < r.bottom) bottomEdge = Math.min(bottomEdge, sheet.top - 6);
      e.setInsets(top, Math.max(0, r.bottom - bottomEdge));
    };
    measure();
    const t1 = setTimeout(measure, 320); // after the sheet / panel transition
    const ro = new ResizeObserver(measure);
    ro.observe(vp);
    return () => { clearTimeout(t1); ro.disconnect(); };
  }, [compact.value, S.sheet.value, S.mode.value, S.ready.value]);

  useEffect(() => {
    document.documentElement.dataset.theme = S.theme.value;
    document.documentElement.dataset.textsize = String(S.textSize.value);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEMES[S.theme.value].bg);
  }, [S.theme.value, S.textSize.value]);

  const c = compact.value;
  const panel = S.panel.value;
  const openPanel = (p: typeof panel) => { setMenu(false); if (S.mode.value === 'tour') endTour(); if (S.mode.value === 'quiz' && p !== null) endQuiz(); S.panel.value = p; };
  const sel = S.selected.value;
  const canvasLabel = sel ? `3D model of the female pelvis. Selected: ${cat.name(sel)}.` : '3D model of the female pelvis. Use the parts list to explore it without a mouse.';
  const learning = S.mode.value !== 'explore';

  return (
    <div class={`app${c ? ` is-compact sheet-${S.sheet.value}` : ''}${learning ? ' learning' : ''}`}>
      <a class="skip" href="#parts">Skip to parts list</a>
      <header class="topbar">
        {!c && <button class="icon-btn" aria-label={leftOpen ? 'Hide parts list' : 'Show parts list'} aria-pressed={leftOpen} onClick={() => setLeftOpen(!leftOpen)}><IconPanel /></button>}
        {!c && <h1 class="brand">{cat.ui('app.title')}{isMock && <span class="mock-tag" title="Placeholder shapes until the real model is built">preview</span>}</h1>}
        <Search />
        {!c ? (
          <nav class="top-actions" aria-label="Main">
            <button class="tb" onClick={() => openPanel('tours')}><IconRoute size={18} /><span>Tours</span></button>
            <button class="tb" onClick={() => openPanel('quiz')}><IconQuiz size={18} /><span>Quiz</span></button>
            <button class="icon-btn" aria-label="Help" onClick={() => openPanel('help')}><IconHelp /></button>
            <button class="icon-btn" aria-label="Settings" onClick={() => openPanel('settings')}><IconGear /></button>
            <button class="icon-btn" aria-label="About and credits" onClick={() => openPanel('about')}><IconInfo /></button>
          </nav>
        ) : (
          <div class="menu-wrap">
            <button class="icon-btn" aria-label="Menu" aria-expanded={menu} aria-haspopup="menu" onClick={() => setMenu(!menu)}><IconMenu /></button>
            {menu && (
              <div class="dropdown" role="menu">
                <button role="menuitem" onClick={() => openPanel('tours')}><IconRoute size={18} />Tours</button>
                <button role="menuitem" onClick={() => openPanel('quiz')}><IconQuiz size={18} />Quiz</button>
                <button role="menuitem" onClick={() => openPanel('help')}><IconHelp size={18} />Help</button>
                <button role="menuitem" onClick={() => openPanel('settings')}><IconGear size={18} />Settings</button>
                <button role="menuitem" onClick={() => openPanel('about')}><IconInfo size={18} />About &amp; credits</button>
              </div>
            )}
          </div>
        )}
      </header>

      {!c && leftOpen && (
        <aside class="left" id="parts" aria-label="Parts list">
          <h2 class="panel-title">Parts</h2>
          <Tree />
        </aside>
      )}

      <main class="viewport">
        <canvas ref={canvasRef} role="img" aria-label={canvasLabel} tabIndex={0} />
        <div class="labels" ref={labelsRef} />
        {!S.ready.value && <Loader />}
        {S.ready.value && (
          <>
            <Legend />
            {!c && sel && !learning && !rightOpen && <button class="reopen-card" onClick={() => setRightOpen(true)}>Show info</button>}
            <div class="bottom-stack">
              <TourPlayer />
              <QuizPlayer />
              <Toolbar compact={c || vpWidth.value < 860} />
            </div>
            <Onboarding step={coach} setStep={setCoach} />
            <HintDot />
            <Tooltip />
            <LongPressMenu />
          </>
        )}
      </main>

      {!c && rightOpen && !learning && (
        <aside class="right" aria-label="Information">
          <InfoCard />
          {!sel && <button class="link small close-card" onClick={() => setRightOpen(false)}>Hide this panel</button>}
        </aside>
      )}

      {c && S.ready.value && !learning && <BottomSheet />}
      {c && <div id="parts-anchor" />}

      <Toast />
      <div class="sr-only" aria-live="polite" role="status">{S.announce.value}</div>

      {panel === 'tours' && <Modal title="Guided tours" onClose={() => openPanel(null)}><ToursPanel /></Modal>}
      {panel === 'quiz' && <Modal title="Quiz" onClose={() => openPanel(null)}><QuizPanel /></Modal>}
      {panel === 'settings' && <Modal title="Settings" onClose={() => openPanel(null)}><SettingsBody /></Modal>}
      {panel === 'about' && <Modal title="About & credits" onClose={() => openPanel(null)}><AboutBody /></Modal>}
      {panel === 'help' && <Modal title="How to use" onClose={() => openPanel(null)}><HelpBody onTour={() => { openPanel(null); setCoach(0); }} /></Modal>}
    </div>
  );
}
