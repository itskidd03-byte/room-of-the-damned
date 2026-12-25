// Character creation options and survivor name pools.

export const BODY_TYPES = [{ id: 'male', name: 'Male' }, { id: 'female', name: 'Female' }];
export const HEIGHTS = [{ id: 'short', name: 'Short', v: 0.94 }, { id: 'avg', name: 'Average', v: 1.0 }, { id: 'tall', name: 'Tall', v: 1.06 }];
export const BUILDS = [{ id: 'lean', name: 'Lean', v: 0.88 }, { id: 'athletic', name: 'Athletic', v: 1.0 }, { id: 'heavy', name: 'Heavy', v: 1.14 }];
export const SKIN_TONES = [
  { id: 'porcelain', name: 'Porcelain', c: '#e4b99b' }, { id: 'fair', name: 'Fair', c: '#d6a17e' }, { id: 'tan', name: 'Tan', c: '#b57c54' },
  { id: 'olive', name: 'Olive', c: '#a5744e' }, { id: 'brown', name: 'Brown', c: '#7f5337' }, { id: 'dark', name: 'Deep', c: '#57382a' },
];
export const HAIR_STYLES = ['Bald', 'Buzz Cut', 'Short Crop', 'Slick Back', 'Long Loose', 'Ponytail', 'Messy', 'Mohawk', 'Bun'];
export const HAIR_COLORS = [
  { id: 'black', name: 'Black', c: '#171412' }, { id: 'darkbrown', name: 'Dark Brown', c: '#34251c' }, { id: 'brown', name: 'Brown', c: '#5b3b25' },
  { id: 'auburn', name: 'Auburn', c: '#74351f' }, { id: 'blonde', name: 'Blonde', c: '#b49763' }, { id: 'grey', name: 'Grey', c: '#8d8c86' }, { id: 'white', name: 'White', c: '#d8d4c8' },
];
export const EYE_COLORS = [
  { id: 'brown', name: 'Brown', c: '#3d2a1c' }, { id: 'hazel', name: 'Hazel', c: '#6b5a2c' }, { id: 'green', name: 'Green', c: '#3e6b4b' },
  { id: 'blue', name: 'Blue', c: '#3c648a' }, { id: 'grey', name: 'Grey', c: '#798187' }, { id: 'amber', name: 'Amber', c: '#8e6a25' },
];
export const FACIAL_HAIR = ['Clean Shaven', 'Stubble', 'Mustache', 'Goatee', 'Full Beard', 'Long Beard'];
export const FACE_SHAPES = ['Angular', 'Oval', 'Square', 'Long', 'Round'];
export const TOPS = [
  { id: 'jacket', name: 'Jacket' }, { id: 'hoodie', name: 'Hoodie' }, { id: 'tactical', name: 'Tactical Shirt' },
  { id: 'streetwear', name: 'Streetwear' }, { id: 'flannel', name: 'Flannel' }, { id: 'coat', name: 'Long Coat' },
];
export const CLOTH_COLORS = [
  { id: 'charcoal', name: 'Charcoal', c: '#2b2f33' }, { id: 'olive', name: 'Olive', c: '#4b513d' }, { id: 'navy', name: 'Navy', c: '#263447' },
  { id: 'rust', name: 'Rust', c: '#80412c' }, { id: 'crimson', name: 'Crimson', c: '#6e2228' }, { id: 'camo', name: 'Camo', c: '#4f5741' },
  { id: 'bone', name: 'Bone', c: '#b3aa97' }, { id: 'teal', name: 'Teal', c: '#27595b' }, { id: 'plum', name: 'Plum', c: '#4a2d4c' },
];
export const PANTS_COLORS = [
  { id: 'black', name: 'Black', c: '#1f2124' }, { id: 'denim', name: 'Denim', c: '#2e3d52' }, { id: 'khaki', name: 'Khaki', c: '#6b6048' },
  { id: 'olive', name: 'Olive', c: '#454b37' }, { id: 'grey', name: 'Grey', c: '#4c4f52' },
];
export const ARMORS = [
  { id: 'none', name: 'No Armor' }, { id: 'vest', name: 'Kevlar Vest' }, { id: 'heavy', name: 'Heavy Rig' },
];
export const BACKPACKS = [
  { id: 'none', name: 'No Pack' }, { id: 'canvas', name: 'Canvas Pack', c: '#6b5b42' }, { id: 'tactical', name: 'Tactical Pack', c: '#343b33' }, { id: 'military', name: 'Military Ruck', c: '#4e563f' },
];
export const MASKS = [
  { id: 'none', name: 'No Mask' }, { id: 'bandana', name: 'Bandana' }, { id: 'surgical', name: 'Surgical Mask' },
  { id: 'skull', name: 'Skull Half-Mask' }, { id: 'gas', name: 'Gas Mask' }, { id: 'balaclava', name: 'Balaclava' },
];
export const HEADGEAR = [
  { id: 'none', name: 'Bare Head' }, { id: 'beanie', name: 'Beanie' }, { id: 'cap', name: 'Baseball Cap' },
  { id: 'helmet', name: 'Combat Helmet' }, { id: 'hardhat', name: 'Hard Hat' }, { id: 'hood', name: 'Hood Up' },
];
export const SCARS = ['None', 'Cheek Scar', 'Brow Scar', 'Burn Mark'];
export const GLOVES = [{ id: 'none', name: 'Bare Hands' }, { id: 'leather', name: 'Leather Gloves', c: '#3a2c23' }, { id: 'tactical', name: 'Tactical Gloves', c: '#22262a' }];
export const BOOT_COLORS = [{ id: 'black', name: 'Black', c: '#1c1d1f' }, { id: 'brown', name: 'Brown', c: '#4e3a2a' }, { id: 'tan', name: 'Tan', c: '#867154' }];

export const DEFAULT_APPEARANCE = {
  name: 'Rook', body: 'male', height: 'avg', build: 'athletic', face: 'Angular',
  skin: 'fair', hairStyle: 'Short Crop', hairColor: 'darkbrown', eyes: 'hazel', facialHair: 'Stubble',
  top: 'jacket', clothColor: 'charcoal', pantsColor: 'denim', armor: 'none', backpack: 'canvas',
  mask: 'none', headgear: 'none', gloves: 'leather', boots: 'brown', scar: 'None', accentColor: 'olive',
};

export const SURVIVOR_NAMES = [
  'Mara Voss', 'Dexter Kane', 'Ivy Calloway', 'Silas Rook', 'Nadia Marsh', 'Owen Graves', 'Tessa Vane', 'Cyrus Flint',
  'Lena Harrow', 'Bram Kessler', 'Rhea Solis', 'Jonah Pike', 'Wren Mercer', 'Mateo Dusk', 'Astrid Kell', 'Dorian Ashe',
  'Sable Quinn', 'Emmet Cross', 'Nora Blackwell', 'Viktor Hale', 'Juno Reyes', 'Caleb Stone', 'Mina Frost', 'Roland Vex',
  'Esme Wilder', 'Tobias Slate', 'Kira Novak', 'Levi Crane', 'Odessa Bly', 'Grant Morrow', 'Priya Nair', 'Hector Salas',
];
export const PERSONALITIES = [
  { id: 'brutal', name: 'Brutal', aggression: 0.9, fear: 0.25, caution: 0.2, desc: 'Hunts hard and breaches early.' },
  { id: 'cunning', name: 'Cunning', aggression: 0.65, fear: 0.45, caution: 0.65, desc: 'Picks weak targets and avoids fair fights.' },
  { id: 'cautious', name: 'Cautious', aggression: 0.38, fear: 0.72, caution: 0.85, desc: 'Forts up, scavenges and strikes only when sure.' },
  { id: 'paranoid', name: 'Paranoid', aggression: 0.55, fear: 0.8, caution: 0.75, desc: 'Reacts to every noise and guards its room.' },
  { id: 'scavenger', name: 'Scavenger', aggression: 0.45, fear: 0.55, caution: 0.55, desc: 'Loots everything and fights with numbers.' },
  { id: 'hunter', name: 'Hunter', aggression: 0.8, fear: 0.35, caution: 0.5, desc: 'Patrols the corridors with a rifle.' },
];
export const NPC_LOOKS = [
  { top: 'tactical', clothColor: 'olive', pantsColor: 'black', armor: 'vest', backpack: 'tactical', mask: 'none', headgear: 'cap', skin: 'tan', hairStyle: 'Buzz Cut', hairColor: 'black', facialHair: 'Stubble', gloves: 'tactical', boots: 'black' },
  { top: 'hoodie', clothColor: 'charcoal', pantsColor: 'denim', armor: 'none', backpack: 'canvas', mask: 'bandana', headgear: 'hood', skin: 'fair', hairStyle: 'Messy', hairColor: 'brown', facialHair: 'Clean Shaven', gloves: 'none', boots: 'brown' },
  { top: 'jacket', clothColor: 'rust', pantsColor: 'khaki', armor: 'none', backpack: 'military', mask: 'none', headgear: 'beanie', skin: 'brown', hairStyle: 'Bald', hairColor: 'black', facialHair: 'Full Beard', gloves: 'leather', boots: 'brown' },
  { top: 'flannel', clothColor: 'crimson', pantsColor: 'olive', armor: 'none', backpack: 'canvas', mask: 'none', headgear: 'none', skin: 'porcelain', hairStyle: 'Ponytail', hairColor: 'auburn', facialHair: 'Clean Shaven', gloves: 'none', boots: 'black', body: 'female' },
  { top: 'coat', clothColor: 'navy', pantsColor: 'grey', armor: 'heavy', backpack: 'military', mask: 'gas', headgear: 'helmet', skin: 'olive', hairStyle: 'Buzz Cut', hairColor: 'black', facialHair: 'Clean Shaven', gloves: 'tactical', boots: 'black' },
  { top: 'tactical', clothColor: 'teal', pantsColor: 'black', armor: 'heavy', backpack: 'tactical', mask: 'skull', headgear: 'helmet', skin: 'dark', hairStyle: 'Bald', hairColor: 'black', facialHair: 'Clean Shaven', gloves: 'tactical', boots: 'black' },
  { top: 'streetwear', clothColor: 'plum', pantsColor: 'black', armor: 'vest', backpack: 'canvas', mask: 'surgical', headgear: 'beanie', skin: 'fair', hairStyle: 'Long Loose', hairColor: 'blonde', facialHair: 'Clean Shaven', gloves: 'tactical', boots: 'tan', body: 'female' },
  { top: 'jacket', clothColor: 'olive', pantsColor: 'khaki', armor: 'vest', backpack: 'tactical', mask: 'balaclava', headgear: 'none', skin: 'tan', hairStyle: 'Short Crop', hairColor: 'grey', facialHair: 'Goatee', gloves: 'leather', boots: 'tan' },
];
