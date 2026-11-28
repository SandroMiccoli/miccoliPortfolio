import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { hueFromMidi } from './gestures.js';

const NIGHT = 0x07060d;
const GARDEN_R = 12;
const FLOWER_SCALE = 1.75;

const GradeShader = {
	uniforms: {
		tDiffuse: { value: null },
		uTime: { value: 0 }
	},
	vertexShader: `
		varying vec2 vUv;
		void main() {
			vUv = uv;
			gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
		}
	`,
	fragmentShader: `
		uniform sampler2D tDiffuse;
		uniform float uTime;
		varying vec2 vUv;
		void main() {
			vec2 c = vUv - 0.5;
			float r2 = dot(c, c);
			float amt = 0.0011 + r2 * 0.0045;
			float colR = texture2D(tDiffuse, vUv + c * amt).r;
			float colG = texture2D(tDiffuse, vUv).g;
			float colB = texture2D(tDiffuse, vUv - c * amt).b;
			vec3 color = vec3(colR, colG, colB);
			float grain = fract(sin(dot(vUv * vec2(920.0, 640.0) + uTime, vec2(12.9898, 78.233))) * 43758.5453);
			color += (grain - 0.5) * 0.028;
			float vig = smoothstep(0.78, 0.22, length(c));
			color *= mix(0.62, 1.0, vig);
			gl_FragColor = vec4(color, 1.0);
		}
	`
};

function pixelRatio() {
	const dpr = window.devicePixelRatio || 1;
	const narrow = Math.min(window.innerWidth, window.innerHeight) < 820;
	return Math.min(dpr, narrow ? 1.15 : 1.5);
}

function glowTexture() {
	const c = document.createElement('canvas');
	c.width = 128;
	c.height = 128;
	const g = c.getContext('2d');
	const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
	grd.addColorStop(0, 'rgba(255,255,255,0.95)');
	grd.addColorStop(0.22, 'rgba(255,255,255,0.4)');
	grd.addColorStop(0.55, 'rgba(255,255,255,0.08)');
	grd.addColorStop(1, 'rgba(255,255,255,0)');
	g.fillStyle = grd;
	g.fillRect(0, 0, 128, 128);
	const tex = new THREE.CanvasTexture(c);
	tex.colorSpace = THREE.SRGBColorSpace;
	return tex;
}

function groundTexture() {
	const c = document.createElement('canvas');
	c.width = 512;
	c.height = 512;
	const g = c.getContext('2d');
	const grd = g.createRadialGradient(256, 256, 16, 256, 256, 256);
	grd.addColorStop(0, '#3a4260');
	grd.addColorStop(0.38, '#1a1e30');
	grd.addColorStop(1, '#07060d');
	g.fillStyle = grd;
	g.fillRect(0, 0, 512, 512);
	g.fillStyle = 'rgba(214, 224, 255, 0.07)';
	g.beginPath();
	g.ellipse(256, 268, 120, 42, 0, 0, Math.PI * 2);
	g.fill();
	for (let i = 0; i < 90; i++) {
		g.fillStyle = `rgba(190, 198, 230, ${Math.random() * 0.07})`;
		g.fillRect(Math.random() * 512, Math.random() * 512, 1.4, 1.4);
	}
	const tex = new THREE.CanvasTexture(c);
	tex.colorSpace = THREE.SRGBColorSpace;
	return tex;
}

function colorFromMidi(midi) {
	return new THREE.Color().setHSL((hueFromMidi(midi) % 360) / 360, 0.7, 0.58);
}

function pulseEnv(phase) {
	const attack = 0.05;
	if (phase < attack) return phase / attack;
	const rest = 0.46;
	if (phase > rest) return 0;
	const u = (phase - attack) / (rest - attack);
	return Math.pow(1 - u, 1.4);
}

export function createGarden(container, { reduceMotion = false } = {}) {
	const renderer = new THREE.WebGLRenderer({
		antialias: false,
		alpha: false,
		powerPreference: 'high-performance',
		stencil: false
	});
	renderer.setClearColor(NIGHT, 1);
	renderer.outputColorSpace = THREE.SRGBColorSpace;
	renderer.toneMapping = THREE.ACESFilmicToneMapping;
	renderer.toneMappingExposure = 0.9;
	renderer.domElement.setAttribute('aria-hidden', 'true');
	container.appendChild(renderer.domElement);

	const scene = new THREE.Scene();
	scene.background = new THREE.Color(NIGHT);
	scene.fog = new THREE.FogExp2(NIGHT, 0.05);

	const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 80);
	const camBase = new THREE.Vector3();
	const look = new THREE.Vector3();
	const lookBase = new THREE.Vector3(0, 0, 0.2);
	let parX = 0;
	let parY = 0;

	const composer = new EffectComposer(renderer);
	composer.addPass(new RenderPass(scene, camera));
	const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.4, 0.36, 0.72);
	composer.addPass(bloom);
	const grade = new ShaderPass(GradeShader);
	composer.addPass(grade);
	composer.addPass(new OutputPass());

	const raycaster = new THREE.Raycaster();
	const pointer = new THREE.Vector2();
	const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
	const rayMeshes = [];
	const flowers = [];

	const glow = glowTexture();
	const petalGeo = new THREE.SphereGeometry(0.15, 12, 8);
	petalGeo.scale(0.62, 1.85, 0.32);
	petalGeo.translate(0, 0.3, 0);
	const innerGeo = new THREE.SphereGeometry(0.1, 10, 8);
	innerGeo.scale(0.7, 1.45, 0.4);
	innerGeo.translate(0, 0.18, 0);
	const coreGeo = new THREE.SphereGeometry(0.075, 12, 10);
	const stemGeo = new THREE.CylinderGeometry(0.012, 0.022, 1, 6);
	const discGeo = new THREE.CircleGeometry(0.26, 24);
	const ringGeo = new THREE.RingGeometry(0.2, 0.26, 48);

	buildSet();
	const mobileView = Math.min(window.innerWidth, window.innerHeight) < 820;
	const particles = buildParticles(reduceMotion ? 70 : mobileView ? 90 : 150);
	const rings = [0, 1].map(() => makeRing());
	const reticle = makeRing();
	const ripples = [0, 1, 2, 3].map(() => ({ mesh: makeRing(), life: 0 }));
	let rippleI = 0;
	const bursts = createBursts();

	function buildSet() {
		const ground = new THREE.Mesh(
			new THREE.CircleGeometry(22, 64),
			new THREE.MeshBasicMaterial({ map: groundTexture(), color: 0xffffff })
		);
		ground.rotation.x = -Math.PI / 2;
		ground.position.y = 0;
		scene.add(ground);

		for (let i = 0; i < 8; i++) {
			const a = (i / 8) * Math.PI * 2;
			const r = 7.2 + (i % 3) * 0.6;
			const h = 0.7 + (i % 4) * 0.35;
			const shrub = new THREE.Mesh(
				new THREE.ConeGeometry(0.38 + (i % 3) * 0.12, h, 5),
				new THREE.MeshBasicMaterial({ color: 0x10121c })
			);
			shrub.position.set(Math.cos(a) * r, h * 0.5, Math.sin(a) * r * 0.75 - 1.2);
			scene.add(shrub);
		}

		const moonMat = new THREE.SpriteMaterial({
			map: glow,
			color: 0xb7c3e2,
			transparent: true,
			opacity: 0.16,
			depthWrite: false,
			blending: THREE.AdditiveBlending,
			toneMapped: false
		});
		const moon = new THREE.Sprite(moonMat);
		moon.position.set(-6.2, 8.4, -11);
		moon.scale.set(3.4, 3.4, 1);
		scene.add(moon);
	}

	function buildParticles(count) {
		const positions = new Float32Array(count * 3);
		const colors = new Float32Array(count * 3);
		const sizes = new Float32Array(count);
		const seeds = [];
		const palette = [new THREE.Color('#ffe1b0'), new THREE.Color('#d5defc'), new THREE.Color('#ffd0e2')];
		for (let i = 0; i < count; i++) {
			const star = i % 7 === 0;
			const seed = {
				x: (Math.random() - 0.5) * 12,
				y: star ? 2.4 + Math.random() * 3.2 : 0.25 + Math.random() * 2.2,
				z: -4 + Math.random() * 6,
				rise: star ? 0.01 + Math.random() * 0.02 : 0.05 + Math.random() * 0.12,
				span: star ? 1.2 : 2.2 + Math.random() * 1.6,
				phase: Math.random() * Math.PI * 2,
				speed: 0.15 + Math.random() * 0.45,
				amp: 0.15 + Math.random() * 0.55
			};
			seeds.push(seed);
			positions[i * 3] = seed.x;
			positions[i * 3 + 1] = seed.y;
			positions[i * 3 + 2] = seed.z;
			const col = palette[i % palette.length];
			colors[i * 3] = col.r;
			colors[i * 3 + 1] = col.g;
			colors[i * 3 + 2] = col.b;
			sizes[i] = star ? 3.5 + Math.random() * 2.5 : 5 + Math.random() * 6;
		}
		const geo = new THREE.BufferGeometry();
		geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
		geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
		geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
		const mat = new THREE.ShaderMaterial({
			transparent: true,
			depthWrite: false,
			blending: THREE.AdditiveBlending,
			toneMapped: false,
			uniforms: {},
			vertexShader: `
				attribute float aSize;
				attribute vec3 aColor;
				varying vec3 vColor;
				void main() {
					vColor = aColor;
					vec4 mv = modelViewMatrix * vec4(position, 1.0);
					gl_PointSize = clamp(aSize * (70.0 / max(6.0, -mv.z)), 1.0, 12.0);
					gl_Position = projectionMatrix * mv;
				}
			`,
			fragmentShader: `
				varying vec3 vColor;
				void main() {
					vec2 d = gl_PointCoord - vec2(0.5);
					float r = length(d);
					if (r > 0.5) discard;
					float a = smoothstep(0.5, 0.05, r);
					gl_FragColor = vec4(vColor * 0.55, a);
				}
			`
		});
		const points = new THREE.Points(geo, mat);
		scene.add(points);
		return { positions, seeds, geo, drift: reduceMotion ? 0.35 : 1 };
	}

	function makeRing() {
		const mat = new THREE.MeshBasicMaterial({
			color: 0xffe1b8,
			transparent: true,
			opacity: 0,
			depthWrite: false,
			blending: THREE.AdditiveBlending,
			toneMapped: false,
			side: THREE.DoubleSide
		});
		const mesh = new THREE.Mesh(ringGeo, mat);
		mesh.rotation.x = -Math.PI / 2;
		mesh.visible = false;
		scene.add(mesh);
		return mesh;
	}

	function litMaterial(color, opacity) {
		return new THREE.MeshBasicMaterial({
			color,
			transparent: true,
			opacity,
			toneMapped: false,
			depthWrite: true
		});
	}

	function plant({ id, position, midi, period, born, origin }) {
		const color = colorFromMidi(midi);
		const stemColor = color.clone().multiplyScalar(0.35);
		const materials = [];
		const group = new THREE.Group();
		group.position.copy(position);
		group.position.y = 0;
		const stemH = 0.48 + (midi % 5) * 0.045;
		const stem = new THREE.Mesh(stemGeo, litMaterial(stemColor, 1));
		stem.scale.y = stemH;
		stem.position.y = stemH * 0.5;
		materials.push(stem.material);
		group.add(stem);

		const head = new THREE.Group();
		head.position.y = stemH;
		group.add(head);

		const petals = [];
		const petalMat = litMaterial(color, 1);
		materials.push(petalMat);
		const count = 6 + (midi % 3);
		for (let i = 0; i < count; i++) {
			const pivot = new THREE.Group();
			pivot.rotation.y = (i / count) * Math.PI * 2;
			const petal = new THREE.Mesh(petalGeo, petalMat);
			petal.userData.id = id;
			rayMeshes.push(petal);
			pivot.add(petal);
			head.add(pivot);
			petals.push(petal);
		}
		const innerMat = litMaterial(color.clone().lerp(new THREE.Color('#fff6ea'), 0.22), 1);
		materials.push(innerMat);
		for (let i = 0; i < 4; i++) {
			const pivot = new THREE.Group();
			pivot.rotation.y = (i / 4) * Math.PI * 2 + 0.4;
			const petal = new THREE.Mesh(innerGeo, innerMat);
			petal.userData.id = id;
			rayMeshes.push(petal);
			pivot.add(petal);
			head.add(pivot);
			petals.push(petal);
		}
		const coreMat = litMaterial(color.clone().lerp(new THREE.Color('#fffaf4'), 0.28), 1);
		materials.push(coreMat);
		const core = new THREE.Mesh(coreGeo, coreMat);
		core.position.y = 0.08;
		core.userData.id = id;
		rayMeshes.push(core);
		head.add(core);

		const discMat = new THREE.MeshBasicMaterial({
			color,
			transparent: true,
			opacity: 0.2,
			depthWrite: false,
			blending: THREE.AdditiveBlending,
			toneMapped: false,
			side: THREE.DoubleSide
		});
		materials.push(discMat);
		const disc = new THREE.Mesh(discGeo, discMat);
		disc.rotation.x = -Math.PI / 2;
		disc.position.y = 0.025;
		disc.userData.id = id;
		rayMeshes.push(disc);
		group.add(disc);

		const haloMat = new THREE.SpriteMaterial({
			map: glow,
			color,
			transparent: true,
			opacity: 0.22,
			depthWrite: false,
			blending: THREE.AdditiveBlending,
			toneMapped: false
		});
		materials.push(haloMat);
		const halo = new THREE.Sprite(haloMat);
		halo.position.y = stemH + 0.15;
		halo.scale.set(1.35, 1.35, 1);
		group.add(halo);

		const poolMat = new THREE.MeshBasicMaterial({
			color,
			transparent: true,
			opacity: 0.14,
			depthWrite: false,
			blending: THREE.AdditiveBlending,
			toneMapped: false,
			side: THREE.DoubleSide
		});
		materials.push(poolMat);
		const pool = new THREE.Mesh(discGeo, poolMat);
		pool.rotation.x = -Math.PI / 2;
		pool.position.y = 0.015;
		pool.scale.setScalar(1.7);
		group.add(pool);

		stem.userData.id = id;
		rayMeshes.push(stem);
		scene.add(group);

		const flower = {
			id,
			group,
			head,
			petals,
			core,
			disc,
			halo,
			pool,
			materials,
			period,
			born,
			origin,
			midi,
			spin: (midi % 2 === 0 ? 1 : -1) * (0.08 + (midi % 4) * 0.02),
			fading: false,
			fade: 1,
			removed: false,
			base: new THREE.Vector3(),
			headWorld: new THREE.Vector3()
		};
		flowers.push(flower);
		return flower;
	}

	function fade(flower) {
		if (!flower || flower.fading || flower.removed) return;
		flower.fading = true;
		flower.materials.forEach((m) => {
			m.depthWrite = false;
		});
	}

	function drop(flower) {
		scene.remove(flower.group);
		flower.materials.forEach((m) => m.dispose());
		for (let i = rayMeshes.length - 1; i >= 0; i--) {
			if (rayMeshes[i].userData.id === flower.id) rayMeshes.splice(i, 1);
		}
		const idx = flowers.indexOf(flower);
		if (idx >= 0) flowers.splice(idx, 1);
		flower.removed = true;
	}

	function createBursts() {
		const sparks = 20;
		const slotsN = 4;
		const positions = new Float32Array(slotsN * sparks * 3);
		const colors = new Float32Array(slotsN * sparks * 3);
		positions.fill(0);
		for (let i = 1; i < positions.length; i += 3) positions[i] = -20;
		const geo = new THREE.BufferGeometry();
		geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
		geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
		const mat = new THREE.PointsMaterial({
			size: 0.14,
			vertexColors: true,
			transparent: true,
			opacity: 0.95,
			depthWrite: false,
			blending: THREE.AdditiveBlending,
			toneMapped: false,
			sizeAttenuation: true
		});
		const points = new THREE.Points(geo, mat);
		points.frustumCulled = false;
		scene.add(points);
		const slots = Array.from({ length: slotsN }, () => ({
			life: 0,
			origin: new THREE.Vector3(),
			color: new THREE.Color(),
			dirs: Array.from({ length: sparks }, (_, i) => {
				const a = (i / sparks) * Math.PI * 2 + (i % 3) * 0.2;
				const up = 0.35 + (i % 5) * 0.18;
				return new THREE.Vector3(Math.cos(a), up, Math.sin(a));
			})
		}));
		return { sparks, positions, colors, geo, slots };
	}

	function burst(flower) {
		const slot = bursts.slots.find((s) => s.life <= 0) || bursts.slots[0];
		slot.life = 1;
		const from = flower.headWorld && flower.headWorld.y > 0.05 ? flower.headWorld : flower.group.position;
		slot.origin.set(from.x, Math.max(from.y, 0.35), from.z);
		slot.color.copy(colorFromMidi(flower.midi));
	}

	function ripple(pos, midi) {
		const slot = ripples[rippleI % ripples.length];
		rippleI += 1;
		slot.life = 1;
		slot.mesh.visible = true;
		slot.mesh.position.set(pos.x, 0.04, pos.z);
		slot.mesh.material.color.copy(colorFromMidi(midi));
		slot.mesh.scale.setScalar(0.35);
	}

	function setReticle(pos) {
		if (!pos) {
			reticle.visible = false;
			return;
		}
		reticle.visible = true;
		reticle.position.set(pos.x, 0.045, pos.z);
		reticle.material.color.set(0xffe7c8);
		reticle.material.opacity = 0.55;
		reticle.scale.setScalar(0.7);
	}

	function setParallax(x, y) {
		parX = x;
		parY = y;
	}

	function aim(nx, ny) {
		camera.updateWorldMatrix(true, false);
		pointer.x = nx * 2 - 1;
		pointer.y = -(ny * 2 - 1);
		raycaster.setFromCamera(pointer, camera);
	}

	function groundAt(nx, ny) {
		aim(nx, ny);
		const hit = new THREE.Vector3();
		if (!raycaster.ray.intersectPlane(plane, hit)) return null;
		const dist = hit.clone().sub(raycaster.ray.origin).dot(raycaster.ray.direction);
		if (!(dist > 0.05) || !Number.isFinite(hit.x)) return null;
		const reach = Math.hypot(hit.x, hit.z);
		if (reach > GARDEN_R) {
			const origin = raycaster.ray.origin;
			const dir = raycaster.ray.direction;
			const ox = origin.x;
			const oz = origin.z;
			const dx = dir.x;
			const dz = dir.z;
			const a = dx * dx + dz * dz;
			const b = 2 * (ox * dx + oz * dz);
			const c = ox * ox + oz * oz - GARDEN_R * GARDEN_R;
			const disc = b * b - 4 * a * c;
			if (a < 1e-8 || disc < 0) return null;
			const root = Math.sqrt(disc);
			const tA = (-b - root) / (2 * a);
			const tB = (-b + root) / (2 * a);
			const t = [tA, tB].filter((t) => t > 0.05).sort((p, q) => p - q)[0];
			if (t == null) return null;
			hit.copy(origin).addScaledVector(dir, t);
		}
		hit.y = 0;
		return hit;
	}

	function screenDist(world, nx, ny) {
		const p = world.clone().project(camera);
		if (p.z > 1) return Infinity;
		const sx = p.x * 0.5 + 0.5;
		const sy = -p.y * 0.5 + 0.5;
		return Math.hypot(sx - nx, sy - ny);
	}

	function nearest(nx, ny, radius) {
		camera.updateWorldMatrix(true, false);
		let best = null;
		let bestD = radius;
		for (const flower of flowers) {
			if (flower.fading || flower.removed) continue;
			const mid = flower.base.clone().lerp(flower.headWorld, 0.72);
			const d = Math.min(
				screenDist(flower.base, nx, ny),
				screenDist(flower.headWorld, nx, ny),
				screenDist(mid, nx, ny)
			);
			if (d < bestD) {
				bestD = d;
				best = flower.id;
			}
		}
		return best;
	}

	function pick(nx, ny) {
		pointer.x = nx * 2 - 1;
		pointer.y = -(ny * 2 - 1);
		raycaster.setFromCamera(pointer, camera);
		const hits = raycaster.intersectObjects(rayMeshes, false);
		for (const hit of hits) {
			const id = hit.object.userData.id;
			const flower = flowers.find((f) => f.id === id);
			if (flower && !flower.fading && !flower.removed) return id;
		}
		return null;
	}

	function setIntent(index, intent) {
		const ring = rings[index];
		if (!ring) return;
		if (!intent || intent.progress <= 0.04) {
			ring.visible = false;
			return;
		}
		ring.visible = true;
		ring.position.set(intent.pos.x, 0.04, intent.pos.z);
		const s = 0.5 + intent.progress * 1.15;
		ring.scale.setScalar(s);
		ring.material.opacity = 0.12 + intent.progress * 0.6;
		ring.material.color.copy(colorFromMidi(intent.midi));
	}

	function stepFx(dt) {
		for (const slot of ripples) {
			if (slot.life <= 0) {
				slot.mesh.visible = false;
				continue;
			}
			slot.life -= dt / 0.95;
			const t = 1 - Math.max(slot.life, 0);
			slot.mesh.visible = slot.life > 0;
			slot.mesh.scale.setScalar(0.35 + t * 2.6);
			slot.mesh.material.opacity = Math.max(slot.life, 0) * 0.5;
		}
		const { sparks, positions, colors, geo, slots } = bursts;
		for (let s = 0; s < slots.length; s++) {
			const slot = slots[s];
			const base = s * sparks;
			if (slot.life <= 0) {
				for (let i = 0; i < sparks; i++) positions[(base + i) * 3 + 1] = -20;
				continue;
			}
			slot.life -= dt / 0.8;
			const t = 1 - Math.max(slot.life, 0);
			const fade = Math.max(slot.life, 0);
			for (let i = 0; i < sparks; i++) {
				const d = slot.dirs[i];
				const dist = t * (0.85 + (i % 4) * 0.16);
				positions[(base + i) * 3] = slot.origin.x + d.x * dist;
				positions[(base + i) * 3 + 1] = slot.origin.y + d.y * dist * 0.75 - t * t * 0.7;
				positions[(base + i) * 3 + 2] = slot.origin.z + d.z * dist;
				colors[(base + i) * 3] = slot.color.r * fade;
				colors[(base + i) * 3 + 1] = slot.color.g * fade;
				colors[(base + i) * 3 + 2] = slot.color.b * fade;
			}
		}
		geo.attributes.position.needsUpdate = true;
		geo.attributes.color.needsUpdate = true;
	}

	function update(dt, musicTime, clock) {
		const amp = reduceMotion ? 0.12 : 1;
		camera.position.x = camBase.x + Math.sin(clock * 0.07) * 0.28 * amp + parX * 0.46;
		camera.position.y = camBase.y + Math.sin(clock * 0.05) * 0.08 * amp - parY * 0.2;
		camera.position.z = camBase.z + Math.cos(clock * 0.06) * 0.16 * amp;
		look.set(
			lookBase.x + Math.sin(clock * 0.04) * 0.16 * amp + parX * 0.32,
			lookBase.y,
			lookBase.z + Math.cos(clock * 0.045) * 0.1 * amp + parY * 0.18
		);
		camera.lookAt(look);
		camera.updateWorldMatrix(true, false);

		const pos = particles.positions;
		const seeds = particles.seeds;
		for (let i = 0; i < seeds.length; i++) {
			const s = seeds[i];
			const y0 = s.y + ((clock * s.rise * particles.drift) % s.span);
			pos[i * 3] = s.x + Math.sin(clock * s.speed + s.phase) * s.amp * particles.drift;
			pos[i * 3 + 1] = y0 > s.y + s.span ? s.y : y0;
			pos[i * 3 + 2] = s.z + Math.cos(clock * s.speed * 0.7 + s.phase) * s.amp * 0.6 * particles.drift;
		}
		particles.geo.attributes.position.needsUpdate = true;

		for (let i = flowers.length - 1; i >= 0; i--) {
			const flower = flowers[i];
			if (flower.fading) {
				flower.fade -= dt / 1.25;
				if (flower.fade <= 0) {
					drop(flower);
					continue;
				}
			}
			const age = Math.max(0, musicTime - flower.born);
			const intro = Math.max(0, Math.min(1, age / 0.7));
			const presence = intro * intro * (3 - 2 * intro) * Math.max(flower.fade, 0);
			flower.group.scale.setScalar(Math.max(presence, 0.001) * FLOWER_SCALE);
			let elapsed = musicTime - flower.origin;
			if (elapsed < 0) elapsed = 0;
			const phase = (elapsed % flower.period) / flower.period;
			const env = pulseEnv(phase);
			const tilt = 0.18 + env * 0.95;
			flower.petals.forEach((petal, i) => {
				const inner = i >= flower.petals.length - 4;
				petal.rotation.x = (inner ? tilt * 0.72 : tilt);
				const s = (inner ? 0.85 : 1) * (0.78 + env * 0.32);
				petal.scale.setScalar(s);
			});
			flower.core.scale.setScalar(0.8 + env * 0.45);
			flower.head.rotation.y += dt * flower.spin;
			flower.disc.material.opacity = (0.08 + env * 0.16) * flower.fade;
			flower.disc.scale.setScalar(0.7 + env * 0.45);
			flower.halo.material.opacity = (0.12 + env * 0.28) * flower.fade;
			flower.pool.material.opacity = (0.08 + env * 0.1) * flower.fade;
			const haloScale = (0.7 + env * 1.15) * Math.max(presence, 0.2);
			flower.halo.scale.set(haloScale, haloScale, 1);
			flower.materials.forEach((m) => {
				if (m === flower.disc.material || m === flower.halo.material || m === flower.pool.material) return;
				m.opacity = flower.fade;
			});
			flower.group.getWorldPosition(flower.base);
			flower.head.getWorldPosition(flower.headWorld);
		}

		stepFx(dt);
		grade.uniforms.uTime.value = clock;
	}

	function render() {
		composer.render();
	}

	function resize() {
		const w = window.innerWidth;
		const h = Math.max(1, window.innerHeight);
		const narrow = w / h < 0.9;
		if (narrow) {
			camBase.set(0.06, 9.1, 4.15);
			camera.fov = 58;
		} else {
			camBase.set(0.1, 8.05, 4.85);
			camera.fov = 50;
		}
		camera.aspect = w / h;
		camera.updateProjectionMatrix();
		const pr = pixelRatio();
		renderer.setPixelRatio(pr);
		renderer.setSize(w, h, false);
		composer.setPixelRatio(pr);
		composer.setSize(w, h);
		const bloomScale = narrow ? 0.45 : 0.6;
		bloom.setSize(Math.max(2, Math.floor(w * pr * bloomScale)), Math.max(2, Math.floor(h * pr * bloomScale)));
		bloom.strength = narrow ? 0.32 : 0.4;
		bloom.threshold = 0.72;
	}

	resize();
	window.addEventListener('resize', resize);
	window.visualViewport?.addEventListener('resize', resize);

	return {
		plant,
		fade,
		burst,
		ripple,
		setReticle,
		setParallax,
		groundAt,
		nearest,
		pick,
		setIntent,
		update,
		render,
		resize,
		dom: renderer.domElement
	};
}
