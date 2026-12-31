/**
 * Even pictures. A fast song looks choppy long before the picture count gets low: at 45 pictures a second on a
 * 60 Hz screen every third one is late, and the notes jump. This watches how often the screen's beat is missed
 * while a song plays, and says what to give up first so that every picture is on time.
 * No page code here: highway.js feeds it and does what it says.
 */
const LOOK_MS = 1500; // how much playing one look covers
const TOO_MANY = 0.08; // this share of late pictures is seen as choppy
const FAST_MS = 9; // a screen quicker than this (about 111 Hz) still looks smooth at every second beat

export function createEvenPace() {
  let rows = [];
  let span = 0;
  let bad = 0;
  let need = 2; // choppy looks in a row before something goes; once something has, the next look says if it was enough
  const E = {
    refresh: 0, // the screen's beat (ms)
    late: 0, // share of pictures late because of the graphics
    page: 0, // ... and because the app itself was busy
    /** A new start: after a pause, a jump or a change of picture, old waits say nothing. */
    clear() {
      rows = [];
      span = 0;
      bad = 0;
    },
    /**
     * One picture: the wait since the last one, how long after the screen's beat the page got to it, and how long
     * the page worked on it (ms). True when it stays choppy and the graphics are why.
     */
    push(gap, behind, work) {
      if (!(gap > 0)) return false;
      rows.push([gap, behind, work]);
      span += gap;
      if (span < LOOK_MS || rows.length < 20) return false;
      const beat = rows.map((r) => r[0]).sort((a, b) => a - b)[Math.floor(rows.length * 0.1)];
      let late = 0;
      let page = 0;
      for (const [g, b, w] of rows) {
        if (g < beat * 1.35) continue;
        // the page came to it late, or worked on it for long: less to draw wouldn't help
        if (b > 3 || w > beat * 0.6) page++;
        else if (g <= Math.max(50, beat * 4)) late++; // (a longer stop is a hold-up, not the graphics' own pace)
      }
      E.refresh = beat;
      E.late = late / rows.length;
      E.page = page / rows.length;
      rows = [];
      span = 0;
      bad = E.late >= TOO_MANY ? bad + 1 : 0;
      if (bad < need) {
        if (!bad) need = 2;
        return false;
      }
      bad = 0;
      need = 1;
      return true;
    },
  };
  return E;
}

/**
 * What to give up next, the least missed first: the extra sharpness, some of the moving background's fineness, the
 * effects one by one, then every second beat on a fast screen (72 even pictures look smoother than 97 uneven ones),
 * and a softer picture last. Null when nothing is left. `auto` false: you picked the graphics, so they stay as they are.
 */
export function nextEase({ auto, scale, moving, effects, refresh, late, every, capped }) {
  if (auto) {
    if (scale > 1) return 'sharp';
    if (moving) return 'background';
    if (effects) return 'effects';
  }
  if (every < 2 && !capped && refresh > 0 && refresh < FAST_MS) return 'pace';
  if (auto && every < 2 && scale === 1 && late >= 0.2) return 'soft';
  return null;
}
