// Concept picker filters (capture review): a group, a search word and the order. Group names are English in every UI
// language, like the concept names themselves. Concepts the learner already
// checked always stay in view, so a filter never hides a choice that will be recorded.
export const CONCEPT_GROUPS = Object.freeze([
  { id: 'basic', name: 'Basics', concepts: ['implementation', 'string-processing', 'search-enumeration', 'sorting', 'arrays-hashing', 'prefix-sums'] },
  { id: 'structures', name: 'Data Structures', concepts: ['stacks-queues', 'heaps', 'trees', 'range-structures', 'union-find', 'ordered-structures', 'tries', 'linked-lists',
    'data-structure-design'] },
  { id: 'graphs', name: 'Graphs', concepts: ['graph-traversal', 'shortest-paths', 'spanning-trees', 'graph-ordering', 'flows-matching'] },
  { id: 'search-dp', name: 'Search · DP', concepts: ['dynamic-programming', 'greedy', 'binary-search', 'two-pointers', 'sliding-window', 'divide-and-conquer', 'ternary-search', 'bitmasks'] },
  { id: 'math', name: 'Math', concepts: ['number-theory', 'combinatorics-probability', 'geometry', 'linear-algebra', 'polynomials-fft', 'game-theory'] },
  { id: 'other', name: 'Other', concepts: ['string-algorithms', 'constructive', 'interactive'] },
]);
const GROUP_OF = new Map(CONCEPT_GROUPS.flatMap(g => g.concepts.map(c => [c, g.id])));
export const groupOf = concept => GROUP_OF.get(concept) ?? 'other';

/** suggestions: [{concept, source}] in suggestion order (★ from memo/code first, then frequency, then the rest).
 *  group: 'all' or a group id; query: matched against the shown label and the id; sort: 'suggested' | 'name'. */
export function filterConcepts(suggestions, { group = 'all', query = '', sort = 'suggested', picked = [], label = c => c } = {}) {
  const q = query.trim().toLowerCase(), keep = new Set(picked);
  const shown = suggestions.filter(s => keep.has(s.concept) || ((group === 'all' || groupOf(s.concept) === group)
    && (!q || label(s.concept).toLowerCase().includes(q) || s.concept.includes(q))));
  return sort === 'name' ? [...shown].sort((a, b) => label(a.concept).localeCompare(label(b.concept), 'en')) : shown;
}
