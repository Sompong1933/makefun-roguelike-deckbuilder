// EMBERDECK — Climb of the Hollow Furnace
// An original roguelike deckbuilder in one static page: a branching fifteen-floor
// map of monster rooms, elites, shops, campfires and events; turn-based card
// combat with energy, a hand, draw/discard/exhaust piles, block, strength,
// weak, vulnerable and poison; enemies that telegraph their intents; card
// rewards, relics, potions, upgrades and a boss that ends the run, win or lose.
// Everything is drawn in code on a canvas, every sound is synthesized with
// WebAudio, and the page makes no network request. Mouse and keyboard both play.

const W = 1280, H = 720;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
let scale = 1, offX = 0, offY = 0;
function resize() {
  canvas.width = innerWidth * devicePixelRatio;
  canvas.height = innerHeight * devicePixelRatio;
  scale = Math.min(canvas.width / W, canvas.height / H);
  offX = (canvas.width - W * scale) / 2;
  offY = (canvas.height - H * scale) / 2;
}
addEventListener('resize', resize); resize();

// ---------- seeded random ----------
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const params = new URLSearchParams(location.search);
let seed = Number(params.get('seed')) || (Math.random() * 1e9) | 0;
let rng = mulberry32(seed);
const ri = (a, b) => a + Math.floor(rng() * (b - a + 1));
const pick = arr => arr[Math.floor(rng() * arr.length)];
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = (rng() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; }

// ---------- audio (synthesized, no assets) ----------
let AC = null, muted = false;
function audio() { if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); return AC; }
function tone(freq, dur, type = 'sine', vol = 0.12, slide = 0) {
  if (muted) return;
  try {
    const ac = audio(), o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = freq;
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), ac.currentTime + dur);
    g.gain.setValueAtTime(vol, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
    o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + dur);
  } catch (e) { /* audio is optional */ }
}
const sfx = {
  play: () => tone(520, 0.09, 'triangle', 0.1, 240),
  hit: () => { tone(160, 0.14, 'sawtooth', 0.14, -90); tone(70, 0.18, 'square', 0.08, -30); },
  hurt: () => tone(220, 0.2, 'sawtooth', 0.13, -140),
  block: () => tone(340, 0.1, 'square', 0.07, -60),
  draw: () => tone(760, 0.05, 'sine', 0.05, 180),
  gold: () => { tone(1180, 0.07, 'sine', 0.08); setTimeout(() => tone(1560, 0.1, 'sine', 0.08), 60); },
  win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, 0.28, 'triangle', 0.12), i * 130)),
  lose: () => [392, 330, 262, 196].forEach((f, i) => setTimeout(() => tone(f, 0.34, 'triangle', 0.12), i * 170)),
  click: () => tone(880, 0.04, 'sine', 0.05),
  heal: () => tone(660, 0.22, 'sine', 0.09, 220),
};

// ---------- card catalogue ----------
// kind: attack | skill | power. Numbers in text use {d} damage {b} block {n} misc.
const CARDS = {
  slash:      { name: 'Ember Slash',    cost: 1, kind: 'attack', rarity: 'starter', icon: '🗡', dmg: 6,  up: { dmg: 9 },  text: 'Deal {d} damage.' },
  guard:      { name: 'Cinder Guard',   cost: 1, kind: 'skill',  rarity: 'starter', icon: '🛡', block: 5, up: { block: 8 }, text: 'Gain {b} Block.' },
  kindle:     { name: 'Kindle',         cost: 1, kind: 'attack', rarity: 'starter', icon: '🔥', dmg: 8, vuln: 2, up: { dmg: 11, vuln: 3 }, text: 'Deal {d} damage. Apply {n} Vulnerable.', n: 2 },
  twin:       { name: 'Twin Sparks',    cost: 1, kind: 'attack', rarity: 'common', icon: '✦', dmg: 4, hits: 2, up: { dmg: 5 }, text: 'Deal {d} damage twice.' },
  sweep:      { name: 'Ash Sweep',      cost: 1, kind: 'attack', rarity: 'common', icon: '🌪', dmg: 5, all: true, up: { dmg: 7 }, text: 'Deal {d} damage to ALL enemies.' },
  shrug:      { name: 'Shrug It Off',   cost: 1, kind: 'skill',  rarity: 'common', icon: '🧥', block: 8, draw: 1, up: { block: 11 }, text: 'Gain {b} Block. Draw 1 card.' },
  pommel:     { name: 'Pommel Tap',     cost: 1, kind: 'attack', rarity: 'common', icon: '🔨', dmg: 7, draw: 1, up: { dmg: 9, draw: 2 }, text: 'Deal {d} damage. Draw {n} card(s).', n: 1 },
  venom:      { name: 'Venom Needle',   cost: 1, kind: 'attack', rarity: 'common', icon: '🐍', dmg: 3, poison: 4, up: { dmg: 4, poison: 6 }, text: 'Deal {d} damage. Apply {n} Poison.', n: 4 },
  brace:      { name: 'Iron Brace',     cost: 2, kind: 'skill',  rarity: 'common', icon: '⛓', block: 14, up: { block: 18 }, text: 'Gain {b} Block.' },
  heavy:      { name: 'Furnace Maul',   cost: 2, kind: 'attack', rarity: 'common', icon: '⚒', dmg: 16, up: { dmg: 21 }, text: 'Deal {d} damage.' },
  weaken:     { name: 'Dousing Mist',   cost: 1, kind: 'skill',  rarity: 'common', icon: '💧', weak: 2, all: true, up: { weak: 3 }, text: 'Apply {n} Weak to ALL enemies.', n: 2 },
  flex:       { name: 'Stoke the Core', cost: 0, kind: 'skill',  rarity: 'uncommon', icon: '💪', str: 2, up: { str: 3 }, text: 'Gain {n} Strength.', n: 2 },
  footwork:   { name: 'Ashen Footwork', cost: 1, kind: 'power',  rarity: 'uncommon', icon: '👣', dex: 2, up: { dex: 3 }, text: 'Gain {n} Dexterity.', n: 2 },
  inflame:    { name: 'Living Flame',   cost: 1, kind: 'power',  rarity: 'uncommon', icon: '🌋', str: 3, up: { str: 4 }, text: 'Gain {n} Strength.', n: 3 },
  barrage:    { name: 'Cinder Barrage', cost: 2, kind: 'attack', rarity: 'uncommon', icon: '☄', dmg: 6, hits: 3, up: { dmg: 8 }, text: 'Deal {d} damage 3 times.' },
  reap:       { name: 'Soul Reap',      cost: 2, kind: 'attack', rarity: 'uncommon', icon: '🌙', dmg: 9, all: true, healPer: 2, up: { dmg: 12 }, text: 'Deal {d} to ALL. Heal {n} per enemy hit.', n: 2 },
  wall:       { name: 'Obsidian Wall',  cost: 2, kind: 'skill',  rarity: 'uncommon', icon: '🧱', block: 12, draw: 2, up: { block: 16 }, text: 'Gain {b} Block. Draw 2 cards.' },
  surge:      { name: 'Second Wind',    cost: 0, kind: 'skill',  rarity: 'uncommon', icon: '🌀', energy: 1, draw: 1, exhaust: true, up: { energy: 2 }, text: 'Gain {n} Energy. Draw 1. Exhaust.', n: 1 },
  daggers:    { name: 'Glass Daggers',  cost: 1, kind: 'attack', rarity: 'uncommon', icon: '🔪', dmg: 4, hits: 3, up: { dmg: 5 }, text: 'Deal {d} damage 3 times.' },
  toxic:      { name: 'Toxic Bloom',    cost: 1, kind: 'skill',  rarity: 'uncommon', icon: '🍄', poison: 7, up: { poison: 10 }, text: 'Apply {n} Poison.', n: 7 },
  blood:      { name: 'Blood Price',    cost: 0, kind: 'skill',  rarity: 'uncommon', icon: '🩸', selfDmg: 3, draw: 2, up: { draw: 3 }, text: 'Lose 3 HP. Draw {n} cards.', n: 2 },
  immolate:   { name: 'Immolate',       cost: 2, kind: 'attack', rarity: 'rare', icon: '💥', dmg: 18, all: true, up: { dmg: 24 }, text: 'Deal {d} damage to ALL enemies.' },
  aegis:      { name: 'Aegis of Dawn',  cost: 2, kind: 'power',  rarity: 'rare', icon: '🌅', blockPerTurn: 6, up: { blockPerTurn: 9 }, text: 'At start of your turn, gain {n} Block.', n: 6 },
  execution:  { name: 'Final Verdict',  cost: 3, kind: 'attack', rarity: 'rare', icon: '⚖', dmg: 30, up: { dmg: 40 }, text: 'Deal {d} damage.' },
  catalyst:   { name: 'Catalyst',       cost: 1, kind: 'skill',  rarity: 'rare', icon: '🧪', doublePoison: true, exhaust: true, up: { cost: 0 }, text: 'Double an enemy\'s Poison. Exhaust.' },
  storm:      { name: 'Ember Storm',    cost: 2, kind: 'power',  rarity: 'rare', icon: '⚡', dmgPerTurn: 5, up: { dmgPerTurn: 8 }, text: 'At start of your turn, deal {n} to ALL enemies.', n: 5 },
  whirlwind:  { name: 'Whirlwind',      cost: 0, kind: 'attack', rarity: 'rare', icon: '🌀', dmg: 6, all: true, xCost: true, up: { dmg: 8 }, text: 'Spend all Energy. Deal {d} to ALL X times.' },
};
const RARITY_COLOR = { starter: '#9aa3b2', common: '#7fd4a8', uncommon: '#6db3f2', rare: '#f2c14e' };
function cardDef(c) {
  const base = CARDS[c.id];
  if (!c.up) return base;
  const d = { ...base, ...(base.up || {}) };
  if (c.id === 'kindle') d.n = d.vuln;
  if (c.id === 'pommel' || c.id === 'blood') d.n = d.draw;
  if (c.id === 'venom' || c.id === 'toxic') d.n = d.poison;
  if (c.id === 'weaken') d.n = d.weak;
  if (c.id === 'flex' || c.id === 'inflame') d.n = d.str;
  if (c.id === 'footwork') d.n = d.dex;
  if (c.id === 'surge') d.n = d.energy;
  if (c.id === 'aegis') d.n = d.blockPerTurn;
  if (c.id === 'storm') d.n = d.dmgPerTurn;
  return d;
}
function cardText(c) {
  const d = cardDef(c);
  return d.text.replace('{d}', d.dmg ?? '').replace('{b}', d.block ?? '').replace('{n}', d.n ?? '');
}
const rewardPool = Object.keys(CARDS).filter(id => CARDS[id].rarity !== 'starter');
function rollCard() {
  const r = rng();
  const rarity = r < 0.55 ? 'common' : r < 0.88 ? 'uncommon' : 'rare';
  return { id: pick(rewardPool.filter(id => CARDS[id].rarity === rarity)), up: false };
}

// ---------- relics & potions ----------
const RELICS = {
  emberHeart: { name: 'Ember Heart', icon: '❤', text: 'Heal 6 HP after every combat.' },
  brassKey:   { name: 'Brass Key', icon: '🗝', text: 'Gain 1 extra Energy on turn 1.' },
  whetstone:  { name: 'Whetstone', icon: '🪨', text: 'Start each combat with 1 Strength.' },
  silkCloak:  { name: 'Silk Cloak', icon: '🧣', text: 'Start each combat with 8 Block.' },
  coinPurse:  { name: 'Coin Purse', icon: '👛', text: 'Gain 25% more gold.' },
  phoenix:    { name: 'Phoenix Feather', icon: '🪶', text: 'Once per run, survive death at 15 HP.' },
  lens:       { name: 'Seer\'s Lens', icon: '🔍', text: 'Draw 1 extra card on turn 1.' },
  anvil:      { name: 'Pocket Anvil', icon: '⚒', text: 'Cards cost 1 less on turn 1 (min 0).' },
  fang:       { name: 'Vampire Fang', icon: '🦷', text: 'Heal 1 HP whenever you play an Attack.' },
  idol:       { name: 'Jade Idol', icon: '🗿', text: '+12 Max HP. Heal 12 now.' },
};
const POTIONS = {
  heal:  { name: 'Healing Draught', icon: '🧪', text: 'Heal 18 HP.' },
  block: { name: 'Stonebrew', icon: '🍺', text: 'Gain 14 Block.' },
  power: { name: 'Fury Tonic', icon: '🔥', text: 'Gain 2 Strength.' },
  swift: { name: 'Swift Elixir', icon: '💨', text: 'Draw 3 cards.' },
};

// ---------- enemies ----------
const ENEMIES = {
  slime:   { name: 'Cinder Slime', hp: [24, 30], kind: 'slime', color: '#e2703a', moves: [['attack', 6], ['attack', 8], ['defend', 6]] },
  bat:     { name: 'Soot Bat', hp: [18, 24], kind: 'bat', color: '#7a6fd0', moves: [['attack', 5, 2], ['attack', 7], ['buff', 2]] },
  hound:   { name: 'Ash Hound', hp: [28, 36], kind: 'hound', color: '#b08968', moves: [['attack', 9], ['attack', 6, 2], ['debuff', 'weak']] },
  shroom:  { name: 'Sporecap', hp: [26, 34], kind: 'shroom', color: '#7fb069', moves: [['poison', 3], ['attack', 7], ['defend', 8]] },
  cultist: { name: 'Furnace Cultist', hp: [30, 38], kind: 'cultist', color: '#c94f6d', moves: [['buff', 3], ['attack', 10], ['attack', 7, 2]] },
  knight:  { name: 'Rusted Knight', hp: [38, 48], kind: 'knight', color: '#8d99ae', moves: [['attack', 11], ['defend', 10], ['attack', 8, 2]] },
  spider:  { name: 'Glass Spider', hp: [30, 38], kind: 'spider', color: '#4cc9f0', moves: [['poison', 4], ['attack', 8], ['attack', 5, 3]] },
  wraith:  { name: 'Pale Wraith', hp: [34, 42], kind: 'wraith', color: '#cfd8dc', moves: [['debuff', 'weak'], ['attack', 12], ['debuff', 'vuln']] },
  golem:   { name: 'Kiln Golem', hp: [52, 64], kind: 'golem', color: '#a26769', moves: [['attack', 14], ['defend', 14], ['buff', 2]] },
  elite1:  { name: 'Magma Brute', hp: [86, 96], kind: 'golem', color: '#d90429', elite: true, moves: [['attack', 16], ['attack', 9, 2], ['buff', 3], ['defend', 12]] },
  elite2:  { name: 'Widow of Glass', hp: [78, 88], kind: 'spider', color: '#7209b7', elite: true, moves: [['poison', 6], ['attack', 13], ['attack', 7, 3], ['debuff', 'vuln']] },
  elite3:  { name: 'The Bell Keeper', hp: [92, 104], kind: 'knight', color: '#4361ee', elite: true, moves: [['attack', 15], ['defend', 16], ['attack', 10, 2], ['debuff', 'weak']] },
  boss:    { name: 'THE HOLLOW FURNACE', hp: [175, 185], kind: 'boss', color: '#d84315', boss: true, moves: [['attack', 18], ['attack', 10, 3], ['buff', 3], ['defend', 20], ['debuff', 'vuln'], ['attack', 24]] },
};
function makeEnemy(id, floor) {
  const d = ENEMIES[id];
  const hp = ri(d.hp[0], d.hp[1]) + Math.floor(floor * (d.boss ? 0 : 1.2));
  return { id, name: d.name, kind: d.kind, color: d.color, elite: !!d.elite, boss: !!d.boss,
    hp, maxHp: hp, block: 0, str: 0, weak: 0, vuln: 0, poison: 0, intent: null, moveIdx: ri(0, d.moves.length - 1),
    x: 0, y: 0, flash: 0, lunge: 0, dead: false, bob: rng() * 6.28 };
}
function rollIntent(e) {
  const moves = ENEMIES[e.id].moves;
  e.intent = moves[e.moveIdx % moves.length];
  e.moveIdx++;
}
function intentText(e) {
  const [type, v, hits] = e.intent;
  if (type === 'attack') {
    let d = v + e.str;
    if (e.weak > 0) d = Math.floor(d * 0.75);
    return { icon: '⚔', label: hits ? `${d}×${hits}` : `${d}`, color: '#ff8a80' };
  }
  if (type === 'defend') return { icon: '🛡', label: `${v}`, color: '#90caf9' };
  if (type === 'buff') return { icon: '⬆', label: `+${v} STR`, color: '#ffcc80' };
  if (type === 'poison') return { icon: '☠', label: `${v} PSN`, color: '#a5d6a7' };
  return { icon: '⬇', label: v === 'weak' ? 'WEAK' : 'VULN', color: '#ce93d8' };
}

// ---------- run state ----------
const FLOORS = 15;
let G = null;
function newRun() {
  rng = mulberry32(seed);
  const deck = [
    ...Array(4).fill('slash'), ...Array(4).fill('guard'), 'kindle', 'twin',
  ].map(id => ({ id, up: false }));
  G = {
    screen: 'title', hp: 72, maxHp: 72, gold: 60, deck, relics: [], potions: ['heal'],
    map: genMap(), floor: -1, node: null, combat: null, reward: null, shop: null,
    event: null, overlay: null, selected: -1, hover: -1, mouse: { x: 0, y: 0 },
    stats: { kills: 0, cardsPlayed: 0, goldEarned: 0, rooms: 0, turns: 0 },
    phoenixUsed: false, log: [], shake: 0, particles: [], floaters: [], time: 0,
    message: '', messageT: 0, pendingUpgrade: false, pendingRemove: false,
  };
}
function genMap() {
  const floors = [];
  for (let f = 0; f < FLOORS; f++) {
    if (f === FLOORS - 1) { floors.push([{ type: 'boss', x: 0.5, next: [], done: false }]); continue; }
    if (f === FLOORS - 2) { floors.push([0.3, 0.7].map(x => ({ type: 'rest', x, next: [], done: false }))); continue; }
    const n = f === 0 ? 3 : ri(2, 4);
    const nodes = [];
    for (let i = 0; i < n; i++) {
      let type = 'monster';
      const r = rng();
      if (f >= 4 && r < 0.14) type = 'elite';
      else if (r < 0.24) type = 'event';
      else if (r < 0.33) type = 'shop';
      else if (r < 0.44) type = 'rest';
      nodes.push({ type, x: n === 1 ? 0.5 : 0.14 + (0.72 * i) / (n - 1) + (rng() - 0.5) * 0.05, next: [], done: false });
    }
    if (f === 0) nodes.forEach(nd => nd.type = 'monster');
    floors.push(nodes);
  }
  for (let f = 0; f < FLOORS - 1; f++) {
    const cur = floors[f], nxt = floors[f + 1];
    cur.forEach((nd, i) => {
      const sorted = nxt.map((m, j) => [Math.abs(m.x - nd.x), j]).sort((a, b) => a[0] - b[0]);
      nd.next = [sorted[0][1]];
      if (sorted[1] && rng() < 0.55) nd.next.push(sorted[1][1]);
      nd.next = [...new Set(nd.next)];
    });
    // every next-floor node reachable from somewhere
    nxt.forEach((m, j) => {
      if (!cur.some(nd => nd.next.includes(j))) {
        const nearest = cur.map((nd, i) => [Math.abs(nd.x - m.x), i]).sort((a, b) => a[0] - b[0])[0][1];
        cur[nearest].next.push(j);
      }
    });
  }
  return floors;
}
const NODE_STYLE = {
  monster: { icon: '⚔', label: 'Monster', color: '#e2703a' },
  elite:   { icon: '☠', label: 'ELITE', color: '#d90429' },
  shop:    { icon: '🛒', label: 'Shop', color: '#f2c14e' },
  rest:    { icon: '🔥', label: 'Campfire', color: '#7fd4a8' },
  event:   { icon: '?', label: 'Event', color: '#b388ff' },
  boss:    { icon: '♛', label: 'BOSS', color: '#ff6d00' },
};
function reachable(f, j) {
  if (f === 0) return G.floor === -1;
  if (G.floor !== f - 1 || !G.node) return false;
  return G.node.next.includes(j);
}

// ---------- combat ----------
function startCombat(nodeType) {
  const f = G.floor;
  let ids;
  if (nodeType === 'boss') ids = ['boss'];
  else if (nodeType === 'elite') ids = [pick(['elite1', 'elite2', 'elite3'])];
  else if (f < 2) ids = [pick(['slime', 'bat', 'hound'])];
  else if (f < 6) ids = rng() < 0.45 ? [pick(['slime', 'bat', 'hound', 'shroom']), pick(['bat', 'shroom', 'slime'])] : [pick(['knight', 'cultist', 'spider', 'wraith'])];
  else ids = rng() < 0.55 ? [pick(['knight', 'wraith', 'spider']), pick(['cultist', 'hound', 'bat'])] : [pick(['golem', 'knight', 'wraith'])];
  const enemies = ids.map(id => makeEnemy(id, f));
  enemies.forEach((e, i) => {
    e.x = enemies.length === 1 ? 900 : 790 + i * 250;
    e.y = e.boss ? 315 : e.elite ? 335 : 345;
    rollIntent(e);
  });
  G.combat = {
    enemies, draw: shuffle(G.deck.map(c => ({ ...c }))), hand: [], discard: [], exhaust: [],
    energy: 3, maxEnergy: 3, block: 0, str: 0, dex: 0, weak: 0, vuln: 0, poison: 0,
    turn: 1, phase: 'player', blockPerTurn: 0, dmgPerTurn: 0, nodeType,
    heroFlash: 0, heroLunge: 0, log: [`${enemies.map(e => e.name).join(' & ')} appeared!`],
  };
  if (G.relics.includes('whetstone')) G.combat.str += 1;
  if (G.relics.includes('silkCloak')) G.combat.block += 8;
  if (G.relics.includes('brassKey')) G.combat.energy += 1;
  drawCards(5 + (G.relics.includes('lens') ? 1 : 0));
  G.screen = 'combat'; G.selected = -1;
  say(enemies.some(e => e.boss) ? 'The Hollow Furnace wakes!' : 'Combat! Read the intents, spend your energy.');
}
function drawCards(n) {
  const c = G.combat;
  for (let i = 0; i < n; i++) {
    if (c.hand.length >= 10) return;
    if (!c.draw.length) {
      if (!c.discard.length) return;
      c.draw = shuffle(c.discard); c.discard = [];
    }
    c.hand.push(c.draw.pop());
    sfx.draw();
  }
}
function damageEnemy(e, amount, source = 'card') {
  const c = G.combat;
  let d = amount;
  if (source === 'card') {
    d += c.str;
    if (c.weak > 0) d = Math.floor(d * 0.75);
  }
  if (e.vuln > 0) d = Math.floor(d * 1.5);
  const blocked = Math.min(e.block, d);
  e.block -= blocked; d -= blocked;
  e.hp -= d; e.flash = 1;
  floater(e.x, e.y - 110, blocked && !d ? `BLOCKED` : `-${d}`, d ? '#ffd54f' : '#90caf9', 26);
  burst(e.x, e.y - 40, e.color, 14);
  sfx.hit(); G.shake = Math.max(G.shake, 5);
  if (e.hp <= 0 && !e.dead) {
    e.dead = true; G.stats.kills++;
    floater(e.x, e.y - 150, 'SLAIN!', '#ff8a65', 30);
    burst(e.x, e.y - 40, '#ffb74d', 42);
    clog(`${e.name} is slain!`);
  }
  return d;
}
function damageHero(amount) {
  const c = G.combat;
  let d = amount;
  if (c.vuln > 0) d = Math.floor(d * 1.5);
  const blocked = Math.min(c.block, d);
  c.block -= blocked; d -= blocked;
  G.hp -= d; c.heroFlash = 1;
  floater(300, 250, d ? `-${d} HP` : 'BLOCKED', d ? '#ff8a80' : '#90caf9', 26);
  if (d) { sfx.hurt(); G.shake = Math.max(G.shake, 7); burst(300, 330, '#ef5350', 16); }
  else sfx.block();
  if (G.hp <= 0) {
    if (G.relics.includes('phoenix') && !G.phoenixUsed) {
      G.phoenixUsed = true; G.hp = 15;
      say('The Phoenix Feather burns — you rise at 15 HP!');
      burst(300, 330, '#ffd54f', 60); sfx.heal();
    } else {
      G.hp = 0; G.screen = 'lose'; sfx.lose();
    }
  }
}
function clog(s) { G.combat.log.push(s); if (G.combat.log.length > 5) G.combat.log.shift(); }
function say(s) { G.message = s; G.messageT = 3.2; statusEl.textContent = s; }
function floater(x, y, text, color, size = 22) { G.floaters.push({ x, y, text, color, size, t: 0 }); }
function burst(x, y, color, n) {
  for (let i = 0; i < n; i++) {
    const a = rng() * 6.28, sp = 40 + rng() * 220;
    G.particles.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, t: 0, life: 0.5 + rng() * 0.6, color, r: 2 + rng() * 4 });
  }
}
function cardCost(c) {
  const d = cardDef(c);
  let cost = d.cost;
  if (G.combat && G.combat.turn === 1 && G.relics.includes('anvil')) cost = Math.max(0, cost - 1);
  return cost;
}
function needsTarget(c) {
  const d = cardDef(c);
  return !d.all && (d.dmg !== undefined || d.poison !== undefined || d.doublePoison);
}
function playCard(handIdx, targetIdx) {
  const c = G.combat;
  if (!c || c.phase !== 'player') return;
  const card = c.hand[handIdx];
  if (!card) return;
  const d = cardDef(card);
  const alive = c.enemies.filter(e => !e.dead);
  let cost = cardCost(card);
  if (d.xCost) cost = c.energy;
  if (cost > c.energy) { say('Not enough Energy!'); tone(180, 0.12, 'square', 0.08); return; }
  let targets = alive;
  if (needsTarget(card)) {
    const t = targetIdx !== undefined ? c.enemies[targetIdx] : alive[0];
    if (!t || t.dead) { G.selected = handIdx; say('Choose a target enemy.'); return; }
    targets = [t];
  }
  c.energy -= cost;
  c.hand.splice(handIdx, 1);
  G.selected = -1; G.stats.cardsPlayed++;
  c.heroLunge = 1; sfx.play();
  clog(`You play ${d.name}${card.up ? '+' : ''}.`);
  if (d.selfDmg) { G.hp = Math.max(1, G.hp - d.selfDmg); floater(300, 250, `-${d.selfDmg} HP`, '#ff8a80', 22); }
  if (d.block) { const b = d.block + c.dex; c.block += b; floater(300, 210, `+${b} BLOCK`, '#90caf9', 24); sfx.block(); }
  if (d.str) { c.str += d.str; floater(300, 210, `+${d.str} STR`, '#ffcc80', 24); }
  if (d.dex) { c.dex += d.dex; floater(300, 210, `+${d.dex} DEX`, '#a5d6a7', 24); }
  if (d.energy) { c.energy += d.energy; floater(300, 210, `+${d.energy} ENERGY`, '#fff59d', 24); }
  if (d.blockPerTurn) c.blockPerTurn += d.blockPerTurn;
  if (d.dmgPerTurn) c.dmgPerTurn += d.dmgPerTurn;
  if (d.kind === 'attack' && G.relics.includes('fang')) G.hp = Math.min(G.maxHp, G.hp + 1);
  const hits = d.xCost ? Math.max(0, cost) : (d.hits || 1);
  if (d.dmg !== undefined) {
    for (let h = 0; h < hits; h++) targets.forEach(e => { if (!e.dead) damageEnemy(e, d.dmg); });
    if (d.healPer) {
      const healed = Math.min(G.maxHp - G.hp, d.healPer * targets.length);
      G.hp += healed; if (healed) floater(300, 180, `+${healed} HP`, '#a5d6a7', 24);
    }
  }
  targets.forEach(e => {
    if (e.dead) return;
    if (d.vuln) { e.vuln += d.vuln; floater(e.x, e.y - 140, `VULN ${e.vuln}`, '#ce93d8', 20); }
    if (d.weak) { e.weak += d.weak; floater(e.x, e.y - 140, `WEAK ${e.weak}`, '#b39ddb', 20); }
    if (d.poison) { e.poison += d.poison; floater(e.x, e.y - 140, `POISON ${e.poison}`, '#a5d6a7', 20); }
    if (d.doublePoison) { e.poison *= 2; floater(e.x, e.y - 140, `POISON ${e.poison}!`, '#a5d6a7', 24); }
  });
  if (d.draw) drawCards(d.draw);
  if (d.exhaust || d.kind === 'power') c.exhaust.push(card); else c.discard.push(card);
  checkCombatEnd();
}
function checkCombatEnd() {
  const c = G.combat;
  if (!c || G.screen !== 'combat') return;
  if (c.enemies.every(e => e.dead)) {
    const wasBoss = c.nodeType === 'boss';
    if (G.relics.includes('emberHeart')) G.hp = Math.min(G.maxHp, G.hp + 6);
    if (wasBoss) { G.screen = 'win'; sfx.win(); return; }
    let gold = c.nodeType === 'elite' ? ri(35, 55) : ri(12, 26);
    if (G.relics.includes('coinPurse')) gold = Math.floor(gold * 1.25);
    G.gold += gold; G.stats.goldEarned += gold; sfx.gold();
    const cards = [rollCard(), rollCard(), rollCard()];
    let relic = null;
    if (c.nodeType === 'elite') {
      const unowned = Object.keys(RELICS).filter(r => !G.relics.includes(r));
      if (unowned.length) relic = pick(unowned);
    }
    let potion = null;
    if (rng() < 0.35 && G.potions.length < 3) potion = pick(Object.keys(POTIONS));
    G.reward = { gold, cards, relic, potion, takenCard: false };
    G.screen = 'reward';
    say(`Victory! +${gold} gold. Choose a card for your deck.`);
  }
}
function endTurn() {
  const c = G.combat;
  if (!c || c.phase !== 'player' || G.screen !== 'combat') return;
  c.phase = 'enemy'; G.selected = -1;
  c.discard.push(...c.hand); c.hand = [];
  let delay = 350;
  c.enemies.filter(e => !e.dead).forEach(e => {
    setTimeout(() => enemyAct(e), delay); delay += 650;
  });
  setTimeout(() => {
    if (G.screen !== 'combat') return;
    // poison ticks, statuses decay, new turn
    c.enemies.forEach(e => {
      if (e.dead) return;
      if (e.poison > 0) { e.hp -= e.poison; floater(e.x, e.y - 120, `☠ -${e.poison}`, '#a5d6a7', 24); e.poison--; if (e.hp <= 0) { e.dead = true; G.stats.kills++; clog(`${e.name} succumbs to poison!`); } }
      e.weak = Math.max(0, e.weak - 1); e.vuln = Math.max(0, e.vuln - 1); e.block = 0;
      if (!e.dead) rollIntent(e);
    });
    if (c.poison > 0) { G.hp -= c.poison; floater(300, 250, `☠ -${c.poison}`, '#a5d6a7', 24); c.poison--; if (G.hp <= 0) { G.hp = 0; G.screen = 'lose'; sfx.lose(); return; } }
    c.weak = Math.max(0, c.weak - 1); c.vuln = Math.max(0, c.vuln - 1);
    checkCombatEnd();
    if (G.screen !== 'combat') return;
    c.turn++; G.stats.turns++;
    c.block = 0;
    if (c.blockPerTurn) c.block += c.blockPerTurn;
    if (c.dmgPerTurn) c.enemies.filter(e => !e.dead).forEach(e => damageEnemy(e, c.dmgPerTurn, 'power'));
    checkCombatEnd();
    if (G.screen !== 'combat') return;
    c.energy = c.maxEnergy;
    drawCards(5);
    c.phase = 'player';
    clog(`— Turn ${c.turn} —`);
  }, delay + 150);
}
function enemyAct(e) {
  if (e.dead || G.screen !== 'combat') return;
  const c = G.combat;
  const [type, v, hits] = e.intent;
  e.lunge = 1;
  if (type === 'attack') {
    let d = v + e.str;
    if (e.weak > 0) d = Math.floor(d * 0.75);
    clog(`${e.name} attacks for ${d}${hits ? ` ×${hits}` : ''}.`);
    for (let i = 0; i < (hits || 1); i++) damageHero(d);
  } else if (type === 'defend') { e.block += v; floater(e.x, e.y - 130, `+${v} BLOCK`, '#90caf9', 22); clog(`${e.name} gains ${v} Block.`); sfx.block(); }
  else if (type === 'buff') { e.str += v; floater(e.x, e.y - 130, `+${v} STR`, '#ffcc80', 22); clog(`${e.name} grows stronger (+${v} Str).`); }
  else if (type === 'poison') { c.poison += v; floater(300, 220, `POISON ${c.poison}`, '#a5d6a7', 22); clog(`${e.name} poisons you (${v}).`); }
  else if (v === 'weak') { c.weak += 2; floater(300, 220, 'WEAK!', '#b39ddb', 22); clog(`${e.name} weakens you.`); }
  else { c.vuln += 2; floater(300, 220, 'VULNERABLE!', '#ce93d8', 22); clog(`${e.name} exposes you (Vulnerable).`); }
}
function usePotion(i) {
  const p = G.potions[i];
  if (!p) return;
  if (G.screen !== 'combat' && p !== 'heal') { say('That potion is for combat.'); return; }
  G.potions.splice(i, 1);
  const c = G.combat;
  if (p === 'heal') { G.hp = Math.min(G.maxHp, G.hp + 18); floater(300, 220, '+18 HP', '#a5d6a7', 26); sfx.heal(); }
  if (p === 'block' && c) { c.block += 14; floater(300, 220, '+14 BLOCK', '#90caf9', 26); sfx.block(); }
  if (p === 'power' && c) { c.str += 2; floater(300, 220, '+2 STR', '#ffcc80', 26); }
  if (p === 'swift' && c) drawCards(3);
  say(`Used ${POTIONS[p].name}.`);
}
function gainRelic(id) {
  if (!id || G.relics.includes(id)) return;
  G.relics.push(id);
  if (id === 'idol') { G.maxHp += 12; G.hp = Math.min(G.maxHp, G.hp + 12); }
  say(`Relic gained: ${RELICS[id].name} — ${RELICS[id].text}`);
  sfx.gold();
}

// ---------- rooms ----------
function enterNode(f, j) {
  const node = G.map[f][j];
  G.floor = f; G.node = node; node.done = true; G.stats.rooms++;
  if (node.type === 'monster' || node.type === 'elite' || node.type === 'boss') startCombat(node.type);
  else if (node.type === 'shop') openShop();
  else if (node.type === 'rest') { G.screen = 'rest'; say('A campfire. Rest, or forge a card stronger.'); }
  else openEvent();
}
function openShop() {
  const cards = [rollCard(), rollCard(), rollCard(), rollCard()].map(c => ({ card: c, price: CARDS[c.id].rarity === 'rare' ? 150 : CARDS[c.id].rarity === 'uncommon' ? 95 : 55 }));
  const unowned = Object.keys(RELICS).filter(r => !G.relics.includes(r));
  G.shop = { cards, relic: unowned.length ? { id: pick(unowned), price: 160 } : null,
    potion: { id: pick(Object.keys(POTIONS)), price: 45 }, removePrice: 75, removed: false };
  G.screen = 'shop';
  say('The merchant grins. Cards, a relic, a potion — or thin your deck.');
}
const EVENTS = [
  { title: 'The Weeping Statue', art: '🗿', text: 'A stone face weeps molten gold. It whispers: "Trade blood for fortune, little ember."',
    choices: [
      { label: 'Offer 8 HP → gain 90 gold', fn: () => { G.hp = Math.max(1, G.hp - 8); G.gold += 90; return 'The statue drinks. Gold rains into your pack.'; } },
      { label: 'Pray → heal 14 HP', fn: () => { G.hp = Math.min(G.maxHp, G.hp + 14); return 'Warmth spreads through your chest.'; } },
      { label: 'Walk away', fn: () => 'You leave the statue to its tears.' },
    ] },
  { title: 'A Forgotten Forge', art: '⚒', text: 'Embers still glow in an abandoned forge. Your deck hums near the anvil.',
    choices: [
      { label: 'Upgrade a random card', fn: () => { const c = pick(G.deck.filter(c => !c.up)); if (c) { c.up = true; return `${CARDS[c.id].name} is reforged stronger!`; } return 'Every card already gleams.'; } },
      { label: 'Take the coals → gain a relic', fn: () => { const u = Object.keys(RELICS).filter(r => !G.relics.includes(r)); if (u.length) { const id = pick(u); gainRelic(id); return `You pocket the ${RELICS[id].name}.`; } return 'Only ash remains.'; } },
      { label: 'Rest by the warmth → heal 10', fn: () => { G.hp = Math.min(G.maxHp, G.hp + 10); return 'You doze, and wake steadier.'; } },
    ] },
  { title: 'The Gambler\'s Wheel', art: '🎡', text: 'A masked figure spins a wheel of bone. "Fifty gold, double or nothing, friend?"',
    choices: [
      { label: 'Bet 50 gold', fn: () => { if (G.gold < 50) return 'You cannot cover the bet.'; G.gold -= 50; if (rng() < 0.5) { G.gold += 110; return 'The wheel loves you! +110 gold.'; } return 'The wheel shrugs. 50 gold gone.'; } },
      { label: 'Buy a mystery potion (30 gold)', fn: () => { if (G.gold < 30 || G.potions.length >= 3) return 'No deal.'; G.gold -= 30; const p = pick(Object.keys(POTIONS)); G.potions.push(p); return `You receive a ${POTIONS[p].name}.`; } },
      { label: 'Decline politely', fn: () => 'The mask bows. "Another time."' },
    ] },
  { title: 'Shrine of Thorns', art: '🌹', text: 'Black roses grow through a cracked shrine. Their scent promises power at a price.',
    choices: [
      { label: 'Bleed on the thorns → +6 Max HP', fn: () => { G.maxHp += 6; G.hp = Math.min(G.maxHp, G.hp + 6); return 'The roses bloom red. You feel hardier.'; } },
      { label: 'Pick a rose → add a rare card', fn: () => { const c = { id: pick(rewardPool.filter(id => CARDS[id].rarity === 'rare')), up: false }; G.deck.push(c); return `${CARDS[c.id].name} joins your deck!`; } },
      { label: 'Burn the shrine → gain 60 gold', fn: () => { G.gold += 60; return 'Something valuable glints in the ashes.'; } },
    ] },
];
function openEvent() {
  G.event = { ...pick(EVENTS), result: null };
  G.screen = 'event';
  say(G.event.title);
}
function backToMap() {
  G.screen = 'map'; G.combat = null; G.reward = null; G.shop = null; G.event = null;
  say(`Floor ${G.floor + 1} cleared. Choose your next room.`);
}

// ---------- drawing helpers ----------
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function text(s, x, y, size = 18, color = '#f5efe6', align = 'center', weight = '600') {
  ctx.font = `${weight} ${size}px Georgia, 'Times New Roman', serif`;
  ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillText(s, x, y);
}
function wrap(s, x, y, maxW, size, color, lh = 1.25) {
  ctx.font = `600 ${size}px Georgia, serif`;
  const words = s.split(' '); let line = '', yy = y;
  for (const w of words) {
    if (ctx.measureText(line + ' ' + w).width > maxW && line) { text(line, x, yy, size, color); line = w; yy += size * lh; }
    else line = line ? line + ' ' + w : w;
  }
  if (line) text(line, x, yy, size, color);
  return yy;
}
const embers = Array.from({ length: 70 }, () => ({ x: Math.random() * W, y: Math.random() * H, s: 0.4 + Math.random() * 1.6, r: 1 + Math.random() * 2.6, ph: Math.random() * 6.28 }));
function drawBackground(t, warm = 0) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#17102a'); g.addColorStop(0.55, '#241233'); g.addColorStop(1, '#3a1522');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // distant spire silhouettes
  ctx.fillStyle = 'rgba(10,6,20,0.75)';
  for (let i = 0; i < 7; i++) {
    const x = i * 200 - 40, hgt = 260 + ((i * 137) % 190);
    ctx.beginPath(); ctx.moveTo(x, H); ctx.lineTo(x + 55, H - hgt); ctx.lineTo(x + 80, H - hgt - 46); ctx.lineTo(x + 105, H - hgt); ctx.lineTo(x + 165, H); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,170,60,0.5)';
    for (let k = 0; k < 5; k++) ctx.fillRect(x + 62 + ((k * 29 + i * 7) % 40), H - hgt + 40 + k * 42, 5, 8);
    ctx.fillStyle = 'rgba(10,6,20,0.75)';
  }
  // moon
  const mg = ctx.createRadialGradient(1120, 105, 8, 1120, 105, 120);
  mg.addColorStop(0, 'rgba(255,236,200,0.95)'); mg.addColorStop(0.35, 'rgba(255,210,150,0.35)'); mg.addColorStop(1, 'rgba(255,210,150,0)');
  ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(1120, 105, 120, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#ffe9c4'; ctx.beginPath(); ctx.arc(1120, 105, 42, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(220,180,130,0.5)';
  ctx.beginPath(); ctx.arc(1105, 92, 9, 0, 6.29); ctx.arc(1136, 118, 6, 0, 6.29); ctx.fill();
  // drifting embers
  embers.forEach(e => {
    const y = (e.y - t * 22 * e.s) % H, yy = y < 0 ? y + H : y;
    const x = e.x + Math.sin(t * 0.9 + e.ph) * 16;
    ctx.fillStyle = `rgba(255,${150 + ((e.ph * 40) % 70) | 0},60,${0.35 + 0.4 * Math.abs(Math.sin(t * 2 + e.ph))})`;
    ctx.beginPath(); ctx.arc(x, yy, e.r, 0, 6.29); ctx.fill();
  });
  if (warm) { ctx.fillStyle = `rgba(255,90,0,${warm})`; ctx.fillRect(0, 0, W, H); }
}
function drawTopBar() {
  ctx.fillStyle = 'rgba(8,5,16,0.82)'; ctx.fillRect(0, 0, W, 54);
  ctx.strokeStyle = 'rgba(242,193,78,0.35)'; ctx.beginPath(); ctx.moveTo(0, 54); ctx.lineTo(W, 54); ctx.stroke();
  text('EMBERDECK', 22, 27, 21, '#f2c14e', 'left', '800');
  // HP
  text('❤', 215, 27, 20, '#ef5350');
  rr(238, 16, 190, 22, 6); ctx.fillStyle = '#3a1622'; ctx.fill();
  rr(238, 16, 190 * Math.max(0, G.hp / G.maxHp), 22, 6); ctx.fillStyle = G.hp / G.maxHp > 0.3 ? '#d64550' : '#ff1744'; ctx.fill();
  text(`${G.hp} / ${G.maxHp}`, 333, 28, 16, '#fff');
  text(`🪙 ${G.gold}`, 478, 27, 19, '#ffd54f');
  text(`Floor ${Math.max(0, G.floor + 1)} / ${FLOORS}`, 590, 27, 17, '#cfc4e8');
  text(`🂠 Deck ${G.deck.length}`, 712, 27, 17, '#cfc4e8');
  // relics
  G.relics.forEach((r, i) => {
    const x = 800 + i * 40;
    ctx.beginPath(); ctx.arc(x, 27, 16, 0, 6.29); ctx.fillStyle = '#2c1e44'; ctx.fill();
    ctx.strokeStyle = '#f2c14e'; ctx.stroke();
    text(RELICS[r].icon, x, 28, 16);
    if (Math.hypot(G.mouse.x - x, G.mouse.y - 27) < 18) tooltip(`${RELICS[r].name}: ${RELICS[r].text}`, x, 84);
  });
  // potions
  for (let i = 0; i < 3; i++) {
    const x = 1130 + i * 46;
    rr(x - 18, 9, 36, 36, 9); ctx.fillStyle = G.potions[i] ? '#3d2b12' : 'rgba(255,255,255,0.05)'; ctx.fill();
    ctx.strokeStyle = G.potions[i] ? '#f2c14e' : 'rgba(255,255,255,0.18)'; ctx.stroke();
    if (G.potions[i]) {
      text(POTIONS[G.potions[i]].icon, x, 28, 19);
      if (Math.hypot(G.mouse.x - x, G.mouse.y - 27) < 20) tooltip(`${POTIONS[G.potions[i]].name}: ${POTIONS[G.potions[i]].text} (click to use)`, x - 90, 84);
    }
  }
}
function tooltip(s, x, y) {
  ctx.font = '600 15px Georgia, serif';
  const w = Math.min(430, ctx.measureText(s).width + 24);
  const tx = Math.max(8, Math.min(W - w - 8, x - w / 2));
  rr(tx, y - 18, w, 36, 8); ctx.fillStyle = 'rgba(10,6,20,0.94)'; ctx.fill();
  ctx.strokeStyle = '#f2c14e'; ctx.stroke();
  text(s, tx + w / 2, y, 15, '#f5efe6');
}
function drawButton(x, y, w, h, label, opts = {}) {
  const hover = G.mouse.x > x && G.mouse.x < x + w && G.mouse.y > y && G.mouse.y < y + h;
  rr(x, y, w, h, 12);
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  if (opts.disabled) { g.addColorStop(0, '#3a3548'); g.addColorStop(1, '#2a2636'); }
  else if (opts.primary) { g.addColorStop(0, hover ? '#ffb74d' : '#f2994a'); g.addColorStop(1, '#c95d1e'); }
  else { g.addColorStop(0, hover ? '#4a3670' : '#3a2a5c'); g.addColorStop(1, '#2a1e46'); }
  ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = opts.disabled ? '#555' : '#f2c14e'; ctx.lineWidth = hover && !opts.disabled ? 2.5 : 1.4; ctx.stroke(); ctx.lineWidth = 1;
  text(label, x + w / 2, y + h / 2 + 1, opts.size || 19, opts.disabled ? '#8f86ad' : (opts.primary ? '#2a1503' : '#f5efe6'), 'center', '800');
  return hover;
}
// a card, drawn at centre x,y with width w (height w*1.42)
function drawCard(card, x, y, w, opts = {}) {
  const d = cardDef(card), h = w * 1.42;
  ctx.save();
  ctx.translate(x, y); ctx.rotate(opts.rot || 0);
  if (opts.dim) ctx.globalAlpha = 0.55;
  ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 6;
  rr(-w / 2, -h / 2, w, h, 13);
  const kindColor = { attack: '#5c1f24', skill: '#1f3a5c', power: '#3d2a5c' }[d.kind];
  const g = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  g.addColorStop(0, kindColor); g.addColorStop(1, '#17102a');
  ctx.fillStyle = g; ctx.fill();
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.strokeStyle = opts.selected ? '#fff59d' : RARITY_COLOR[d.rarity];
  ctx.lineWidth = opts.selected ? 4 : 2.4; ctx.stroke(); ctx.lineWidth = 1;
  // name banner
  rr(-w / 2 + 6, -h / 2 + 6, w - 12, 30, 8); ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fill();
  text(d.name + (card.up ? '+' : ''), 4, -h / 2 + 22, Math.min(16, w * 0.115), '#fff8e1', 'center', '800');
  // art window
  const ay = -h / 2 + 42, ah = h * 0.34;
  rr(-w / 2 + 10, ay, w - 20, ah, 9);
  const ag = ctx.createRadialGradient(0, ay + ah / 2, 6, 0, ay + ah / 2, w * 0.55);
  ag.addColorStop(0, '#6d3b1e'); ag.addColorStop(0.6, '#3a1e33'); ag.addColorStop(1, '#17102a');
  ctx.fillStyle = ag; ctx.fill();
  ctx.strokeStyle = 'rgba(242,193,78,0.5)'; ctx.stroke();
  text(d.icon, 0, ay + ah / 2 + 2, w * 0.34);
  // type line
  text(`${d.kind.toUpperCase()} · ${d.rarity.toUpperCase()}`, 0, ay + ah + 15, 11.5, RARITY_COLOR[d.rarity], 'center', '800');
  wrap(cardText(card), 0, ay + ah + 40, w - 22, Math.min(15, w * 0.105), '#f0e9da', 1.3);
  // cost orb
  ctx.beginPath(); ctx.arc(-w / 2 + 4, -h / 2 + 4, 19, 0, 6.29);
  const cg = ctx.createRadialGradient(-w / 2 - 2, -h / 2 - 2, 2, -w / 2 + 4, -h / 2 + 4, 20);
  cg.addColorStop(0, '#fff59d'); cg.addColorStop(0.55, '#f2c14e'); cg.addColorStop(1, '#b97a1a');
  ctx.fillStyle = cg; ctx.fill(); ctx.strokeStyle = '#6d4c00'; ctx.lineWidth = 2; ctx.stroke(); ctx.lineWidth = 1;
  text(d.xCost ? 'X' : String(opts.cost ?? d.cost), -w / 2 + 4, -h / 2 + 5, 20, '#2a1503', 'center', '900');
  ctx.restore();
}
// hero + enemy figures, all shapes
function drawHero(x, y, s, flash, lunge) {
  ctx.save(); ctx.translate(x + lunge * 34, y); ctx.scale(s, s);
  ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.beginPath(); ctx.ellipse(0, 92, 52, 13, 0, 0, 6.29); ctx.fill();
  // cloak
  const g = ctx.createLinearGradient(0, -90, 0, 95);
  g.addColorStop(0, flash > 0.4 ? '#ff8a80' : '#4a2a6d'); g.addColorStop(1, '#241233');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.moveTo(0, -92);
  ctx.bezierCurveTo(44, -70, 52, 10, 60, 92); ctx.lineTo(-60, 92);
  ctx.bezierCurveTo(-52, 10, -44, -70, 0, -92); ctx.fill();
  ctx.strokeStyle = '#f2c14e'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-60, 92); ctx.quadraticCurveTo(0, 76, 60, 92); ctx.stroke(); ctx.lineWidth = 1;
  // hood + face shadow + ember eyes
  ctx.fillStyle = '#2c1a47'; ctx.beginPath(); ctx.arc(0, -64, 33, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#120a20'; ctx.beginPath(); ctx.ellipse(4, -60, 21, 24, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#ffb74d';
  ctx.beginPath(); ctx.arc(-4, -62, 3.4, 0, 6.29); ctx.arc(13, -62, 3.4, 0, 6.29); ctx.fill();
  // scarf
  ctx.fillStyle = '#c95d1e'; rr(-26, -38, 52, 15, 7); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-24, -26); ctx.lineTo(-46, 26); ctx.lineTo(-26, 30); ctx.lineTo(-12, -22); ctx.closePath(); ctx.fill();
  // lantern staff
  ctx.strokeStyle = '#8d6e63'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(38, 88); ctx.lineTo(52, -78); ctx.stroke(); ctx.lineWidth = 1;
  const lg = ctx.createRadialGradient(54, -88, 2, 54, -88, 44);
  lg.addColorStop(0, 'rgba(255,220,150,0.95)'); lg.addColorStop(1, 'rgba(255,160,60,0)');
  ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(54, -88, 44, 0, 6.29); ctx.fill();
  rr(42, -104, 24, 30, 5); ctx.fillStyle = '#3e2723'; ctx.fill();
  ctx.strokeStyle = '#f2c14e'; ctx.stroke();
  ctx.fillStyle = '#ffd54f'; ctx.beginPath(); ctx.arc(54, -89, 7, 0, 6.29); ctx.fill();
  // belt + deck pouch
  ctx.fillStyle = '#6d4c41'; rr(-34, 34, 68, 11, 5); ctx.fill();
  rr(14, 44, 26, 30, 5); ctx.fillStyle = '#8e2434'; ctx.fill(); ctx.strokeStyle = '#f2c14e'; ctx.stroke();
  text('🂠', 27, 60, 17);
  ctx.restore();
}
function drawEnemyFigure(e, t) {
  const s = e.boss ? 1.55 : e.elite ? 1.25 : 1.05;
  const bobY = Math.sin(t * 2.1 + e.bob) * 5;
  ctx.save(); ctx.translate(e.x - e.lunge * 40, e.y + bobY); ctx.scale(s, s);
  if (e.dead) ctx.globalAlpha = 0.18;
  const body = e.flash > 0.35 ? '#ffffff' : e.color;
  ctx.fillStyle = 'rgba(0,0,0,0.42)'; ctx.beginPath(); ctx.ellipse(0, 88, 56, 13, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = body; ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 2;
  const eye = (x, y, r = 4) => { ctx.fillStyle = '#ffe082'; ctx.beginPath(); ctx.arc(x, y, r, 0, 6.29); ctx.fill(); ctx.fillStyle = body; };
  if (e.kind === 'slime') {
    ctx.beginPath(); ctx.moveTo(-52, 84); ctx.bezierCurveTo(-58, 6, -30, -52, 0, -54);
    ctx.bezierCurveTo(34, -52, 58, 8, 52, 84); ctx.quadraticCurveTo(0, 66, -52, 84); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.ellipse(-20, -22, 15, 9, -0.6, 0, 6.29); ctx.fill(); ctx.fillStyle = body;
    eye(-16, -6, 5); eye(16, -6, 5);
    ctx.strokeStyle = '#4e260e'; ctx.beginPath(); ctx.arc(0, 18, 15, 0.15, 2.99); ctx.stroke();
    ctx.fillStyle = '#ffd54f'; ctx.beginPath(); ctx.moveTo(-8, -54); ctx.quadraticCurveTo(2, -84, 14, -56); ctx.quadraticCurveTo(2, -46, -8, -54); ctx.fill();
  } else if (e.kind === 'bat') {
    for (const dir of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(dir * 14, -6);
      ctx.quadraticCurveTo(dir * 78, -58, dir * 88, -8);
      ctx.quadraticCurveTo(dir * 66, 2, dir * 70, 26); ctx.quadraticCurveTo(dir * 44, 14, dir * 34, 34);
      ctx.quadraticCurveTo(dir * 20, 16, dir * 12, 26); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.beginPath(); ctx.ellipse(0, 6, 27, 38, 0, 0, 6.29); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-20, -26); ctx.lineTo(-14, -56); ctx.lineTo(-4, -30); ctx.moveTo(20, -26); ctx.lineTo(14, -56); ctx.lineTo(4, -30); ctx.fill();
    eye(-10, -14, 4.4); eye(10, -14, 4.4);
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(-9, 8); ctx.lineTo(-4, 20); ctx.lineTo(0, 8); ctx.moveTo(9, 8); ctx.lineTo(4, 20); ctx.lineTo(0, 8); ctx.fill();
  } else if (e.kind === 'hound') {
    ctx.beginPath(); ctx.ellipse(2, 26, 56, 33, 0, 0, 6.29); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(-48, -8, 27, 24, 0, 0, 6.29); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-70, 2); ctx.lineTo(-96, 14); ctx.lineTo(-68, 24); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-58, -28); ctx.lineTo(-48, -58); ctx.lineTo(-34, -30); ctx.closePath(); ctx.fill();
    for (const lx of [-36, -12, 30, 50]) { rr(lx - 7, 44, 14, 44, 6); ctx.fill(); }
    ctx.strokeStyle = body; ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(54, 12); ctx.quadraticCurveTo(88, -8, 84, -38); ctx.stroke(); ctx.lineWidth = 2;
    ctx.fillStyle = '#ff6d00'; ctx.beginPath(); ctx.arc(84, -44, 9, 0, 6.29); ctx.fill();
    eye(-56, -14, 4.4);
    ctx.fillStyle = '#fff'; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(-88 + i * 9, 15); ctx.lineTo(-84 + i * 9, 26); ctx.lineTo(-80 + i * 9, 15); ctx.fill(); }
  } else if (e.kind === 'shroom') {
    rr(-17, 6, 34, 78, 14); ctx.fillStyle = '#efe3c8'; ctx.fill(); ctx.stroke();
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.moveTo(-62, 16); ctx.bezierCurveTo(-58, -52, 58, -52, 62, 16); ctx.quadraticCurveTo(0, 34, -62, 16); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    [[-32, -22, 10], [8, -36, 13], [36, -14, 8], [-6, -10, 7]].forEach(([x, y, r]) => { ctx.beginPath(); ctx.arc(x, y, r, 0, 6.29); ctx.fill(); });
    eye(-9, 40, 4); eye(10, 40, 4);
    ctx.strokeStyle = '#5d4037'; ctx.beginPath(); ctx.arc(0, 56, 9, 0.2, 2.94); ctx.stroke();
  } else if (e.kind === 'cultist' || e.kind === 'wraith') {
    const g = ctx.createLinearGradient(0, -84, 0, 90);
    g.addColorStop(0, body); g.addColorStop(1, 'rgba(20,10,34,0.92)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(0, -84);
    ctx.bezierCurveTo(42, -60, 50, 20, 58, 88);
    for (let i = 0; i < 5; i++) ctx.lineTo(58 - (i + 0.5) * 23, 70 + (i % 2) * 14);
    ctx.lineTo(-58, 88); ctx.bezierCurveTo(-50, 20, -42, -60, 0, -84); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#120a20'; ctx.beginPath(); ctx.ellipse(0, -50, 22, 26, 0, 0, 6.29); ctx.fill();
    eye(-8, -52, 3.6); eye(8, -52, 3.6);
    if (e.kind === 'cultist') {
      ctx.strokeStyle = '#f2c14e'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 6, 17, 0, 6.29); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -12); ctx.quadraticCurveTo(10, 4, 0, 16); ctx.quadraticCurveTo(-10, 4, 0, -12); ctx.stroke(); ctx.lineWidth = 1;
    }
  } else if (e.kind === 'knight') {
    rr(-36, -34, 72, 92, 16); ctx.fill(); ctx.stroke();
    rr(-27, -88, 54, 60, 14); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#263238'; rr(-21, -64, 42, 9, 4); ctx.fill();
    eye(-10, -59, 3.2); eye(10, -59, 3.2);
    ctx.fillStyle = '#c62828'; ctx.beginPath(); ctx.moveTo(0, -88); ctx.quadraticCurveTo(34, -112, 44, -78); ctx.quadraticCurveTo(20, -84, 0, -76); ctx.fill();
    ctx.fillStyle = body;
    for (const dir of [-1, 1]) { ctx.beginPath(); ctx.arc(dir * 44, -24, 19, 0, 6.29); ctx.fill(); ctx.stroke(); }
    rr(-30, 56, 22, 34, 7); ctx.fill(); rr(10, 56, 22, 34, 7); ctx.fill();
    ctx.strokeStyle = '#cfd8dc'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(-52, 20); ctx.lineTo(-86, -46); ctx.stroke(); ctx.lineWidth = 1;
    ctx.fillStyle = '#78909c'; ctx.beginPath(); ctx.moveTo(40, -6); ctx.lineTo(84, 6); ctx.lineTo(80, 62); ctx.lineTo(58, 82); ctx.lineTo(40, 60); ctx.closePath(); ctx.fill(); ctx.stroke();
  } else if (e.kind === 'spider') {
    ctx.strokeStyle = body; ctx.lineWidth = 7; ctx.lineCap = 'round';
    for (const dir of [-1, 1]) for (let i = 0; i < 4; i++) {
      ctx.beginPath(); ctx.moveTo(dir * 26, 6 + i * 10);
      ctx.quadraticCurveTo(dir * 78, -34 + i * 22, dir * 88, 58 + i * 8); ctx.stroke();
    }
    ctx.lineWidth = 2;
    ctx.fillStyle = body;
    ctx.beginPath(); ctx.ellipse(0, 30, 42, 46, 0, 0, 6.29); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, -26, 27, 0, 6.29); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.beginPath(); ctx.moveTo(0, 2); ctx.lineTo(16, 34); ctx.lineTo(0, 66); ctx.lineTo(-16, 34); ctx.closePath(); ctx.fill();
    eye(-11, -32, 4.6); eye(11, -32, 4.6); eye(-20, -18, 3); eye(20, -18, 3);
    ctx.fillStyle = '#eceff1';
    ctx.beginPath(); ctx.moveTo(-13, -6); ctx.lineTo(-8, 10); ctx.lineTo(-3, -6); ctx.moveTo(13, -6); ctx.lineTo(8, 10); ctx.lineTo(3, -6); ctx.fill();
  } else if (e.kind === 'golem' || e.kind === 'boss') {
    const rock = (x, y, w, h) => { rr(x, y, w, h, 12); ctx.fill(); ctx.stroke(); };
    rock(-46, -30, 92, 96);            // torso
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    rr(-46, 34, 92, 32, 12); ctx.fill();
    rr(-84, 30, 34, 32, 10); ctx.fill(); rr(50, 30, 34, 32, 10); ctx.fill();
    ctx.fillStyle = body;
    rock(-30, -84, 60, 58);            // head
    rock(-84, -22, 34, 84); rock(50, -22, 34, 84);  // arms
    rock(-38, 62, 30, 30); rock(10, 62, 30, 30);    // feet
    // furnace mouth
    const fg = ctx.createRadialGradient(0, 18, 4, 0, 18, 40);
    fg.addColorStop(0, '#fff59d'); fg.addColorStop(0.5, '#ff8f00'); fg.addColorStop(1, '#bf360c');
    ctx.fillStyle = fg; rr(-27, -6, 54, 48, 10); ctx.fill();
    ctx.strokeStyle = '#3e2723'; ctx.lineWidth = 4;
    for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(i * 17, -6); ctx.lineTo(i * 17, 42); ctx.stroke(); }
    ctx.lineWidth = 2;
    eye(-13, -58, 4.6); eye(13, -58, 4.6);
    ctx.fillStyle = '#ffd54f';
    ctx.beginPath(); ctx.moveTo(-24, -84); ctx.lineTo(-14, -112); ctx.lineTo(-4, -86); ctx.moveTo(24, -84); ctx.lineTo(14, -112); ctx.lineTo(4, -86); ctx.fill();
    if (e.boss) {
      ctx.strokeStyle = '#f2c14e'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(-34, -96); ctx.lineTo(-34, -122); ctx.lineTo(-17, -104); ctx.lineTo(0, -128); ctx.lineTo(17, -104); ctx.lineTo(34, -122); ctx.lineTo(34, -96); ctx.closePath(); ctx.stroke(); ctx.lineWidth = 1;
    }
  }
  ctx.restore();
  if (e.dead) return;
  // intent bubble
  const it = intentText(e);
  const iy = e.y - (e.boss ? 228 : e.elite ? 168 : 142) + bobY;
  rr(e.x - 52, iy - 21, 104, 42, 12);
  ctx.fillStyle = 'rgba(10,6,20,0.9)'; ctx.fill();
  ctx.strokeStyle = it.color; ctx.lineWidth = 2; ctx.stroke(); ctx.lineWidth = 1;
  text('INTENT', e.x, iy - 12, 10, '#b8aed6', 'center', '800');
  text(`${it.icon} ${it.label}`, e.x, iy + 9, 19, it.color, 'center', '900');
  // name + hp bar
  const bw = e.boss ? 240 : 170, by = e.y + (e.boss ? 136 : 96);
  text(e.name, e.x, by - 16, e.boss ? 19 : 16, '#fff8e1', 'center', '800');
  rr(e.x - bw / 2, by - 5, bw, 19, 7); ctx.fillStyle = '#2a1220'; ctx.fill();
  rr(e.x - bw / 2, by - 5, bw * Math.max(0, e.hp / e.maxHp), 19, 7); ctx.fillStyle = '#c62828'; ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; rr(e.x - bw / 2, by - 5, bw, 19, 7); ctx.stroke();
  text(`${Math.max(0, e.hp)} / ${e.maxHp}`, e.x, by + 5, 14, '#fff', 'center', '800');
  // status chips
  const chips = [];
  if (e.block) chips.push([`🛡 ${e.block}`, '#90caf9']);
  if (e.str) chips.push([`STR ${e.str}`, '#ffcc80']);
  if (e.weak) chips.push([`WEAK ${e.weak}`, '#b39ddb']);
  if (e.vuln) chips.push([`VULN ${e.vuln}`, '#ce93d8']);
  if (e.poison) chips.push([`☠ ${e.poison}`, '#a5d6a7']);
  let cx = e.x - chips.length * 38;
  chips.forEach(([label, color]) => {
    rr(cx, by + 20, 70, 22, 7); ctx.fillStyle = 'rgba(10,6,20,0.88)'; ctx.fill();
    ctx.strokeStyle = color; ctx.stroke();
    text(label, cx + 35, by + 32, 13, color, 'center', '800');
    cx += 76;
  });
}

// ---------- screens ----------
function drawTitle(t) {
  drawBackground(t);
  drawHero(300, 420, 1.55, 0, 0);
  const demo = makeEnemy('boss', 14); demo.x = 990; demo.y = 400; rollIntent(demo);
  drawEnemyFigure(demo, t);
  text('EMBERDECK', 640, 128, 92, '#f2c14e', 'center', '900');
  text('— Climb of the Hollow Furnace —', 640, 190, 27, '#e8dcc3', 'center', '600');
  wrap('A roguelike deckbuilder. Cross fifteen floors of monster rooms, elites, shops, campfires and strange events. ' +
    'Build your deck card by card, read every enemy intent, spend your energy wisely — and face the Furnace at the top.',
    640, 246, 760, 19, '#cfc4e8', 1.45);
  drawButton(490, 372, 300, 62, '▶  BEGIN THE CLIMB', { primary: true, size: 23 });
  drawButton(490, 452, 300, 50, 'HOW TO PLAY  (H)');
  text(`Seed ${seed} · Click or press Enter to start · Keyboard + mouse · Works offline`, 640, 548, 16, '#8f86ad');
  // starter deck preview
  text('YOUR STARTING DECK', 640, 596, 14, '#b8aed6', 'center', '800');
  ['slash', 'guard', 'kindle', 'twin'].forEach((id, i) => drawCard({ id, up: false }, 470 + i * 115, 668, 82, { rot: (i - 1.5) * 0.05 }));
}
function mapNodePos(f, node) {
  return { x: 150 + node.x * 980, y: 648 - f * 38.5 };
}
function drawMap(t) {
  drawBackground(t);
  drawTopBar();
  text('THE CLIMB — choose your next room', 640, 82, 26, '#f2c14e', 'center', '800');
  // edges
  for (let f = 0; f < FLOORS - 1; f++) {
    G.map[f].forEach((node, j) => {
      const a = mapNodePos(f, node);
      node.next.forEach(nj => {
        const b = mapNodePos(f + 1, G.map[f + 1][nj]);
        const live = G.floor === f && G.node === node;
        ctx.strokeStyle = live ? 'rgba(255,213,79,0.95)' : 'rgba(184,174,214,0.32)';
        ctx.lineWidth = live ? 3.4 : 1.6;
        ctx.setLineDash(live ? [] : [5, 6]);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        ctx.setLineDash([]);
      });
    });
  }
  ctx.lineWidth = 1;
  for (let f = 0; f < FLOORS; f++) {
    text(String(f + 1), 92, mapNodePos(f, G.map[f][0]).y, 14, f === G.floor + 1 ? '#ffd54f' : '#6f6591', 'center', '800');
    G.map[f].forEach((node, j) => {
      const p = mapNodePos(f, node), st = NODE_STYLE[node.type];
      const can = reachable(f, j);
      const here = G.floor === f && G.node === node;
      const hover = can && Math.hypot(G.mouse.x - p.x, G.mouse.y - p.y) < 30;
      const r = node.type === 'boss' ? 23 : 16.5;
      if (can) {
        const pulse = 1 + Math.sin(t * 4) * 0.14;
        ctx.beginPath(); ctx.arc(p.x, p.y, r * pulse + 7, 0, 6.29);
        ctx.strokeStyle = 'rgba(255,213,79,0.85)'; ctx.lineWidth = 2.6; ctx.stroke(); ctx.lineWidth = 1;
      }
      ctx.beginPath(); ctx.arc(p.x, p.y, r + (hover ? 4 : 0), 0, 6.29);
      const g = ctx.createRadialGradient(p.x - 6, p.y - 8, 3, p.x, p.y, r + 4);
      g.addColorStop(0, here ? '#ffd54f' : node.done ? '#4a4266' : st.color);
      g.addColorStop(1, '#17102a');
      ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = here ? '#fff59d' : can ? '#ffd54f' : 'rgba(184,174,214,0.5)';
      ctx.lineWidth = here || can ? 2.6 : 1.4; ctx.stroke(); ctx.lineWidth = 1;
      text(st.icon, p.x, p.y + 1, node.type === 'boss' ? 24 : 18, node.done && !here ? '#8f86ad' : '#fff');
      if (can || hover || node.type === 'boss') text(st.label, p.x, p.y + r + 13, 13, can ? '#ffd54f' : '#b8aed6', 'center', '800');
      if (can) text(String(j + 1), p.x + r + 2, p.y - r - 2, 13, '#fff59d', 'center', '900');
    });
  }
  if (G.floor >= 0 && G.node) {
    const p = mapNodePos(G.floor, G.node);
    text('YOU', p.x, p.y - 34, 13, '#fff59d', 'center', '900');
  }
  // legend
  const legend = [['⚔', 'Monster'], ['☠', 'Elite: relic'], ['🛒', 'Shop'], ['🔥', 'Campfire'], ['?', 'Event'], ['♛', 'Boss: ends run']];
  legend.forEach(([icon, label], i) => {
    const x = 205 + i * 175;
    text(`${icon} ${label}`, x, 700, 15, '#cfc4e8');
  });
  drawMessage();
}
function handLayout() {
  const c = G.combat, n = c.hand.length;
  const w = n > 7 ? 128 : 148;
  const spread = Math.min(126, 900 / Math.max(1, n));
  const startX = 675 - (spread * (n - 1)) / 2;
  return c.hand.map((card, i) => {
    const hover = G.hover === i || G.selected === i;
    return { card, i, x: startX + i * spread, y: hover ? 512 : 566, w: hover ? w * 1.14 : w, rot: (i - (n - 1) / 2) * 0.045 };
  });
}
function drawCombat(t) {
  const c = G.combat;
  drawBackground(t, c.enemies.some(e => e.boss && !e.dead) ? 0.05 : 0);
  // arena floor
  ctx.fillStyle = 'rgba(12,7,22,0.55)';
  ctx.beginPath(); ctx.ellipse(640, 492, 620, 66, 0, 0, 6.29); ctx.fill();
  ctx.strokeStyle = 'rgba(242,193,78,0.25)'; ctx.stroke();
  drawTopBar();
  // hero
  drawHero(270, 345, 1.12, c.heroFlash, c.heroLunge);
  text('THE EMBER WARDEN', 242, 462, 15, '#fff8e1', 'center', '800');
  rr(185, 474, 170, 19, 7); ctx.fillStyle = '#2a1220'; ctx.fill();
  rr(185, 474, 170 * Math.max(0, G.hp / G.maxHp), 19, 7); ctx.fillStyle = '#d64550'; ctx.fill();
  text(`${G.hp} / ${G.maxHp} HP`, 270, 484, 14, '#fff', 'center', '800');
  const heroChips = [];
  if (c.block) heroChips.push([`🛡 BLOCK ${c.block}`, '#90caf9']);
  if (c.str) heroChips.push([`STR ${c.str}`, '#ffcc80']);
  if (c.dex) heroChips.push([`DEX ${c.dex}`, '#a5d6a7']);
  if (c.weak) heroChips.push([`WEAK ${c.weak}`, '#b39ddb']);
  if (c.vuln) heroChips.push([`VULN ${c.vuln}`, '#ce93d8']);
  if (c.poison) heroChips.push([`☠ ${c.poison}`, '#a5d6a7']);
  heroChips.forEach(([label, color], i) => {
    const x = 132 + (i % 3) * 98, y = 502 + Math.floor(i / 3) * 27;
    rr(x, y, 92, 23, 7); ctx.fillStyle = 'rgba(10,6,20,0.88)'; ctx.fill();
    ctx.strokeStyle = color; ctx.stroke();
    text(label, x + 46, y + 12, 13, color, 'center', '800');
  });
  // enemies
  c.enemies.forEach(e => drawEnemyFigure(e, t));
  if (G.selected >= 0) {
    text('Choose a target — click an enemy, or press its number', 640, 104, 21, '#fff59d', 'center', '800');
    c.enemies.forEach((e, i) => { if (!e.dead) text(String(i + 1), e.x, e.y - 88, 26, '#fff59d', 'center', '900'); });
  }
  // energy orb
  const ex = 108, ey = 612;
  const eg = ctx.createRadialGradient(ex - 12, ey - 14, 4, ex, ey, 52);
  eg.addColorStop(0, '#fff9c4'); eg.addColorStop(0.5, '#ffb300'); eg.addColorStop(1, '#e65100');
  ctx.beginPath(); ctx.arc(ex, ey, 50, 0, 6.29); ctx.fillStyle = eg; ctx.fill();
  ctx.strokeStyle = '#6d4c00'; ctx.lineWidth = 3; ctx.stroke(); ctx.lineWidth = 1;
  text(`${c.energy}/${c.maxEnergy}`, ex, ey - 4, 30, '#2a1503', 'center', '900');
  text('ENERGY', ex, ey + 22, 13, '#4e260e', 'center', '900');
  // piles
  const pile = (x, label, count, color) => {
    rr(x - 34, 640, 68, 62, 9); ctx.fillStyle = '#241740'; ctx.fill();
    ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke(); ctx.lineWidth = 1;
    text('🂠', x, 664, 26);
    text(String(count), x, 690, 16, '#fff', 'center', '900');
    text(label, x, 622, 12, color, 'center', '800');
  };
  pile(216, 'DRAW PILE', c.draw.length, '#7fd4a8');
  pile(1064, 'DISCARD', c.discard.length, '#b388ff');
  if (c.exhaust.length) pile(1148, 'EXHAUST', c.exhaust.length, '#8f86ad');
  // hand
  const layout = handLayout();
  layout.forEach(({ card, i, x, y, w, rot }) => {
    const affordable = cardCost(card) <= c.energy || cardDef(card).xCost;
    drawCard(card, x, y, w, { rot, selected: G.selected === i, dim: !affordable || c.phase !== 'player', cost: cardCost(card) });
    text(String(i + 1), x, y - w * 0.82, 15, '#fff59d', 'center', '900');
  });
  // end turn + turn banner
  drawButton(1092, 508, 164, 58, c.phase === 'player' ? 'END TURN ▸' : 'ENEMY TURN…',
    { primary: c.phase === 'player', disabled: c.phase !== 'player', size: 19 });
  text(`Turn ${c.turn} · E = end turn`, 1174, 584, 14, '#b8aed6');
  // combat log
  rr(18, 66, 330, 24 + c.log.length * 21, 10); ctx.fillStyle = 'rgba(8,5,16,0.72)'; ctx.fill();
  ctx.strokeStyle = 'rgba(184,174,214,0.35)'; ctx.stroke();
  c.log.forEach((line, i) => text(line, 32, 84 + i * 21, 14.5, i === c.log.length - 1 ? '#f5efe6' : '#9d94bd', 'left'));
  drawMessage();
}
function drawReward(t) {
  drawBackground(t); drawTopBar();
  const r = G.reward;
  text('VICTORY!', 640, 116, 54, '#f2c14e', 'center', '900');
  text(`+${r.gold} gold${r.potion ? ` · found a ${POTIONS[r.potion].name}` : ''}`, 640, 162, 21, '#ffd54f');
  if (r.relic && !G.relics.includes(r.relic)) {
    rr(440, 186, 400, 58, 12); ctx.fillStyle = 'rgba(61,43,18,0.9)'; ctx.fill();
    ctx.strokeStyle = '#f2c14e'; ctx.lineWidth = 2; ctx.stroke(); ctx.lineWidth = 1;
    text(`${RELICS[r.relic].icon} Relic: ${RELICS[r.relic].name}`, 640, 206, 20, '#fff8e1', 'center', '800');
    text(RELICS[r.relic].text, 640, 230, 15, '#e8dcc3');
  }
  text('Choose 1 card to add to your deck', 640, 282, 23, '#f5efe6', 'center', '800');
  r.cards.forEach((card, i) => {
    const x = 390 + i * 250, hover = Math.abs(G.mouse.x - x) < 95 && Math.abs(G.mouse.y - 440) < 135;
    drawCard(card, x, hover ? 428 : 442, hover ? 196 : 182, {});
    text(String(i + 1), x, 592, 17, '#fff59d', 'center', '900');
  });
  drawButton(520, 622, 240, 52, 'SKIP CARD ▸');
  drawMessage();
}
function drawShop(t) {
  drawBackground(t); drawTopBar();
  const s = G.shop;
  text('🛒 THE WANDERING MERCHANT', 640, 104, 36, '#f2c14e', 'center', '900');
  text(`You carry 🪙 ${G.gold} gold`, 640, 142, 19, '#ffd54f');
  s.cards.forEach((item, i) => {
    const x = 240 + i * 210;
    if (!item.card) { text('SOLD', x, 330, 24, '#8f86ad', 'center', '900'); return; }
    const hover = Math.abs(G.mouse.x - x) < 85 && Math.abs(G.mouse.y - 330) < 125;
    drawCard(item.card, x, hover ? 318 : 330, hover ? 168 : 158, { dim: G.gold < item.price });
    drawButton(x - 62, 462, 124, 42, `🪙 ${item.price}`, { disabled: G.gold < item.price, size: 18 });
  });
  // relic / potion / remove row
  const box = (x, title, body, price, disabled) => {
    rr(x - 130, 528, 260, 104, 12); ctx.fillStyle = 'rgba(23,16,42,0.92)'; ctx.fill();
    ctx.strokeStyle = '#f2c14e'; ctx.stroke();
    text(title, x, 552, 18, '#fff8e1', 'center', '800');
    wrap(body, x, 580, 238, 14.5, '#cfc4e8', 1.3);
    drawButton(x - 62, 640, 124, 38, price, { disabled, size: 16 });
  };
  if (s.relic) box(240, `${RELICS[s.relic.id].icon} ${RELICS[s.relic.id].name}`, RELICS[s.relic.id].text, `🪙 ${s.relic.price}`, G.gold < s.relic.price);
  else box(240, 'Relic sold', 'The merchant shrugs.', '—', true);
  if (s.potion) box(540, `${POTIONS[s.potion.id].icon} ${POTIONS[s.potion.id].name}`, POTIONS[s.potion.id].text, `🪙 ${s.potion.price}`, G.gold < s.potion.price || G.potions.length >= 3);
  else box(540, 'Potion sold', 'Empty shelf.', '—', true);
  box(840, '✂ Card Removal', 'Remove one card from your deck forever. A thinner deck draws its best cards more often.',
    s.removed ? 'DONE' : `🪙 ${s.removePrice}`, s.removed || G.gold < s.removePrice);
  drawButton(1020, 552, 200, 64, 'LEAVE ▸', { primary: true, size: 21 });
  drawMessage();
}
function drawRest(t) {
  drawBackground(t); drawTopBar();
  text('🔥 CAMPFIRE', 640, 120, 44, '#f2c14e', 'center', '900');
  // fire
  const fx = 640, fy = 330;
  const fg = ctx.createRadialGradient(fx, fy, 6, fx, fy, 190);
  fg.addColorStop(0, 'rgba(255,200,110,0.75)'); fg.addColorStop(1, 'rgba(255,120,40,0)');
  ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(fx, fy, 190, 0, 6.29); ctx.fill();
  for (let i = 0; i < 5; i++) {
    const sway = Math.sin(t * 6 + i * 1.7) * 9;
    ctx.fillStyle = ['#ff6d00', '#ff9100', '#ffb300', '#ffd54f', '#fff59d'][i];
    ctx.beginPath();
    ctx.moveTo(fx - 44 + i * 20, fy + 66);
    ctx.quadraticCurveTo(fx - 30 + i * 16 + sway, fy - 30 - i * 6, fx - 6 + i * 8 + sway * 1.6, fy - 96 + Math.abs(i - 2) * 22);
    ctx.quadraticCurveTo(fx + 16 + i * 6, fy - 26, fx + 6 + i * 18, fy + 66);
    ctx.closePath(); ctx.fill();
  }
  ctx.strokeStyle = '#5d4037'; ctx.lineWidth = 13; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(fx - 78, fy + 82); ctx.lineTo(fx + 70, fy + 62); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(fx + 78, fy + 84); ctx.lineTo(fx - 64, fy + 60); ctx.stroke();
  ctx.lineWidth = 1;
  drawHero(330, 356, 1.15, 0, 0);
  wrap('The climb pauses. Mend your wounds, or spend the quiet hours forging one card into something greater.',
    640, 452, 720, 19, '#e8dcc3', 1.45);
  drawButton(330, 520, 280, 66, `😴 REST — heal ${Math.floor(G.maxHp * 0.3)} HP`, { primary: true, size: 20 });
  drawButton(670, 520, 280, 66, '⚒ FORGE — upgrade a card', { size: 20 });
  drawMessage();
}
function drawEvent(t) {
  drawBackground(t); drawTopBar();
  const ev = G.event;
  rr(290, 96, 700, 470, 18); ctx.fillStyle = 'rgba(18,11,34,0.94)'; ctx.fill();
  ctx.strokeStyle = '#b388ff'; ctx.lineWidth = 2.4; ctx.stroke(); ctx.lineWidth = 1;
  text(ev.art, 640, 176, 72);
  text(ev.title, 640, 240, 36, '#e1bee7', 'center', '900');
  wrap(ev.text, 640, 292, 600, 19, '#e8dcc3', 1.45);
  if (ev.result) {
    wrap(ev.result, 640, 392, 600, 21, '#ffd54f', 1.45);
    drawButton(520, 470, 240, 56, 'CONTINUE ▸', { primary: true, size: 20 });
  } else {
    ev.choices.forEach((ch, i) => drawButton(390, 372 + i * 64, 500, 52, `${i + 1}.  ${ch.label}`, { size: 18 }));
  }
  drawMessage();
}
function drawEnd(t, won) {
  drawBackground(t, won ? 0.04 : 0);
  if (won) { drawHero(640, 330, 1.5, 0, 0); }
  else {
    const boss = makeEnemy('boss', 14); boss.x = 640; boss.y = 320; rollIntent(boss);
    drawEnemyFigure(boss, t);
  }
  text(won ? 'THE FURNACE GOES DARK' : 'THE EMBER FADES…', 640, 118, 52, won ? '#f2c14e' : '#ef9a9a', 'center', '900');
  wrap(won
    ? 'You climbed all fifteen floors, built a deck from ash and nerve, and silenced the Hollow Furnace. The spire cools. Dawn, at last.'
    : `Your climb ends on floor ${G.floor + 1} of ${FLOORS}. The Furnace keeps your cards — but every run teaches the next.`,
    640, 176, 780, 20, '#e8dcc3', 1.5);
  const rows = [
    ['Floors climbed', `${G.floor + 1} / ${FLOORS}`], ['Rooms visited', G.stats.rooms],
    ['Enemies slain', G.stats.kills], ['Cards played', G.stats.cardsPlayed],
    ['Final deck size', G.deck.length], ['Relics held', G.relics.length],
    ['Gold earned', G.stats.goldEarned], ['Seed', seed],
  ];
  rr(440, 440, 400, 196, 14); ctx.fillStyle = 'rgba(10,6,20,0.85)'; ctx.fill();
  ctx.strokeStyle = '#f2c14e'; ctx.stroke();
  rows.forEach(([k, v], i) => {
    const x = 470 + (i % 2) * 200, y = 470 + Math.floor(i / 2) * 44;
    text(k, x, y - 9, 13, '#b8aed6', 'left', '800');
    text(String(v), x, y + 13, 21, '#fff8e1', 'left', '900');
  });
  drawButton(490, 652, 300, 52, '↻  NEW RUN  (Enter)', { primary: true, size: 20 });
}
function drawDeckOverlay() {
  ctx.fillStyle = 'rgba(5,3,12,0.88)'; ctx.fillRect(0, 0, W, H);
  text(`YOUR DECK — ${G.deck.length} cards`, 640, 52, 32, '#f2c14e', 'center', '900');
  text(G.pendingUpgrade ? 'Choose a card to UPGRADE' : G.pendingRemove ? 'Choose a card to REMOVE forever' : 'Click a card for details · Esc / D to close',
    640, 88, 17, '#cfc4e8');
  const sorted = [...G.deck].sort((a, b) => CARDS[a.id].name.localeCompare(CARDS[b.id].name));
  const perRow = 8, w = 128;
  sorted.forEach((card, i) => {
    const x = 640 + ((i % perRow) - (perRow - 1) / 2) * 142;
    const y = 222 + Math.floor(i / perRow) * 196;
    const hover = Math.abs(G.mouse.x - x) < 64 && Math.abs(G.mouse.y - y) < 92;
    drawCard(card, x, y, hover ? w * 1.12 : w, { selected: hover && (G.pendingUpgrade || G.pendingRemove) });
  });
}
function drawHelp() {
  ctx.fillStyle = 'rgba(5,3,12,0.9)'; ctx.fillRect(0, 0, W, H);
  rr(240, 60, 800, 600, 18); ctx.fillStyle = '#17102a'; ctx.fill();
  ctx.strokeStyle = '#f2c14e'; ctx.lineWidth = 2.4; ctx.stroke(); ctx.lineWidth = 1;
  text('HOW TO PLAY EMBERDECK', 640, 108, 34, '#f2c14e', 'center', '900');
  const lines = [
    ['🗺  THE MAP', 'Climb 15 floors. Click a glowing room (or press its number). Monsters pay gold and a card choice; elites guard relics; shops sell cards, relics and potions and can remove a card; campfires heal or upgrade; ? rooms are gambles. The boss on floor 15 ends the run.'],
    ['🂠  COMBAT', 'Each turn: 3 Energy, draw 5 cards. Click a card (or press 1–9) to play it; attacks ask for a target when several enemies stand. E or END TURN passes — then enemies act on the INTENT shown above them: ⚔ attack, 🛡 block, ⬆ buff, ☠ poison, ⬇ debuff. Block soaks damage and fades each turn.'],
    ['✦  STATUSES', 'Strength adds damage; Dexterity adds Block. Weak cuts attack damage 25%; Vulnerable makes its bearer take 50% more; Poison ticks down at turn\'s end. Powers last the whole fight; Exhaust cards leave until next combat.'],
    ['🏆  BUILDING', 'A thin, focused deck beats a fat one. Upgrade your best cards, remove weak starters, hunt relics from elites, and save potions for the Furnace. Death is permanent — but the seed is shown, and every run is a new climb.'],
    ['⌨  KEYS', '1–9 play cards / pick rooms · E end turn · D deck · H help · M mute · Esc close / cancel'],
  ];
  let y = 158;
  lines.forEach(([head, body]) => {
    text(head, 290, y, 19, '#ffd54f', 'left', '900');
    y = wrap(body, 640, y + 30, 700, 16.5, '#e8dcc3', 1.4) + 44;
  });
  drawButton(520, 596, 240, 48, 'CLOSE  (Esc)', { primary: true });
}
function drawMessage() {
  if (G.messageT <= 0 || !G.message) return;
  ctx.font = '700 17px Georgia, serif';
  const w = Math.min(980, ctx.measureText(G.message).width + 40);
  rr(640 - w / 2, 644, w, 38, 12);
  ctx.fillStyle = 'rgba(10,6,20,0.92)'; ctx.fill();
  ctx.strokeStyle = 'rgba(242,193,78,0.7)'; ctx.stroke();
  text(G.message, 640, 664, 17, '#fff8e1');
}
function drawFx(dt) {
  G.particles = G.particles.filter(p => (p.t += dt) < p.life);
  G.particles.forEach(p => {
    p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 320 * dt;
    ctx.globalAlpha = 1 - p.t / p.life;
    ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.29); ctx.fill();
  });
  ctx.globalAlpha = 1;
  G.floaters = G.floaters.filter(f => (f.t += dt) < 1.25);
  G.floaters.forEach(f => {
    ctx.globalAlpha = Math.max(0, 1 - f.t / 1.25);
    text(f.text, f.x, f.y - f.t * 56, f.size, f.color, 'center', '900');
  });
  ctx.globalAlpha = 1;
}

// ---------- input ----------
function toGame(ev) {
  const r = canvas.getBoundingClientRect();
  const px = (ev.clientX - r.left) * devicePixelRatio, py = (ev.clientY - r.top) * devicePixelRatio;
  return { x: (px - offX) / scale, y: (py - offY) / scale };
}
canvas.addEventListener('mousemove', ev => {
  G.mouse = toGame(ev);
  G.hover = -1;
  if (G.screen === 'combat' && !G.overlay) {
    handLayout().forEach(({ i, x, y, w }) => {
      if (Math.abs(G.mouse.x - x) < w / 2 && Math.abs(G.mouse.y - 566) < 105) G.hover = i;
    });
  }
});
canvas.addEventListener('click', ev => {
  audio();
  const { x, y } = toGame(ev);
  G.mouse = { x, y };
  handleClick(x, y);
});
function inBox(x, y, bx, by, bw, bh) { return x > bx && x < bx + bw && y > by && y < by + bh; }
function handleClick(x, y) {
  // potion slots (top bar)
  if (G.screen !== 'title') {
    for (let i = 0; i < 3; i++) {
      if (inBox(x, y, 1112 + i * 46, 9, 36, 36) && G.potions[i]) { usePotion(i); return; }
    }
  }
  if (G.overlay === 'help') { if (inBox(x, y, 520, 596, 240, 48)) G.overlay = null; return; }
  if (G.overlay === 'deck') {
    if (G.pendingUpgrade || G.pendingRemove) {
      const sorted = [...G.deck].sort((a, b) => CARDS[a.id].name.localeCompare(CARDS[b.id].name));
      const perRow = 8;
      for (let i = 0; i < sorted.length; i++) {
        const cx = 640 + ((i % perRow) - (perRow - 1) / 2) * 142;
        const cy = 222 + Math.floor(i / perRow) * 196;
        if (Math.abs(x - cx) < 64 && Math.abs(y - cy) < 92) {
          const card = sorted[i];
          if (G.pendingUpgrade) {
            if (card.up) { say('Already upgraded — pick another.'); return; }
            card.up = true; G.pendingUpgrade = false; G.overlay = null;
            say(`${CARDS[card.id].name}+ forged!`); sfx.gold(); backToMap();
          } else {
            G.deck.splice(G.deck.indexOf(card), 1);
            G.pendingRemove = false; G.overlay = null;
            say(`${CARDS[card.id].name} removed from your deck.`); sfx.click();
          }
          return;
        }
      }
    }
    if (y < 100) G.overlay = null;
    return;
  }
  if (G.screen === 'title') {
    if (inBox(x, y, 490, 372, 300, 62)) { G.screen = 'map'; sfx.click(); say('Choose a room on floor 1 to begin.'); }
    else if (inBox(x, y, 490, 452, 300, 50)) G.overlay = 'help';
    return;
  }
  if (G.screen === 'map') {
    for (let f = 0; f < FLOORS; f++) {
      for (let j = 0; j < G.map[f].length; j++) {
        if (!reachable(f, j)) continue;
        const p = mapNodePos(f, G.map[f][j]);
        if (Math.hypot(x - p.x, y - p.y) < 34) { sfx.click(); enterNode(f, j); return; }
      }
    }
    return;
  }
  if (G.screen === 'combat') {
    const c = G.combat;
    if (inBox(x, y, 1092, 508, 164, 58)) { endTurn(); return; }
    // enemy target?
    for (let i = 0; i < c.enemies.length; i++) {
      const e = c.enemies[i];
      if (!e.dead && Math.hypot(x - e.x, y - e.y) < (e.boss ? 150 : 105)) {
        if (G.selected >= 0) playCard(G.selected, i);
        else say(`${e.name}: ${e.hp} HP. Intent ${intentText(e).icon} ${intentText(e).label}. Select a card first.`);
        return;
      }
    }
    const layout = handLayout();
    for (let k = layout.length - 1; k >= 0; k--) {
      const { card, i, x: cx, w } = layout[k];
      if (Math.abs(x - cx) < w / 2 && Math.abs(y - 566) < 108) {
        const alive = c.enemies.filter(e => !e.dead);
        if (needsTarget(card) && alive.length > 1) { G.selected = G.selected === i ? -1 : i; sfx.click(); }
        else playCard(i);
        return;
      }
    }
    G.selected = -1;
    return;
  }
  if (G.screen === 'reward') {
    const r = G.reward;
    for (let i = 0; i < 3; i++) {
      const cx = 390 + i * 250;
      if (Math.abs(x - cx) < 98 && Math.abs(y - 442) < 138) {
        G.deck.push(r.cards[i]);
        if (r.relic) gainRelic(r.relic);
        if (r.potion && G.potions.length < 3) G.potions.push(r.potion);
        say(`${CARDS[r.cards[i].id].name} added to your deck (${G.deck.length} cards).`);
        sfx.gold(); backToMap(); return;
      }
    }
    if (inBox(x, y, 520, 622, 240, 52)) {
      if (r.relic) gainRelic(r.relic);
      if (r.potion && G.potions.length < 3) G.potions.push(r.potion);
      backToMap();
    }
    return;
  }
  if (G.screen === 'shop') {
    const s = G.shop;
    s.cards.forEach((item, i) => {
      const cx = 240 + i * 210;
      if (item.card && inBox(x, y, cx - 62, 462, 124, 42) && G.gold >= item.price) {
        G.gold -= item.price; G.deck.push(item.card);
        say(`Bought ${CARDS[item.card.id].name}. Deck: ${G.deck.length} cards.`); sfx.gold();
        item.card = null;
      }
    });
    if (s.relic && inBox(x, y, 178, 640, 124, 38) && G.gold >= s.relic.price) {
      G.gold -= s.relic.price; gainRelic(s.relic.id); s.relic = null; return;
    }
    if (s.potion && inBox(x, y, 478, 640, 124, 38) && G.gold >= s.potion.price && G.potions.length < 3) {
      G.gold -= s.potion.price; G.potions.push(s.potion.id);
      say(`Bought a ${POTIONS[s.potion.id].name}.`); sfx.gold(); s.potion = null; return;
    }
    if (!s.removed && inBox(x, y, 778, 640, 124, 38) && G.gold >= s.removePrice) {
      G.gold -= s.removePrice; s.removed = true;
      G.pendingRemove = true; G.overlay = 'deck';
      say('Choose a card to remove forever.'); return;
    }
    if (inBox(x, y, 1020, 552, 200, 64)) backToMap();
    return;
  }
  if (G.screen === 'rest') {
    if (inBox(x, y, 330, 520, 280, 66)) {
      const heal = Math.floor(G.maxHp * 0.3);
      G.hp = Math.min(G.maxHp, G.hp + heal);
      say(`You rest and recover ${heal} HP.`); sfx.heal(); backToMap();
    } else if (inBox(x, y, 670, 520, 280, 66)) {
      G.pendingUpgrade = true; G.overlay = 'deck';
      say('Choose a card to upgrade.');
    }
    return;
  }
  if (G.screen === 'event') {
    const ev = G.event;
    if (ev.result) { if (inBox(x, y, 520, 470, 240, 56)) backToMap(); return; }
    ev.choices.forEach((ch, i) => {
      if (inBox(x, y, 390, 372 + i * 64, 500, 52)) {
        ev.result = ch.fn(); sfx.click();
      }
    });
    return;
  }
  if (G.screen === 'win' || G.screen === 'lose') {
    if (inBox(x, y, 490, 652, 300, 52)) restart();
  }
}
function restart() {
  seed = (Math.random() * 1e9) | 0;
  newRun();
  G.screen = 'map';
  say('A new climb begins. Choose a room on floor 1.');
}
addEventListener('keydown', ev => {
  const k = ev.key.toLowerCase();
  if (k === 'm') { muted = !muted; say(muted ? 'Sound off.' : 'Sound on.'); return; }
  if (k === 'h') { G.overlay = G.overlay === 'help' ? null : 'help'; return; }
  if (k === 'd' && G.screen !== 'title') {
    if (!G.pendingUpgrade && !G.pendingRemove) G.overlay = G.overlay === 'deck' ? null : 'deck';
    return;
  }
  if (k === 'escape') {
    if (G.overlay && !G.pendingUpgrade && !G.pendingRemove) G.overlay = null;
    G.selected = -1;
    return;
  }
  if (G.overlay) return;
  if (G.screen === 'title' && (k === 'enter' || k === ' ')) { G.screen = 'map'; say('Choose a room on floor 1 to begin.'); return; }
  if ((G.screen === 'win' || G.screen === 'lose') && k === 'enter') { restart(); return; }
  const num = parseInt(k, 10);
  if (G.screen === 'map' && num >= 1) {
    const f = G.floor + 1;
    if (f < FLOORS && G.map[f][num - 1] && reachable(f, num - 1)) enterNode(f, num - 1);
    return;
  }
  if (G.screen === 'combat') {
    if (k === 'e' || k === 'enter') { endTurn(); return; }
    if (num >= 1) {
      const c = G.combat;
      if (G.selected >= 0 && c.enemies[num - 1] && !c.enemies[num - 1].dead) { playCard(G.selected, num - 1); return; }
      const card = c.hand[num - 1];
      if (card) {
        const alive = c.enemies.filter(e => !e.dead);
        if (needsTarget(card) && alive.length > 1) G.selected = num - 1;
        else playCard(num - 1);
      }
    }
    return;
  }
  if (G.screen === 'reward' && num >= 1 && num <= 3) {
    const r = G.reward;
    G.deck.push(r.cards[num - 1]);
    if (r.relic) gainRelic(r.relic);
    if (r.potion && G.potions.length < 3) G.potions.push(r.potion);
    backToMap();
    return;
  }
  if (G.screen === 'event' && !G.event.result && num >= 1 && num <= G.event.choices.length) {
    G.event.result = G.event.choices[num - 1].fn();
  }
});

// ---------- screenshot staging (?shot=…) ----------
function stageShot(name) {
  newRun();
  if (name === 'title') { G.screen = 'title'; return; }
  // a believable mid-run state
  G.hp = 54; G.gold = 137;
  G.deck.push({ id: 'sweep', up: false }, { id: 'flex', up: true }, { id: 'venom', up: false }, { id: 'shrug', up: false });
  G.relics = ['emberHeart', 'whetstone', 'lens'];
  G.potions = ['heal', 'power'];
  if (name === 'map') {
    G.floor = 5;
    G.node = G.map[5][0];
    for (let f = 0; f <= 5; f++) G.map[f][0].done = true;
    G.screen = 'map';
    say('Floor 6 cleared. The elite above guards a relic — or take the campfire.');
    return;
  }
  if (name === 'reward') {
    G.floor = 6; G.node = G.map[6][0];
    G.reward = { gold: 48, cards: [{ id: 'barrage', up: false }, { id: 'immolate', up: false }, { id: 'footwork', up: false }],
      relic: 'phoenix', potion: 'swift', takenCard: false };
    G.screen = 'reward';
    return;
  }
  // combat / boss
  G.floor = name === 'boss' ? 14 : 7;
  G.node = G.map[G.floor][0];
  startCombat(name === 'boss' ? 'boss' : 'elite');
  const c = G.combat;
  if (name === 'boss') {
    G.hp = 47;
    c.enemies[0].hp = 121; c.enemies[0].intent = ['attack', 24]; c.enemies[0].vuln = 2; c.enemies[0].poison = 5;
    c.hand = [{ id: 'immolate', up: false }, { id: 'slash', up: true }, { id: 'guard', up: false }, { id: 'flex', up: true }, { id: 'venom', up: false }];
    c.block = 11; c.str = 3; c.turn = 6;
    c.log = ['THE HOLLOW FURNACE attacks for 18.', 'You play Cinder Guard+.', '— Turn 6 —'];
    say('Intent: ⚔ 24 damage! Block with Cinder Guard, or finish it first.');
  } else {
    const brute = makeEnemy('elite1', 7);
    brute.x = 900; brute.y = 335; brute.intent = ['attack', 16];
    c.enemies = [brute];
    c.enemies[0].hp = 58; c.enemies[0].vuln = 1;
    c.hand = [{ id: 'twin', up: false }, { id: 'shrug', up: false }, { id: 'kindle', up: false }, { id: 'sweep', up: false }, { id: 'guard', up: true }];
    c.block = 5; c.str = 2; c.turn = 3;
    c.log = ['Magma Brute grows stronger (+3 Str).', 'You play Ember Slash.', '— Turn 3 —'];
    say('Elite fight! Its intent says 16 damage — your hand can answer.');
  }
  G.hover = 2;
}

// ---------- main loop ----------
newRun();
const shot = params.get('shot');
if (shot) stageShot(shot);
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  G.time += dt;
  if (G.messageT > 0) G.messageT -= dt;
  if (G.combat) {
    G.combat.heroFlash = Math.max(0, G.combat.heroFlash - dt * 3);
    G.combat.heroLunge = Math.max(0, G.combat.heroLunge - dt * 4);
    G.combat.enemies.forEach(e => { e.flash = Math.max(0, e.flash - dt * 3); e.lunge = Math.max(0, e.lunge - dt * 4); });
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#0b0710'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  const shX = G.shake > 0 ? (Math.random() - 0.5) * G.shake : 0;
  const shY = G.shake > 0 ? (Math.random() - 0.5) * G.shake : 0;
  G.shake = Math.max(0, G.shake - dt * 26);
  ctx.setTransform(scale, 0, 0, scale, offX + shX * scale, offY + shY * scale);
  const t = G.time;
  if (G.screen === 'title') drawTitle(t);
  else if (G.screen === 'map') drawMap(t);
  else if (G.screen === 'combat') drawCombat(t);
  else if (G.screen === 'reward') drawReward(t);
  else if (G.screen === 'shop') drawShop(t);
  else if (G.screen === 'rest') drawRest(t);
  else if (G.screen === 'event') drawEvent(t);
  else if (G.screen === 'win') drawEnd(t, true);
  else if (G.screen === 'lose') drawEnd(t, false);
  drawFx(dt);
  if (G.overlay === 'deck') drawDeckOverlay();
  if (G.overlay === 'help') drawHelp();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
if (shot) setTimeout(() => { window.__shotReady = true; }, 450);
