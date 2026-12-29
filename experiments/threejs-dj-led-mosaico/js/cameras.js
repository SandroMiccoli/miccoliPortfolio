import * as THREE from 'three';
import { ROOM, closingViewpoint } from './structure.js';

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

export function presetPose(id, structureParams) {
	if (id === 'fechamento') {
		const pose = closingViewpoint(structureParams);
		return {
			position: pose.position.clone(),
			target: pose.target.clone()
		};
	}
	const preset = VIEW_PRESETS[id] || VIEW_PRESETS.frente;
	return {
		position: new THREE.Vector3().fromArray(preset.position),
		target: new THREE.Vector3().fromArray(preset.target)
	};
}

export function createFlyController(camera, dom) {
	const keys = new Set();
	const euler = new THREE.Euler(0, 0, 0, 'YXZ');
	const state = {
		enabled: false,
		looking: false,
		yaw: 0,
		pitch: 0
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

	function onClick() {
		if (!state.enabled) return;
		if (document.pointerLockElement !== dom) dom.requestPointerLock?.();
	}

	window.addEventListener('keydown', (event) => onKey(event, true));
	window.addEventListener('keyup', (event) => onKey(event, false));
	window.addEventListener('mousemove', onMouseMove);
	dom.addEventListener('click', onClick);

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
