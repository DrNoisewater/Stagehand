/**
 * 4.36: the Junction, a parallel mixer. Your sound splits three ways: path A, path B and path C
 * play side by side and the Junction mixes them back together (each at its own Level, with some
 * of your sound as it came in on Dry). Any pedal, amp or cabinet can go on a path (its `path`
 * field); gear on no path is on the main line and plays in order, the Junction in its place.
 *
 * The paths are built inside the sound engine (native/dsp/sh_engine.c, junction_build). The
 * Junction's three footswitches mute a path while you play, without rebuilding anything.
 * A Junction that is switched off passes your sound as it is: gear on its paths isn't heard.
 * A tone with no Junction ignores path marks (everything plays in order).
 *
 * User: "A, B and C Level knobs with a footswitch each, and a Dry knob."
 */
export const JUNCTION_KEY = 'Util_Junction';
export const PATHS = ['A', 'B', 'C'];

const isJunction = (g) => !!g && g.key === JUNCTION_KEY;

/** 'A', 'B', 'C' or '' (the main line). */
export const pathOf = (g) => (g && PATHS.includes(g.path) ? g.path : '');

/** True when the tone has a Junction at all, on or off. */
export function hasJunctionGear(tone) {
  return !!tone && (tone.gear || []).some(isJunction);
}

/**
 * What reaches the engine: with a Junction that is on, its paths' gear stays (marked);
 * with one switched off, that gear is left out; with none, the marks are dropped.
 */
export function junctionView(tone) {
  if (!tone) return tone;
  const j = (tone.gear || []).find(isJunction);
  const marked = (tone.gear || []).some((g) => pathOf(g));
  if (!marked) return tone;
  if (!j) return { ...tone, gear: tone.gear.map((g) => (pathOf(g) ? { ...g, path: undefined } : g)) };
  if (j.bypass) return { ...tone, gear: tone.gear.filter((g) => !pathOf(g)) };
  return tone;
}

/** The number the engine reads for a path (1, 2, 3; 0 = the main line). */
export const pathNumber = (g) => PATHS.indexOf(pathOf(g)) + 1;
