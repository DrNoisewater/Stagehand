/**
 * The drum kit: each piece in the order you see them from the stool, its colour, and its key on a computer keyboard.
 * gm: the numbers electronic kits send for it (General MIDI, and what the common makes use).
 */
export const PIECES = [
  { id: 'crash', name: 'Crash', kind: 'cym', hex: '#ff8f3a', key: 'A', code: 'KeyA', gm: [49, 57, 55, 52] },
  { id: 'hat', name: 'Hi-hat', kind: 'cym', hex: '#ffd640', key: 'S', code: 'KeyS', gm: [42, 46, 44, 22, 26, 23, 21, 78, 79] },
  { id: 'snare', name: 'Snare', kind: 'drum', hex: '#ff4458', key: 'D', code: 'KeyD', gm: [38, 40, 37, 39] },
  { id: 'tom1', name: 'Tom 1', kind: 'drum', hex: '#4a8dff', key: 'J', code: 'KeyJ', gm: [48, 50] },
  { id: 'tom2', name: 'Tom 2', kind: 'drum', hex: '#22cfa4', key: 'K', code: 'KeyK', gm: [45, 47] },
  { id: 'floor', name: 'Floor tom', kind: 'drum', hex: '#8be04a', key: 'L', code: 'KeyL', gm: [43, 41, 58] },
  { id: 'ride', name: 'Ride', kind: 'cym', hex: '#ff78b4', key: ';', code: 'Semicolon', gm: [51, 53, 59] },
  { id: 'kick', name: 'Kick', kind: 'kick', hex: '#b27bff', key: 'Space', code: 'Space', gm: [36, 35] },
];
export const pieceOf = (id) => PIECES.find((p) => p.id === id) || null;
/** The ones with a lane of their own (the kick runs right across). */
export const LANES = PIECES.filter((p) => p.id !== 'kick');
