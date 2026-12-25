// The ten playable characters: 5 girls and 5 boys.
// Each one has its own colours, hair and outfit print. The client draws the
// outfit texture and the head from these values, so no image files are shipped.
export const CHARACTERS = [
  // ---------------- girls ----------------
  { id: 'nyx', name: 'Nyx', girl: true, skin: '#e6c0a4', hair: '#121014', long: true,
    top: '#15141b', bottom: '#1b1922', shoes: '#0d0c11', accent: '#dfe6f2', print: 'butterfly', lower: 'skirt' },
  { id: 'ruby', name: 'Ruby', girl: true, skin: '#e9c4ac', hair: '#160f12', long: true,
    top: '#7d1a1c', bottom: '#17151b', shoes: '#8e1b1b', accent: '#f0c9c0', print: 'none', lower: 'skirt' },
  { id: 'skye', name: 'Skye', girl: true, skin: '#f0cdb4', hair: '#5a3a25', long: true,
    top: '#dcd8d2', bottom: '#4b6f92', shoes: '#e8e6e1', accent: '#a9c0d8', print: 'none', lower: 'shorts' },
  { id: 'vex', name: 'Vex', girl: true, skin: '#e4bda2', hair: '#0f0d10', long: true,
    top: '#191720', bottom: '#191720', shoes: '#0e0d10', accent: '#c8b8c8', print: 'rings', lower: 'skirt' },
  { id: 'pinky', name: 'Pinky', girl: true, skin: '#f2d0b8', hair: '#221a1c', long: true,
    top: '#f08aa8', bottom: '#e9a7bd', shoes: '#f3d7de', accent: '#ffffff', print: 'bow', lower: 'skirt' },

  // ---------------- boys ----------------
  { id: 'rook', name: 'Rook', girl: false, skin: '#e8c4a6', hair: '#141014', long: false,
    top: '#17161b', bottom: '#1a191f', shoes: '#0d0c10', accent: '#e8ecf4', print: 'emblem', lower: 'pants' },
  { id: 'ash', name: 'Ash', girl: false, skin: '#f0ccb0', hair: '#8a6a48', long: false,
    top: '#d9d7d2', bottom: '#1b1a20', shoes: '#ecebe7', accent: '#8d8a84', print: 'emblem', lower: 'pants' },
  { id: 'jax', name: 'Jax', girl: false, skin: '#e2bda0', hair: '#141216', long: false,
    top: '#1a191e', bottom: '#202026', shoes: '#111015', accent: '#cfd4de', print: 'skull', lower: 'pants' },
  { id: 'kade', name: 'Kade', girl: false, skin: '#ecc7a9', hair: '#2b1d16', long: false,
    top: '#8c1a1c', bottom: '#19181e', shoes: '#0f0e12', accent: '#e9e3da', print: 'wings', lower: 'pants' },
  { id: 'rex', name: 'Rex', girl: false, skin: '#f0c9a8', hair: '#d9bb78', long: false,
    top: '#151419', bottom: '#1c1b22', shoes: '#0d0c10', accent: '#e6e9f0', print: 'wings', lower: 'pants' }
];

export const CHAR_IDS = CHARACTERS.map((c) => c.id);

export const charById = (id) => CHARACTERS.find((c) => c.id === id) || CHARACTERS[0];

// A fresh seat gets a fitting look, so bots and ghosts also have a body.
export const defaultCharForRole = (role) => ({
  s1: 'nyx', s2: 'ruby', s3: 'skye', g1: 'rook', g2: 'jax'
}[role] || 'nyx');

export const safeChar = (id, role) => (CHAR_IDS.includes(id) ? id : defaultCharForRole(role));
