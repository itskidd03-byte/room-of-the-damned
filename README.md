# ROOM OF THE DAMNED: LAST MAN STANDING

Third-person, low-poly survival shooter that runs in the browser. One abandoned building, one room for the player, and rival survivors who build, craft, expand, set hallway traps and defend their own bases.

**Play live:** https://itskidd03-byte.github.io/room-of-the-damned/

## Features

- One-life survival matches against utility-AI survivors (Easy, Normal, Veteran, or a custom Mixed population).
- Expandable bases with five tiers: claim adjacent neutral rooms and share power, storage and build slots.
- Full shared economy: crafting benches, weapons, ammunition, armor and parts. NPCs pay the same prices and gather their own resources.
- Wall and door tiers up to titanium, wall firing ports, sentry turrets with limited ammunition, repairs and real line of sight.
- Hallway barricades and traps (alarm, shock, tripwire, noise, sensor). NPCs path around them, breach them, or disarm them.
- Configurable maps: five buildings, map size, room size, loot density, hazard density and NPC count.
- Adaptive opponents: survivors observe the player during a match and adjust their plans.
- Touch controls and keyboard/mouse support, plus six graphics presets.
- Local profile, stats and bunker saves in browser storage.

## Run locally

```bash
npm install
npm run dev      # http://localhost:3000
npm run build    # production build in dist/
npm run preview  # serve the production build
```

## Project layout

- `src/main.js` - bootstrap, settings, render loop.
- `src/game/` - match, player, NPC, AI (`ai.js`), loot.
- `src/engine/` - world layout, 3D props, characters, weapons, textures.
- `src/data/` - maps, difficulties, weapons, furniture, fortification.
- `src/ui/` - menu, HUD, skill tree.
- `src/systems/` - profile, audio, utilities.
- `public/textures/polyhaven/` - CC0 PBR textures from Poly Haven (see `SOURCES.json`).

## Deploy

Pushing to `main` builds the Vite app and publishes `dist/` to GitHub Pages with the workflow in `.github/workflows/deploy.yml`.
