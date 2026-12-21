/**
 * The piano parts there are. 4.58 (the user): Pianist is the only one for now. The others are hidden, not gone: set
 * MORE_PARTS to true and they're all back, on the piano screen, in its menu, in the headset's menu and in the add-ons.
 */
export const MORE_PARTS = false;

const ALL = [
  ['pianist', 'Pianist', 'Pianist (the tune over full chords and the song’s bass)'],
  ['melody', 'Melody', 'Melody (the singer’s tune, the bass, riffs between)'],
  ['stagehand', 'Stagehand', 'Stagehand'],
  ['solo', 'Solo', 'Solo'],
  ['mix', 'Mix', 'Mix (Stagehand’s tune, Pop2Piano’s hands)'],
  ['pop2piano', 'Pop2Piano', 'Pop2Piano (test)'],
];
/** The ones to pick from: [id, name, name in the menu]. */
export const PIANO_PARTS = MORE_PARTS ? ALL : ALL.slice(0, 1);
/** A part that can be picked: this one, or Pianist where it's hidden. */
export const partOr = (id) => (PIANO_PARTS.some((x) => x[0] === id) ? id : 'pianist');
