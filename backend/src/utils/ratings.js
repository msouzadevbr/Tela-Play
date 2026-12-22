export const RATING_ORDER = ['L', '10', '12', '14', '16', '18'];
// null = sem restrição. Com restrição, itens sem classificação ficam de fora (ver SQL em contentRepository).
export const allowedRatings = (max) => (!max || max === '18' ? null : RATING_ORDER.slice(0, RATING_ORDER.indexOf(max) + 1));
