// Pure gesture and pitch helpers. No DOM, so they can be checked without a browser.

export const MAX_FLOWERS = 16;

export const STILL_TIME = 0.6;
export const STILL_EPS = 0.02;
export const REARM_EPS = 0.046;
export const HARVEST_HOLD = 0.28;
export const HARVEST_GAP = 0.48;

export const SCALE = [48, 50, 52, 55, 57, 60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84];

export const PERIODS = [
	2, 2.1, 2.25, 2.4, 2.55, 2.7, 2.85, 3.05,
	2.05, 2.18, 2.33, 2.48, 2.66, 2.92, 3.2, 3.4
];

const TIPS = [8, 12, 16, 20];
const PIPS = [6, 10, 14, 18];
const HUE = { 0: 32, 2: 16, 4: 348, 7: 192, 9: 272 };

export function clamp01(v) {
	return Math.max(0, Math.min(1, v));
}

export function noteFromY(y) {
	const t = 1 - clamp01((y - 0.06) / 0.88);
	const i = Math.round(t * (SCALE.length - 1));
	return SCALE[i];
}

export function hueFromMidi(midi) {
	return HUE[((midi % 12) + 12) % 12] ?? 36;
}

export function classifyLandmarks(lm) {
	if (!lm || lm.length < 21) {
		return { open: false, fist: false, x: 0.5, y: 0.5 };
	}
	const wrist = lm[0];
	let extended = 0;
	for (let i = 0; i < 4; i++) {
		const tip = lm[TIPS[i]];
		const pip = lm[PIPS[i]];
		const tipD = Math.hypot(tip.x - wrist.x, tip.y - wrist.y);
		const pipD = Math.hypot(pip.x - wrist.x, pip.y - wrist.y);
		if (tipD > pipD * 1.08) extended += 1;
	}
	return {
		open: extended >= 3,
		fist: extended === 0,
		x: 1 - (lm[0].x + lm[9].x) * 0.5,
		y: (lm[0].y + lm[9].y) * 0.5
	};
}

export function createTrack() {
	return {
		alive: false,
		x: 0.5,
		y: 0.5,
		smoothX: 0.5,
		smoothY: 0.5,
		anchorX: 0.5,
		anchorY: 0.5,
		stillAt: null,
		armed: true,
		cooldown: 0,
		harvestId: null,
		harvestAt: 0,
		harvestReady: 0,
		open: false,
		fist: false
	};
}

export function matchDetections(prev, hands) {
	const used = new Set();
	const out = [null, null];
	for (let t = 0; t < out.length; t++) {
		if (!prev[t] || !prev[t].alive) continue;
		let best = -1;
		let bestD = 0.22;
		for (let i = 0; i < hands.length; i++) {
			if (used.has(i)) continue;
			const d = Math.hypot(hands[i].x - prev[t].x, hands[i].y - prev[t].y);
			if (d < bestD) {
				bestD = d;
				best = i;
			}
		}
		if (best >= 0) {
			used.add(best);
			out[t] = hands[best];
		}
	}
	for (let i = 0; i < hands.length; i++) {
		if (used.has(i)) continue;
		const slot = out.findIndex((v) => v == null);
		if (slot >= 0) {
			out[slot] = hands[i];
			used.add(i);
		}
	}
	return out;
}

// Advances one hand. `nearest(x, y)` returns a flower id or null.
export function stepTrack(track, hand, now, nearest) {
	const out = { show: false, plant: false, harvestId: null, progress: 0 };
	if (!hand) {
		track.alive = false;
		track.open = false;
		track.fist = false;
		track.harvestId = null;
		track.stillAt = null;
		return out;
	}

	const first = !track.alive;
	track.alive = true;
	track.open = !!hand.open;
	track.fist = !!hand.fist && !hand.open;
	if (first) {
		track.smoothX = hand.x;
		track.smoothY = hand.y;
		track.anchorX = hand.x;
		track.anchorY = hand.y;
		track.stillAt = now;
	} else {
		track.smoothX += (hand.x - track.smoothX) * 0.5;
		track.smoothY += (hand.y - track.smoothY) * 0.5;
	}
	track.x = track.smoothX;
	track.y = track.smoothY;
	out.show = true;

	if (track.fist) {
		const id = nearest(track.x, track.y);
		if (id == null || id !== track.harvestId) {
			track.harvestId = id;
			track.harvestAt = now;
		} else if (now - track.harvestAt >= HARVEST_HOLD && now >= track.harvestReady) {
			out.harvestId = id;
			track.harvestReady = now + HARVEST_GAP;
			track.harvestId = null;
			track.harvestAt = now;
		}
		track.stillAt = null;
		return out;
	}

	track.harvestId = null;
	if (!track.open) {
		track.armed = true;
		track.stillAt = null;
		track.anchorX = track.x;
		track.anchorY = track.y;
		return out;
	}

	const moved = Math.hypot(track.x - track.anchorX, track.y - track.anchorY);
	if (moved > REARM_EPS) track.armed = true;
	if (moved > STILL_EPS) {
		track.anchorX = track.x;
		track.anchorY = track.y;
		track.stillAt = now;
		return out;
	}
	if (track.stillAt == null) track.stillAt = now;
	const progress = (now - track.stillAt) / STILL_TIME;
	if (track.armed && progress >= 1 && now >= track.cooldown) {
		out.plant = true;
		track.armed = false;
		track.cooldown = now + 0.35;
		track.stillAt = now;
		return out;
	}
	out.progress = track.armed ? clamp01(progress) : 0;
	return out;
}
