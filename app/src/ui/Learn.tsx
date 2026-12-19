import { batch, signal } from '@preact/signals';
import { useMemo } from 'preact/hooks';
import { tours as toursData, quiz as quizData } from 'virtual:pelvis-data';
import type { Tour } from '../data/contract';
import * as S from '../state/store';
import { applyStep, clearSelection, getCatalog, getEngine, tapInterceptor, view } from '../state/actions';
import { DEFAULT_QUIZ, eligibleTargets, makeRound, mulberry32, nameItChoices } from '../state/quiz';
import { IconClose, IconWarn } from './icons';

export const TOURS: Tour[] = (toursData ?? []).filter((t) => t.steps.length > 0);

// ---------------------------------------------------------------- tours
const tour = signal<{ t: Tour; i: number } | null>(null);

export function startTour(t: Tour) {
  S.panel.value = null;
  S.mode.value = 'tour';
  S.sheet.value = 'peek';
  tour.value = { t, i: 0 };
  applyStep(t.steps[0].state);
}
function go(i: number) {
  const cur = tour.value;
  if (!cur) return;
  tour.value = { t: cur.t, i };
  applyStep(cur.t.steps[i].state);
}
export function endTour() {
  tour.value = null;
  S.mode.value = 'explore';
  S.highlight.value = [];
}

export function ToursPanel() {
  const cat = getCatalog();
  if (!TOURS.length) return <p class="muted">Guided tours are being written. Check back soon.</p>;
  return (
    <ul class="tour-list">
      {TOURS.map((t) => {
        const modelled = t.steps.some((s) => s.state.select && cat.get(s.state.select)?.fidelity === 'modelled');
        return (
          <li>
            <button class="tour-item" onClick={() => startTour(t)}>
              <strong>{t.title}</strong>
              {t.summary && <span>{t.summary}</span>}
              <span class="muted small">{t.steps.length} steps{modelled ? ' · includes simplified drawings' : ''}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function TourPlayer() {
  const cur = tour.value;
  if (!cur) return null;
  const { t, i } = cur;
  const last = i === t.steps.length - 1;
  return (
    <section class="coach-card" aria-label={`Tour: ${t.title}`} aria-live="polite">
      <header>
        <span class="muted small">Tour · {t.title} · step {i + 1} of {t.steps.length}</span>
        <button class="icon-btn sm" aria-label="Exit tour" onClick={endTour}><IconClose size={16} /></button>
      </header>
      <p class="caption">{t.steps[i].caption}</p>
      <div class="progress" aria-hidden="true"><span style={{ width: `${((i + 1) / t.steps.length) * 100}%` }} /></div>
      <footer>
        <button class="btn" disabled={i === 0} onClick={() => go(i - 1)}>Back</button>
        {last ? <button class="btn primary" onClick={endTour}>Finish</button> : <button class="btn primary" onClick={() => go(i + 1)}>Next</button>}
      </footer>
    </section>
  );
}

// ---------------------------------------------------------------- quiz
type QMode = 'findIt' | 'nameIt';
interface QState { mode: QMode; round: string[]; i: number; score: number; misses: number; answered: null | 'right' | 'wrong' | 'revealed'; picked: string | null; choices: string[]; feedback: string }
const qs = signal<QState | null>(null);
if (typeof location !== 'undefined' && location.search.includes('test')) (window as unknown as Record<string, unknown>).__pelvisQuiz = () => qs.value;
const cfg = quizData ?? DEFAULT_QUIZ;
const BEST_KEY = 'pe.quizBest';
const best = signal<Record<string, number>>((() => { try { return JSON.parse(localStorage.getItem(BEST_KEY) ?? '{}'); } catch { return {}; } })());
let rnd = mulberry32(Date.now() & 0xffff);

function present(st: QState) {
  const target = st.round[st.i];
  const engine = getEngine();
  if (st.mode === 'nameIt') {
    batch(() => { S.selected.value = target; S.fade.value = true; S.highlight.value = []; });
    engine?.focus(target);
  } else {
    batch(() => { S.selected.value = null; S.fade.value = false; S.highlight.value = []; });
    view('front');
  }
}

export function startQuiz(mode: QMode) {
  const cat = getCatalog();
  if (location.search.includes('seed=')) rnd = mulberry32(Number(new URLSearchParams(location.search).get('seed')) || 1);
  const round = makeRound(cat, cfg, rnd);
  if (!round.length) return;
  S.panel.value = null;
  S.mode.value = 'quiz';
  S.sheet.value = 'peek';
  S.applyViewState({});
  const st: QState = { mode, round, i: 0, score: 0, misses: 0, answered: null, picked: null, choices: [], feedback: '' };
  if (mode === 'nameIt') st.choices = nameItChoices(cat, cfg, round[0], rnd);
  qs.value = st;
  present(st);
  if (mode === 'findIt') tapInterceptor.value = onFindTap;
}

function onFindTap(meshId: string | null, x?: number, y?: number) {
  const st = qs.value;
  const cat = getCatalog();
  if (!st || st.mode !== 'findIt' || st.answered) return;
  const target = st.round[st.i];
  // forgiving for thin parts: a tap within 12 px of the target's visible surface counts
  const near = !(meshId && cat.isWithin(meshId, target)) && x !== undefined && y !== undefined && !!getEngine()?.hitsNear(x, y!, target);
  if ((meshId && cat.isWithin(meshId, target)) || near) {
    S.selected.value = target;
    qs.value = { ...st, answered: 'right', score: st.score + 1, feedback: `Yes! That is the ${cat.name(target)}.` };
    S.announce.value = `Correct. ${cat.name(target)}.`;
    return;
  }
  const misses = st.misses + 1;
  const what = meshId ? `That is the ${cat.name(meshId)}.` : 'That was empty space.';
  if (misses >= 2) {
    S.selected.value = target;
    getEngine()?.focus(target);
    getEngine()?.pulse(cat.meshesOf(target));
    qs.value = { ...st, misses, answered: 'revealed', feedback: `${what} Here is the ${cat.name(target)}, it is pulsing.` };
  } else {
    if (meshId) { S.highlight.value = [meshId]; setTimeout(() => { if (S.highlight.value[0] === meshId) S.highlight.value = []; }, 1200); }
    qs.value = { ...st, misses, feedback: `${what} Try again.` };
  }
  S.announce.value = qs.value!.feedback;
}

function answerName(id: string) {
  const st = qs.value;
  const cat = getCatalog();
  if (!st || st.answered) return;
  const target = st.round[st.i];
  const ok = id === target;
  qs.value = { ...st, picked: id, answered: ok ? 'right' : 'wrong', score: st.score + (ok ? 1 : 0), feedback: ok ? 'Correct!' : `Not quite — this is the ${cat.name(target)}.` };
  S.announce.value = qs.value.feedback;
}

function nextQ() {
  const st = qs.value;
  const cat = getCatalog();
  if (!st) return;
  const i = st.i + 1;
  if (i >= st.round.length) {
    const b = { ...best.value, [st.mode]: Math.max(best.value[st.mode] ?? 0, st.score) };
    best.value = b;
    try { localStorage.setItem(BEST_KEY, JSON.stringify(b)); } catch { /* ignore */ }
    qs.value = { ...st, i, answered: null };
    tapInterceptor.value = null;
    clearSelection();
    return;
  }
  const n: QState = { ...st, i, misses: 0, answered: null, picked: null, feedback: '', choices: st.mode === 'nameIt' ? nameItChoices(cat, cfg, st.round[i], rnd) : [] };
  qs.value = n;
  present(n);
}

export function endQuiz() {
  qs.value = null;
  tapInterceptor.value = null;
  S.mode.value = 'explore';
  clearSelection();
}

export function QuizPanel() {
  const cat = getCatalog();
  const count = useMemo(() => eligibleTargets(cat, cfg).length, []);
  return (
    <div class="quiz-choose">
      <p>Test yourself with {cfg.roundSize} questions. Your best score stays on this device only.</p>
      {cfg.modes.includes('findIt') && (
        <button class="tour-item" onClick={() => startQuiz('findIt')}>
          <strong>Find it</strong><span>We name a part — you tap it on the model.</span>
          {best.value.findIt !== undefined && <span class="muted small">Best: {best.value.findIt}/{cfg.roundSize}</span>}
        </button>
      )}
      {cfg.modes.includes('nameIt') && (
        <button class="tour-item" onClick={() => startQuiz('nameIt')}>
          <strong>Name it</strong><span>We highlight a part — you choose its name.</span>
          {best.value.nameIt !== undefined && <span class="muted small">Best: {best.value.nameIt}/{cfg.roundSize}</span>}
        </button>
      )}
      <p class="muted small">{count} parts can come up.</p>
    </div>
  );
}

export function QuizPlayer() {
  const st = qs.value;
  const cat = getCatalog();
  if (!st) return null;
  const done = st.i >= st.round.length;
  if (done) {
    return (
      <section class="coach-card" aria-label="Quiz result" aria-live="polite">
        <header><span class="muted small">Quiz · {st.mode === 'findIt' ? 'Find it' : 'Name it'}</span><button class="icon-btn sm" aria-label="Close quiz" onClick={endQuiz}><IconClose size={16} /></button></header>
        <p class="caption big">You scored {st.score} out of {st.round.length}</p>
        <footer><button class="btn" onClick={endQuiz}>Done</button><button class="btn primary" onClick={() => startQuiz(st.mode)}>Play again</button></footer>
      </section>
    );
  }
  const target = st.round[st.i];
  const badge = st.answered ? cat.badge(target) : null;
  return (
    <section class="coach-card" aria-label="Quiz question" aria-live="polite">
      <header>
        <span class="muted small">Quiz · question {st.i + 1} of {st.round.length} · score {st.score}</span>
        <button class="icon-btn sm" aria-label="Stop quiz" onClick={endQuiz}><IconClose size={16} /></button>
      </header>
      {st.mode === 'findIt' ? (
        <p class="caption">Find the <strong>{cat.name(target)}</strong>{st.answered ? '' : ' — tap it on the model.'}</p>
      ) : (
        <>
          <p class="caption">What is the highlighted part?</p>
          <div class="choices">
            {st.choices.map((c) => (
              <button
                class={`btn choice${st.answered && c === target ? ' right' : ''}${st.answered && c === st.picked && c !== target ? ' wrong' : ''}`}
                disabled={!!st.answered}
                onClick={() => answerName(c)}
              >{cat.name(c)}</button>
            ))}
          </div>
        </>
      )}
      {st.feedback && <p class={`feedback ${st.answered === 'right' ? 'ok' : st.answered ? 'bad' : ''}`}>{st.feedback}</p>}
      {badge && <p class="badge inline"><IconWarn size={14} />{badge.text}</p>}
      <footer>
        {!st.answered && st.mode === 'findIt' && <button class="btn" onClick={() => onFindTap(null) /* counts as a miss */}>I don't know</button>}
        {st.answered && <button class="btn primary" onClick={nextQ}>{st.i + 1 >= st.round.length ? 'See score' : 'Next'}</button>}
      </footer>
    </section>
  );
}
