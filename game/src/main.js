// EMBERFALL — main.js: the game itself.
// State, the update loop, movement, gathering, crafting, building, wolves,
// weather, quests, score and the win/lose flow. Rendering lives in render.js;
// input in input.js; the world in world.js. Shot scenes in shots.js drive
// this same code (gather/craft/build go through the real rules).
'use strict';

/* global CFG, ITEMS, SOURCES, RECIPES, BUILDINGS, HOTBAR, QUESTS, PACK_NAMES,
   generateWorld, nearestResource, nearestBuilding, walkable, biomeAtPx, resourceYield,
   Input, AudioSys, Render, mulberry32, hash2, clamp, lerp, dist, angleTo */

let S = null; // the whole game state; render.js and shots.js read it.

function phaseOf(t) {
  if (t < CFG.dawn[1]) return 'dawn';
  if (t < CFG.day[1]) return 'day';
  if (t < CFG.dusk[1]) return 'dusk';
  return 'night';
}

function phaseLabel(t) {
  const p = phaseOf(t);
  return p === 'dawn' ? 'Dawn' : p === 'day' ? 'Day' : p === 'dusk' ? 'Dusk' : 'Night';
}

function clockString(t) {
  // Day runs 06:00 -> 06:00 next morning.
  const mins = Math.floor(t * 24 * 60);
  const h = (6 + Math.floor(mins / 60)) % 24;
  const m = mins % 60;
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
}

function newGame(seed) {
  const world = generateWorld(seed);
  const rng = mulberry32(seed + 999);
  const rabbits = [];
  for (let i = 0; i < 6; i++) {
    rabbits.push({
      x: world.spawn.x + (rng() - 0.5) * 900,
      y: world.spawn.y + (rng() - 0.5) * 900,
      dir: rng() * Math.PI * 2, hp: 1, hop: 0, flee: 0,
    });
  }
  S = {
    seed, world, rng,
    mode: 'title', // title | play | pause | over | win
    time: 0.03, day: 1, prevPhase: 'dawn',
    player: { x: world.spawn.x, y: world.spawn.y, dir: -Math.PI / 2, moving: false, sprint: false, swing: 0, swingCd: 0, hurtFlash: 0 },
    stats: { health: 100, hunger: 82, warmth: 90, stamina: 100 },
    inv: { wood: 0, stone: 0, flint: 0, berries: 2, herbs: 0, fiber: 0, meat: 0, cooked: 0, axe: 0, torch: 0, bandage: 0, rope: 0, bedroll: 0 },
    hotbarSel: 0,
    buildings: [],
    wolves: [],
    rabbits,
    particles: [],
    toasts: [],
    quests: QUESTS.map((q) => ({ id: q.id, text: q.text, done: false })),
    score: 0, kills: 0, gathered: 0, crafted: 0, built: 0,
    gather: null, // { res, progress }
    buildMenu: false, buildSel: 0, buildTab: 'build',
    craftMenu: false, craftSel: 0,
    showInv: true,
    weather: { rain: 0, storm: false, nextChange: 18 + rng() * 20 },
    nightSpawned: false, packName: PACK_NAMES[Math.floor(rng() * PACK_NAMES.length)],
    sleepFade: 0, sleeping: false,
    bestDays: Number(localStorage.getItem('emberfall-best-days') || 0),
    cam: { x: world.spawn.x, y: world.spawn.y },
    mouseWorld: { x: 0, y: 0 },
    message: '',
    elapsed: 0,
    won: false,
  };
  return S;
}

function addToast(text, color) {
  S.toasts.push({ text, color: color || '#ffe9b0', t: 0 });
  if (S.toasts.length > 4) S.toasts.shift();
}

function addScore(n, why) {
  S.score += n;
  if (why) addFloatText(S.player.x, S.player.y - 34, '+' + n + ' ' + why, '#ffd76a');
}

function addFloatText(x, y, text, color) {
  S.particles.push({ kind: 'text', x, y, text, color: color || '#fff', t: 0, life: 1.4 });
}

function giveItem(id, n) {
  S.inv[id] = (S.inv[id] || 0) + n;
  addFloatText(S.player.x, S.player.y - 30, '+' + n + ' ' + ITEMS[id].name, ITEMS[id].color);
}

function hasCost(cost) {
  return Object.keys(cost).every((k) => (S.inv[k] || 0) >= cost[k]);
}

function payCost(cost) {
  for (const k of Object.keys(cost)) S.inv[k] -= cost[k];
}

function nearFire() {
  for (const b of S.buildings) {
    if ((b.id === 'campfire' || b.id === 'torchpost') && b.lit !== false) {
      if (dist(S.player.x, S.player.y, b.x, b.y) < CFG.fireRadius) return b;
    }
  }
  return null;
}

function nearWorkbench() {
  return S.buildings.some((b) => b.id === 'workbench' && dist(S.player.x, S.player.y, b.x, b.y) < 260);
}

function completeQuest(id) {
  const q = S.quests.find((x) => x.id === id);
  if (q && !q.done) {
    q.done = true;
    addScore(150, 'quest');
    addToast('Quest complete: ' + q.text, '#9fe08a');
    AudioSys.play('quest');
  }
}

// ---- gathering ----
function startGather() {
  const res = nearestResource(S.world, S.player.x, S.player.y, CFG.gatherRange);
  if (!res) return;
  // Holding E must keep channeling the same resource, not restart it.
  if (S.gather && S.gather.res === res) return;
  S.gather = { res, progress: 0 };
}

function updateGather(dt) {
  if (!S.gather) return;
  const res = S.gather.res;
  if (res.hits <= 0 || dist(S.player.x, S.player.y, res.x, res.y) > CFG.gatherRange + 20) {
    S.gather = null; return;
  }
  const speed = (S.inv.axe > 0 ? 2 : 1) * (nearWorkbench() ? 1.25 : 1);
  S.gather.progress += dt * speed / CFG.gatherTime;
  if (S.gather.progress >= 1) {
    res.hits--;
    const y = resourceYield(res, nearWorkbench());
    for (const k of Object.keys(y)) giveItem(k, y[k]);
    S.gathered += Object.values(y).reduce((a, b) => a + b, 0);
    addScore(5, 'gathered');
    AudioSys.play('chop');
    S.particles.push({ kind: 'chips', x: res.x, y: res.y, t: 0, life: 0.5 });
    if (res.hits <= 0) {
      addToast(SOURCES[res.type].name + ' cleared', '#cfe8b0');
      S.gather = null;
    } else {
      S.gather.progress = 0;
    }
    if (S.gathered >= 5 && (S.inv.wood || 0) >= 5) completeQuest('wood5');
    if ((S.inv.stone || 0) >= 5) completeQuest('stone5');
  }
}

// ---- combat: swing the axe (Space or click) ----
function swingAxe() {
  const p = S.player;
  if (p.swingCd > 0 || S.mode !== 'play') return;
  p.swingCd = CFG.attackCooldown;
  p.swing = 0.22;
  AudioSys.play('swing');
  const px = p.x + Math.cos(p.dir) * 40, py = p.y + Math.sin(p.dir) * 40;
  // Wolves first.
  for (const w of S.wolves) {
    if (w.hp <= 0) continue;
    const d = dist(px, py, w.x, w.y);
    const ang = Math.abs(((angleTo(p.x, p.y, w.x, w.y) - p.dir + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    if (d < CFG.attackRange && ang < CFG.attackArc) {
      w.hp -= S.inv.axe > 0 ? 2 : 1;
      w.flee = 0.6;
      AudioSys.play('wolfHit');
      S.particles.push({ kind: 'chips', x: w.x, y: w.y, t: 0, life: 0.4 });
      if (w.hp <= 0) {
        S.kills++;
        addScore(100, 'wolf driven off');
        addToast('Wolf driven off!', '#ffb08a');
        completeQuest('wolf');
      }
      return;
    }
  }
  // Rabbits: a hit is a hunt.
  for (const r of S.rabbits) {
    if (r.hp <= 0) continue;
    const d = dist(px, py, r.x, r.y);
    const ang = Math.abs(((angleTo(p.x, p.y, r.x, r.y) - p.dir + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    if (d < CFG.attackRange && ang < CFG.attackArc) {
      r.hp = 0;
      giveItem('meat', 2);
      addScore(40, 'hunted rabbit');
      AudioSys.play('pickup');
      return;
    }
  }
  // Otherwise chop the resource in front.
  const res = nearestResource(S.world, px, py, CFG.attackRange);
  if (res) {
    res.hits--;
    const y = resourceYield(res, nearWorkbench());
    for (const k of Object.keys(y)) giveItem(k, y[k]);
    S.gathered += Object.values(y).reduce((a, b) => a + b, 0);
    addScore(5, 'gathered');
    AudioSys.play('chop');
    S.particles.push({ kind: 'chips', x: res.x, y: res.y, t: 0, life: 0.5 });
    if ((S.inv.wood || 0) >= 5) completeQuest('wood5');
    if ((S.inv.stone || 0) >= 5) completeQuest('stone5');
  }
}

// ---- hotbar use ----
function useHotbar(i) {
  const id = HOTBAR[i];
  if (!id) return;
  S.hotbarSel = i;
  if (S.mode !== 'play') return;
  if (id === 'axe') { swingAxe(); return; }
  if (id === 'torch') {
    if ((S.inv.torch || 0) > 0) {
      S.player.torchLit = !S.player.torchLit;
      addToast(S.player.torchLit ? 'Torch lit — the dark pulls back' : 'Torch out', '#ffb08a');
      AudioSys.play('click');
    } else { addToast('No torch — craft one (C)', '#ff9a8a'); AudioSys.play('error'); }
    return;
  }
  const it = ITEMS[id];
  if (!it) return;
  if ((S.inv[id] || 0) <= 0) { addToast('No ' + it.name + ' left', '#ff9a8a'); AudioSys.play('error'); return; }
  if (it.edible) {
    S.inv[id]--;
    S.stats.hunger = clamp(S.stats.hunger + it.edible, 0, 100);
    S.stats.health = clamp(S.stats.health + (it.heal || 0), 0, 100);
    AudioSys.play('eat');
    addToast('Ate ' + it.name + ' (+' + it.edible + ' hunger)', '#cfe8b0');
    if (id === 'cooked') completeQuest('eat');
    return;
  }
  if (it.heal) {
    S.inv[id]--;
    S.stats.health = clamp(S.stats.health + it.heal, 0, 100);
    AudioSys.play('eat');
    addToast('Bandaged (+' + it.heal + ' health)', '#cfe8b0');
  }
}

// ---- crafting (C menu) ----
function craftRecipe(idx) {
  const r = RECIPES[idx];
  if (!r) return;
  if (r.needsFire && !nearFire()) {
    addToast('Cooking needs a lit campfire nearby', '#ff9a8a');
    AudioSys.play('error');
    return;
  }
  if (!hasCost(r.cost)) {
    addToast('Not enough: ' + Object.keys(r.cost).map((k) => ITEMS[k].name + ' ' + r.cost[k]).join(', '), '#ff9a8a');
    AudioSys.play('error');
    return;
  }
  payCost(r.cost);
  for (const k of Object.keys(r.gives)) giveItem(k, r.gives[k]);
  S.crafted++;
  addScore(25, 'crafted');
  AudioSys.play('craft');
  addToast('Crafted: ' + r.name, '#9fe08a');
  if (r.id === 'torch') completeQuest('torch');
  if (r.id === 'axe') completeQuest('axe');
}

// ---- building (B menu): ghost follows the mouse, click/Enter places ----
function buildGhost() {
  const b = BUILDINGS[S.buildSel];
  if (!b) return null;
  const t = CFG.tile;
  const gx = Math.floor(S.mouseWorld.x / t) * t + t / 2;
  const gy = Math.floor(S.mouseWorld.y / t) * t + t / 2;
  const d = dist(S.player.x, S.player.y, gx, gy);
  const tile = tileAtPx(S.world, gx, gy);
  const spotTaken = S.buildings.some((x) => Math.abs(x.x - gx) < 40 && Math.abs(y2(x) - gy) < 40);
  function y2(x) { return x.y; }
  const ok = d < 260 && d > 30 && tile && !tile.water && !spotTaken && hasCost(b.cost);
  return { def: b, x: gx, y: gy, ok };
}

function placeBuilding() {
  const g = buildGhost();
  if (!g || !g.ok) { AudioSys.play('error'); return; }
  payCost(g.def.cost);
  S.buildings.push({ id: g.def.id, x: g.x, y: g.y, hp: g.def.hp, lit: true, born: S.day });
  S.built++;
  addScore(50, 'built ' + g.def.name);
  AudioSys.play('build');
  addToast('Built: ' + g.def.name, '#9fe08a');
  S.particles.push({ kind: 'ring', x: g.x, y: g.y, t: 0, life: 0.6 });
  if (g.def.id === 'campfire') completeQuest('fire');
  if (g.def.id === 'shelter') completeQuest('shelter');
}

// ---- sleep at a shelter (E near one, at night) ----
function tryInteract() {
  const shelter = nearestBuilding(S.buildings, S.player.x, S.player.y, 90);
  if (shelter && shelter.id === 'shelter' && phaseOf(S.time) === 'night') {
    S.sleeping = true;
    S.sleepFade = 0.01;
    AudioSys.play('dawn');
    return true;
  }
  startGather();
  return false;
}

// ---- wolves ----
function spawnNightPack() {
  const n = 2 + Math.min(3, Math.floor(S.day / 2));
  S.packName = PACK_NAMES[Math.floor(S.rng() * PACK_NAMES.length)];
  for (let i = 0; i < n; i++) {
    const ang = S.rng() * Math.PI * 2;
    const R = 900 + S.rng() * 300;
    S.wolves.push({
      x: clamp(S.player.x + Math.cos(ang) * R, 60, S.world.W * CFG.tile - 60),
      y: clamp(S.player.y + Math.sin(ang) * R, 60, S.world.H * CFG.tile - 60),
      hp: CFG.wolfHp, dir: 0, biteCd: 0, flee: 0, howl: 0, seed: S.rng() * 10,
    });
  }
  addToast('The ' + S.packName + ' hunts tonight — stay by the fire!', '#ff9a8a');
  AudioSys.play('howl');
}

function updateWolves(dt) {
  const p = S.player;
  const fire = nearFire();
  for (const w of S.wolves) {
    if (w.hp <= 0) continue;
    w.biteCd -= dt;
    const d = dist(w.x, w.y, p.x, p.y);
    // Wolves will not step into firelight while the player shelters there.
    const inFire = fire && d < CFG.fireRadius;
    if (w.flee > 0) {
      w.flee -= dt;
      const a = angleTo(p.x, p.y, w.x, w.y);
      w.x += Math.cos(a) * CFG.wolfSpeed * 1.2 * dt;
      w.y += Math.sin(a) * CFG.wolfSpeed * 1.2 * dt;
      continue;
    }
    if (phaseOf(S.time) !== 'night' && d > 500) { w.hp = 0; continue; } // dawn scatters them
    if (inFire) {
      // Circle the firelight, snarling.
      const a = angleTo(fire.x, fire.y, w.x, w.y) + dt * 0.9;
      const rr = CFG.fireRadius + 26;
      w.x = fire.x + Math.cos(a) * rr;
      w.y = fire.y + Math.sin(a) * rr;
      w.dir = angleTo(w.x, w.y, p.x, p.y);
      continue;
    }
    if (d > 46) {
      const a = angleTo(w.x, w.y, p.x, p.y);
      w.dir = a;
      const nx = w.x + Math.cos(a) * CFG.wolfSpeed * dt;
      const ny = w.y + Math.sin(a) * CFG.wolfSpeed * dt;
      if (walkable(S.world, nx, ny, S.buildings)) { w.x = nx; w.y = ny; }
    } else if (w.biteCd <= 0) {
      w.biteCd = 1.2;
      S.stats.health -= 8;
      p.hurtFlash = 0.35;
      AudioSys.play('hurt');
      addFloatText(p.x, p.y - 34, '-8 HP', '#ff6a5e');
      // Knockback.
      const a = angleTo(w.x, w.y, p.x, p.y);
      p.x += Math.cos(a) * 18; p.y += Math.sin(a) * 18;
    }
    // Spike traps.
    for (const b of S.buildings) {
      if (b.id === 'trap' && b.hp > 0 && dist(w.x, w.y, b.x, b.y) < 30) {
        b.hp -= 20;
        w.hp -= 2;
        w.flee = 0.8;
        AudioSys.play('wolfHit');
        addFloatText(w.x, w.y - 24, 'TRAP!', '#ffd76a');
        if (w.hp <= 0) { S.kills++; addScore(100, 'wolf trapped'); completeQuest('wolf'); }
      }
    }
  }
  S.wolves = S.wolves.filter((w) => w.hp > 0 && dist(w.x, w.y, p.x, p.y) < 1600);
}

function updateRabbits(dt) {
  const p = S.player;
  for (const r of S.rabbits) {
    if (r.hp <= 0) continue;
    const d = dist(r.x, r.y, p.x, p.y);
    if (d < 170) {
      r.flee = 0.8;
      const a = angleTo(p.x, p.y, r.x, r.y);
      r.x += Math.cos(a) * CFG.rabbitSpeed * dt;
      r.y += Math.sin(a) * CFG.rabbitSpeed * dt;
      r.dir = a;
    } else if (r.flee > 0) {
      r.flee -= dt;
      r.x += Math.cos(r.dir) * CFG.rabbitSpeed * 0.5 * dt;
      r.y += Math.sin(r.dir) * CFG.rabbitSpeed * 0.5 * dt;
    } else {
      r.hop -= dt;
      if (r.hop <= 0) {
        r.hop = 1 + Math.random() * 2;
        r.dir = Math.random() * Math.PI * 2;
      }
      r.x += Math.cos(r.dir) * 24 * dt;
      r.y += Math.sin(r.dir) * 24 * dt;
    }
    r.x = clamp(r.x, 40, S.world.W * CFG.tile - 40);
    r.y = clamp(r.y, 40, S.world.H * CFG.tile - 40);
  }
  // Rabbits respawn slowly so hunting never runs dry.
  if (S.rabbits.filter((r) => r.hp > 0).length < 4 && Math.random() < dt * 0.05) {
    S.rabbits.push({ x: p.x + (Math.random() - 0.5) * 800, y: p.y + (Math.random() - 0.5) * 800, dir: 0, hp: 1, hop: 0, flee: 0 });
  }
}

// ---- weather ----
function updateWeather(dt) {
  const w = S.weather;
  w.nextChange -= dt;
  if (w.nextChange <= 0) {
    w.nextChange = 20 + S.rng() * 30;
    const roll = S.rng();
    if (phaseOf(S.time) === 'night') {
      w.storm = roll < 0.35;
      w.rain = w.storm ? 1 : (roll < 0.6 ? 0.5 : 0);
    } else {
      w.storm = false;
      w.rain = roll < 0.3 ? 0.6 : 0;
    }
    if (w.rain > 0) addToast(w.storm ? 'A storm rolls in — warmth drains fast!' : 'Rain begins to fall', '#a8c8e8');
  }
  AudioSys.setWind(phaseOf(S.time) === 'night' ? 0.5 : 0.25 + w.rain * 0.5);
}

// ---- the day/night clock ----
function updateClock(dt) {
  const prev = phaseOf(S.time);
  S.time += dt / CFG.dayLength;
  if (S.time >= 1) {
    S.time -= 1;
    S.day++;
    // Drying racks pay out every morning.
    for (const b of S.buildings) if (b.id === 'bedroll2') giveItem('herbs', 1);
    if (S.day > S.bestDays) {
      S.bestDays = S.day - 1;
      localStorage.setItem('emberfall-best-days', String(S.bestDays));
    }
  }
  const now = phaseOf(S.time);
  if (now !== prev) {
    if (now === 'dusk') { addToast('Dusk — gather fast, night is coming', '#ffb08a'); AudioSys.play('dusk'); }
    if (now === 'night') {
      if (!S.nightSpawned) { S.nightSpawned = true; spawnNightPack(); }
    }
    if (now === 'dawn') {
      S.nightSpawned = false;
      addToast('Dawn of Day ' + S.day + ' — you survived the night', '#ffe9b0');
      AudioSys.play('dawn');
      if (S.day >= 2) completeQuest('night1');
      if (S.day > CFG.winDay && !S.won) winGame();
    }
  }
}

function winGame() {
  S.won = true;
  S.mode = 'win';
  addScore(1000, 'survived the Emberfall');
  AudioSys.play('win');
}

// ---- per-frame update ----
function update(dt) {
  if (S.mode !== 'play') return;
  S.elapsed += dt;
  const p = S.player;
  const st = S.stats;

  // Sleeping: fade out, skip to dawn, heal.
  if (S.sleeping) {
    S.sleepFade += dt * 0.8;
    if (S.sleepFade >= 1) {
      S.sleeping = false;
      S.sleepFade = 0;
      S.time = 0.03;
      S.day++;
      st.health = clamp(st.health + 40, 0, 100);
      st.hunger = clamp(st.hunger - 15, 0, 100);
      addToast('You wake at dawn, rested. Day ' + S.day, '#ffe9b0');
      AudioSys.play('dawn');
      if (S.day > CFG.winDay && !S.won) winGame();
    }
    return;
  }

  updateClock(dt);
  updateWeather(dt);

  // Movement.
  let mx = 0, my = 0;
  if (Input.down('w', 'arrowup')) my -= 1;
  if (Input.down('s', 'arrowdown')) my += 1;
  if (Input.down('a', 'arrowleft')) mx -= 1;
  if (Input.down('d', 'arrowright')) mx += 1;
  p.moving = mx !== 0 || my !== 0;
  const sprint = Input.down('shift') && st.stamina > 1 && p.moving;
  p.sprint = sprint;
  if (sprint) st.stamina = clamp(st.stamina - CFG.drain.staminaSprint * dt, 0, 100);
  else st.stamina = clamp(st.stamina + CFG.drain.staminaRegen * dt, 0, 100);
  if (p.moving) {
    const len = Math.hypot(mx, my);
    const sp = CFG.playerSpeed * (sprint ? 1.45 : 1);
    const nx = p.x + (mx / len) * sp * dt;
    const ny = p.y + (my / len) * sp * dt;
    // Axis-separated collision: water, resources and solid buildings block.
    if (walkable(S.world, nx, p.y, S.buildings) && !resourceBlocked(nx, p.y)) p.x = nx;
    if (walkable(S.world, p.x, ny, S.buildings) && !resourceBlocked(p.x, ny)) p.y = ny;
    p.x = clamp(p.x, 30, S.world.W * CFG.tile - 30);
    p.y = clamp(p.y, 30, S.world.H * CFG.tile - 30);
    if (S.gather) S.gather = null; // moving breaks the chop
  }
  // Face the mouse.
  p.dir = angleTo(p.x, p.y, S.mouseWorld.x, S.mouseWorld.y);
  if (Input.down('e')) startGather();
  if (Input.mouse.down) swingAxe();
  updateGather(dt);
  if (p.swingCd > 0) p.swingCd -= dt;
  if (p.swing > 0) p.swing -= dt;
  if (p.hurtFlash > 0) p.hurtFlash -= dt;

  // Stats.
  const ph = phaseOf(S.time);
  st.hunger = clamp(st.hunger - (ph === 'night' ? CFG.drain.hungerNight : CFG.drain.hunger) * dt, 0, 100);
  const fire = nearFire();
  if (fire) st.warmth = clamp(st.warmth + CFG.drain.warmthNearFire * dt, 0, 100);
  else if (ph === 'night') st.warmth = clamp(st.warmth - (CFG.drain.warmthNight + S.weather.rain * CFG.drain.warmthRain + (S.weather.storm ? 0.8 : 0)) * dt, 0, 100);
  else if (S.weather.rain > 0) st.warmth = clamp(st.warmth - CFG.drain.warmthRain * 0.4 * dt, 0, 100);
  else st.warmth = clamp(st.warmth + 1.2 * dt, 0, 100);
  if (st.hunger <= 0) st.health -= CFG.drain.healthStarving * dt;
  if (st.warmth <= 0) st.health -= CFG.drain.healthFreezing * dt;
  if (st.health <= 0) {
    st.health = 0;
    S.mode = 'over';
    AudioSys.play('lose');
    return;
  }

  updateWolves(dt);
  updateRabbits(dt);

  // Fire ambience + embers.
  AudioSys.setFire(fire ? 1 : 0);
  if (fire && Math.random() < dt * 8) {
    S.particles.push({ kind: 'ember', x: fire.x + (Math.random() - 0.5) * 30, y: fire.y - 6, t: 0, life: 0.9 });
  }
  // Particles + toasts age.
  for (const pt of S.particles) pt.t += dt;
  S.particles = S.particles.filter((pt) => pt.t < pt.life);
  for (const t of S.toasts) t.t += dt;
  S.toasts = S.toasts.filter((t) => t.t < 5);

  // Camera follows with a look-ahead toward the mouse (danger shows early).
  const tx = p.x + Math.cos(p.dir) * CFG.camLookAhead - CFG.canvasW / 2;
  const ty = p.y + Math.sin(p.dir) * CFG.camLookAhead - CFG.canvasH / 2;
  S.cam.x = lerp(S.cam.x, tx, 1 - Math.pow(0.001, dt));
  S.cam.y = lerp(S.cam.y, ty, 1 - Math.pow(0.001, dt));
  S.cam.x = clamp(S.cam.x, -60, S.world.W * CFG.tile - CFG.canvasW + 60);
  S.cam.y = clamp(S.cam.y, -60, S.world.H * CFG.tile - CFG.canvasH + 60);

  // Mouse position in world space (for the build ghost).
  S.mouseWorld.x = S.cam.x + Input.mouse.x;
  S.mouseWorld.y = S.cam.y + Input.mouse.y;
}

function resourceBlocked(px, py) {
  for (const r of S.world.resources) {
    if (r.hits <= 0) continue;
    if (r.type === 'herb' || r.type === 'shroom' || r.type === 'bush') continue;
    if (Math.abs(r.x - px) < 24 && Math.abs(r.y - py) < 24) return true;
  }
  return false;
}

// ---- key handling ----
function onKey(k) {
  if (!S) return;
  if (k === 'm') { AudioSys.setMuted(!AudioSys.muted); addToast(AudioSys.muted ? 'Muted' : 'Sound on', '#cfe8b0'); return; }
  if (S.mode === 'title') {
    if (k === 'enter' || k === ' ') { S.mode = 'play'; AudioSys.play('dawn'); }
    return;
  }
  if (S.mode === 'over' || S.mode === 'win') {
    if (k === 'r' || k === 'enter') { newGame(S.seed); S.mode = 'play'; }
    return;
  }
  if (k === 'p' || k === 'escape') {
    if (S.buildMenu || S.craftMenu) { S.buildMenu = false; S.craftMenu = false; return; }
    S.mode = S.mode === 'pause' ? 'play' : 'pause';
    AudioSys.play('click');
    return;
  }
  if (S.mode === 'pause') return;
  if (k === 'b') { S.buildMenu = !S.buildMenu; S.craftMenu = false; AudioSys.play('click'); return; }
  if (k === 'c') { S.craftMenu = !S.craftMenu; S.buildMenu = false; AudioSys.play('click'); return; }
  if (k === 'i') { S.showInv = !S.showInv; return; }
  if (S.buildMenu) {
    const n = Number(k);
    if (n >= 1 && n <= BUILDINGS.length) { S.buildSel = n - 1; AudioSys.play('click'); }
    if (k === 'enter') placeBuilding();
    return;
  }
  if (S.craftMenu) {
    const n = Number(k);
    if (n >= 1 && n <= RECIPES.length) { S.craftSel = n - 1; AudioSys.play('click'); }
    if (k === 'enter') craftRecipe(S.craftSel);
    return;
  }
  if (k >= '1' && k <= '5') { useHotbar(Number(k) - 1); return; }
  if (k === 'e') { tryInteract(); return; }
  if (k === ' ') { swingAxe(); return; }
}

function onClick(mx, my) {
  if (!S) return;
  if (S.mode === 'title') { S.mode = 'play'; AudioSys.play('dawn'); return; }
  if (S.mode === 'over' || S.mode === 'win') return;
  if (S.mode === 'pause') { S.mode = 'play'; return; }
  if (S.buildMenu) { placeBuilding(); return; }
  swingAxe();
}

// ---- boot ----
function boot() {
  const params = new URLSearchParams(location.search);
  const seed = Number(params.get('seed') || 20261130);
  newGame(seed);
  const canvas = document.getElementById('game');
  Input.attach(canvas);
  Input.onKey = onKey;
  Input.onClick = onClick;
  // The renderer draws the build ghost through this hook (main.js owns placement).
  window.EmberfallBuildGhost = buildGhost;
  // Screenshot scenes (?shot=) set themselves up after the first frame.
  const shot = params.get('shot');
  let last = performance.now();
  let frames = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    frames++;
    if (shot && frames === 2) {
      if (window.setupShot) window.setupShot(shot);
    }
    update(dt);
    Render.draw(S, canvas);
    if (shot && window.__shotReady) {
      // stop the loop: the scene is frozen for the screenshot.
      return;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

if (typeof window !== 'undefined') {
  window.addEventListener('DOMContentLoaded', boot);
  window.Emberfall = { newGame, phaseOf, clockString, get state() { return S; } };
}
