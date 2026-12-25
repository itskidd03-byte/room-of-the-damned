// Five distinct maps. Each one is generated from its own corridor lattice, room plan, lighting, palette and loot profile.

export const MAPS = [
  {
    id: 'apartment', name: 'Vesper Court Apartments', subtitle: 'Abandoned Apartment Complex',
    desc: 'Tight flats, narrow halls and a maze of neighbours. Close quarters and constant footsteps.',
    difficulty: 'Standard', threat: 2, accent: '#7fb7ad', lootBias: 'weapons', lootLabel: 'Weapons & ammo',
    theme: {
      wall: '#4b5855', wallDark: '#38423f', floorCorr: '#3b3d3a', floors: ['#5a4431', '#55534c', '#49383b', '#4c4638'],
      ceil: '#22282a', fog: '#0c1215', fogDensity: 0.021, ambientSky: '#33444f', ambientGround: '#1a1c1e', lamp: '#ffd08a', accent: '#76b8b0', ambient: 0.52,
    },
    layout: { cols: 38, rows: 24, hBands: [{ y: 5, h: 2 }, { y: 17, h: 2 }], vBands: [{ x: 5, w: 2 }, { x: 31, w: 2 }], bayCols: [1, 4, 1], bayRows: [1, 2, 1], skipCorners: false, playerAnchor: [0.3, 0.64] },
    roomNames: ['Apt 1A', 'Apt 1B', 'Apt 2A', 'Apt 2B', 'Apt 3A', 'Apt 3C', 'Apt 4D', 'Apt 5B', 'Apt 6A', 'Apt 7C', 'Apt 8B', 'Apt 9A', 'Apt 10D', 'Apt 11B', 'Apt 12C', 'Apt 14A', 'Apt 15B', 'Apt 16C', 'Apt 17A', 'Apt 18D', 'Apt 19B', 'Apt 20A', 'Apt 21C', 'Apt 22B', 'Apt 23A', 'Apt 24D'],
    labels: ['EVACUATE', 'NO WATER AFTER 10PM', 'DON\'T TRUST THE KNOCKING', 'FLOOR 2 →', 'QUARANTINE', 'STAIRS OUT OF ORDER'],
  },
  {
    id: 'hospital', name: "St. Aldric's Hospital", subtitle: 'Abandoned Hospital',
    desc: 'Long, cold corridors and dark patient wings. Medicine is plentiful. So are the people who want it.',
    difficulty: 'Hard', threat: 3, accent: '#7bc4b0', lootBias: 'medical', lootLabel: 'Medical supplies',
    theme: {
      wall: '#64736e', wallDark: '#4a5753', floorCorr: '#49534f', floors: ['#5d6a64', '#59635e', '#4d5c59', '#5a5a52'],
      ceil: '#1d2725', fog: '#07100f', fogDensity: 0.02, ambientSky: '#314742', ambientGround: '#131b19', lamp: '#bfffe8', accent: '#79c9b5', ambient: 0.46,
    },
    layout: { cols: 40, rows: 24, hBands: [{ y: 5, h: 2 }, { y: 16, h: 2 }], vBands: [{ x: 4, w: 2 }, { x: 34, w: 2 }], bayCols: [1, 4, 1], bayRows: [1, 2, 1], skipCorners: true, playerAnchor: [0.5, 0.76] },
    roomNames: ['Ward A', 'Ward B', 'Ward C', 'ICU 1', 'ICU 2', 'Theatre 1', 'Theatre 2', 'Morgue', 'Pharmacy', 'X-Ray', 'Records', 'Chapel', 'Recovery', 'Isolation 1', 'Isolation 2', 'Nurses\' Station', 'Lab 3', 'Lab 4', 'Psych Wing', 'Storage B', 'Generator Room', 'Kitchen', 'Laundry', 'Staff Room'],
    labels: ['WARD B →', 'QUIET — PATIENTS SLEEPING', 'NO EXIT', 'ISOLATION', 'MORGUE ↓', 'STAFF ONLY', 'WASH YOUR HANDS'],
  },
  {
    id: 'shelter', name: 'Sublevel 9 Shelter', subtitle: 'Underground Shelter',
    desc: 'Concrete tunnels, heavy doors and humming emergency lights. No sunlight. No way out but through.',
    difficulty: 'Hard', threat: 3, accent: '#d69a4e', lootBias: 'electric', lootLabel: 'Electronics & power',
    theme: {
      wall: '#4d4b3f', wallDark: '#39382f', floorCorr: '#35342f', floors: ['#403f37', '#3d3b33', '#444136', '#363a36'],
      ceil: '#17160f', fog: '#0a0905', fogDensity: 0.03, ambientSky: '#38342a', ambientGround: '#14120e', lamp: '#ffb055', accent: '#e0a456', ambient: 0.38,
    },
    layout: { cols: 34, rows: 22, hBands: [{ y: 4, h: 2 }, { y: 16, h: 2 }], vBands: [{ x: 4, w: 2 }, { x: 28, w: 2 }], bayCols: [1, 3, 1], bayRows: [1, 2, 1], skipCorners: true, playerAnchor: [0.5, 0.25] },
    roomNames: ['Bunk 1', 'Bunk 2', 'Bunk 3', 'Bunk 4', 'Generator Hall', 'Water Plant', 'Armory Cage', 'Canteen', 'Med Bay', 'Comms', 'Decon', 'Lockers', 'Storage A', 'Storage B', 'Command', 'Vent Access', 'Workshop', 'Cooling', 'Seed Bank', 'Quiet Room'],
    labels: ['SUBLEVEL 9', 'BLAST DOOR — KEEP SEALED', 'NO POWER AFTER 02:00', 'EVAC ROUTE C', 'AUTHORIZED ONLY', 'AIR FILTERS: 14%'],
  },
  {
    id: 'hotel', name: 'The Marlowe Hotel', subtitle: 'Abandoned Hotel',
    desc: 'Carpeted suites, long halls and gold-trimmed lies. Valuables hide behind every locked door.',
    difficulty: 'Standard', threat: 2, accent: '#d9a95a', lootBias: 'gold', lootLabel: 'Gold & valuables',
    theme: {
      wall: '#5c4039', wallDark: '#402b27', floorCorr: '#3b2b2a', floors: ['#5a2d30', '#4c3628', '#5e3838', '#463326'],
      ceil: '#1d1212', fog: '#0e0807', fogDensity: 0.019, ambientSky: '#3d2822', ambientGround: '#17100e', lamp: '#ffc27a', accent: '#e3b369', ambient: 0.5,
    },
    layout: { cols: 40, rows: 24, hBands: [{ y: 5, h: 2 }, { y: 17, h: 2 }], vBands: [{ x: 6, w: 2 }, { x: 32, w: 2 }], bayCols: [1, 3, 1], bayRows: [1, 2, 1], skipCorners: true, playerAnchor: [0.5, 0.76] },
    roomNames: ['Suite 101', 'Suite 102', 'Suite 103', 'Suite 201', 'Honeymoon Suite', 'Suite 204', 'Suite 205', 'Suite 206', 'Ballroom', 'Bar', 'Kitchen', 'Pantry', 'Manager\'s Office', 'Linen Room', 'Suite 301', 'Penthouse', 'Suite 303', 'Vault Room', 'Staff Lockers', 'Boiler Room', 'Lounge', 'Library', 'Smoking Room', 'Elevator Hall'],
    labels: ['THE MARLOWE', 'SUITES 200–299', 'GUESTS ONLY', 'CHECKOUT: NEVER', 'BALLROOM →', 'STAFF ONLY', 'MIND THE GAP'],
  },
  {
    id: 'industrial', name: 'Foundry 12', subtitle: 'Industrial Facility',
    desc: 'Wide workshops, steel catwalks of cover and heavy machines. Heavy weapons surface in the open bays.',
    difficulty: 'Very Hard', threat: 4, accent: '#ff9a3d', lootBias: 'heavy', lootLabel: 'Heavy weapons & components',
    theme: {
      wall: '#444d55', wallDark: '#30373d', floorCorr: '#383d40', floors: ['#3d4245', '#45443f', '#3a4347', '#4a4036'],
      ceil: '#12181c', fog: '#080d12', fogDensity: 0.019, ambientSky: '#2a3d4c', ambientGround: '#101418', lamp: '#9fd3ff', accent: '#ff9a3d', ambient: 0.42,
    },
    layout: { cols: 44, rows: 26, hBands: [{ y: 7, h: 2 }, { y: 17, h: 2 }], vBands: [{ x: 5, w: 2 }, { x: 37, w: 2 }], bayCols: [1, 3, 1], bayRows: [1, 2, 1], skipCorners: true, playerAnchor: [0.5, 0.2] },
    roomNames: ['Foundry Floor', 'Machine Shop', 'Welding Bay', 'Parts Cages', 'Furnace Room', 'Coolant Plant', 'Loading Dock', 'Paint Shop', 'Tool Crib', 'Foreman\'s Office', 'Break Room', 'Locker Room', 'Assembly A', 'Assembly B', 'Scrap Yard', 'Testing Bay', 'Chem Store', 'Control Room', 'Compressor Hall', 'Shipping'],
    labels: ['FOUNDRY 12', 'HARD HATS REQUIRED', 'HIGH VOLTAGE', 'BLAST ZONE', 'LOADING DOCK →', 'AUTHORIZED PERSONNEL', 'SHIFT CHANGE 06:00'],
  },
];

export const MAP_BY_ID = Object.fromEntries(MAPS.map(m => [m.id, m]));

export const DIFFICULTIES = {
  easy: { id: 'easy', name: 'Easy', npcs: 4, skill: 0.38, reaction: 0.85, dmg: 0.82, raidFreq: 0.75, aiTier: 'easy', lives: 5, desc: 'Beginner survivors. They still gather, build, craft and fight — but they choose badly, react slowly and make mistakes. You get 5 lives.' },
  normal: { id: 'normal', name: 'Normal', npcs: 6, skill: 0.62, reaction: 0.55, dmg: 1.0, raidFreq: 1.0, aiTier: 'normal', lives: 3, desc: 'Competent survivors. Roughly twice as efficient as Easy: better planning, stronger rooms, smarter crafting and raids. You get 3 lives.' },
  veteran: { id: 'veteran', name: 'Veteran', npcs: 7, skill: 0.86, reaction: 0.34, dmg: 1.08, raidFreq: 1.2, aiTier: 'veteran', lives: 3, desc: 'Elite survivors. They study your habits, build counters, lay hallway traps and strike when you are weak. Same costs as you. You get 3 lives.' },
  mixed: { id: 'mixed', name: 'Mixed', npcs: 7, skill: 0.62, reaction: 0.55, dmg: 1.0, raidFreq: 1.0, aiTier: 'mixed', lives: 3, desc: 'A random population of Easy, Normal and Veteran survivors. Learn which rivals are easy targets and which are major threats. You get 3 lives.' },
  recruit: { id: 'recruit', name: 'Recruit', npcs: 4, skill: 0.42, reaction: 0.78, dmg: 0.72, raidFreq: 0.72, aiTier: 'easy', lives: 3, desc: 'Legacy easy mode. Fewer, slower survivors. Good for learning the building.' },
  survivor: { id: 'survivor', name: 'Survivor', npcs: 6, skill: 0.6, reaction: 0.56, dmg: 1.0, raidFreq: 1.0, aiTier: 'normal', lives: 3, desc: 'Legacy normal mode. Six cunning survivors, three lives.' },
  nightmare: { id: 'nightmare', name: 'Nightmare', npcs: 8, skill: 0.8, reaction: 0.36, dmg: 1.28, raidFreq: 1.35, aiTier: 'veteran', lives: 3, desc: 'Legacy veteran mode. Eight trained hunters. Doors break fast. Gunshots bring everyone.' },
};

/** Map configuration presets: real layout changes, loot density and starting conditions. */
export const MAP_SIZES = {
  small: { id: 'small', name: 'Small', desc: 'Tighter building footprint — fewer rooms, faster games.', bayScale: 0.75, lootMult: 0.85, maxNpcs: 6 },
  medium: { id: 'medium', name: 'Medium', desc: 'Standard building size and room count.', bayScale: 1, lootMult: 1, maxNpcs: 8 },
  large: { id: 'large', name: 'Large', desc: 'More rooms and more rivals — a longer, bigger match.', bayScale: 1.3, lootMult: 1.15, maxNpcs: 11 },
  extralarge: { id: 'extralarge', name: 'Extra Large', desc: 'Maximum room count and rival population. Long matches.', bayScale: 1.6, lootMult: 1.3, maxNpcs: 14 },
};
export const ROOM_SIZES = {
  compact: { id: 'compact', name: 'Compact', desc: 'Many small rooms, tight quarters.', splitAdd: 1, splitMul: 1.5 },
  standard: { id: 'standard', name: 'Standard', desc: 'Default room sizes from the map layout.', splitAdd: 0, splitMul: 1 },
  large: { id: 'large', name: 'Large', desc: 'Fewer, bigger rooms with more floor space.', splitAdd: 0, splitMul: 0.55 },
  mixed: { id: 'mixed', name: 'Mixed', desc: 'Random mix of small, medium and large rooms.', splitAdd: 0, splitMul: -1 },
};

export const PHASE_DEFS = [
  { id: 1, name: 'Survival', desc: 'Scavenge. Build. Fortify. Stay quiet.' },
  { id: 2, name: 'Escalation', desc: 'Raiders are moving. Better weapons are surfacing.' },
  { id: 3, name: 'Hunting', desc: 'Survivors stalk each other through the halls.' },
  { id: 4, name: 'Final Survivors', desc: 'Blood Hunt. Nowhere left to hide.' },
];
