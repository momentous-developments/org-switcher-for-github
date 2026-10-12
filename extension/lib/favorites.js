// The cap on pinned favorites, shared because two things now enforce it: the
// star in the popup refuses to add a sixth, and a pasted setup is trimmed to
// fit. A second copy of the number is how the popup ends up rendering more
// rows than the star is willing to create.
export const MAX_FAVORITES = 5;
