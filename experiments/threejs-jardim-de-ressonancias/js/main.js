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
const mobile = coarse || Math.min(window.innerWidth, window.innerHeight) < 820;
const harvestRadius = mobile ? 0.16 : 0.1;
const flowerCap = mobile ? 8 : MAX_FLOWERS;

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
let plantedOnce = false;
let tiltOn = false;
let orientBase = null;
const parallax = { x: 0, y: 0 };
const parallaxTarget = { x: 0, y: 0 };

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
	if (r > 11.6) {
		pos.x *= 11.6 / r;
		pos.z *= 11.6 / r;
	}
	pos.y = 0;
}

function notePlanted() {
	if (plantedOnce) return;
	plantedOnce = true;
	hint.classList.add('is-gone');
	statusEl.classList.add('is-gone');
}

function plantAt(nx, ny) {
	if (!garden || mode === 'idle') return;
	const pos = garden.groundAt(nx, ny);
	if (!pos) return;
	separate(pos);
	const midi = noteFromY(ny);
	const alive = live();
	if (alive.length >= flowerCap) release(alive[0]);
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
	garden.ripple(pos, midi);
	notePlanted();
}

function release(entity) {
	if (!entity || entity.state !== 'live') return;
	entity.state = 'fading';
	audio.chime(entity.flower.midi);
	entity.voice.release();
	garden.burst(entity.flower);
	garden.fade(entity.flower);
}

function placeCursor(el, track, on) {
	if (!on) {
		el.classList.remove('is-on', 'is-open', 'is-fist');
		return;
	}
	const rect = garden.dom.getBoundingClientRect();
	el.classList.add('is-on');
	el.classList.toggle('is-open', !!track.open);
	el.classList.toggle('is-fist', !!track.fist);
	el.style.left = `${rect.left + track.x * rect.width}px`;
	el.style.top = `${rect.top + track.y * rect.height}px`;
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
			const pos = garden.groundAt(tracks[i].x, tracks[i].y);
			garden.setIntent(i, pos ? {
				pos,
				progress: out.progress,
				midi: noteFromY(tracks[i].y)
			} : null);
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
		garden.setReticle(null);
		if (!tiltOn) {
			parallaxTarget.x = 0;
			parallaxTarget.y = 0;
		}
		return;
	}
	placeCursor(cursors[0], { x: pointer.x, y: pointer.y, open: true, fist: false }, true);
	const over = garden.nearest(pointer.x, pointer.y, harvestRadius);
	const ground = garden.groundAt(pointer.x, pointer.y);
	if (over != null) {
		garden.setReticle(null);
		cursors[0].classList.add('is-fist');
		cursors[0].classList.remove('is-open');
	} else {
		garden.setReticle(ground);
	}
	if (!tiltOn) {
		parallaxTarget.x = (pointer.x - 0.5) * 1.35;
		parallaxTarget.y = (pointer.y - 0.5) * 1.05;
	}
	garden.setIntent(0, null);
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
	else garden.setReticle(null);
	parallax.x += (parallaxTarget.x - parallax.x) * Math.min(1, dt * 3.2);
	parallax.y += (parallaxTarget.y - parallax.y) * Math.min(1, dt * 3.2);
	garden.setParallax(parallax.x, parallax.y);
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
	hint.classList.remove('is-gone');
}

function hideHandChips() {
	document.querySelectorAll('.jd-how, .jd-how-en').forEach((el) => {
		el.hidden = true;
	});
}

function enableTilt() {
	if (!mobile) return Promise.resolve();
	const DOE = window.DeviceOrientationEvent;
	if (!DOE) return Promise.resolve();
	let permission = Promise.resolve('granted');
	if (typeof DOE.requestPermission === 'function') {
		permission = DOE.requestPermission().catch(() => 'denied');
	}
	return permission.then((state) => {
		if (state !== 'granted') return;
		window.addEventListener('deviceorientation', (event) => {
			if (event.beta == null || event.gamma == null) return;
			if (!orientBase) orientBase = { b: event.beta, g: event.gamma };
			const gx = Math.max(-16, Math.min(16, event.gamma - orientBase.g));
			const by = Math.max(-16, Math.min(16, event.beta - orientBase.b));
			parallaxTarget.x = gx / 16;
			parallaxTarget.y = by / 16;
			tiltOn = true;
		}, true);
	});
}

enterBtn.addEventListener('click', () => {
	if (!garden || enterBtn.disabled) return;
	enterBtn.disabled = true;
	const tiltPromise = enableTilt();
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
				await Promise.race([
					cameraPromise,
					new Promise((_, reject) => {
						window.setTimeout(() => reject(new Error('camera-timeout')), 7000);
					})
				]);
				handsOk = true;
			} catch (err) {
				handsOk = false;
			}
		}
		mode = handsOk ? 'hands' : 'pointer';
		if (root) root.dataset.input = mode;
		dismissVeil();
		await tiltPromise;
		if (handsOk) {
			showHint('mão aberta planta · mão fechada colhe');
		} else {
			hideHandChips();
			statusEl.hidden = false;
			statusEl.textContent = 'Sem câmera';
			showHint('clique para plantar, clique numa flor para colher');
		}
		if (!audioReady && mode !== 'idle') {
			statusEl.hidden = false;
			statusEl.textContent = statusEl.textContent
				? `${statusEl.textContent} · Sem som neste browser.`
				: 'Sem som neste browser.';
		}
	})();
});

function localPoint(event) {
	const rect = garden.dom.getBoundingClientRect();
	const width = rect.width || 1;
	const height = rect.height || 1;
	return {
		x: Math.min(1, Math.max(0, (event.clientX - rect.left) / width)),
		y: Math.min(1, Math.max(0, (event.clientY - rect.top) / height))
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
	const hit = garden.nearest(point.x, point.y, harvestRadius);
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
