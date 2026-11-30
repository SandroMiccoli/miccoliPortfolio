import * as Tone from 'tone';

const HARMONICITY = [2, 2.51, 3.01, 1.51, 4.01];
const MOD_INDEX = [1.15, 1.7, 2.05, 0.85, 1.45];
const mobile = window.matchMedia('(pointer: coarse)').matches || Math.min(window.innerWidth, window.innerHeight) < 820;

// Shared bed: warmth → delay → reverb → limiter. Each flower is one FM voice
// on its own loop, long enough to drift against the others.
export function createAudio() {
	let booted = false;
	let started = false;
	let bus;
	let reverb;
	let master;
	let drone;
	let droneGain;
	let chimeSynth;

	function start() {
		if (!booted) {
			const AudioCtx = window.AudioContext || window.webkitAudioContext;
			if (mobile && AudioCtx) {
				try {
					Tone.setContext(new AudioCtx({ latencyHint: 'playback' }));
				} catch (err) {
					console.warn(err);
				}
			}
			try {
				if (Tone.context) Tone.context.lookAhead = mobile ? 0.1 : 0.03;
			} catch (err) {
				console.warn(err);
			}
		}
		return Tone.start().then(() => boot());
	}

	async function boot() {
		if (booted) return;
		booted = true;

		bus = new Tone.Gain(1);
		const warmth = new Tone.Filter({ frequency: 4800, type: 'lowpass', rolloff: -12 });
		const delay = new Tone.FeedbackDelay({
			delayTime: mobile ? 0.28 : 0.42,
			feedback: mobile ? 0.16 : 0.32,
			wet: mobile ? 0.12 : 0.28,
			maxDelay: 1.2
		});
		reverb = mobile
			? new Tone.Freeverb({ roomSize: 0.55, dampening: 2600, wet: 0.28 })
			: new Tone.Reverb({ decay: 7.5, preDelay: 0.02, wet: 0.5 });
		const limiter = new Tone.Limiter(-2);
		master = new Tone.Gain(0.9);

		bus.connect(warmth);
		warmth.connect(delay);
		delay.connect(reverb);
		reverb.connect(limiter);
		limiter.connect(master);
		master.connect(Tone.Destination);
		Tone.Destination.volume.value = -2;

		const droneFilter = new Tone.Filter({ frequency: 240, type: 'lowpass', rolloff: -12 });
		droneGain = new Tone.Gain(0.0001);
		if (mobile) {
			drone = new Tone.Synth({
				oscillator: { type: 'sine' },
				envelope: { attack: 3, decay: 0.2, sustain: 1, release: 4 },
				volume: -16
			});
		} else {
			drone = new Tone.PolySynth(Tone.Synth, {
				oscillator: { type: 'fatsine', count: 3, spread: 10 },
				envelope: { attack: 4, decay: 0.4, sustain: 1, release: 6 },
				volume: -10
			});
		}
		drone.connect(droneFilter);
		droneFilter.connect(droneGain);
		droneGain.connect(reverb);

		const lfo = new Tone.LFO({ frequency: 0.03, min: 150, max: 360 });
		lfo.connect(droneFilter.frequency);

		if (reverb.ready) await reverb.ready;
		Tone.Transport.bpm.value = 60;
		Tone.Transport.start();
		lfo.start();
		drone.triggerAttack(mobile ? 'C2' : ['C2', 'G2', 'D3']);
		droneGain.gain.rampTo(mobile ? 0.03 : 0.045, 7);
		started = true;
	}

	function seconds() {
		if (!started) return 0;
		return Tone.Transport.seconds;
	}

	function voice({ midi, period, origin, index }) {
		const freq = 440 * Math.pow(2, (midi - 69) / 12);
		const i = Math.abs(index) % HARMONICITY.length;
		const synth = mobile
			? new Tone.Synth({
				oscillator: { type: 'triangle' },
				envelope: { attack: 0.02, decay: 0.36, sustain: 0, release: 0.9 }
			})
			: new Tone.FMSynth({
				harmonicity: HARMONICITY[i],
				modulationIndex: MOD_INDEX[i],
				oscillator: { type: 'sine' },
				envelope: { attack: 0.012, decay: 0.42, sustain: 0, release: 1.7 },
				modulation: { type: 'sine' },
				modulationEnvelope: { attack: 0.008, decay: 0.22, sustain: 0, release: 0.25 }
			});
		const gain = new Tone.Gain(0.0001);
		synth.connect(gain);
		gain.connect(bus);
		const level = (mobile ? 0.16 : 0.2) - Math.min(0.05, Math.max(0, (midi - 48) / 40) * 0.05);
		gain.gain.rampTo(level, 0.6);
		const velocity = 0.5 + (i * 0.04);

		let alive = true;
		const eventId = Tone.Transport.scheduleRepeat((time) => {
			if (!alive) return;
			synth.triggerAttackRelease(freq, 0.42, time, velocity);
		}, period, origin);

		return {
			release() {
				if (!alive) return;
				alive = false;
				Tone.Transport.clear(eventId);
				const t = Tone.now();
				gain.gain.cancelScheduledValues(t);
				gain.gain.setValueAtTime(Math.max(gain.gain.value, 0.0001), t);
				gain.gain.linearRampToValueAtTime(0.0001, t + 1.2);
				window.setTimeout(() => {
					synth.dispose();
					gain.dispose();
				}, 1500);
			}
		};
	}

	function pause() {
		if (started) Tone.Transport.pause();
	}

	function chime(midi) {
		if (!started || midi == null) return;
		if (!chimeSynth) {
			chimeSynth = new Tone.Synth({
				oscillator: { type: 'sine' },
				envelope: { attack: 0.01, decay: 0.45, sustain: 0, release: 0.9 },
				volume: -10
			});
			chimeSynth.connect(bus);
		}
		const freq = 440 * Math.pow(2, (midi - 69) / 12);
		chimeSynth.triggerAttackRelease(freq, mobile ? 0.45 : 0.7, undefined, 0.35);
	}

	function resume() {
		const pending = Tone.context && Tone.context.resume ? Tone.context.resume() : null;
		const run = () => {
			if (started) Tone.Transport.start();
		};
		if (pending && pending.then) pending.then(run).catch(run);
		else run();
	}

	return { start, seconds, voice, chime, pause, resume };
}
