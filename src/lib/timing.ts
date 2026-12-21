/**
 * When each reveal's big moment lands, in ms after the reveal phase starts. The TV animates to
 * these and the phones flash and buzz at the same instant, so keep both reading from here.
 */
export function closestTiming(guessCount: number) {
  const flyEnd = 600 + guessCount * 450 + 400;
  const zoomEnd = flyEnd + 1900;
  const answer = zoomEnd + 100;
  return { flyEnd, zoomEnd, answer, bust: answer + 500, win: answer + 1200, count: answer + 1600, done: answer + 3200 };
}

export const RANKED_TIMING = {
  /** When rank r (0 = first place) is revealed. */
  slot: [5600, 3800, 2400, 1000],
  shuffle: 6600,
  count: 7800,
  stamp: 9000,
  done: 9800,
};

export const SPEED_REVEAL = { slam: 300, done: 2600 };
export const FINAL_STEP_MS = 3200;
