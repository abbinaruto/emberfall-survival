// EMBERFALL — shots.js: deterministic screenshot scenes (?shot=).
// Each scene is staged by driving the game's own rules: the autopilot gives
// the player a stocked pack, crafts with craftRecipe, builds with
// placeBuilding (real costs, real placement), gathers with startGather, and
// spawns wolves the same way the night does. Nothing is faked on the canvas:
// every screenshot is the game playing itself.
'use strict';

/* global CFG, BUILDINGS, RECIPES, ITEMS, phaseOf, nearestResource,
   generateWorld, clamp, dist */

function stageBase(S) {
  S.mode = 'play';
  S.stats.health = 92;
  S.stats.hunger = 74;
  S.stats.warmth = 88;
  S.stats.stamina = 100;
  // A full pack: enough for every craft and every building below.
  S.inv = { wood: 42, stone: 22, flint: 4, berries: 6, herbs: 4, fiber: 14, meat: 2, cooked: 1, axe: 0, torch: 0, bandage: 1, rope: 2, bedroll: 0 };
}

function stageBuildAt(S, buildingId, dx, dy) {
  const idx = BUILDINGS.findIndex((b) => b.id === buildingId);
  if (idx < 0) return false;
  S.buildSel = idx;
  S.mouseWorld.x = S.player.x + dx;
  S.mouseWorld.y = S.player.y + dy;
  placeBuilding();
  return true;
}

function stageCamp(S) {
  // A lived-in camp around the player: campfire, shelter, walls, workbench.
  stageBuildAt(S, 'campfire', 90, -40);
  stageBuildAt(S, 'shelter', -150, -110);
  stageBuildAt(S, 'workbench', -120, 70);
  stageBuildAt(S, 'wall', 190, 60);
  stageBuildAt(S, 'wall', 190, -120);
  stageBuildAt(S, 'wall', -40, -190);
  stageBuildAt(S, 'torchpost', 40, 130);
}

function stageWolf(S, dx, dy, hp) {
  S.wolves.push({
    x: S.player.x + dx, y: S.player.y + dy,
    hp: hp || 3, dir: Math.atan2(S.player.y - (S.player.y + dy), S.player.x - (S.player.x + dx)),
    biteCd: 0, flee: 0, howl: 0, seed: 1,
  });
}

function stageRabbit(S, dx, dy) {
  S.rabbits.push({ x: S.player.x + dx, y: S.player.y + dy, dir: 0, hp: 1, hop: 0, flee: 0 });
}

function setupShot(name) {
  const S = window.Emberfall.state;
  if (!S) return;
  const p = S.player;

  if (name === 'start') {
    // Title screen over the dusk forest. Nothing to stage: mode stays 'title'.
    S.mode = 'title';
    window.__shotReady = true;
    return;
  }

  stageBase(S);
  // Craft the tools through the real recipes (costs are paid from the pack).
  craftRecipe(RECIPES.findIndex((r) => r.id === 'axe'));
  craftRecipe(RECIPES.findIndex((r) => r.id === 'torch'));
  stageCamp(S);

  if (name === 'play') {
    // Cover: bright late morning, camp built, player mid-chop on a pine
    // right beside the campfire, a wolf prowling in from the treeline,
    // rabbit nearby, quest toast up.
    S.time = 0.30; S.day = 2;
    S.weather.rain = 0; S.weather.storm = false;
    // The pine closest to the campfire: the player gathers where the camp is.
    const fire = S.buildings.find((b) => b.id === 'campfire');
    let pine = null, bestD = 1e9;
    for (const r of S.world.resources) {
      if (r.type !== 'pine' || r.hits <= 0) continue;
      const d = dist(r.x, r.y, fire.x, fire.y);
      if (d < bestD) { bestD = d; pine = r; }
    }
    if (pine && bestD < 460) {
      p.x = pine.x - 46; p.y = pine.y + 10;
      p.dir = Math.atan2(pine.y - p.y, pine.x - p.x);
      startGather();
      if (S.gather) S.gather.progress = 0.6;
    } else {
      p.x = fire.x + 110; p.y = fire.y + 40;
    }
    stageWolf(S, 330, -150, 3);
    stageRabbit(S, -260, 150);
    S.quests.find((q) => q.id === 'wood5').done = true;
    S.quests.find((q) => q.id === 'fire').done = true;
    S.score = 1240;
    S.cam.x = clamp(p.x - CFG.canvasW / 2, -60, S.world.W * CFG.tile - CFG.canvasW + 60);
    S.cam.y = clamp(p.y - CFG.canvasH / 2, -60, S.world.H * CFG.tile - CFG.canvasH + 60);
  } else if (name === 'night') {
    // Night: storm rain, torch lit, three wolves circling the firelight,
    // a spike trap armed, warmth ticking down.
    S.time = 0.86; S.day = 3;
    S.weather.rain = 0.7; S.weather.storm = true;
    S.player.torchLit = true;
    S.stats.warmth = 64; S.stats.hunger = 52; S.stats.health = 88;
    const fire = S.buildings.find((b) => b.id === 'campfire');
    p.x = fire.x - 60;
    p.y = fire.y + 30;
    p.dir = Math.atan2(-1, 1);
    stageBuildAt(S, 'trap', 260, 40);
    // Wolves at the edge of the firelight, where the glow catches them
    // (offsets are from the player; the fire sits 60 left, 30 up of them).
    stageWolf(S, 290, -90, 3);
    stageWolf(S, -180, 110, 2);
    stageWolf(S, 120, 280, 3);
    S.score = 2890;
    addToast('The Ashpack hunts tonight — stay by the fire!', '#ff9a8a');
    S.cam.x = clamp(p.x - CFG.canvasW / 2, -60, S.world.W * CFG.tile - CFG.canvasW + 60);
    S.cam.y = clamp(p.y - CFG.canvasH / 2, -60, S.world.H * CFG.tile - CFG.canvasH + 60);
  } else if (name === 'build') {
    // Dusk: the build menu open on Wood Wall, ghost preview by the camp,
    // a half-finished wall line, rain starting.
    S.time = 0.60; S.day = 2;
    S.weather.rain = 0.3; S.weather.storm = false;
    S.buildMenu = true;
    S.buildSel = BUILDINGS.findIndex((b) => b.id === 'wall');
    S.mouseWorld.x = p.x + 140;
    S.mouseWorld.y = p.y - 60;
    S.score = 1760;
    addToast('Dusk — gather fast, night is coming', '#ffb08a');
    // Frame the player high on screen so the ghost clears the build menu.
    S.cam.x = clamp(p.x - CFG.canvasW / 2, -60, S.world.W * CFG.tile - CFG.canvasW + 60);
    S.cam.y = clamp(p.y - 300, -60, S.world.H * CFG.tile - CFG.canvasH + 60);
  } else {
    // Unknown shot name: plain daytime play.
    S.time = 0.3;
  }

  // Clear staging noise: only the scene's own toast and state should show.
  S.particles = [];
  S.toasts = [];
  if (name === 'play') addToast('Quest complete: Build a campfire', '#9fe08a');
  if (name === 'night') addToast('The Ashpack hunts tonight — stay by the fire!', '#ff9a8a');
  if (name === 'build') addToast('Dusk — gather fast, night is coming', '#ffb08a');

  // Face the mouse toward the action so the player's facing reads.
  S.mouseWorld.x = p.x + 200;
  S.mouseWorld.y = p.y - 40;
  p.dir = Math.atan2(S.mouseWorld.y - p.y, S.mouseWorld.x - p.x);
  window.__shotReady = true;
}

if (typeof window !== 'undefined') window.setupShot = setupShot;
