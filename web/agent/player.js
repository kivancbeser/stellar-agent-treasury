// Plays a list of recorded steps: play, pause, restart, skip to the end, speed. It only calls `show(i)` for step i and
// `state()` when something changes; it knows nothing about payments, models or the network.
export const SPEEDS = [1, 2, 4];
/** The wait before a step, from the recorded gap: a quarter of real time, between 0.1 and 1.5 seconds, divided by the speed. */
export const delayOf = (gapMs, speed = 1) => Math.min(1500, Math.max(100, Math.max(0, gapMs) / 4)) / speed;

export function createPlayer({ times, show, state = () => {}, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let at = 0, playing = false, timer = null, speed = 1;
  const stop = () => { if (timer !== null) clearTimer(timer); timer = null; };
  const tick = () => {
    timer = null; if (!playing) return;
    if (at >= times.length) { playing = false; return state(); }
    show(at); at++; state();
    if (at >= times.length) { playing = false; return state(); }
    timer = setTimer(tick, delayOf(times[at] - times[at - 1], speed));
  };
  const self = {
    get position() { return at; }, get total() { return times.length; }, get playing() { return playing; }, get speed() { return speed; }, get done() { return at >= times.length; },
    play() { if (playing) return; if (at >= times.length) return; playing = true; state(); tick(); },
    pause() { playing = false; stop(); state(); },
    /** Back to the first step; the caller clears what was shown. */
    restart() { stop(); playing = false; at = 0; state(); },
    /** Shows every remaining step at once. */
    skip() { stop(); playing = false; while (at < times.length) { show(at); at++; } state(); },
    setSpeed(s) { if (SPEEDS.includes(s)) speed = s; state(); },
  };
  return self;
}
