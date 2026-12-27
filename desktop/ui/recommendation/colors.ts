// One colour per recommendation criterion, the only place they are set. Rules:
// - The same idea has the same colour in both engines: D (fit to the learner's chance) and L (fit to the level).
// - Today's orange, overdue red and the review blue are not used for a criterion.
// - Within one engine every pair is at least 15 apart (OKLab x100), and at least 8 apart for protan and deutan
//   vision; desktop/test/recommendation-colors.test.mjs measures it again. The glyph and label always name it too.
const FIT = '#4E79A7';
export const FACTOR_COLORS = {
  D: FIT, L: FIT,
  I: '#A9B62F', C: '#E8799F', F: '#2BBDD6', K: '#6B5B00', G: '#7E2C86',
  S: '#AF82D0', P: '#2F9E63',
} as const;
