// EMBERFALL — world.js: the island the game plays on.
// One seeded island, 72x72 tiles: ember meadow, pinewood, rocky hills, berry
// thicket, a scorched crater where the ember fell, and a still pond. Resources
// (pines, boulders, berry bushes, moonmint, fallen logs, glowcaps) are placed
// by the same seed, so the world is identical on every load of that seed.
'use strict';

/* global CFG, BIOMES, SOURCES, mulberry32, hash2, fbm2, clamp */

// A tile: { biome, ground (color index), water, blocked }
function generateWorld(seed) {
  const W = CFG.worldW, H = CFG.worldH;
  const rng = mulberry32(seed);
  const tiles = new Array(W * H);
  const cx = W / 2, cy = H / 2;

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = (x - cx) / (W / 2), dy = (y - cy) / (H / 2);
      const r = Math.sqrt(dx * dx + dy * dy); // 0 centre -> ~1.4 corners
      const moist = fbm2(x * 0.06, y * 0.06, seed + 7, 3);
      const rough = fbm2(x * 0.09 + 40, y * 0.09 + 40, seed + 21, 3);
      let biome = 'meadow';
      if (r < 0.16) biome = 'crater';
      else if (rough > 0.62) biome = 'hills';
      else if (moist > 0.60) biome = 'thicket';
      else if (moist < 0.36) biome = 'pinewood';
      // The pond: a smooth basin south-west of the crater.
      const pdx = (x - 20) / 7, pdy = (y - 48) / 5;
      const pond = pdx * pdx + pdy * pdy < 1;
      const ground = Math.floor(hash2(x, y, seed + 3) * 3);
      tiles[y * W + x] = {
        biome: pond ? 'pond' : biome,
        ground,
        water: pond,
        blocked: false,
      };
    }
  }

  // Resources, scattered by biome density.
  const resources = [];
  const counts = { pine: 0, rock: 0, bush: 0, herb: 0, log: 0, shroom: 0 };
  for (let y = 2; y < H - 2; y++) {
    for (let x = 2; x < W - 2; x++) {
      const t = tiles[y * W + x];
      if (t.water) continue;
      const b = BIOMES[t.biome];
      const roll = hash2(x, y, seed + 11);
      const px = (x + 0.5) * CFG.tile, py = (y + 0.5) * CFG.tile;
      const jitter = () => (hash2(x, y, seed + 31) - 0.5) * 22;
      let type = null;
      if (roll < b.tree) type = 'pine';
      else if (roll < b.tree + b.rock) type = 'rock';
      else if (t.biome === 'thicket' && roll < b.tree + b.rock + 0.05) type = 'bush';
      else if (t.biome === 'meadow' && roll < b.tree + b.rock + 0.02) type = 'bush';
      else if (t.biome === 'pinewood' && roll < b.tree + b.rock + 0.02) type = 'herb';
      else if (t.biome === 'crater' && roll < b.tree + b.rock + 0.02) type = 'shroom';
      else if (roll > 0.985) type = 'log';
      else if (roll > 0.975 && t.biome !== 'hills') type = 'herb';
      if (!type) continue;
      // Keep the spawn clearing around the crater centre free.
      if (Math.abs(px - cx * CFG.tile) < 150 && Math.abs(py - cy * CFG.tile) < 150) continue;
      resources.push({ type, x: px + jitter(), y: py + jitter(), hits: SOURCES[type].hits, maxHits: SOURCES[type].hits, sway: rng() * Math.PI * 2 });
      counts[type]++;
    }
  }

  return {
    seed, W, H, tiles, resources, counts,
    spawn: { x: cx * CFG.tile, y: cy * CFG.tile },
    crater: { x: cx * CFG.tile, y: cy * CFG.tile },
  };
}

function tileAt(world, tx, ty) {
  if (tx < 0 || ty < 0 || tx >= world.W || ty >= world.H) return null;
  return world.tiles[ty * world.W + tx];
}

function tileAtPx(world, px, py) {
  return tileAt(world, Math.floor(px / CFG.tile), Math.floor(py / CFG.tile));
}

// Is this pixel walkable? Water and boulders block; everything else is open.
function walkable(world, px, py, buildings) {
  const t = tileAtPx(world, px, py);
  if (!t || t.water) return false;
  if (buildings) {
    for (const b of buildings) {
      if (b.id === 'wall' || b.id === 'workbench' || b.id === 'shelter') {
        if (Math.abs(px - b.x) < 26 && Math.abs(py - b.y) < 26) return false;
      }
    }
  }
  return true;
}

// Nearest resource of any kind within maxDist of (px,py), still standing.
function nearestResource(world, px, py, maxDist) {
  let best = null, bestD = maxDist;
  for (const r of world.resources) {
    if (r.hits <= 0) continue;
    const dx = r.x - px, dy = r.y - py;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < bestD) { bestD = d; best = r; }
  }
  return best;
}

// Nearest building within maxDist of (px,py).
function nearestBuilding(buildings, px, py, maxDist) {
  let best = null, bestD = maxDist;
  for (const b of buildings) {
    const dx = b.x - px, dy = b.y - py;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < bestD) { bestD = d; best = b; }
  }
  return best;
}

// What the player stands on, for the HUD's zone label.
function biomeAtPx(world, px, py) {
  const t = tileAtPx(world, px, py);
  return t ? t.biome : 'meadow';
}

// A resource's yield, with the workbench bonus applied by the caller.
function resourceYield(res, workbenchBonus) {
  const out = {};
  const src = SOURCES[res.type];
  for (const k of Object.keys(src.yields)) out[k] = src.yields[k] + (workbenchBonus && k === 'wood' ? 1 : 0);
  return out;
}

if (typeof module !== 'undefined') module.exports = { generateWorld, tileAt, tileAtPx, walkable, nearestResource, nearestBuilding, biomeAtPx, resourceYield };
