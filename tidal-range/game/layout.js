// Deck axes are metres, +Y up. The same bounds drive the cladding, deck paint,
// movement, navigation and ray tests. The tidal rotor is offshore, off the deck.
export const HALF = 28;
export const START = { x: 0, z: 21 };
export const BOXES = [
  // Four station modules with an open perimeter walk.
  { x: -18, z: 11, w: 10, d: 9, h: 8.2 },
  { x: 18, z: 14, w: 10, d: 7, h: 6.4 },
  { x: -18, z: -14, w: 9, d: 12, h: 6.4 },
  { x: 18, z: -12, w: 11, d: 10, h: 8.2 },
  // Paired power banks flanking the central apron.
  { x: -7, z: 5.5, w: 4, d: 7, h: 3.4 },
  { x: 7, z: -4, w: 4, d: 7, h: 3.4 },
  { x: -4, z: -17, w: 9, d: 4, h: 3.4 },
  // Deck freight. Stagger the short pairs to keep open connections.
  { x: 7, z: 11.5, w: 5, d: 3, h: 2.8 },
  { x: -7, z: -7, w: 5, d: 3, h: 2.8 },
  { x: 19, z: 2, w: 3, d: 6, h: 2.8 },
  { x: -20, z: -1, w: 5, d: 3, h: 2.8 },
  { x: -10, z: 20, w: 6, d: 3, h: 2.8 },
  { x: 11, z: 22.5, w: 6, d: 3, h: 2.8 },
  { x: 9, z: -21, w: 5, d: 3, h: 2.8 },
];
