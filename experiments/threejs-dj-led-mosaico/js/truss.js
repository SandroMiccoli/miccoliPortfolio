import * as THREE from 'three';

const CHORD = 0.048;
const HALF = 0.145;
const BRACE = 0.028;

function basisFromDirection(direction) {
	const zAxis = direction.clone().normalize();
	const helper = Math.abs(zAxis.y) > 0.92 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
	const xAxis = new THREE.Vector3().crossVectors(helper, zAxis).normalize();
	const yAxis = new THREE.Vector3().crossVectors(zAxis, xAxis).normalize();
	return { xAxis, yAxis, zAxis };
}

function pushBox(target, matrix) {
	target.push(matrix.clone());
}

export function createTrussMaterial() {
	return new THREE.MeshStandardMaterial({
		color: 0xb7c0cc,
		metalness: 0.72,
		roughness: 0.38
	});
}

export function buildTrussObject(spec) {
	const group = new THREE.Group();
	group.name = 'truss';
	const material = createTrussMaterial();
	const dark = new THREE.MeshStandardMaterial({ color: 0x8d97a6, metalness: 0.65, roughness: 0.42 });
	const cableMat = new THREE.MeshStandardMaterial({ color: 0x2a2e36, metalness: 0.4, roughness: 0.5 });

	const chordMatrices = [];
	const braceMatrices = [];
	const blockMatrices = [];
	const plateMatrices = [];
	const dummy = new THREE.Object3D();

	for (const segment of spec.segments || []) {
		const start = segment.a;
		const end = segment.b;
		const direction = end.clone().sub(start);
		const length = direction.length();
		if (length < 0.05) continue;
		const { xAxis, yAxis, zAxis } = basisFromDirection(direction);
		const mid = start.clone().add(end).multiplyScalar(0.5);
		const corners = [
			[-HALF, -HALF],
			[HALF, -HALF],
			[HALF, HALF],
			[-HALF, HALF]
		];
		for (const [ox, oy] of corners) {
			dummy.position.copy(mid).addScaledVector(xAxis, ox).addScaledVector(yAxis, oy);
			dummy.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis));
			dummy.scale.set(CHORD, CHORD, length);
			dummy.updateMatrix();
			pushBox(chordMatrices, dummy.matrix);
		}

		const steps = Math.max(1, Math.round(length / 0.55));
		const faces = [
			[xAxis, yAxis],
			[xAxis.clone().negate(), yAxis],
			[yAxis, xAxis],
			[yAxis.clone().negate(), xAxis]
		];
		for (let i = 0; i < steps; i++) {
			const t0 = i / steps;
			const t1 = (i + 1) / steps;
			const p0 = start.clone().lerp(end, t0);
			const p1 = start.clone().lerp(end, t1);
			for (const [outward, side] of faces) {
				const flip = i % 2 === 0 ? 1 : -1;
				const a = p0.clone().addScaledVector(outward, HALF).addScaledVector(side, HALF * flip);
				const b = p1.clone().addScaledVector(outward, HALF).addScaledVector(side, -HALF * flip);
				const braceDir = b.clone().sub(a);
				const braceLen = braceDir.length();
				const braceBasis = basisFromDirection(braceDir);
				dummy.position.copy(a).add(b).multiplyScalar(0.5);
				dummy.quaternion.setFromRotationMatrix(
					new THREE.Matrix4().makeBasis(braceBasis.xAxis, braceBasis.yAxis, braceBasis.zAxis)
				);
				dummy.scale.set(BRACE, BRACE, braceLen);
				dummy.updateMatrix();
				pushBox(braceMatrices, dummy.matrix);
			}
		}

		for (const point of [start, end]) {
			dummy.position.copy(point);
			dummy.quaternion.identity();
			dummy.scale.set(0.2, 0.2, 0.2);
			dummy.updateMatrix();
			pushBox(blockMatrices, dummy.matrix);
		}
	}

	for (const tower of spec.towers || []) {
		const height = tower.height;
		const start = new THREE.Vector3(tower.x, 0.06, tower.z);
		const end = new THREE.Vector3(tower.x, height, tower.z);
		const direction = end.clone().sub(start);
		const { xAxis, yAxis, zAxis } = basisFromDirection(direction);
		const mid = start.clone().add(end).multiplyScalar(0.5);
		for (const [ox, oy] of [[-HALF, -HALF], [HALF, -HALF], [HALF, HALF], [-HALF, HALF]]) {
			dummy.position.copy(mid).addScaledVector(xAxis, ox).addScaledVector(yAxis, oy);
			dummy.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(xAxis, yAxis, zAxis));
			dummy.scale.set(CHORD, CHORD, direction.length());
			dummy.updateMatrix();
			pushBox(chordMatrices, dummy.matrix);
		}
		const steps = Math.max(1, Math.round(direction.length() / 0.55));
		const faces = [
			[xAxis, yAxis],
			[xAxis.clone().negate(), yAxis],
			[yAxis, xAxis],
			[yAxis.clone().negate(), xAxis]
		];
		for (let i = 0; i < steps; i++) {
			const p0 = start.clone().lerp(end, i / steps);
			const p1 = start.clone().lerp(end, (i + 1) / steps);
			for (const [outward, side] of faces) {
				const flip = i % 2 === 0 ? 1 : -1;
				const a = p0.clone().addScaledVector(outward, HALF).addScaledVector(side, HALF * flip);
				const b = p1.clone().addScaledVector(outward, HALF).addScaledVector(side, -HALF * flip);
				const braceDir = b.clone().sub(a);
				const braceBasis = basisFromDirection(braceDir);
				dummy.position.copy(a).add(b).multiplyScalar(0.5);
				dummy.quaternion.setFromRotationMatrix(
					new THREE.Matrix4().makeBasis(braceBasis.xAxis, braceBasis.yAxis, braceBasis.zAxis)
				);
				dummy.scale.set(BRACE, BRACE, braceDir.length());
				dummy.updateMatrix();
				pushBox(braceMatrices, dummy.matrix);
			}
		}
		dummy.position.set(tower.x, 0.03, tower.z);
		dummy.quaternion.identity();
		dummy.scale.set(0.46, 0.06, 0.46);
		dummy.updateMatrix();
		pushBox(plateMatrices, dummy.matrix);
	}

	function addInstances(matrices, mat) {
		if (!matrices.length) return;
		const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, matrices.length);
		matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
		mesh.instanceMatrix.needsUpdate = true;
		mesh.frustumCulled = false;
		group.add(mesh);
	}

	addInstances(chordMatrices, material);
	addInstances(braceMatrices, material);
	addInstances(blockMatrices, dark);
	addInstances(plateMatrices, dark);

	for (const hanger of spec.hangers || []) {
		const dir = hanger.to.clone().sub(hanger.from);
		const len = dir.length();
		if (len < 0.02) continue;
		const radius = hanger.kind === 'cable' ? 0.012 : 0.022;
		const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 6), hanger.kind === 'cable' ? cableMat : dark);
		mesh.position.copy(hanger.from).add(hanger.to).multiplyScalar(0.5);
		mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
		group.add(mesh);

		const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.05, 0.08), dark);
		clamp.position.copy(hanger.to);
		group.add(clamp);
	}

	for (const drop of spec.ceilingDrops || []) {
		const mesh = new THREE.Mesh(
			new THREE.CylinderGeometry(0.012, 0.012, drop.length, 6),
			cableMat
		);
		mesh.position.set(drop.x, drop.y + drop.length * 0.5, drop.z);
		group.add(mesh);
	}

	return group;
}
