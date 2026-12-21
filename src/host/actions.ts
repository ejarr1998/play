import { serverNow } from '../lib/firebase';
import type { HostEngine } from './engine';

/** Next is ignored for this long after the screen changes. */
export const NEXT_GUARD_MS = 1500;

/** What Space / → does right now, in words for the control bar. */
export function nextLabel(e: HostEngine) {
  const s = e.state;
  switch (s.phase) {
    case 'lobby':
      return e.canStart() ? 'Start game' : null;
    case 'intro':
      return 'First question';
    case 'question':
      return s.judging ? null : s.question?.mechanic === 'speed' ? 'Skip question' : 'Close answers';
    case 'reveal':
      return s.reveal?.board?.some((b) => !b.shown) ? 'Flip next answer' : 'Next';
    case 'standings':
      return s.round >= s.plan.length ? 'Final Wager' : 'Next round';
    case 'wager':
      return 'Show the final question';
    case 'final':
      return 'Close answers';
    case 'finalReveal':
      return 'Confirm scores';
    default:
      return null;
  }
}

/** Space / → on the TV, or Next on the phone remote. */
export function advance(e: HostEngine) {
  const s = e.state;
  // A double press (or a press right as the screen changes) must not skip a whole question.
  if (serverNow() - (s.phaseAt ?? 0) < NEXT_GUARD_MS) return;
  if (s.phase === 'lobby') void e.start();
  else if (s.phase === 'finalReveal') void e.confirmFinal();
  else void e.next();
}
