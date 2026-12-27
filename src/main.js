// Chhath: Arghya — The Last Light
// Game loop, objectives, arghya timing mechanic, camera direction and UI glue.

import * as THREE from 'three';
import './style.css';
import { createWorld, ARGHYA_SPOT, PLAZA_Y, groundY } from './world.js';
import { Player } from './player.js';
import { PostFX, POST_QUALITY } from './postfx.js';
import { Soundscape } from './audio.js';
import { createPickups, RippleSystem, ArcParticles } from './entities.js';
import { clamp, damp, dampAngle, mulberry32, rand } from './utils.js';

const $ = (id) => document.getElementById(id);

const CHARGE_TIME = 3.0;
const SWEET = { center: 0.9, perfect: 0.075, good: 0.17 };
const ARGHYA_TIME = 75;
const COLLECT_RADIUS = 1.85;
const ARGHYA_RADIUS = 1.45;
const BEST_KEY = 'chhath-arghya-best';

const CHIP_COLORS = {
  thekua: '#cf8c4a',
  coconut: '#8a5a3a',
  sugarcane: '#a3b25f',
  banana: '#f2c53d',
  diya: '#ffae4d',
};

const ARC_TARGETS = [
  [-2.45, 0.04, -10.3],
  [-3.5, 0.04, -8.1],
  [-1.35, 0.04, -11.6],
];

const dom = {
  canvas: $('scene'),
  loading: $('loading'),
  hud: $('hud'),
  objective: $('objectiveText'),
  chips: $('chips'),
  btnSound: $('btnSound'),
  btnFullscreen: $('btnFullscreen'),
  btnHelp: $('btnHelp'),
  arghyaBar: $('arghyaBar'),
  offerScore: $('offerScore'),
  timerText: $('timerText'),
  meterFill: $('meterFill'),
  offerPips: Array.from(document.querySelectorAll('#offerPips .offer-pip')),
  arghyaHint: $('arghyaHint'),
  sunGuide: $('sunGuide'),
  prompt: $('prompt'),
  promptKey: $('promptKey'),
  promptText: $('promptText'),
  toast: $('toast'),
  feedback: $('feedback'),
  feedbackLabel: $('feedbackLabel'),
  feedbackScore: $('feedbackScore'),
  controls: $('controls'),
  dpadWrap: $('dpadWrap'),
  dpadButtons: Array.from(document.querySelectorAll('.dpad-btn')),
  btnAction: $('btnAction'),
  actionLabel: $('actionLabel'),
  actionKey: $('actionKey'),
  intro: $('intro'),
  btnBegin: $('btnBegin'),
  help: $('help'),
  btnHelpClose: $('btnHelpClose'),
  panel: $('panel'),
  panelEyebrow: $('panelEyebrow'),
  panelTitle: $('panelTitle'),
  panelText: $('panelText'),
  panelScore: $('panelScore'),
  panelButtons: $('panelButtons'),
};

const game = {
  phase: 'boot',
  time: 0,
  phaseTime: 0,
  finaleTime: 0,
  keys: { up: false, down: false, left: false, right: false },
  virtual: { up: false, down: false, left: false, right: false },
  collected: new Set(),
  nearPickup: null,
  holding: false,
  holdStart: 0,
  charge: 0,
  wasGolden: false,
  arcActive: false,
  arcResolved: false,
  arcTime: 0,
  arcTarget: new THREE.Vector3(),
  pendingOffer: null,
  pourTimer: 0,
  offers: [],
  offerScore: 0,
  finaleQueued: false,
  finaleDelay: 0,
  panelShown: false,
  panelOpen: false,
  helpOpen: false,
  timer: ARGHYA_TIME,
  lastTimerSec: -1,
  topScore: 0,
  playerYaw: 0,
  moveSpeed: 0,
  rippleTimer: 0,
  sunSink: 0,
  best: 0,
  newBest: false,
};

const topScore = { value: 0 };
try {
  topScore.value = Number(window.localStorage.getItem(BEST_KEY) || 0) || 0;
} catch (err) {
  topScore.value = 0;
}
game.best = topScore.value;

const perf = {
  level: 0,
  acc: 0,
  frames: 0,
  levels: null,
};

let renderer = null;
let camera = null;
let postfx = null;
let world = null;
let player = null;
let pickups = null;
let ripples = null;
let arc = null;
let audio = null;
let markerGroup = null;
let markerRing = null;
let markerRing2 = null;
let markerBeacon = null;

const fxRng = mulberry32(99173);
const rng = mulberry32(7711);

// Camera direction state
const camState = { pos: new THREE.Vector3(-1.4, 5.35, 23.2), target: new THREE.Vector3(0.5, 1.85, 4.6), fov: 35.5 };
const focusPoint = new THREE.Vector3(0.2, 1.7, 7.4);
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _sunWorld = new THREE.Vector3();

let ringBase = 248;
let lastFrame = 0;
let frameCount = 0;
let toastTimer = 0;
let feedbackTimer = 0;

/* ------------------------------------------------------------------ */
/* Small UI helpers                                                    */
/* ------------------------------------------------------------------ */

function setPhase(phase) {
  game.phase = phase;
  game.phaseTime = 0;
  document.body.dataset.phase = phase;
}

function formatScore(n) {
  return Math.round(n).toLocaleString('en-IN');
}

function showToast(text, ms = 2700) {
  dom.toast.textContent = text;
  dom.toast.classList.add('is-visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => dom.toast.classList.remove('is-visible'), ms);
}

function hideToast() {
  window.clearTimeout(toastTimer);
  dom.toast.classList.remove('is-visible');
}

function showFeedback(label, score, quality) {
  dom.feedbackLabel.textContent = label;
  dom.feedbackScore.textContent = `+${score} points`;
  dom.feedback.classList.remove('quality-perfect', 'quality-good', 'quality-gentle', 'show');
  void dom.feedback.offsetWidth;
  dom.feedback.classList.add(`quality-${quality}`, 'show');
  window.clearTimeout(feedbackTimer);
  feedbackTimer = window.setTimeout(() => dom.feedback.classList.remove('show'), 2000);
}

function setArghyaHint(text) {
  dom.arghyaHint.textContent = text;
}

function setObjective(text) {
  dom.objective.textContent = text;
}

function setupChips() {
  dom.chips.innerHTML = '';
  for (const p of pickups.list) {
    const chip = document.createElement('span');
    chip.className = 'chip';
    chip.dataset.id = p.id;
    chip.style.setProperty('--c', CHIP_COLORS[p.id] || '#ffb060');
    chip.innerHTML = `<span class="chip-dot"></span><span>${p.name}</span><span class="chip-tick" aria-hidden="true">✓</span>`;
    dom.chips.appendChild(chip);
  }
}

function updateChips() {
  for (const chip of dom.chips.children) {
    const done = game.collected.has(chip.dataset.id);
    chip.classList.toggle('is-done', done);
  }
}

function setPanelButtons(buttons) {
  dom.panelButtons.innerHTML = '';
  for (const b of buttons) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.action = b.action;
    btn.className = `btn ${b.primary ? 'btn-primary' : 'btn-secondary'}`;
    if (b.primary) {
      btn.innerHTML = `${b.label} <span aria-hidden="true">→</span>`;
    } else {
      btn.textContent = b.label;
    }
    dom.panelButtons.appendChild(btn);
  }
}

function showPanel({ eyebrow, title, text, scoreHtml = '', buttons }) {
  dom.panelEyebrow.textContent = eyebrow;
  dom.panelTitle.textContent = title;
  dom.panelText.textContent = text;
  dom.panelScore.innerHTML = scoreHtml;
  setPanelButtons(buttons);
  dom.panel.classList.remove('is-hidden');
  game.panelOpen = true;
  window.setTimeout(() => {
    const primary = dom.panelButtons.querySelector('.btn-primary');
    if (primary && game.panelOpen) primary.focus({ preventScroll: true });
  }, 120);
}

function hidePanel() {
  dom.panel.classList.add('is-hidden');
  game.panelOpen = false;
  game.panelShown = false;
}

function updateArghyaHud() {
  dom.offerScore.textContent = formatScore(game.offerScore);
  dom.offerPips.forEach((pip, i) => {
    const offer = game.offers[i];
    pip.classList.toggle('is-done', Boolean(offer));
    pip.classList.toggle('is-good', offer?.quality === 'good');
    pip.classList.toggle('is-gentle', offer?.quality === 'gentle');
  });
  game.lastTimerSec = -1;
}

function resetArghyaHud() {
  dom.offerScore.textContent = '0';
  dom.offerPips.forEach((pip) => pip.classList.remove('is-done', 'is-good', 'is-gentle'));
  dom.meterFill.style.width = '100%';
  dom.meterFill.classList.remove('is-urgent');
  dom.timerText.textContent = `${ARGHYA_TIME}s`;
  setArghyaHint("Hold to gather water. Release when the ring meets the Sun's halo.");
  game.lastTimerSec = -1;
}

/* ------------------------------------------------------------------ */
/* Help overlay                                                        */
/* ------------------------------------------------------------------ */

function toggleHelp(open) {
  if (open && (game.panelOpen || game.phase === 'title' || game.phase === 'boot')) return;
  if (game.helpOpen === open) return;
  game.helpOpen = open;
  if (open) {
    cancelHold();
    clearInputs();
    dom.help.classList.remove('is-hidden');
    dom.btnHelp.setAttribute('aria-expanded', 'true');
  } else {
    dom.help.classList.add('is-hidden');
    dom.btnHelp.setAttribute('aria-expanded', 'false');
  }
}

/* ------------------------------------------------------------------ */
/* Sound                                                               */
/* ------------------------------------------------------------------ */

function toggleSound() {
  if (!audio.ctx) audio.start();
  const on = audio.toggle();
  dom.btnSound.classList.toggle('is-muted', !on);
  dom.btnSound.setAttribute('aria-label', on ? 'Mute sound' : 'Unmute sound');
  dom.btnSound.title = on ? 'Sound on (M)' : 'Sound off (M)';
  showToast(on ? 'Sound on' : 'Sound off', 1200);
}

/* ------------------------------------------------------------------ */
/* Input                                                               */
/* ------------------------------------------------------------------ */

function clearInputs() {
  for (const k of Object.keys(game.keys)) game.keys[k] = false;
  for (const k of Object.keys(game.virtual)) game.virtual[k] = false;
  for (const btn of dom.dpadButtons) btn.classList.remove('is-pressed');
}

function dirForKey(code) {
  switch (code) {
    case 'KeyW':
    case 'ArrowUp':
      return 'up';
    case 'KeyS':
    case 'ArrowDown':
      return 'down';
    case 'KeyA':
    case 'ArrowLeft':
      return 'left';
    case 'KeyD':
    case 'ArrowRight':
      return 'right';
    default:
      return null;
  }
}

function bindEvents() {
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyM') {
      toggleSound();
      return;
    }
    if (game.panelOpen) return; // let focused buttons take Enter / Space natively
    if (game.phase === 'boot') return;

    if (game.helpOpen) {
      if (e.code === 'Escape' || e.code === 'KeyH' || e.key === '?' || e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        toggleHelp(false);
      }
      return;
    }

    const dir = dirForKey(e.code);
    if (dir) {
      if (game.phase === 'gather') {
        game.keys[dir] = true;
        e.preventDefault();
      }
      return;
    }

    if (e.code === 'KeyH' || e.key === '?') {
      e.preventDefault();
      toggleHelp(true);
      return;
    }
    if (e.code === 'Escape') return;

    if (game.phase === 'title') {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        beginGame();
      }
      return;
    }

    if (e.code === 'KeyE' || e.code === 'Enter') {
      if (!e.repeat) tryInteract();
      return;
    }

    if (e.code === 'Space') {
      e.preventDefault();
      if (e.repeat) return;
      if (game.phase === 'arghya') startHold();
      else if (game.phase === 'gather') tryInteract();
    }
  });

  window.addEventListener('keyup', (e) => {
    const dir = dirForKey(e.code);
    if (dir) game.keys[dir] = false;
    if (e.code === 'Space' && game.holding) endHold();
  });

  window.addEventListener('pointerup', () => {
    if (game.holding) endHold();
    dom.btnAction.classList.remove('is-pressed');
  });
  window.addEventListener('pointercancel', () => {
    if (game.holding) endHold();
  });

  window.addEventListener('blur', () => {
    clearInputs();
    if (game.holding) cancelHold();
  });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      clearInputs();
      if (game.holding) cancelHold();
    }
  });

  // D-pad
  for (const btn of dom.dpadButtons) {
    const dir = btn.dataset.dir;
    const press = (e) => {
      e.preventDefault();
      if (game.phase !== 'gather' || game.helpOpen || game.panelOpen) return;
      game.virtual[dir] = true;
      btn.classList.add('is-pressed');
      try {
        btn.setPointerCapture(e.pointerId);
      } catch (err) {
        /* pointer capture is optional */
      }
    };
    const release = () => {
      game.virtual[dir] = false;
      btn.classList.remove('is-pressed');
    };
    btn.addEventListener('pointerdown', press);
    btn.addEventListener('pointerup', release);
    btn.addEventListener('pointercancel', release);
    btn.addEventListener('lostpointercapture', release);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // Hold / interact button
  dom.btnAction.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (game.helpOpen || game.panelOpen) return;
    if (game.phase === 'gather') {
      tryInteract();
    } else if (game.phase === 'arghya') {
      startHold();
      dom.btnAction.classList.add('is-pressed');
      try {
        dom.btnAction.setPointerCapture(e.pointerId);
      } catch (err) {
        /* optional */
      }
    }
  });
  dom.btnAction.addEventListener('contextmenu', (e) => e.preventDefault());

  // Clicking / holding anywhere on the river also gathers water for the arghya.
  dom.canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (game.helpOpen || game.panelOpen) return;
    if (game.phase === 'arghya') startHold();
  });
  dom.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // Intro and panels
  dom.btnBegin.addEventListener('click', beginGame);
  dom.btnHelp.addEventListener('click', () => toggleHelp(!game.helpOpen));
  dom.btnHelpClose.addEventListener('click', () => toggleHelp(false));
  dom.help.addEventListener('click', (e) => {
    if (e.target === dom.help) toggleHelp(false);
  });
  dom.panelButtons.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'restart') resetGame();
    else if (action === 'replay-arghya') replayArghya();
  });

  dom.btnSound.addEventListener('click', toggleSound);
  dom.btnFullscreen.addEventListener('click', async () => {
    try {
      if (!document.fullscreenElement) await document.documentElement.requestFullscreen();
      else await document.exitFullscreen();
    } catch (err) {
      /* fullscreen can be blocked by browser policy */
    }
  });

  window.addEventListener('resize', onResize);
  window.addEventListener('orientationchange', () => window.setTimeout(onResize, 120));
}

/* ------------------------------------------------------------------ */
/* Movement + collisions                                               */
/* ------------------------------------------------------------------ */

function isBlocked(x, z) {
  if (x < -9.62 || x > 9.62) return true;
  if (z > 16.35) return true;
  // Plaza edge is open only at the top of the staircase.
  if (z < 7.08 && Math.abs(x) > 1.72) return true;
  // On the staircase and in the river, stay inside the balustrades.
  if (z < 6.6 && Math.abs(x) > 1.72) return true;
  if (z < -2.95) return true;

  for (const c of world.colliders) {
    if (c.type === 'rect') {
      if (x > c.minX - 0.28 && x < c.maxX + 0.28 && z > c.minZ - 0.28 && z < c.maxZ + 0.28) return true;
    } else {
      const dx = x - c.x;
      const dz = z - c.z;
      const rr = c.r + 0.26;
      if (dx * dx + dz * dz < rr * rr) return true;
    }
  }
  return false;
}

function resolveMove(oldX, oldZ, nx, nz) {
  let x = oldX;
  let z = oldZ;
  if (!isBlocked(nx, z)) x = nx;
  if (!isBlocked(x, nz)) z = nz;
  return { x, z };
}

/* ------------------------------------------------------------------ */
/* Phase transitions                                                   */
/* ------------------------------------------------------------------ */

function beginGame() {
  if (game.phase !== 'title') return;
  audio.start();
  dom.intro.classList.add('is-hidden');
  dom.hud.classList.remove('is-hidden');
  dom.controls.classList.remove('is-hidden');
  dom.dpadWrap.classList.remove('is-hidden');
  dom.arghyaBar.classList.add('is-hidden');
  dom.sunGuide.classList.add('is-hidden');
  dom.prompt.classList.add('is-hidden');
  dom.btnAction.classList.add('is-dim');
  dom.btnAction.classList.remove('is-offer', 'is-charging');

  player.root.position.set(0.4, PLAZA_Y, 15.2);
  game.playerYaw = 0;
  player.root.rotation.y = 0;
  player.setRaise(0);
  player.setPour(0);
  game.moveSpeed = 0;
  game.sunSink = 0;
  world.setSunSink(0);
  markerGroup.visible = false;

  setPhase('gather');
  setObjective('Gather the five offerings for the soop.');
  updateChips();
  postfx.resetMotion();
  showToast('Walk close to a glowing offering. Press E, Enter or the gold button to pick it up.', 4300);
}

function collectPickup(p) {
  if (p.collected) return;
  pickups.collect(p);
  game.collected.add(p.id);
  player.addItem(p.id);
  game.nearPickup = null;

  const px = p.root.position.x;
  const py = p.root.position.y + 0.04;
  const pz = p.root.position.z;
  ripples.spawn(px, pz, { r0: 0.15, r1: 1.5, life: 1.3, opacity: 0.5, color: 0xffd9a0, y: py });
  ripples.spawn(px, pz, { r0: 0.1, r1: 0.9, life: 1.0, opacity: 0.34, color: 0xbfe6e0, y: py, delay: 0.14 });
  audio.chime(game.collected.size - 1);
  updateChips();

  if (game.collected.size >= pickups.list.length) {
    setObjective('The soop is complete. Carry it into the river at the centre of the ghat.');
    markerGroup.visible = true;
    showToast('The soop is complete. Walk down the steps to the golden ring on the water.', 4200);
    audio.bell(0.13, 196);
  } else {
    showToast(`${p.name} placed in the soop · ${game.collected.size} of ${pickups.list.length}`, 2100);
  }
}

function tryInteract() {
  if (game.helpOpen || game.panelOpen) return;
  if (game.phase === 'gather' && game.nearPickup) collectPickup(game.nearPickup);
}

function updateNearPickup() {
  if (game.phase !== 'gather') {
    game.nearPickup = null;
    return;
  }
  const p = player.root.position;
  let best = null;
  let bestD = COLLECT_RADIUS;
  for (const item of pickups.list) {
    if (item.collected) continue;
    const dx = item.root.position.x - p.x;
    const dz = item.root.position.z - p.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD * bestD) {
      bestD = Math.sqrt(d2);
      best = item;
    }
  }
  game.nearPickup = best;
}

function enterArghya() {
  if (game.phase !== 'gather') return;
  setPhase('arghya');
  markerGroup.visible = false;
  game.nearPickup = null;
  game.timer = ARGHYA_TIME;
  game.offers = [];
  game.offerScore = 0;
  game.holding = false;
  game.charge = 0;
  game.arcActive = false;
  game.arcResolved = false;
  game.finaleQueued = false;
  game.pourTimer = 0;
  game.pendingOffer = null;
  clearInputs();
  arc.reset();
  player.setRaise(0.12);
  player.setPour(0);

  dom.arghyaBar.classList.remove('is-hidden');
  dom.controls.classList.remove('is-hidden');
  dom.dpadWrap.classList.add('is-hidden');
  dom.prompt.classList.add('is-hidden');
  dom.feedback.classList.remove('show');
  resetArghyaHud();
  setObjective('Give arghya to the setting Sun.');
  setArghyaHint("Hold to gather water. Release when the ring meets the Sun's halo.");
  showToast('Hold Space, click or the gold button to gather water. Release inside the golden ring.', 4300);
  audio.bell(0.14, 261.63);
  postfx.pulse(0.06);
}

function startHold() {
  if (game.phase !== 'arghya' || game.helpOpen || game.panelOpen) return;
  if (game.holding || game.arcActive || game.finaleQueued) return;
  game.holding = true;
  game.charge = 0;
  game.wasGolden = false;
  game.holdStart = performance.now();
  player.setRaise(1);
  player.setPour(0);
  audio.gather(CHARGE_TIME);
  setArghyaHint('Gathering water… release inside the golden ring.');
  dom.btnAction.classList.add('is-charging');
  dom.sunGuide.classList.add('is-holding');
}

function cancelHold() {
  if (!game.holding) return;
  game.holding = false;
  game.charge = 0;
  dom.btnAction.classList.remove('is-charging', 'is-pressed');
  dom.btnAction.style.setProperty('--charge', '0deg');
  dom.sunGuide.classList.remove('is-holding', 'is-golden');
  if (game.phase === 'arghya' && !game.finaleQueued) player.setRaise(0.12);
}

function endHold(auto = false) {
  if (!game.holding) return;
  const p = clamp(game.charge, 0, 1.02);
  game.holding = false;
  dom.btnAction.classList.remove('is-charging');
  dom.btnAction.style.setProperty('--charge', '0deg');
  dom.sunGuide.classList.remove('is-holding', 'is-golden');
  if (!auto && p < 0.13) {
    player.setRaise(1);
    setArghyaHint('Hold a little longer to fill the soop with water.');
    return;
  }
  releaseOffer(p);
}

function releaseOffer(p) {
  const diff = Math.abs(p - SWEET.center);
  const quality = diff <= SWEET.perfect ? 'perfect' : diff <= SWEET.good ? 'good' : 'gentle';
  const score = quality === 'perfect' ? 1000 : quality === 'good' ? 650 : 300;
  const label =
    quality === 'perfect'
      ? 'Divya — a perfect arghya'
      : quality === 'good'
        ? 'Susandhi — a true offering'
        : 'A gentle offering';

  game.pendingOffer = { quality, score, label };
  game.arcActive = true;
  game.arcResolved = false;
  game.arcTime = 0;
  game.charge = 0;

  player.soop.getWorldPosition(_v1);
  const from = new THREE.Vector3(_v1.x - 0.03, _v1.y + 0.16, _v1.z - 0.1);
  const idx = Math.min(game.offers.length, ARC_TARGETS.length - 1);
  game.arcTarget.set(ARC_TARGETS[idx][0], ARC_TARGETS[idx][1], ARC_TARGETS[idx][2]);
  arc.launch(from, game.arcTarget, quality === 'perfect' ? 1 : quality === 'good' ? 0.82 : 0.55, fxRng);

  player.setRaise(0.32);
  player.setPour(1);
  game.pourTimer = 0.42;
  audio.pour();
  postfx.pulse(quality === 'perfect' ? 0.18 : 0.13);
  setArghyaHint('The water arcs toward the setting Sun…');
}

function resolveOfferImpact() {
  if (game.arcResolved || !game.pendingOffer) return;
  game.arcResolved = true;
  const offer = game.pendingOffer;
  game.pendingOffer = null;
  game.offers.push(offer);
  game.offerScore += offer.score;

  const t = game.arcTarget;
  const big = offer.quality === 'perfect' ? 5.0 : offer.quality === 'good' ? 4.1 : 3.3;
  ripples.spawn(t.x, t.z, { r0: 0.35, r1: big, life: 2.0, opacity: 0.8, color: 0xffdfb0 });
  ripples.spawn(t.x, t.z, { r0: 0.2, r1: big * 0.65, life: 1.6, opacity: 0.5, color: 0xcfeae4, delay: 0.22 });
  ripples.spawn(t.x, t.z, { r0: 0.2, r1: big * 0.36, life: 1.25, opacity: 0.34, color: 0xcfeae4, delay: 0.46 });
  ripples.spawn(0, ARGHYA_SPOT.z, { r0: 0.3, r1: 1.5, life: 1.4, opacity: 0.3, color: 0xcfeae4 });

  audio.splash(offer.quality === 'perfect' ? 1.15 : offer.quality === 'good' ? 0.95 : 0.8);
  audio.bell(offer.quality === 'perfect' ? 0.16 : 0.11, offer.quality === 'perfect' ? 261.63 : 196);
  showFeedback(offer.label, offer.score, offer.quality);
  updateArghyaHud();

  if (game.offers.length >= 3) {
    game.finaleQueued = true;
    game.finaleDelay = 0.95;
    setArghyaHint('The Sun has received your arghya.');
  } else {
    setArghyaHint('The river carries it to the Sun. Hold again when the soop is steady.');
  }
}

function computeResult() {
  const counts = { perfect: 0, good: 0, gentle: 0 };
  for (const o of game.offers) counts[o.quality] += 1;
  let ratingTitle;
  if (game.offerScore >= 2700) ratingTitle = 'Divya — a celestial offering';
  else if (game.offerScore >= 1800) ratingTitle = 'Shraddha — a devoted offering';
  else ratingTitle = 'Sahaj — a sincere offering';

  const previousBest = game.best;
  const isNewBest = game.offerScore > previousBest;
  if (isNewBest) {
    game.best = game.offerScore;
    try {
      window.localStorage.setItem(BEST_KEY, String(game.best));
    } catch (err) {
      /* private browsing may block localStorage */
    }
  }
  return { counts, ratingTitle, isNewBest, previousBest };
}

function startFinale() {
  game.holding = false;
  game.arcActive = false;
  arc.reset();
  player.setPour(0);
  player.setRaise(1);
  game.finaleTime = 0;
  game.panelShown = false;
  setPhase('finale');

  dom.arghyaBar.classList.add('is-hidden');
  dom.sunGuide.classList.add('is-hidden');
  dom.sunGuide.classList.remove('is-holding', 'is-golden');
  dom.controls.classList.add('is-hidden');
  dom.prompt.classList.add('is-hidden');
  dom.btnAction.classList.remove('is-charging', 'is-offer');
  dom.btnAction.style.setProperty('--charge', '0deg');

  world.setFinale(true);
  audio.conch();
  postfx.pulse(0.12);

  // Rings of light spread from where the offerings landed and from the devotee.
  ripples.spawn(-0.8, -3.4, { r0: 0.5, r1: 6.4, life: 2.8, opacity: 0.5, color: 0xffd9a0 });
  ripples.spawn(-0.8, -3.4, { r0: 0.3, r1: 4.2, life: 2.2, opacity: 0.36, color: 0xcfeae4, delay: 0.3 });
  ripples.spawn(0, ARGHYA_SPOT.z, { r0: 0.35, r1: 2.6, life: 2.0, opacity: 0.42, color: 0xffe3b5 });
  hideToast();
}

function showFinalePanel() {
  game.panelShown = true;
  const { counts, ratingTitle, isNewBest, previousBest } = computeResult();
  const breakdown = [
    `<span><b>${counts.perfect}</b> perfect</span>`,
    `<span><b>${counts.good}</b> good</span>`,
    `<span><b>${counts.gentle}</b> gentle</span>`,
  ].join('');
  const bestLine = isNewBest
    ? 'A new best at the ghat'
    : previousBest > 0
      ? `Best at the ghat · ${formatScore(previousBest)}`
      : 'Your first arghya at this ghat';
  const scoreHtml = `
    <span class="score-number">${formatScore(game.offerScore)}</span>
    <span class="score-label">of 3,000 possible</span>
    <div class="score-breakdown">${breakdown}</div>
    <span class="score-best">${bestLine}</span>`;

  showPanel({
    eyebrow: 'Sandhya Arghya · Accepted',
    title: ratingTitle,
    text: 'The river carries your offering to the setting Sun. Lamps drift out across the water, and the ghat settles into dusk.',
    scoreHtml,
    buttons: [
      { label: 'Offer Again', action: 'restart', primary: true },
      { label: 'Replay Arghya', action: 'replay-arghya', primary: false },
    ],
  });
}

function triggerTimeout() {
  cancelHold();
  arc.reset();
  game.arcActive = false;
  game.pendingOffer = null;
  game.finaleQueued = false;
  player.setRaise(0);
  player.setPour(0);
  setPhase('timeout');
  dom.sunGuide.classList.add('is-hidden');
  dom.sunGuide.classList.remove('is-holding', 'is-golden');
  dom.arghyaBar.classList.add('is-hidden');
  dom.controls.classList.add('is-hidden');
  dom.prompt.classList.add('is-hidden');
  dom.feedback.classList.remove('show');
  hideToast();
  world.setFinale(false);
  audio.bell(0.12, 130.81);

  showPanel({
    eyebrow: 'The light has faded',
    title: 'The Sun has slipped below the river.',
    text: `You made ${game.offers.length} of 3 offerings before the last light went out. The ghat will wait at dusk for you once more.`,
    scoreHtml: '',
    buttons: [
      { label: 'Try Arghya Again', action: 'replay-arghya', primary: true },
      { label: 'Start Over', action: 'restart', primary: false },
    ],
  });
}

function resetGame() {
  hidePanel();
  cancelHold();
  arc.reset();
  clearInputs();
  game.timer = ARGHYA_TIME;
  game.offers = [];
  game.offerScore = 0;
  game.arcActive = false;
  game.arcResolved = false;
  game.finaleQueued = false;
  game.pendingOffer = null;
  game.pourTimer = 0;
  game.collected.clear();
  game.nearPickup = null;
  game.moveSpeed = 0;
  game.sunSink = 0;
  game.playerYaw = 0;

  pickups.reset();
  player.resetItems();
  player.root.rotation.y = 0;
  player.root.position.set(0.4, PLAZA_Y, 15.2);
  player.setRaise(0);
  player.setPour(0);

  world.setFinale(false);
  world.setSunSink(0);
  markerGroup.visible = false;
  resetArghyaHud();
  updateChips();

  dom.arghyaBar.classList.add('is-hidden');
  dom.sunGuide.classList.add('is-hidden');
  dom.prompt.classList.add('is-hidden');
  dom.feedback.classList.remove('show');
  dom.controls.classList.remove('is-hidden');
  dom.dpadWrap.classList.remove('is-hidden');
  dom.hud.classList.remove('is-hidden');
  dom.btnAction.classList.remove('is-offer', 'is-charging');
  dom.btnAction.classList.add('is-dim');

  setPhase('gather');
  setObjective('Gather the five offerings for the soop.');
  postfx.resetMotion();
  audio.bell(0.08, 196);
  showToast('A new evening at the ghat. Gather the five offerings for the soop.', 3200);
}

function replayArghya() {
  hidePanel();
  cancelHold();
  arc.reset();
  clearInputs();
  game.timer = ARGHYA_TIME;
  game.offers = [];
  game.offerScore = 0;
  game.holding = false;
  game.charge = 0;
  game.arcActive = false;
  game.arcResolved = false;
  game.finaleQueued = false;
  game.pendingOffer = null;
  game.pourTimer = 0;
  game.finaleTime = 0;
  game.panelShown = false;
  game.lastTimerSec = -1;
  game.playerYaw = 0.16;

  world.setFinale(false);
  player.setRaise(0.12);
  player.setPour(0);
  player.root.position.set(ARGHYA_SPOT.x, groundY(ARGHYA_SPOT.z), ARGHYA_SPOT.z);
  player.root.rotation.y = game.playerYaw;

  resetArghyaHud();
  dom.arghyaBar.classList.remove('is-hidden');
  dom.controls.classList.remove('is-hidden');
  dom.dpadWrap.classList.add('is-hidden');
  dom.hud.classList.remove('is-hidden');
  dom.prompt.classList.add('is-hidden');
  dom.feedback.classList.remove('show');
  dom.sunGuide.classList.add('is-hidden');
  dom.sunGuide.classList.remove('is-holding', 'is-golden');
  dom.btnAction.classList.remove('is-charging', 'is-offer');
  dom.btnAction.style.setProperty('--charge', '0deg');

  setPhase('arghya');
  setObjective('Give arghya to the setting Sun.');
  setArghyaHint("Hold to gather water. Release when the ring meets the Sun's halo.");
  audio.bell(0.1, 261.63);
}

/* ------------------------------------------------------------------ */
/* Per-frame gameplay                                                  */
/* ------------------------------------------------------------------ */

function updateSunSink(dt, target) {
  game.sunSink = damp(game.sunSink, target, target > 0.75 ? 1.15 : 2.2, dt);
  if (Math.abs(game.sunSink - target) < 0.0004) game.sunSink = target;
  world.setSunSink(game.sunSink);
}

function updateGather(dt) {
  const k = game.keys;
  const v = game.virtual;
  let ix = (k.right || v.right ? 1 : 0) - (k.left || v.left ? 1 : 0);
  let iz = (k.down || v.down ? 1 : 0) - (k.up || v.up ? 1 : 0);
  const len = Math.hypot(ix, iz);
  const p = player.root.position;

  if (len > 0) {
    ix /= len;
    iz /= len;
    const speed = p.z < 0.8 ? 2.45 : p.z < 6.6 ? 2.9 : 3.5;
    const oldX = p.x;
    const oldZ = p.z;
    const res = resolveMove(oldX, oldZ, p.x + ix * speed * dt, p.z + iz * speed * dt);
    p.x = res.x;
    p.z = res.z;
    const moved = Math.hypot(res.x - oldX, res.z - oldZ);
    if (moved > 1e-5) {
      game.playerYaw = dampAngle(game.playerYaw, Math.atan2(-ix, -iz), 12, dt);
      game.moveSpeed = damp(game.moveSpeed, speed, 9, dt);
    } else {
      game.moveSpeed = damp(game.moveSpeed, 0, 10, dt);
    }
    // Footstep ripples while wading through the river.
    if (p.z < 0.55) {
      game.rippleTimer -= dt;
      if (game.rippleTimer <= 0) {
        game.rippleTimer = 0.33;
        ripples.spawn(p.x + rand(rng, -0.18, 0.18), p.z - 0.22, {
          r0: 0.22,
          r1: 1.25,
          life: 1.35,
          opacity: 0.36,
          color: 0xd7efe9,
          y: 0.035,
        });
      }
    }
  } else {
    game.moveSpeed = damp(game.moveSpeed, 0, 10, dt);
  }

  player.root.rotation.y = game.playerYaw;
  p.y = damp(p.y, groundY(p.z), 16, dt);
  player.update(dt, game.time, game.moveSpeed);
  updateNearPickup();

  const all = game.collected.size >= pickups.list.length;
  markerGroup.visible = all;
  if (all) {
    const dx = p.x - ARGHYA_SPOT.x;
    const dz = p.z - ARGHYA_SPOT.z;
    if (Math.hypot(dx, dz) < ARGHYA_RADIUS) enterArghya();
  }
  updateSunSink(dt, 0);
}

function updateArghya(dt) {
  const p = player.root.position;
  p.x = damp(p.x, ARGHYA_SPOT.x, 3.2, dt);
  p.z = damp(p.z, ARGHYA_SPOT.z, 3.2, dt);
  p.y = damp(p.y, groundY(p.z), 10, dt);
  game.playerYaw = dampAngle(game.playerYaw, 0.16, 4.5, dt);
  player.root.rotation.y = game.playerYaw;

  game.timer -= dt;
  if (game.timer <= 0) {
    game.timer = 0;
    updateSunSink(dt, 0.92);
    triggerTimeout();
    return;
  }

  const progress = 1 - game.timer / ARGHYA_TIME;
  updateSunSink(dt, 0.14 + 0.62 * progress);

  if (game.pourTimer > 0) {
    game.pourTimer -= dt;
    if (game.pourTimer <= 0 && !game.holding && !game.arcActive) {
      player.setPour(0);
      player.setRaise(0.12);
    }
  }

  if (game.holding && !game.arcActive) {
    game.charge = clamp((performance.now() - game.holdStart) / 1000 / CHARGE_TIME, 0, 1.05);
    const inGolden = game.charge >= SWEET.center - SWEET.perfect && game.charge <= SWEET.center + SWEET.perfect;
    if (inGolden && !game.wasGolden) {
      game.wasGolden = true;
      audio.goldenCue();
    }
    if (game.charge >= 1) endHold(true);
  }

  if (game.arcActive) {
    game.arcTime += dt;
    if (!game.arcResolved && game.arcTime >= 1.02) resolveOfferImpact();
    if (game.arcTime >= 1.42) {
      game.arcActive = false;
      game.arcTime = 0;
      if (!game.finaleQueued) {
        player.setRaise(0.12);
        player.setPour(0);
        setArghyaHint('Hold again. Release when the ring meets the golden halo.');
      }
    }
  }

  if (game.finaleQueued) {
    game.finaleDelay -= dt;
    if (game.finaleDelay <= 0) {
      game.finaleQueued = false;
      player.update(dt, game.time, 0);
      startFinale();
      return;
    }
  }

  player.update(dt, game.time, 0);
}

function updateGameplay(dt) {
  game.phaseTime += dt;
  switch (game.phase) {
    case 'title':
      player.update(dt, game.time, 0);
      updateSunSink(dt, 0);
      break;
    case 'gather':
      updateGather(dt);
      break;
    case 'arghya':
      updateArghya(dt);
      break;
    case 'finale': {
      game.finaleTime += dt;
      const p = player.root.position;
      p.x = damp(p.x, ARGHYA_SPOT.x, 3.2, dt);
      p.z = damp(p.z, ARGHYA_SPOT.z, 3.2, dt);
      p.y = damp(p.y, groundY(p.z), 10, dt);
      game.playerYaw = dampAngle(game.playerYaw, 0.16, 4.5, dt);
      player.root.rotation.y = game.playerYaw;
      player.setRaise(1);
      player.setPour(0);
      player.update(dt, game.time, 0);
      updateSunSink(dt, 1);
      if (!game.panelShown && game.finaleTime > 2.0) showFinalePanel();
      break;
    }
    case 'timeout':
      player.update(dt, game.time, 0);
      updateSunSink(dt, 0.92);
      break;
    default:
      break;
  }
}

/* ------------------------------------------------------------------ */
/* Camera                                                              */
/* ------------------------------------------------------------------ */

function updateCamera(dt) {
  const t = game.time;
  // On tall phone screens the horizontal field of view is narrow, so the
  // camera pulls back and widens to keep both the devotee and the Sun in frame.
  const narrow = camera.aspect < 0.85;
  if (game.phase === 'title') {
    _v1.set(-1.0 + Math.sin(t * 0.07) * 0.5, 5.7 + Math.sin(t * 0.09) * 0.14, 24.0);
    _v2.set(1.4, 2.2, 4.6);
    camState.pos.lerp(_v1, 1 - Math.exp(-2.5 * dt));
    camState.target.lerp(_v2, 1 - Math.exp(-3.0 * dt));
    camState.fov = damp(camState.fov, 38.5, 3.0, dt);
    focusPoint.set(0.8, 1.6, 7.5);
  } else if (game.phase === 'gather') {
    const p = player.root.position;
    _v1.set(p.x + 2.65, p.y + 4.3, p.z + 8.2);
    _v2.set(p.x - 0.15, p.y + 1.15, p.z - 1.9);
    const kp = 1 - Math.exp(-3.3 * dt);
    const kt = 1 - Math.exp(-5.0 * dt);
    camState.pos.x += (_v1.x - camState.pos.x) * kp;
    camState.pos.y += (_v1.y - camState.pos.y) * kp * 0.8;
    camState.pos.z += (_v1.z - camState.pos.z) * kp;
    camState.target.x += (_v2.x - camState.target.x) * kt;
    camState.target.y += (_v2.y - camState.target.y) * kt;
    camState.target.z += (_v2.z - camState.target.z) * kt;
    camState.fov = damp(camState.fov, 34.0, 2.5, dt);
    focusPoint.set(p.x, p.y + 0.9, p.z - 0.6);
  } else if (game.phase === 'arghya') {
    if (narrow) {
      _v1.set(1.6 + Math.sin(t * 0.35) * 0.05, 2.4 + Math.sin(t * 0.5) * 0.03, 8.5);
      _v2.set(-0.64, 2.4, -5.0);
    } else {
      _v1.set(2.9 + Math.sin(t * 0.35) * 0.06, 2.4 + Math.sin(t * 0.5) * 0.03, 3.5);
      _v2.set(-1.15, 1.7, -6.5);
    }
    const kp = 1 - Math.exp(-2.6 * dt);
    const kt = 1 - Math.exp(-3.2 * dt);
    camState.pos.x += (_v1.x - camState.pos.x) * kp;
    camState.pos.y += (_v1.y - camState.pos.y) * kp;
    camState.pos.z += (_v1.z - camState.pos.z) * kp;
    camState.target.x += (_v2.x - camState.target.x) * kt;
    camState.target.y += (_v2.y - camState.target.y) * kt;
    camState.target.z += (_v2.z - camState.target.z) * kt;
    camState.fov = damp(camState.fov, narrow ? 46.0 : 31.0, 2.4, dt);
    if (narrow) focusPoint.set(-0.1, 0.0, -1.5);
    else focusPoint.set(-0.6, 0.15, -4.5);
  } else if (game.phase === 'finale') {
    const a = 0.45 + Math.min(game.finaleTime, 55) * 0.024;
    const tx = -0.4;
    const ty = 0.8;
    const tz = -4.6;
    const dist = narrow ? 8.8 : 6.9;
    _v1.set(tx + Math.sin(a) * dist, (narrow ? 4.2 : 3.45) + Math.sin(t * 0.22) * 0.14, tz + Math.cos(a) * dist);
    _v2.set(tx, ty, tz - 0.35);
    const kp = 1 - Math.exp(-1.9 * dt);
    const kt = 1 - Math.exp(-2.4 * dt);
    camState.pos.x += (_v1.x - camState.pos.x) * kp;
    camState.pos.y += (_v1.y - camState.pos.y) * kp;
    camState.pos.z += (_v1.z - camState.pos.z) * kp;
    camState.target.x += (_v2.x - camState.target.x) * kt;
    camState.target.y += (_v2.y - camState.target.y) * kt;
    camState.target.z += (_v2.z - camState.target.z) * kt;
    camState.fov = damp(camState.fov, narrow ? 42.0 : 30.5, 2.0, dt);
    focusPoint.set(-0.3, 0.35, narrow ? -3.4 : -3.9);
  } else if (game.phase === 'timeout') {
    if (narrow) {
      _v1.set(1.6, 2.45, 8.6);
      _v2.set(-0.63, 2.45, -5.0);
    } else {
      _v1.set(2.9, 2.5, 3.6);
      _v2.set(-1.1, 1.65, -6.6);
    }
    const kp = 1 - Math.exp(-2.0 * dt);
    camState.pos.x += (_v1.x - camState.pos.x) * kp;
    camState.pos.y += (_v1.y - camState.pos.y) * kp;
    camState.pos.z += (_v1.z - camState.pos.z) * kp;
    camState.target.x += (_v2.x - camState.target.x) * kp;
    camState.target.y += (_v2.y - camState.target.y) * kp;
    camState.target.z += (_v2.z - camState.target.z) * kp;
    camState.fov = damp(camState.fov, narrow ? 46.0 : 31.0, 2.0, dt);
    if (narrow) focusPoint.set(-0.1, 0.0, -1.5);
    else focusPoint.set(-0.6, 0.2, -4.5);
  }

  camera.position.copy(camState.pos);
  camera.lookAt(camState.target);
  if (Math.abs(camera.fov - camState.fov) > 0.005) {
    camera.fov = camState.fov;
    camera.updateProjectionMatrix();
  }
}

/* ------------------------------------------------------------------ */
/* Live DOM updates                                                    */
/* ------------------------------------------------------------------ */

function updateSunGuide() {
  if (game.phase !== 'arghya' || game.helpOpen) {
    dom.sunGuide.classList.add('is-hidden');
    dom.sunGuide.classList.remove('is-holding', 'is-golden');
    return;
  }
  _sunWorld.copy(camera.position).addScaledVector(world.sunDir, 600);
  _sunWorld.project(camera);
  const w = window.innerWidth;
  const h = window.innerHeight;
  const sx = (_sunWorld.x * 0.5 + 0.5) * w;
  const sy = (-_sunWorld.y * 0.5 + 0.5) * h;
  const onScreen =
    _sunWorld.z < 1 && _sunWorld.x > -0.94 && _sunWorld.x < 0.94 && _sunWorld.y > -0.96 && _sunWorld.y < 0.96;

  if (!onScreen) {
    dom.sunGuide.classList.add('is-hidden');
    return;
  }
  dom.sunGuide.classList.remove('is-hidden');
  dom.sunGuide.style.left = `${sx.toFixed(1)}px`;
  dom.sunGuide.style.top = `${sy.toFixed(1)}px`;

  const charge = clamp(game.charge, 0, 1.02);
  const ringSize = game.holding ? ringBase * (1 - 0.66 * charge) : ringBase;
  const targetSize = ringBase * 0.406;
  dom.sunGuide.style.setProperty('--ring-size', `${ringSize.toFixed(1)}px`);
  dom.sunGuide.style.setProperty('--target-size', `${targetSize.toFixed(1)}px`);
  dom.sunGuide.classList.toggle('is-holding', game.holding);
  const golden =
    game.holding && charge >= SWEET.center - SWEET.perfect && charge <= SWEET.center + SWEET.perfect + 0.012;
  dom.sunGuide.classList.toggle('is-golden', golden);
}

function updateControlsUi() {
  const phase = game.phase;
  if (phase === 'gather') {
    const near = game.nearPickup && !game.helpOpen;
    dom.prompt.classList.toggle('is-hidden', !near);
    if (near) {
      const text = `Pick up ${game.nearPickup.name}`;
      if (dom.promptText.textContent !== text) dom.promptText.textContent = text;
      dom.promptKey.textContent = 'E';
    }
    dom.dpadWrap.classList.remove('is-hidden');
    dom.btnAction.classList.remove('is-offer', 'is-charging');
    dom.btnAction.classList.toggle('is-dim', !near);
    const label = near ? 'Pick up' : `${game.collected.size}/5`;
    if (dom.actionLabel.textContent !== label) dom.actionLabel.textContent = label;
    if (dom.actionKey.textContent !== 'E') dom.actionKey.textContent = 'E';
    const aria = near ? `Pick up ${game.nearPickup.name}` : 'Find the offerings';
    if (dom.btnAction.getAttribute('aria-label') !== aria) dom.btnAction.setAttribute('aria-label', aria);
  } else if (phase === 'arghya') {
    dom.prompt.classList.add('is-hidden');
    dom.controls.classList.remove('is-hidden');
    dom.dpadWrap.classList.add('is-hidden');
    dom.btnAction.classList.remove('is-dim');
    dom.btnAction.classList.add('is-offer');
    dom.btnAction.classList.toggle('is-charging', game.holding);
    const label = game.holding ? 'Release' : 'Offer';
    if (dom.actionLabel.textContent !== label) dom.actionLabel.textContent = label;
    if (dom.actionKey.textContent !== 'Hold') dom.actionKey.textContent = 'Hold';
    dom.btnAction.style.setProperty('--charge', `${Math.round(clamp(game.charge, 0, 1.02) * 360)}deg`);
    const aria = game.holding ? 'Release to give arghya' : 'Hold to gather water and give arghya';
    if (dom.btnAction.getAttribute('aria-label') !== aria) dom.btnAction.setAttribute('aria-label', aria);
  }
}

function updateLiveHud() {
  updateSunGuide();
  updateControlsUi();

  if (game.phase === 'arghya') {
    const pct = clamp(game.timer / ARGHYA_TIME, 0, 1);
    dom.meterFill.style.width = `${(pct * 100).toFixed(1)}%`;
    const secs = Math.max(0, Math.ceil(game.timer));
    if (secs !== game.lastTimerSec) {
      game.lastTimerSec = secs;
      dom.timerText.textContent = `${secs}s`;
      dom.meterFill.classList.toggle('is-urgent', secs <= 20);
    }
  }

  if (markerGroup && markerGroup.visible) {
    const s = 1 + 0.06 * Math.sin(game.time * 2.4);
    const s2 = 1 + 0.12 * Math.sin(game.time * 2.4 + 1.2);
    markerRing.scale.set(s, 1, s);
    markerRing2.scale.set(s2, 1, s2);
    markerBeacon.material.opacity = 0.16 + 0.06 * Math.sin(game.time * 2.0);
    markerGroup.rotation.y = game.time * 0.25;
  }
}

/* ------------------------------------------------------------------ */
/* Quality + rendering                                                 */
/* ------------------------------------------------------------------ */

function currentQuality() {
  return perf.levels[Math.min(perf.level, perf.levels.length - 1)];
}

function onResize() {
  if (!renderer) return;
  const q = currentQuality();
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  const pr = Math.max(0.5, q.dpr * q.scale);
  renderer.setPixelRatio(pr);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  postfx.setSize(w, h, pr);
  ringBase =
    w / h < 0.8 ? clamp(Math.min(w * 0.58, h * 0.24), 160, 240) : clamp(Math.min(h * 0.24, 250), 170, 250);
}

function renderFrame(dt) {
  const phase = game.phase;
  let focusRange = POST_QUALITY.focusRange;
  let maxBlur = POST_QUALITY.maxBlur;
  let bloom = POST_QUALITY.bloomStrength;
  let exposure = POST_QUALITY.exposure;
  let fogDensity = POST_QUALITY.fogDensity;

  if (phase === 'title') {
    focusRange = 8.5;
    maxBlur = 0.0085;
    bloom = 0.72;
  } else if (phase === 'gather') {
    focusRange = 5.0;
    maxBlur = 0.0074;
  } else if (phase === 'arghya' || phase === 'timeout') {
    focusRange = 5.6;
    maxBlur = 0.007;
  } else if (phase === 'finale') {
    focusRange = 5.4;
    maxBlur = 0.0075;
    bloom = 0.82;
    exposure = 0.98;
    fogDensity = 0.0125;
  }

  const focusDist = camera.position.distanceTo(focusPoint);
  postfx.render(world.scene, camera, {
    dt,
    time: game.time,
    sunDir: world.sunDir,
    focusDist,
    focusRange,
    maxBlur,
    bloom,
    exposure,
    fogDensity,
  });
}

function frame(now) {
  window.requestAnimationFrame(frame);
  if (!renderer) return;

  let rawDt = (now - lastFrame) / 1000;
  lastFrame = now;
  if (!Number.isFinite(rawDt) || rawDt < 0) rawDt = 0.016;
  rawDt = Math.min(rawDt, 0.05);
  const dt = rawDt;
  game.time += dt;
  frameCount += 1;

  // Adaptive resolution: only steps down if the frame rate stays low.
  if (game.phase !== 'boot' && game.phase !== 'title' && perf.level < perf.levels.length - 1) {
    perf.acc += rawDt;
    perf.frames += 1;
    if (perf.frames >= 80) {
      const avg = perf.acc / perf.frames;
      perf.acc = 0;
      perf.frames = 0;
      if (avg > 0.041) {
        perf.level += 1;
        onResize();
      }
    }
  }

  if (!game.helpOpen) updateGameplay(dt);

  world.update(dt, game.time);
  pickups.update(game.time);
  ripples.update(dt);
  arc.update(dt);
  audio.update(dt, game.phase);

  updateCamera(dt);
  updateLiveHud();
  renderFrame(dt);

}

function showFatal(err) {
  console.error(err);
  const inner = dom.loading.querySelector('.loading-inner');
  if (inner) {
    inner.innerHTML = `
      <p class="loading-title">The ghat could not be lit</p>
      <p class="loading-sub">This game needs WebGL 2. Try a current desktop browser with hardware acceleration turned on, then reload.</p>`;
  }
}

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */

async function init() {
  // Let the loading veil paint before the heavy procedural generation starts.
  // A timeout is used instead of requestAnimationFrame so boot still completes
  // when the tab starts in the background.
  await new Promise((resolve) => window.setTimeout(resolve, 40));

  try {
    renderer = new THREE.WebGLRenderer({
      canvas: dom.canvas,
      antialias: false,
      alpha: false,
      depth: true,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
  } catch (err) {
    showFatal(err);
    return;
  }

  try {
    renderer.setClearColor(0x0a222c, 1);
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.VSMShadowMap;
    if ('transmissionResolutionScale' in renderer) renderer.transmissionResolutionScale = 0.85;

    perf.levels = [
      { dpr: Math.min(window.devicePixelRatio || 1, 1.5), scale: 1 },
      { dpr: Math.min(window.devicePixelRatio || 1, 1.0), scale: 1 },
      { dpr: 1, scale: 0.75 },
    ];
    perf.level = 0;

    camera = new THREE.PerspectiveCamera(35.5, window.innerWidth / window.innerHeight, 0.1, 900);

    world = createWorld(renderer);
    player = new Player(world.scene, world.textures);
    pickups = createPickups(world.scene, world.textures);
    ripples = new RippleSystem(world.scene);
    arc = new ArcParticles(world.scene, world.textures.soft);
    postfx = new PostFX(renderer);
    audio = new Soundscape();

    buildArghyaMarker();
    setupChips();
    bindEvents();
    onResize();

    // Initial title tableau
    player.root.position.set(0.4, PLAZA_Y, 15.2);
    player.root.rotation.y = 0;
    camera.position.copy(camState.pos);
    camera.lookAt(camState.target);
    camera.fov = camState.fov;
    camera.updateProjectionMatrix();

    setPhase('title');
    updateChips();
    dom.btnHelp.setAttribute('aria-expanded', 'false');
    world.setSunSink(0);
    postfx.resetMotion();

    lastFrame = performance.now();
    window.requestAnimationFrame(frame);
    dom.loading.classList.add('is-hidden');
    window.setTimeout(() => {
      dom.loading.style.display = 'none';
    }, 900);

    // Test hooks (read-only) for automated smoke checks.
    window.__chhath = {
      state: game,
      topScore,
      get phase() {
        return game.phase;
      },
      get collected() {
        return Array.from(game.collected);
      },
      get offers() {
        return game.offers.slice();
      },
      get nearPickup() {
        return game.nearPickup ? game.nearPickup.id : null;
      },
      get playerPos() {
        const p = player.root.position;
        return [p.x, p.y, p.z];
      },
      get pickupPositions() {
        return pickups.list.map((p) => ({
          id: p.id,
          collected: p.collected,
          x: p.root.position.x,
          z: p.root.position.z,
        }));
      },
      get qualityLevel() {
        return perf.level;
      },
      get renderInfo() {
        return {
          calls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
          textures: renderer.info.memory.textures,
          geometries: renderer.info.memory.geometries,
        };
      },
      api: { beginGame, collectPickup, enterArghya, startHold, endHold, releaseOffer, triggerTimeout, resetGame, replayArghya, toggleHelp },
    };
  } catch (err) {
    showFatal(err);
  }
}

function buildArghyaMarker() {
  markerGroup = new THREE.Group();
  markerGroup.position.set(ARGHYA_SPOT.x, 0.05, ARGHYA_SPOT.z);

  const outerGeo = new THREE.RingGeometry(0.82, 0.96, 56);
  outerGeo.rotateX(-Math.PI / 2);
  markerRing = new THREE.Mesh(
    outerGeo,
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.2, 1.45, 0.7),
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  markerRing.renderOrder = 4;
  markerGroup.add(markerRing);

  const innerGeo = new THREE.RingGeometry(0.42, 0.48, 44);
  innerGeo.rotateX(-Math.PI / 2);
  markerRing2 = new THREE.Mesh(
    innerGeo,
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.9, 1.7, 1.25),
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  markerRing2.position.y = 0.012;
  markerRing2.renderOrder = 4;
  markerGroup.add(markerRing2);

  markerBeacon = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: world.textures.soft,
      color: 0xffca80,
      transparent: true,
      opacity: 0.2,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  markerBeacon.scale.set(1.5, 4.4, 1);
  markerBeacon.position.y = 2.2;
  markerGroup.add(markerBeacon);

  markerGroup.visible = false;
  world.scene.add(markerGroup);
}

init();
