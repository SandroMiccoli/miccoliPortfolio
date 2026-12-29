import * as THREE from 'three';
import { ROOM, closingViewpoint, framingBounds } from './structure.js';

export const VIEW_PRESETS = {
	frente: {
		label: 'Frente do DJ',
		position: [0, 1.7, 4.35],
		target: [0, 2.35, ROOM.djZ + 0.55]
	},
	fechamento: {
		label: 'Ponto de fechamento',
		dynamic: true
	},
	pista: {
		label: 'Meio da pista',
		position: [0, 1.62, 1.55],
		target: [0, 2.2, ROOM.djZ + 0.8]
	},
	fundo: {
		label: 'Fundo da sala',
		position: [0, 1.7, 5.05],
		target: [0, 2.15, ROOM.djZ]
	},
	topo: {
		label: 'Vista superior',
		position: [0.05, 6.8, 0.35],
		target: [0, 0.1, -0.35]
	},
	lateral: {
		label: 'Lateral',
		position: [4.15, 2.15, 0.7],
		target: [0, 2.05, -0.4]
	}
};

function fitPose(pose, bounds, aspect, fovDeg, topView) {
	const center = bounds.getCenter(new THREE.Vector3());
	const size = bounds.getSize(new THREE.Vector3());
	const vHalf = THREE.MathUtils.degToRad(fovDeg * 0.5);
	const hHalf = Math.atan(Math.tan(vHalf) * Math.max(aspect, 0.2));

	if (topView) {
		pose.target.set(center.x, bounds.max.y * 0.45, center.z);
		const above = Math.max(
			(size.x * 0.62) / Math.tan(hHalf),
			(size.z * 0.62) / Math.tan(vHalf),
			3.2
		);
		pose.position.set(center.x + 0.02, bounds.max.y + above, center.z + 0.05);
		return pose;
	}

	pose.target.lerp(center, aspect < 0.85 ? 0.82 : 0.62);
	pose.target.y = Math.max(pose.target.y, center.y);
	const dir = pose.position.clone().sub(pose.target);
	if (dir.lengthSq() < 1e-6) dir.set(0, 0.08, 1);
	dir.normalize();
	const distW = (size.x * 0.68) / Math.tan(hHalf);
	const distH = (Math.max(size.y, 3.4) * 0.76) / Math.tan(vHalf);
	const needed = Math.max(distW, distH, aspect < 0.85 ? 5.4 : 6.6);
	pose.position.copy(pose.target).addScaledVector(dir, needed);
	pose.position.y = Math.max(1.35, pose.position.y);

	const maxZ = ROOM.depth * 0.5 - 0.42;
	const maxX = ROOM.width * 0.5 - 0.42;
	if (pose.position.z > maxZ || Math.abs(pose.position.x) > maxX) {
		pose.position.z = Math.min(pose.position.z, maxZ);
		pose.position.x = THREE.MathUtils.clamp(pose.position.x, -maxX, maxX);
	}
	return pose;
}

export function presetPose(id, structureParams, aspect = 1.6, fov = 62) {
	let pose;
	if (id === 'fechamento') {
		const closing = closingViewpoint(structureParams);
		pose = {
			position: closing.position.clone(),
			target: closing.target.clone()
		};
		return pose;
	}
	if (id === 'topo') {
		pose = {
			position: new THREE.Vector3(0.05, 10.6, 0.15),
			target: new THREE.Vector3(0, 1.1, -0.15)
		};
	} else {
		const preset = VIEW_PRESETS[id] || VIEW_PRESETS.frente;
		pose = {
			position: new THREE.Vector3().fromArray(preset.position),
			target: new THREE.Vector3().fromArray(preset.target)
		};
	}
	return fitPose(pose, framingBounds(structureParams), aspect, fov, id === 'topo');
}

export function createFlyController(camera, dom) {
	const keys = new Set();
	const euler = new THREE.Euler(0, 0, 0, 'YXZ');
	const state = {
		enabled: false,
		looking: false,
		yaw: 0,
		pitch: 0,
		touchMove: { x: 0, y: 0, up: 0 }
	};

	function syncFromCamera() {
		euler.setFromQuaternion(camera.quaternion);
		state.yaw = euler.y;
		state.pitch = euler.x;
	}

	function applyLook() {
		euler.set(state.pitch, state.yaw, 0);
		camera.quaternion.setFromEuler(euler);
	}

	function onKey(event, down) {
		if (!state.enabled) return;
		if (event.key === 'Escape' && document.pointerLockElement === dom) {
			document.exitPointerLock?.();
			return;
		}
		const key = event.key.toLowerCase();
		if (['w', 'a', 's', 'd', 'q', 'e', 'shift'].includes(key) || event.key === 'Shift') {
			if (down) keys.add(key === 'shift' || event.key === 'Shift' ? 'shift' : key);
			else keys.delete(key === 'shift' || event.key === 'Shift' ? 'shift' : key);
			event.preventDefault();
		}
	}

	function onMouseMove(event) {
		if (!state.enabled || document.pointerLockElement !== dom) return;
		state.yaw -= event.movementX * 0.0022;
		state.pitch -= event.movementY * 0.0022;
		state.pitch = Math.max(-1.45, Math.min(1.45, state.pitch));
		applyLook();
	}

	let lookPointer = null;
	function onClick() {
		if (!state.enabled) return;
		if (window.matchMedia('(pointer: coarse)').matches) return;
		if (document.pointerLockElement !== dom) dom.requestPointerLock?.();
	}

	function onPointerDown(event) {
		if (!state.enabled || event.pointerType === 'mouse') return;
		lookPointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
	}

	function onPointerMove(event) {
		if (!state.enabled || !lookPointer || event.pointerId !== lookPointer.id) return;
		const dx = event.clientX - lookPointer.x;
		const dy = event.clientY - lookPointer.y;
		lookPointer.x = event.clientX;
		lookPointer.y = event.clientY;
		state.yaw -= dx * 0.005;
		state.pitch -= dy * 0.005;
		state.pitch = Math.max(-1.45, Math.min(1.45, state.pitch));
		applyLook();
	}

	function onPointerUp(event) {
		if (lookPointer && event.pointerId === lookPointer.id) lookPointer = null;
	}

	window.addEventListener('keydown', (event) => onKey(event, true));
	window.addEventListener('keyup', (event) => onKey(event, false));
	window.addEventListener('mousemove', onMouseMove);
	dom.addEventListener('click', onClick);
	dom.addEventListener('pointerdown', onPointerDown);
	window.addEventListener('pointermove', onPointerMove);
	window.addEventListener('pointerup', onPointerUp);

	return {
		state,
		enable() {
			state.enabled = true;
			syncFromCamera();
		},
		disable() {
			state.enabled = false;
			keys.clear();
			if (document.pointerLockElement === dom) document.exitPointerLock?.();
		},
		syncFromCamera,
		setTouchMove(x, y, up = 0) {
			state.touchMove.x = x;
			state.touchMove.y = y;
			state.touchMove.up = up;
		},
		update(dt) {
			if (!state.enabled) return;
			const speed = (keys.has('shift') ? 9.5 : 4.2) * dt;
			const forward = new THREE.Vector3();
			camera.getWorldDirection(forward);
			forward.y = 0;
			if (forward.lengthSq() > 0) forward.normalize();
			const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();

			if (keys.has('w')) camera.position.addScaledVector(forward, speed);
			if (keys.has('s')) camera.position.addScaledVector(forward, -speed);
			if (keys.has('d')) camera.position.addScaledVector(right, speed);
			if (keys.has('a')) camera.position.addScaledVector(right, -speed);
			if (keys.has('e')) camera.position.y += speed;
			if (keys.has('q')) camera.position.y -= speed;
			if (state.touchMove.y) camera.position.addScaledVector(forward, state.touchMove.y * speed * 1.4);
			if (state.touchMove.x) camera.position.addScaledVector(right, state.touchMove.x * speed * 1.4);
			if (state.touchMove.up) camera.position.y += state.touchMove.up * speed * 1.4;
			camera.position.y = Math.max(0.35, Math.min(ROOM.height - 0.3, camera.position.y));
		}
	};
}

export function createBlend() {
	return {
		active: false,
		holdClosing: false,
		t: 0,
		duration: 1.15,
		fromPos: new THREE.Vector3(),
		toPos: new THREE.Vector3(),
		fromTarget: new THREE.Vector3(),
		toTarget: new THREE.Vector3()
	};
}

export function startBlend(blend, camera, controls, pose) {
	blend.active = true;
	blend.holdClosing = Boolean(pose.holdClosing);
	blend.t = 0;
	blend.fromPos.copy(camera.position);
	blend.toPos.copy(pose.position);
	blend.fromTarget.copy(controls.target);
	blend.toTarget.copy(pose.target);
}

export function stepBlend(blend, camera, controls, dt) {
	if (!blend.active) return false;
	blend.t = Math.min(1, blend.t + dt / blend.duration);
	const k = 1 - Math.pow(1 - blend.t, 3);
	camera.position.lerpVectors(blend.fromPos, blend.toPos, k);
	controls.target.lerpVectors(blend.fromTarget, blend.toTarget, k);
	camera.lookAt(controls.target);
	if (blend.t >= 1) blend.active = false;
	return true;
}
