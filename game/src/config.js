// EMBERFALL — config: every tunable number, item, recipe and building in one place.
// A top-down survival game: gather by day, craft and build by dusk, survive the wolves at night.
'use strict';

const CFG = {
  title: 'EMBERFALL',
  subtitle: 'Survive the long night',
  canvasW: 1280,
  canvasH: 720,
  tile: 48,
  worldW: 72,
  worldH: 72,
  // One full day (dawn -> noon -> dusk -> night) lasts this many seconds of play.
  dayLength: 150,
  // Day fraction bands: [start, end) of the day cycle.
  dawn: [0.00, 0.12],
  day: [0.12, 0.55],
  dusk: [0.55, 0.68],
  night: [0.68, 1.00],
  winDay: 5, // survive through night 5 to win
  playerSpeed: 205,
  playerRadius: 15,
  gatherRange: 78,
  gatherTime: 0.55, // seconds of chopping per hit
  attackRange: 86,
  attackArc: 1.15, // radians either side of facing
  attackCooldown: 0.45,
  wolfSpeed: 132,
  wolfHp: 3,
  rabbitSpeed: 170,
  // Stat drains per second.
  drain: {
    hunger: 0.55,
    hungerNight: 0.75,
    staminaSprint: 9,
    staminaRegen: 7,
    warmthNight: 1.15,
    warmthRain: 0.8,
    warmthNearFire: 6, // regen while close to a lit campfire
    healthStarving: 1.6,
    healthFreezing: 2.2,
  },
  fireRadius: 190, // campfire light + warmth radius
  torchRadius: 120,
  torchLight: 90,
  // How far the camera can see ahead of the player (danger shows before it arrives).
  camLookAhead: 46,
};

// ---- items: id -> { name, icon (drawn glyph), color, desc, edible?, heal?, warmth? } ----
const ITEMS = {
  wood:   { name: 'Wood',    glyph: '🪵', color: '#b07a3f', desc: 'Pine logs. Fuel and building stock.' },
  stone:  { name: 'Stone',   glyph: '🪨', color: '#9aa0a8', desc: 'Grey stone. Walls, tools, traps.' },
  flint:  { name: 'Flint',   glyph: '◆',  color: '#6b7280', desc: 'Sharp flint. Sparks a fire.' },
  berries:{ name: 'Berries', glyph: '●',  color: '#d64570', desc: 'Sweet emberberries. Eat to restore hunger.', edible: 22, heal: 4 },
  herbs:  { name: 'Herbs',   glyph: '✿',  color: '#7bc96f', desc: 'Moonmint leaves. Brew into bandages.' },
  fiber:  { name: 'Fiber',   glyph: '≋',  color: '#d8c27a', desc: 'Tough grass fiber. Rope, shelter, traps.' },
  meat:   { name: 'Raw Meat',glyph: '🍖', color: '#c96a5e', desc: 'Rabbit meat. Cook it at a campfire.', edible: 8, heal: -2 },
  cooked: { name: 'Cooked Meat', glyph: '🍗', color: '#e08a3c', desc: 'Roast meat. A real meal.', edible: 55, heal: 12 },
  axe:    { name: 'Stone Axe', glyph: '🪓', color: '#c9a35c', desc: 'Chops twice as fast, fights wolves.' },
  torch:  { name: 'Torch',   glyph: '🔥', color: '#ff9a3c', desc: 'Light in the dark. Wolves keep their distance.' },
  bandage:{ name: 'Bandage', glyph: '✚',  color: '#e8e4d8', desc: 'Moonmint bandage. Restores 35 health.', heal: 35 },
  rope:   { name: 'Rope',    glyph: '➰', color: '#cbb37a', desc: 'Braided fiber rope. Holds traps together.' },
};

// ---- gathering sources: world resource types ----
const SOURCES = {
  pine:   { name: 'Pine',        hits: 3, yields: { wood: 2, fiber: 1 }, color: '#2f6b34', icon: '🌲' },
  rock:   { name: 'Boulder',     hits: 3, yields: { stone: 2, flint: 1 }, color: '#8b939e', icon: '🪨' },
  bush:   { name: 'Berry Bush',  hits: 2, yields: { berries: 3, fiber: 1 }, color: '#7a3a5e', icon: '🫐' },
  herb:   { name: 'Moonmint',    hits: 1, yields: { herbs: 2 }, color: '#7bc96f', icon: '✿' },
  log:    { name: 'Fallen Log',  hits: 2, yields: { wood: 3 }, color: '#8a6a42', icon: '🪵' },
  shroom: { name: 'Glowcap',     hits: 1, yields: { herbs: 1, fiber: 1 }, color: '#8f7bd8', icon: '🍄' },
};

// ---- crafting recipes (C menu): id -> { name, cost, gives, needs? } ----
const RECIPES = [
  { id: 'axe',     name: 'Stone Axe',   cost: { wood: 2, stone: 2 }, gives: { axe: 1 },    desc: 'Chop + fight. 2x gather speed.' },
  { id: 'torch',   name: 'Torch',       cost: { wood: 1, fiber: 1 }, gives: { torch: 1 },  desc: 'Carry light. Wolves keep away.' },
  { id: 'rope',    name: 'Rope',        cost: { fiber: 3 },           gives: { rope: 1 },   desc: 'Braided fiber for traps.' },
  { id: 'bandage', name: 'Bandage',     cost: { herbs: 2, fiber: 1 }, gives: { bandage: 1 }, desc: 'Restores 35 health.' },
  { id: 'cooked',  name: 'Cooked Meat', cost: { meat: 1 },            gives: { cooked: 1 }, desc: 'Needs a lit campfire nearby.', needsFire: true },
  { id: 'bedroll', name: 'Bedroll',     cost: { fiber: 4, wood: 1 },  gives: { bedroll: 1 }, desc: 'Sleep at a shelter to heal + skip to dawn.' },
];

// ---- buildings (B menu): id -> { name, cost, hp, desc } ----
const BUILDINGS = [
  { id: 'campfire', name: 'Campfire',   cost: { wood: 4, stone: 2, flint: 1 }, hp: 60,  desc: 'Warmth + light. Cook beside it.' },
  { id: 'shelter',  name: 'Shelter',    cost: { wood: 8, fiber: 4 },          hp: 120, desc: 'Sleep here (E) to skip the night.' },
  { id: 'wall',     name: 'Wood Wall',  cost: { wood: 3 },                    hp: 80,  desc: 'Blocks wolves. Ring your camp.' },
  { id: 'trap',     name: 'Spike Trap', cost: { wood: 2, stone: 1, rope: 1 }, hp: 40,  desc: 'Wounds wolves that step on it.' },
  { id: 'workbench',name: 'Workbench',  cost: { wood: 6, stone: 3 },          hp: 100, desc: 'Bench. +1 wood per chop nearby.' },
  { id: 'torchpost',name: 'Torch Post', cost: { wood: 2, fiber: 1 },          hp: 30,  desc: 'A standing torch. Fixed light.' },
  { id: 'bedroll2', name: 'Drying Rack',cost: { wood: 3, rope: 1 },           hp: 50,  desc: 'Dries herbs: +1 each morning.' },
];

// Hotbar: five quick slots the player fills by picking up usable items.
const HOTBAR = ['axe', 'torch', 'berries', 'cooked', 'bandage'];

// ---- biomes: name -> { ground colors, tree density, rock density } ----
const BIOMES = {
  meadow:  { name: 'Ember Meadow',  ground: ['#6da24a', '#639548', '#77ad55'], tree: 0.03, rock: 0.01 },
  pinewood:{ name: 'Pinewood',      ground: ['#4d7a3e', '#456f38', '#557f43'], tree: 0.16, rock: 0.01 },
  hills:   { name: 'Rocky Hills',   ground: ['#8a8d7a', '#7e816e', '#959783'], tree: 0.02, rock: 0.09 },
  thicket: { name: 'Berry Thicket', ground: ['#5d8a4a', '#557f43', '#688f52'], tree: 0.05, rock: 0.01 },
  crater:  { name: 'Ember Crater',  ground: ['#5e4a3a', '#544233', '#684f3d'], tree: 0.01, rock: 0.05 },
  pond:    { name: 'Still Pond',    ground: ['#4a7a8a', '#43707f', '#548494'], tree: 0.01, rock: 0.01 },
};

// ---- milestones (quests): id -> { text, check(state) is in main.js } ----
const QUESTS = [
  { id: 'wood5',    text: 'Gather 5 wood' },
  { id: 'stone5',   text: 'Gather 5 stone' },
  { id: 'torch',    text: 'Craft a torch' },
  { id: 'fire',     text: 'Build a campfire' },
  { id: 'shelter',  text: 'Build a shelter' },
  { id: 'eat',      text: 'Eat a real meal' },
  { id: 'night1',   text: 'Survive Night 1' },
  { id: 'axe',      text: 'Craft a stone axe' },
  { id: 'wolf',     text: 'Drive off a wolf' },
  { id: 'day5',     text: 'Survive 5 days — win the Emberfall' },
];

// Wolf pack names, shown when a pack hunts at night.
const PACK_NAMES = ['Ashpack', 'Cinderpack', 'Nightpack', 'Emberpack'];

if (typeof module !== 'undefined') module.exports = { CFG, ITEMS, SOURCES, RECIPES, BUILDINGS, HOTBAR, BIOMES, QUESTS, PACK_NAMES };
