import * as THREE from 'three';

export const ROOM = {
	width: 14,
	depth: 18,
	height: 7.4,
	djZ: -6.15
};

export const STRUCTURE_DEFAULTS = {
	panelSize: 0.5,
	gap: 0.03,
	width: 8,
	radius: 5.2,
	arcDeg: 132,
	phiStartDeg: 8
};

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
	return new THREE.Vector3(0, 0.12, ROOM.djZ + 1.35);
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

export function closingViewpoint(params) {
	const center = arcCenter();
	const phi = THREE.MathUtils.degToRad(params.phiStartDeg + params.arcDeg * 0.48);
	const target = pointOnArc(phi, params.radius * 0.72, center);
	target.x = 0;
	target.y = Math.max(2.6, target.y);
	const position = new THREE.Vector3(0, 1.68, 4.15);
	return { position, target };
}

function panelQuaternion(phi) {
	const normal = inwardNormal(phi);
	const xAxis = new THREE.Vector3(1, 0, 0);
	const yAxis = new THREE.Vector3().crossVectors(normal, xAxis).normalize();
	const basis = new THREE.Matrix4().makeBasis(xAxis, yAxis, normal);
	return new THREE.Quaternion().setFromRotationMatrix(basis);
}

export function buildLedStructure(params) {
	const { cols, rows, pitch } = panelCounts(params);
	const usedWidth = cols * pitch - params.gap;
	const usedArc = rows * pitch - params.gap;
	const radius = params.radius;
	const phiStart = THREE.MathUtils.degToRad(params.phiStartDeg);
	const phiSpan = usedArc / radius;
	const center = arcCenter();
	const half = params.panelSize * 0.5;

	const positions = [];
	const normals = [];
	const uvs = [];
	const uvStruct = [];
	const camIndex = [];
	const indices = [];

	const dummy = new THREE.Object3D();
	const corner = new THREE.Vector3();
	const normal = new THREE.Vector3();

	for (let row = 0; row < rows; row++) {
		const arcPos = row * pitch + half;
		const phi = phiStart + (arcPos / radius);
		const origin = pointOnArc(phi, radius, center);
		dummy.quaternion.copy(panelQuaternion(phi));
		normal.copy(inwardNormal(phi));

		for (let col = 0; col < cols; col++) {
			const x = -usedWidth * 0.5 + col * pitch + half;
			origin.x = x;
			dummy.position.copy(origin);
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
				normals.push(normal.x, normal.y, normal.z);
				uvs.push(u, v);
				uvStruct.push(
					(corner.x + usedWidth * 0.5) / usedWidth,
					1.0 - (row + 1.0 - v) / rows
				);
				camIndex.push(col % 4);
			}

			indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
		}
	}

	const geometry = new THREE.BufferGeometry();
	geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
	geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
	geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
	geometry.setAttribute('uvStruct', new THREE.Float32BufferAttribute(uvStruct, 2));
	geometry.setAttribute('camIndex', new THREE.Float32BufferAttribute(camIndex, 1));
	geometry.setIndex(indices);
	geometry.computeBoundingSphere();

	return {
		geometry,
		cols,
		rows,
		total: cols * rows,
		usedWidth,
		usedArc,
		phiStart,
		phiSpan,
		radius,
		center
	};
}
