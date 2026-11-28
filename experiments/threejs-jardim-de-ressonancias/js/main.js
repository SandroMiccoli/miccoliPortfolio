import { createGarden } from './garden.js';
import { createAudio } from './audio.js';
import { createHands } from './hands.js';
import {
	MAX_FLOWERS,
	PERIODS,
	createTrack,
	noteFromY,
	stepTrack
} from './gestures.js';

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = window.matchMedia('(pointer: coarse)').matches;
const harvestRadius = coarse ? 0.11 : 0.075;

const root = document.querySelector('.jd-root');
const stage = document.getElementById('jd-stage');
const veil = document.getElementById('jd-veil');
const enterBtn = document.getElementById('jd-enter');
const hint = document.getElementById('jd-hint');
const statusEl = document.getElementById('jd-status');
const errorEl = document.getElementById('jd-error');
const cursors = [
	document.getElementById('jd-cursor-0'),
	document.getElementById('jd-cursor-1')
];
const video = document.getElementById('jd-cam');

const audio = createAudio();
const hands = createHands(video);
const tracks = [createTrack(), createTrack()];
const entities = [];

let garden = null;
let mode = 'idle';
let audioReady = false;
let loopOn = false;
let raf = 0;
let last = performance.now();
let clock0 = performance.now() / 1000;
let seq = 0;
let periodSeq = 0;
let pointer = null;
let lastPointerAct = 0;
let handsFailed = false;

try {
	garden = createGarden(stage, { reduceMotion });
} catch (err) {
	console.error(err);
	errorEl.hidden = false;
	enterBtn.disabled = true;
}

hands.preload().catch((err) => {
	handsFailed = true;
	console.warn(err);
});

function musicNow() {
	if (audioReady) return audio.seconds();
	return performance.now() / 1000 - clock0;
}

function live() {
	return entities.filter((entity) => entity.state === 'live');
}

function separate(pos) {
	for (let pass = 0; pass < 3; pass++) {
		for (const entity of entities) {
			if (entity.state !== 'live') continue;
			const p = entity.flower.group.position;
			const dx = pos.x - p.x;
			const dz = pos.z - p.z;
			const d = Math.hypot(dx, dz) || 0.0001;
			if (d < 0.62) {
				pos.x += (dx / d) * (0.62 - d);
				pos.z += (dz / d) * (0.62 - d);
			}
		}
	}
	const r = Math.hypot(pos.x, pos.z);
	if (r > 5.7) {
		pos.x *= 5.7 / r;
		pos.z *= 5.7 / r;
	}
	pos.y = 0;
}

function plantAt(nx, ny) {
	if (!garden || mode === 'idle') return;
	const pos = garden.groundAt(nx, ny);
	separate(pos);
	const midi = noteFromY(ny);
	const alive = live();
	if (alive.length >= MAX_FLOWERS) release(alive[0]);
	const period = PERIODS[periodSeq % PERIODS.length];
	const index = periodSeq;
	periodSeq += 1;
	const id = ++seq;
	const music = musicNow();
	const origin = music + 0.16;
	const voice = audioReady
		? audio.voice({ midi, period, origin, index })
		: { release() {} };
	const flower = garden.plant({ id, position: pos, midi, period, born: music, origin });
	entities.push({ id, voice, flower, state: 'live' });
}

function release(entity) {
	if (!entity || entity.state !== 'live') return;
	entity.state = 'fading';
	entity.voice.release();
	garden.fade(entity.flower);
}

function placeCursor(el, track, on) {
	if (!on) {
		el.classList.remove('is-on', 'is-open', 'is-fist');
		return;
	}
	el.classList.add('is-on');
	el.classList.toggle('is-open', !!track.open);
	el.classList.toggle('is-fist', !!track.fist);
	el.style.left = `${track.x * 100}%`;
	el.style.top = `${track.y * 100}%`;
}

function applyHands(now) {
	const samples = hands.sample();
	for (let i = 0; i < 2; i++) {
		const out = stepTrack(tracks[i], samples[i], now, (x, y) => garden.nearest(x, y, harvestRadius));
		placeCursor(cursors[i], tracks[i], out.show);
		if (out.harvestId != null) {
			release(entities.find((entity) => entity.id === out.harvestId));
			garden.setIntent(i, null);
		} else if (out.plant) {
			plantAt(tracks[i].x, tracks[i].y);
			garden.setIntent(i, null);
		} else if (out.progress > 0.05) {
			garden.setIntent(i, {
				pos: garden.groundAt(tracks[i].x, tracks[i].y),
				progress: out.progress,
				midi: noteFromY(tracks[i].y)
			});
		} else {
			garden.setIntent(i, null);
		}
	}
}

function applyPointer() {
	placeCursor(cursors[1], { open: false, fist: false }, false);
	if (!pointer) {
		placeCursor(cursors[0], { open: false, fist: false }, false);
		garden.setIntent(0, null);
		return;
	}
	placeCursor(cursors[0], { x: pointer.x, y: pointer.y, open: true, fist: false }, true);
	const over = garden.pick(pointer.x, pointer.y) ?? (coarse ? garden.nearest(pointer.x, pointer.y, harvestRadius) : null);
	if (over != null) {
		garden.setIntent(0, null);
		cursors[0].classList.add('is-fist');
		cursors[0].classList.remove('is-open');
	} else {
		garden.setIntent(0, {
			pos: garden.groundAt(pointer.x, pointer.y),
			progress: 0.42,
			midi: noteFromY(pointer.y)
		});
	}
	garden.setIntent(1, null);
}

function frame(t) {
	if (!loopOn || !garden) return;
	const dt = Math.min(0.05, (t - last) / 1000);
	last = t;
	for (let i = entities.length - 1; i >= 0; i--) {
		if (entities[i].flower.removed) entities.splice(i, 1);
	}
	if (mode === 'hands') applyHands(t / 1000);
	else if (mode === 'pointer') applyPointer();
	garden.update(dt, musicNow(), t / 1000);
	garden.render();
	raf = requestAnimationFrame(frame);
}

function startLoop() {
	if (loopOn || !garden) return;
	loopOn = true;
	last = performance.now();
	raf = requestAnimationFrame(frame);
}

function stopLoop() {
	loopOn = false;
	cancelAnimationFrame(raf);
}

function dismissVeil() {
	veil.classList.add('is-gone');
	enterBtn.blur();
	window.setTimeout(() => {
		veil.hidden = true;
	}, 900);
}

function showHint(text) {
	hint.textContent = text;
	hint.hidden = false;
	window.setTimeout(() => hint.classList.add('is-gone'), 8500);
}

enterBtn.addEventListener('click', () => {
	if (!garden || enterBtn.disabled) return;
	enterBtn.disabled = true;
	enterBtn.textContent = 'a abrir…';
	const audioPromise = audio.start();
	const cameraPromise = handsFailed ? null : hands.open();
	(async () => {
		try {
			await audioPromise;
			audioReady = true;
		} catch (err) {
			console.error(err);
			audioReady = false;
			clock0 = performance.now() / 1000;
		}
		let handsOk = false;
		if (cameraPromise) {
			try {
				await cameraPromise;
				handsOk = true;
			} catch (err) {
				handsOk = false;
			}
		}
		mode = handsOk ? 'hands' : 'pointer';
		dismissVeil();
		if (handsOk) {
			showHint('mão aberta planta · mão fechada colhe');
		} else {
			statusEl.hidden = false;
			statusEl.textContent = 'Sem câmara — toque para plantar, toque numa flor para colher.';
		}
		if (!audioReady && mode !== 'idle') {
			statusEl.hidden = false;
			statusEl.textContent = statusEl.textContent
				? `${statusEl.textContent} Sem som neste browser.`
				: 'Sem som neste browser.';
		}
	})();
});

function localPoint(event) {
	return {
		x: event.clientX / window.innerWidth,
		y: event.clientY / window.innerHeight
	};
}

function uiTarget(event) {
	return event.target instanceof Element && event.target.closest('a, button, .jd-veil');
}

window.addEventListener('pointermove', (event) => {
	if (mode !== 'pointer') return;
	pointer = localPoint(event);
});

window.addEventListener('pointerdown', (event) => {
	if (mode !== 'pointer' || uiTarget(event)) return;
	if (event.button != null && event.button !== 0) return;
	const now = performance.now();
	if (now - lastPointerAct < 240) return;
	lastPointerAct = now;
	const point = localPoint(event);
	pointer = point;
	const hit = garden.pick(point.x, point.y) ?? (coarse ? garden.nearest(point.x, point.y, harvestRadius) : null);
	if (hit != null) {
		release(entities.find((entity) => entity.id === hit));
		return;
	}
	plantAt(point.x, point.y);
});

window.addEventListener('pointerleave', () => {
	if (mode === 'pointer') pointer = null;
});

stage.addEventListener('contextmenu', (event) => event.preventDefault());

document.addEventListener('visibilitychange', () => {
	if (document.hidden) {
		stopLoop();
		audio.pause();
		hands.suspend();
	} else {
		audio.resume();
		if (mode === 'hands') hands.resume();
		startLoop();
	}
});

startLoop();

if (root) root.dataset.ready = garden ? 'yes' : 'no';
