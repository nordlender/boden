// Shared by the catalog seed and the inventory converter, so both name a
// colour item the same way (docs/unit-import.md, "Which item?").

// "White/Red" → "white_red", "Light Blue" → "light_blue"
export const colourKey = (colour) =>
  colour
    .toLowerCase()
    .split(/[\s/]+/)
    .filter(Boolean)
    .join('_');

// An item's name with its colour: ("aether", "Purple") → "aether_purple".
export const withColour = (base, colour) => (colour ? `${base}_${colourKey(colour)}` : base);
