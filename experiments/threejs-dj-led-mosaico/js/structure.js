import * as THREE from 'three';

export const ROOM = {
	width: 9.2,
	depth: 11.4,
	height: 4.8,
	djZ: -3.55
};

export const HEAD_CLEARANCE = 2.55;

export const LAYOUTS = {
	croqui: {
		id: 'croqui',
		label: 'Croqui',
		loose: true
	},
	nuvem: {
		id: 'nuvem',
		label: 'Nuvem',
		loose: true
	},
	fita: {
		id: 'fita',
		label: 'Fita',
		loose: true
	},
	curva: {
		id: 'curva',
		label: 'Curva',
		loose: false
	},
	portal: {
		id: 'portal',
		label: 'Portal',
		loose: true,
		truss: true
	},
	teto: {
		id: 'teto',
		label: 'Teto',
		loose: true,
		truss: true
	},
	anel: {
		id: 'anel',
		label: 'Anel',
		loose: true,
		truss: true
	}
};

export const STRUCTURE_DEFAULTS = {
	layout: 'croqui',
	panelSize: 0.5,
	gap: 0.08,
	width: 5.4,
	radius: 3.15,
	arcDeg: 118,
	phiStartDeg: 10,
	seed: 28,
	chaos: 0.62
};

export function layoutFromLabel(label) {
	return Object.values(LAYOUTS).find((item) => item.label === label) || LAYOUTS.croqui;
}

export function arcLengthOf(params) {
	return params.radius * THREE.MathUtils.degToRad(params.arcDeg);
}

export function panelCounts(params) {
	const pitch = params.panelSize + params.gap;
	const cols = Math.max(1, Math.floor((params.width + params.gap) / pitch));
	const rows = Math.max(1, Math.floor((arcLengthOf(params) + params.gap) / pitch));
	return { cols, rows, total: cols * rows, pitch };
}

export function arcCenter() {
	return new THREE.Vector3(0, 0.1, ROOM.djZ + 0.95);
}

export function pointOnArc(phi, radius, center = arcCenter()) {
	return new THREE.Vector3(
		0,
		center.y + radius * Math.sin(phi),
		center.z - radius * Math.cos(phi)
	);
}

export function inwardNormal(phi) {
	return new THREE.Vector3(0, -Math.sin(phi), Math.cos(phi)).normalize();
}

function mulberry32(seed) {
	let t = seed >>> 0;
	return function rand() {
		t += 0x6D2B79F5;
		let r = Math.imul(t ^ (t >>> 15), 1 | t);
		r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
		return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
	};
}

function quatFromNormal(normal, roll = 0) {
	const n = normal.clone().normalize();
	const helper = Math.abs(n.y) > 0.94 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
	const xAxis = new THREE.Vector3().crossVectors(helper, n).normalize();
	const yAxis = new THREE.Vector3().crossVectors(n, xAxis).normalize();
	const basis = new THREE.Matrix4().makeBasis(xAxis, yAxis, n);
	const q = new THREE.Quaternion().setFromRotationMatrix(basis);
	if (roll) q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), roll));
	return q;
}

function panelQuaternion(phi) {
	return quatFromNormal(inwardNormal(phi));
}

function subsample(list, panelSize) {
	if (panelSize < 0.75) return list;
	return list.filter((_, index) => index % 2 === 0);
}

function croquiAnchors() {
	const z0 = ROOM.djZ;
	const perimeter = [
		{ x: -1.7, y: 2.15, z: z0 - 1.05, n: [0.15, 0.05, 1] },
		{ x: -0.55, y: 2.55, z: z0 - 1.15, n: [0.05, 0.08, 1] },
		{ x: 0.6, y: 2.35, z: z0 - 1.12, n: [-0.04, 0.06, 1] },
		{ x: 1.75, y: 2.05, z: z0 - 1.0, n: [-0.16, 0.04, 1] },
		{ x: -2.35, y: 1.85, z: z0 - 0.35, n: [1, 0.04, 0.15] },
		{ x: -2.45, y: 2.25, z: z0 + 0.7, n: [1, 0.02, 0.08] },
		{ x: -2.4, y: 1.95, z: z0 + 1.75, n: [1, 0.0, 0.05] },
		{ x: -2.5, y: 2.35, z: z0 + 2.85, n: [1, 0.03, 0.02] },
		{ x: -2.35, y: 2.05, z: z0 + 3.95, n: [1, 0.0, -0.04] },
		{ x: 2.35, y: 1.9, z: z0 - 0.25, n: [-1, 0.05, 0.12] },
		{ x: 2.5, y: 2.3, z: z0 + 0.8, n: [-1, 0.02, 0.06] },
		{ x: 2.4, y: 1.88, z: z0 + 1.9, n: [-1, 0.0, 0.04] },
		{ x: 2.55, y: 2.28, z: z0 + 3.0, n: [-1, 0.02, 0.0] },
		{ x: 2.4, y: 2.0, z: z0 + 4.05, n: [-1, 0.0, -0.05] }
	];
	const canopy = [
		{ x: -1.55, y: 3.15, z: z0 + 0.15, n: [0.12, -0.42, 0.9] },
		{ x: -0.35, y: 3.55, z: z0 - 0.05, n: [0.04, -0.38, 0.92] },
		{ x: 0.85, y: 3.35, z: z0 + 0.2, n: [-0.1, -0.4, 0.9] },
		{ x: 1.7, y: 3.05, z: z0 + 0.45, n: [-0.16, -0.42, 0.88] },
		{ x: -1.15, y: 3.25, z: z0 + 1.25, n: [0.08, -0.55, 0.82] },
		{ x: 0.15, y: 3.7, z: z0 + 1.15, n: [0.0, -0.48, 0.88] },
		{ x: 1.25, y: 3.2, z: z0 + 1.4, n: [-0.08, -0.52, 0.84] },
		{ x: -1.7, y: 2.95, z: z0 + 2.25, n: [0.1, -0.62, 0.76] },
		{ x: -0.45, y: 3.35, z: z0 + 2.15, n: [0.03, -0.58, 0.8] },
		{ x: 0.7, y: 3.05, z: z0 + 2.4, n: [-0.05, -0.6, 0.78] },
		{ x: 1.65, y: 2.9, z: z0 + 2.55, n: [-0.12, -0.58, 0.8] },
		{ x: -1.05, y: 3.1, z: z0 + 3.35, n: [0.06, -0.66, 0.74] },
		{ x: 0.2, y: 3.4, z: z0 + 3.25, n: [0.0, -0.62, 0.78] },
		{ x: 1.2, y: 2.95, z: z0 + 3.5, n: [-0.08, -0.64, 0.76] },
		{ x: -0.15, y: 3.15, z: z0 + 4.25, n: [0.0, -0.7, 0.7] }
	];
	return { perimeter, canopy };
}

function nuvemAnchors() {
	const z0 = ROOM.djZ;
	return [
		{ x: -0.9, y: 2.7, z: z0 - 0.7, n: [0.22, -0.2, 0.95] },
		{ x: 0.15, y: 3.15, z: z0 - 0.85, n: [0.0, -0.18, 0.98] },
		{ x: 1.05, y: 2.85, z: z0 - 0.55, n: [-0.2, -0.18, 0.96] },
		{ x: -1.55, y: 3.05, z: z0 + 0.15, n: [0.38, -0.28, 0.88] },
		{ x: 1.6, y: 3.2, z: z0 + 0.05, n: [-0.36, -0.26, 0.89] },
		{ x: -0.4, y: 3.55, z: z0 + 0.35, n: [0.06, -0.4, 0.91] },
		{ x: 0.7, y: 3.45, z: z0 + 0.55, n: [-0.1, -0.38, 0.92] },
		{ x: -2.05, y: 2.85, z: z0 + 1.35, n: [0.62, -0.22, 0.75] },
		{ x: -1.2, y: 3.35, z: z0 + 1.7, n: [0.28, -0.42, 0.86] },
		{ x: -0.15, y: 3.05, z: z0 + 1.55, n: [0.0, -0.5, 0.86] },
		{ x: 1.15, y: 3.4, z: z0 + 1.85, n: [-0.24, -0.4, 0.88] },
		{ x: 2.1, y: 2.9, z: z0 + 1.5, n: [-0.64, -0.2, 0.74] },
		{ x: -1.7, y: 3.15, z: z0 + 2.7, n: [0.22, -0.48, 0.84] },
		{ x: -0.55, y: 3.5, z: z0 + 2.85, n: [0.08, -0.52, 0.85] },
		{ x: 0.55, y: 3.1, z: z0 + 2.65, n: [-0.06, -0.5, 0.86] },
		{ x: 1.75, y: 3.25, z: z0 + 2.95, n: [-0.2, -0.46, 0.86] },
		{ x: -1.15, y: 2.95, z: z0 + 3.75, n: [0.12, -0.55, 0.82] },
		{ x: 0.1, y: 3.35, z: z0 + 3.9, n: [0.0, -0.55, 0.83] },
		{ x: 1.2, y: 3.0, z: z0 + 3.7, n: [-0.1, -0.52, 0.84] },
		{ x: -0.35, y: 3.15, z: z0 + 4.55, n: [0.02, -0.58, 0.81] }
	];
}

function fitaAnchors() {
	const z0 = ROOM.djZ;
	const points = [];
	const count = 18;
	for (let i = 0; i < count; i++) {
		const t = i / (count - 1);
		const z = z0 - 0.85 + t * 5.7;
		const x = Math.sin(t * Math.PI * 2.05) * (1.35 + t * 1.05);
		const y = 2.55 + Math.sin(t * Math.PI) * 0.95 + (i % 2) * 0.16;
		const n = [
			-Math.cos(t * Math.PI * 2.15) * 0.28,
			-0.28 - t * 0.18,
			0.92 - t * 0.12
		];
		points.push({ x, y, z, n });
	}
	points.push(
		{ x: -1.35, y: 2.45, z: z0 - 0.95, n: [0.2, -0.15, 0.95] },
		{ x: 1.4, y: 2.55, z: z0 - 0.9, n: [-0.2, -0.12, 0.95] },
		{ x: 0.05, y: 3.35, z: z0 - 0.35, n: [0.0, -0.45, 0.88] }
	);
	return points;
}

function placeLoosePanels(anchors, params, rand) {
	const chaos = THREE.MathUtils.clamp(params.chaos ?? 0.6, 0, 1);
	const panels = [];
	for (const anchor of anchors) {
		const jx = (rand() - 0.5) * 0.42 * chaos;
		const jy = (rand() - 0.5) * 0.28 * chaos;
		const jz = (rand() - 0.5) * 0.42 * chaos;
		const yaw = (rand() - 0.5) * 0.55 * chaos;
		const pitch = (rand() - 0.5) * 0.35 * chaos;
		const roll = (rand() - 0.5) * 0.85 * chaos;
		const normal = new THREE.Vector3(anchor.n[0], anchor.n[1], anchor.n[2]).normalize();
		normal.x += Math.sin(yaw) * 0.22;
		normal.y += pitch * 0.16;
		normal.normalize();
		panels.push({
			position: new THREE.Vector3(anchor.x + jx, anchor.y + jy, anchor.z + jz),
			quaternion: quatFromNormal(normal, roll),
			normal
		});
	}
	return panels;
}

function enforceClearance(panel, panelSize) {
	const half = panelSize * 0.5;
	const corner = new THREE.Vector3();
	const dummy = new THREE.Object3D();
	dummy.position.copy(panel.position);
	dummy.quaternion.copy(panel.quaternion);
	dummy.updateMatrix();
	let minY = Infinity;
	let maxZ = -Infinity;
	for (const [lx, ly] of [[-half, -half], [half, -half], [half, half], [-half, half]]) {
		corner.set(lx, ly, 0).applyMatrix4(dummy.matrix);
		minY = Math.min(minY, corner.y);
		maxZ = Math.max(maxZ, corner.z);
	}
	const overFloor = maxZ > ROOM.djZ + 1.05;
	const minAllowed = overFloor ? HEAD_CLEARANCE : 1.35;
	if (minY < minAllowed) panel.position.y += minAllowed - minY;
	panel.position.x = THREE.MathUtils.clamp(panel.position.x, -ROOM.width * 0.5 + 0.55, ROOM.width * 0.5 - 0.55);
	panel.position.z = THREE.MathUtils.clamp(panel.position.z, -ROOM.depth * 0.5 + 0.55, ROOM.depth * 0.5 - 0.7);
	panel.position.y = Math.min(panel.position.y, ROOM.height - 0.45);
}

function boundsOf(panels) {
	const box = new THREE.Box3();
	for (const panel of panels) box.expandByPoint(panel.position);
	if (box.isEmpty()) box.set(new THREE.Vector3(-1, 2, -1), new THREE.Vector3(1, 3, 1));
	return box;
}

function createGeometryBuilder() {
	const positions = [];
	const normals = [];
	const uvs = [];
	const uvStruct = [];
	const camIndex = [];
	const panelIds = [];
	const indices = [];
	const dummy = new THREE.Object3D();
	const corner = new THREE.Vector3();

	function addPanel(panel, half, cam, uvForCorner, panelId) {
		dummy.position.copy(panel.position);
		dummy.quaternion.copy(panel.quaternion);
		dummy.updateMatrix();
		const base = positions.length / 3;
		const corners = [
			[-half, -half, 0, 0, 0],
			[half, -half, 0, 1, 0],
			[half, half, 0, 1, 1],
			[-half, half, 0, 0, 1]
		];
		for (const [lx, ly, lz, u, v] of corners) {
			corner.set(lx, ly, lz).applyMatrix4(dummy.matrix);
			positions.push(corner.x, corner.y, corner.z);
			normals.push(panel.normal.x, panel.normal.y, panel.normal.z);
			uvs.push(u, v);
			const uv = uvForCorner(corner, v);
			uvStruct.push(uv[0], uv[1]);
			camIndex.push(cam);
			panelIds.push(panelId);
		}
		indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
	}

	function finish() {
		const geometry = new THREE.BufferGeometry();
		geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
		geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
		geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
		geometry.setAttribute('uvStruct', new THREE.Float32BufferAttribute(uvStruct, 2));
		geometry.setAttribute('camIndex', new THREE.Float32BufferAttribute(camIndex, 1));
		geometry.setAttribute('panelId', new THREE.Float32BufferAttribute(panelIds, 1));
		geometry.setIndex(indices);
		geometry.computeBoundingSphere();
		return geometry;
	}

	return { addPanel, finish };
}

function buildCurve(params) {
	const { cols, rows, pitch } = panelCounts(params);
	const usedWidth = cols * pitch - params.gap;
	const usedArc = rows * pitch - params.gap;
	const radius = params.radius;
	const phiStart = THREE.MathUtils.degToRad(params.phiStartDeg);
	const phiSpan = usedArc / radius;
	const center = arcCenter();
	const half = params.panelSize * 0.5;
	const builder = createGeometryBuilder();
	const panels = [];

	for (let row = 0; row < rows; row++) {
		const arcPos = row * pitch + half;
		const phi = phiStart + (arcPos / radius);
		const origin = pointOnArc(phi, radius, center);
		const normal = inwardNormal(phi);
		const quaternion = panelQuaternion(phi);
		for (let col = 0; col < cols; col++) {
			const x = -usedWidth * 0.5 + col * pitch + half;
			const panel = {
				position: new THREE.Vector3(x, origin.y, origin.z),
				quaternion,
				normal
			};
			panels.push(panel);
			builder.addPanel(panel, half, col % 4, (world, v) => [
				(world.x + usedWidth * 0.5) / usedWidth,
				1.0 - (row + 1.0 - v) / rows
			], row * cols + col);
		}
	}

	return {
		geometry: builder.finish(),
		cols,
		rows,
		total: cols * rows,
		panels,
		bounds: boundsOf(panels),
		phiStart,
		phiSpan,
		radius,
		center
	};
}

function portalAnchors() {
	const z0 = ROOM.djZ;
	return [
		{ x: -1.6, y: 2.7, z: z0 - 1.05, n: [0.1, -0.1, 0.98] },
		{ x: -0.4, y: 3.05, z: z0 - 1.1, n: [0.02, -0.08, 0.99] },
		{ x: 0.7, y: 2.85, z: z0 - 1.02, n: [-0.06, -0.1, 0.98] },
		{ x: 1.7, y: 2.6, z: z0 - 0.95, n: [-0.12, -0.08, 0.98] },
		{ x: -2.55, y: 2.9, z: z0 + 0.2, n: [0.85, -0.15, 0.5] },
		{ x: -2.6, y: 3.15, z: z0 + 1.5, n: [0.9, -0.2, 0.35] },
		{ x: -2.5, y: 2.85, z: z0 + 2.8, n: [0.92, -0.18, 0.28] },
		{ x: 2.55, y: 3.0, z: z0 + 0.35, n: [-0.86, -0.16, 0.48] },
		{ x: 2.6, y: 2.8, z: z0 + 1.7, n: [-0.9, -0.18, 0.34] },
		{ x: 2.5, y: 3.1, z: z0 + 3.0, n: [-0.9, -0.2, 0.26] },
		{ x: -1.3, y: 3.35, z: z0 + 1.1, n: [0.08, -0.45, 0.88] },
		{ x: 0.2, y: 3.55, z: z0 + 1.35, n: [0.0, -0.42, 0.9] },
		{ x: 1.35, y: 3.25, z: z0 + 1.6, n: [-0.08, -0.46, 0.88] },
		{ x: -0.7, y: 3.2, z: z0 + 2.7, n: [0.04, -0.5, 0.86] },
		{ x: 0.85, y: 3.4, z: z0 + 2.95, n: [-0.04, -0.48, 0.87] },
		{ x: -1.1, y: 3.15, z: z0 + 4.0, n: [0.06, -0.55, 0.82] },
		{ x: 0.6, y: 3.3, z: z0 + 4.15, n: [-0.04, -0.52, 0.84] }
	];
}

function tetoAnchors() {
	const z0 = ROOM.djZ;
	return [
		{ x: -1.5, y: 3.35, z: z0 - 0.6, n: [0.1, -0.35, 0.93] },
		{ x: 0.1, y: 3.55, z: z0 - 0.75, n: [0.0, -0.3, 0.95] },
		{ x: 1.45, y: 3.25, z: z0 - 0.5, n: [-0.1, -0.34, 0.93] },
		{ x: -1.8, y: 3.15, z: z0 + 0.7, n: [0.16, -0.5, 0.85] },
		{ x: -0.3, y: 3.45, z: z0 + 0.9, n: [0.02, -0.48, 0.87] },
		{ x: 1.2, y: 3.2, z: z0 + 1.05, n: [-0.12, -0.5, 0.85] },
		{ x: -1.1, y: 3.05, z: z0 + 2.1, n: [0.08, -0.55, 0.83] },
		{ x: 0.4, y: 3.35, z: z0 + 2.25, n: [-0.02, -0.52, 0.85] },
		{ x: 1.7, y: 3.1, z: z0 + 2.4, n: [-0.14, -0.52, 0.84] },
		{ x: -1.6, y: 3.2, z: z0 + 3.4, n: [0.1, -0.58, 0.8] },
		{ x: 0.0, y: 3.4, z: z0 + 3.55, n: [0.0, -0.55, 0.83] },
		{ x: 1.35, y: 3.15, z: z0 + 3.7, n: [-0.08, -0.56, 0.82] },
		{ x: -0.6, y: 3.1, z: z0 + 4.5, n: [0.04, -0.6, 0.8] },
		{ x: 0.9, y: 3.25, z: z0 + 4.6, n: [-0.04, -0.58, 0.81] }
	];
}

function anelAnchors() {
	const z0 = ROOM.djZ;
	return [
		{ x: -1.2, y: 2.85, z: z0 - 1.0, n: [0.12, -0.12, 0.98] },
		{ x: 0.3, y: 3.15, z: z0 - 1.05, n: [0.0, -0.1, 0.99] },
		{ x: 1.4, y: 2.75, z: z0 - 0.95, n: [-0.1, -0.12, 0.98] },
		{ x: -2.35, y: 3.05, z: z0 + 0.4, n: [0.8, -0.2, 0.55] },
		{ x: -2.4, y: 3.25, z: z0 + 2.2, n: [0.86, -0.22, 0.42] },
		{ x: 2.35, y: 3.1, z: z0 + 0.55, n: [-0.8, -0.2, 0.54] },
		{ x: 2.4, y: 2.95, z: z0 + 2.35, n: [-0.86, -0.2, 0.42] },
		{ x: -1.4, y: 3.4, z: z0 + 1.3, n: [0.1, -0.48, 0.87] },
		{ x: 0.15, y: 3.6, z: z0 + 1.55, n: [0.0, -0.44, 0.9] },
		{ x: 1.45, y: 3.3, z: z0 + 1.4, n: [-0.1, -0.46, 0.88] },
		{ x: -0.8, y: 3.25, z: z0 + 2.9, n: [0.05, -0.52, 0.85] },
		{ x: 0.9, y: 3.45, z: z0 + 3.05, n: [-0.05, -0.5, 0.86] },
		{ x: -1.5, y: 3.15, z: z0 + 4.05, n: [0.08, -0.55, 0.83] },
		{ x: 0.2, y: 3.35, z: z0 + 4.2, n: [0.0, -0.52, 0.85] },
		{ x: 1.5, y: 3.1, z: z0 + 4.0, n: [-0.08, -0.54, 0.83] }
	];
}

function anchorsFor(layout, panelSize) {
	if (layout === 'nuvem') return subsample(nuvemAnchors(), panelSize);
	if (layout === 'fita') return subsample(fitaAnchors(), panelSize);
	if (layout === 'portal') return subsample(portalAnchors(), panelSize);
	if (layout === 'teto') return subsample(tetoAnchors(), panelSize);
	if (layout === 'anel') return subsample(anelAnchors(), panelSize);
	const croqui = croquiAnchors();
	return [
		...subsample(croqui.perimeter, panelSize),
		...subsample(croqui.canopy, panelSize)
	];
}

function v3(x, y, z) {
	return new THREE.Vector3(x, y, z);
}

function trussSpecFor(layout, panels) {
	const z0 = ROOM.djZ;
	const spec = { segments: [], towers: [], hangers: [], ceilingDrops: [] };
	const addSeg = (a, b) => spec.segments.push({ a, b });

	if (layout === 'teto') {
		const y = 4.35;
		addSeg(v3(-2.4, y, z0 - 1.1), v3(2.4, y, z0 - 1.1));
		addSeg(v3(-2.4, y, z0 + 1.3), v3(2.4, y, z0 + 1.3));
		addSeg(v3(-2.4, y, z0 + 3.6), v3(2.4, y, z0 + 3.6));
		addSeg(v3(-2.4, y, z0 - 1.1), v3(-2.4, y, z0 + 4.6));
		addSeg(v3(2.4, y, z0 - 1.1), v3(2.4, y, z0 + 4.6));
		addSeg(v3(0, y, z0 - 1.1), v3(0, y, z0 + 4.6));
		for (const x of [-2.4, 0, 2.4]) {
			for (const z of [z0 - 1.1, z0 + 1.3, z0 + 3.6]) {
				spec.ceilingDrops.push({ x, y, z, length: ROOM.height - y });
			}
		}
	} else if (layout === 'anel') {
		const y = 3.85;
		const corners = [
			[-2.7, z0 - 1.15],
			[2.7, z0 - 1.15],
			[2.7, z0 + 4.5],
			[-2.7, z0 + 4.5]
		];
		for (const [x, z] of corners) spec.towers.push({ x, z, height: y });
		addSeg(v3(-2.7, y, z0 - 1.15), v3(2.7, y, z0 - 1.15));
		addSeg(v3(2.7, y, z0 - 1.15), v3(2.7, y, z0 + 4.5));
		addSeg(v3(2.7, y, z0 + 4.5), v3(-2.7, y, z0 + 4.5));
		addSeg(v3(-2.7, y, z0 + 4.5), v3(-2.7, y, z0 - 1.15));
		addSeg(v3(-2.7, y, z0 + 0.7), v3(2.7, y, z0 + 0.7));
		addSeg(v3(-2.7, y, z0 + 2.7), v3(2.7, y, z0 + 2.7));
	} else if (layout === 'portal' || layout === 'croqui') {
		const y = layout === 'croqui' ? 3.7 : 3.9;
		spec.towers.push(
			{ x: -2.7, z: z0 - 1.2, height: y },
			{ x: 2.7, z: z0 - 1.2, height: y },
			{ x: -2.7, z: z0 + 4.4, height: y },
			{ x: 2.7, z: z0 + 4.4, height: y }
		);
		addSeg(v3(-2.7, y, z0 - 1.2), v3(2.7, y, z0 - 1.2));
		addSeg(v3(-2.7, y, z0 - 1.2), v3(-2.7, y, z0 + 4.4));
		addSeg(v3(2.7, y, z0 - 1.2), v3(2.7, y, z0 + 4.4));
		if (layout === 'croqui') {
			addSeg(v3(-2.7, y, z0 + 1.4), v3(2.7, y, z0 + 1.4));
			addSeg(v3(-2.7, y, z0 + 3.2), v3(2.7, y, z0 + 3.2));
		} else {
			addSeg(v3(-2.7, y, z0 + 1.6), v3(2.7, y, z0 + 1.6));
			addSeg(v3(-2.7, y, z0 + 3.5), v3(2.7, y, z0 + 3.5));
		}
	} else {
		return null;
	}

	const attachPoints = [];
	for (const segment of spec.segments) {
		const steps = Math.max(2, Math.round(segment.a.distanceTo(segment.b) / 0.35));
		for (let i = 0; i <= steps; i++) {
			attachPoints.push(segment.a.clone().lerp(segment.b, i / steps));
		}
	}
	for (const tower of spec.towers) {
		attachPoints.push(v3(tower.x, tower.height, tower.z));
	}
	for (const panel of panels) {
		let best = attachPoints[0];
		let bestDist = Infinity;
		for (const point of attachPoints) {
			const dist = point.distanceTo(panel.position);
			if (dist < bestDist) {
				bestDist = dist;
				best = point;
			}
		}
		const back = panel.position.clone().addScaledVector(panel.normal, -0.04);
		spec.hangers.push({
			from: best.clone(),
			to: back,
			kind: bestDist > 1.15 ? 'cable' : 'pipe'
		});
	}
	return spec;
}

export function framingBounds(params) {
	const built = buildLedStructure(params);
	const box = built.bounds.clone();
	box.expandByScalar(0.28);
	if (built.truss) {
		for (const segment of built.truss.segments) {
			box.expandByPoint(segment.a);
			box.expandByPoint(segment.b);
		}
		for (const tower of built.truss.towers) {
			box.expandByPoint(v3(tower.x - 0.25, 0, tower.z - 0.25));
			box.expandByPoint(v3(tower.x + 0.25, tower.height + 0.2, tower.z + 0.25));
		}
		for (const drop of built.truss.ceilingDrops) {
			box.expandByPoint(v3(drop.x, ROOM.height, drop.z));
		}
	}
	return box;
}

function buildLoose(params) {
	const layout = params.layout || 'croqui';
	const rand = mulberry32((params.seed || 1) * 1009 + layout.length * 17);
	const anchors = anchorsFor(layout, params.panelSize);
	const panels = placeLoosePanels(anchors, params, rand);
	for (const panel of panels) enforceClearance(panel, params.panelSize);

	const bounds = boundsOf(panels);
	const size = bounds.getSize(new THREE.Vector3());
	const half = params.panelSize * 0.5;
	const builder = createGeometryBuilder();
	panels.forEach((panel, index) => {
		builder.addPanel(panel, half, index % 4, (world) => [
			size.x > 0.001 ? (world.x - bounds.min.x) / size.x : 0.5,
			size.y > 0.001 ? (world.y - bounds.min.y) / size.y : 0.5
		], index);
	});

	return {
		geometry: builder.finish(),
		cols: panels.length,
		rows: 1,
		total: panels.length,
		panels,
		bounds,
		truss: trussSpecFor(layout, panels)
	};
}

export function buildLedStructure(params) {
	if ((params.layout || 'croqui') === 'curva') return buildCurve(params);
	return buildLoose(params);
}

export function closingViewpoint(params) {
	if ((params.layout || 'croqui') === 'curva') {
		const center = arcCenter();
		const phi = THREE.MathUtils.degToRad(params.phiStartDeg + params.arcDeg * 0.58);
		const target = pointOnArc(phi, params.radius, center);
		target.x = 0;
		target.y = Math.max(2.2, target.y - 0.25);
		return {
			position: new THREE.Vector3(0, 1.52, 0.35),
			target
		};
	}

	const built = buildLedStructure(params);
	const center = built.bounds.getCenter(new THREE.Vector3());
	const position = new THREE.Vector3(0, 1.55, Math.min(ROOM.depth * 0.5 - 1.15, built.bounds.max.z + 2.35));
	const target = new THREE.Vector3(0, Math.max(2.55, center.y + 0.15), center.z - 0.35);
	return { position, target };
}
