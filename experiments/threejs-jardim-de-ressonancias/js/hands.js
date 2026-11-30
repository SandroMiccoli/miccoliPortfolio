import { classifyLandmarks, matchDetections } from './gestures.js';

const WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

function landmarkerOptions(delegate) {
	return {
		baseOptions: {
			modelAssetPath: MODEL,
			delegate
		},
		runningMode: 'VIDEO',
		numHands: 2,
		minHandDetectionConfidence: 0.55,
		minHandPresenceConfidence: 0.5,
		minTrackingConfidence: 0.45
	};
}

export function createHands(video) {
	let fileset = null;
	let HandLandmarker = null;
	let landmarker = null;
	let delegate = 'GPU';
	let loading = null;
	let stream = null;
	let timer = null;
	let running = false;
	let lastTs = -1;
	let rebuilt = false;
	const tracks = [
		{ x: 0.5, y: 0.5, alive: false },
		{ x: 0.5, y: 0.5, alive: false }
	];
	const misses = [0, 0];
	const latest = [null, null];

	function preload() {
		if (!loading) {
			loading = (async () => {
				const vision = await import('@mediapipe/tasks-vision');
				HandLandmarker = vision.HandLandmarker;
				fileset = await vision.FilesetResolver.forVisionTasks(WASM);
				try {
					landmarker = await make('GPU');
				} catch (err) {
					rebuilt = true;
					landmarker = await make('CPU');
				}
			})();
		}
		return loading;
	}

	async function make(next) {
		delegate = next;
		return HandLandmarker.createFromOptions(fileset, landmarkerOptions(next));
	}

	async function rebuild(next) {
		if (landmarker) {
			try { landmarker.close(); } catch (err) { /* already closed */ }
		}
		landmarker = await make(next);
		lastTs = -1;
	}

	function open() {
		if (!navigator.mediaDevices?.getUserMedia) {
			return Promise.reject(new Error('camera-unavailable'));
		}
		let cameraError = null;
		const streamPromise = navigator.mediaDevices.getUserMedia({
			audio: false,
			video: {
				facingMode: 'user',
				width: { ideal: 640 },
				height: { ideal: 480 }
			}
		}).then(
			(media) => media,
			(err) => {
				cameraError = err;
				return null;
			}
		);
		return (async () => {
			await preload();
			const media = await streamPromise;
			if (!media) throw cameraError || new Error('camera-unavailable');
			stream = media;
			video.srcObject = stream;
			video.muted = true;
			video.playsInline = true;
			await video.play();
			running = true;
			schedule();
		})();
	}

	function schedule() {
		if (!running) return;
		timer = window.setTimeout(async () => {
			await tick();
			schedule();
		}, 48);
	}

	async function tick() {
		if (!running || document.hidden || !landmarker) return;
		if (video.readyState < 2) return;
		const ts = performance.now();
		if (ts <= lastTs) return;
		lastTs = ts;
		let result;
		try {
			result = landmarker.detectForVideo(video, ts);
		} catch (err) {
			if (!rebuilt && delegate === 'GPU') {
				rebuilt = true;
				try {
					await rebuild('CPU');
				} catch (cpuErr) {
					console.error(cpuErr);
					running = false;
				}
			}
			return;
		}
		const hands = (result.landmarks || []).slice(0, 2).map(classifyLandmarks);
		const matched = matchDetections(tracks, hands);
		for (let i = 0; i < 2; i++) {
			if (matched[i]) {
				tracks[i].x = matched[i].x;
				tracks[i].y = matched[i].y;
				tracks[i].alive = true;
				misses[i] = 0;
				latest[i] = matched[i];
			} else {
				misses[i] += 1;
				if (misses[i] > 4) {
					tracks[i].alive = false;
					latest[i] = null;
				}
			}
		}
	}

	function sample() {
		return latest;
	}

	function suspend() {
		running = false;
		if (timer) window.clearTimeout(timer);
		timer = null;
	}

	function resume() {
		if (!stream || running) return;
		running = true;
		schedule();
	}

	return { preload, open, sample, suspend, resume };
}
