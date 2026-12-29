import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { ROOM } from './structure.js';

function makeBooth() {
	const group = new THREE.Group();
	group.name = 'dj-booth';

	const body = new THREE.Mesh(
		new THREE.BoxGeometry(1.85, 0.92, 0.72),
		new THREE.MeshStandardMaterial({ color: 0x14161d, roughness: 0.72, metalness: 0.18 })
	);
	body.position.y = 0.46;
	group.add(body);

	const top = new THREE.Mesh(
		new THREE.BoxGeometry(1.92, 0.04, 0.78),
		new THREE.MeshStandardMaterial({ color: 0x1d212b, roughness: 0.45, metalness: 0.28 })
	);
	top.position.y = 0.94;
	group.add(top);

	const deckMat = new THREE.MeshStandardMaterial({ color: 0x0b0c10, roughness: 0.38, metalness: 0.55 });
	const platterMat = new THREE.MeshStandardMaterial({ color: 0x2a2e38, roughness: 0.3, metalness: 0.7 });

	for (const x of [-0.48, 0.48]) {
		const deck = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.05, 0.42), deckMat);
		deck.position.set(x, 0.985, 0.04);
		group.add(deck);

		const platter = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.02, 28), platterMat);
		platter.position.set(x, 1.02, 0.04);
		group.add(platter);
	}

	const mixer = new THREE.Mesh(
		new THREE.BoxGeometry(0.34, 0.045, 0.38),
		new THREE.MeshStandardMaterial({ color: 0x11141b, roughness: 0.4, metalness: 0.4 })
	);
	mixer.position.set(0, 0.985, 0.05);
	group.add(mixer);

	group.position.set(0, 0, ROOM.djZ + 0.72);
	return group;
}

function fallbackDj() {
	const group = new THREE.Group();
	const skin = new THREE.MeshStandardMaterial({ color: 0xc9a48a, roughness: 0.7 });
	const cloth = new THREE.MeshStandardMaterial({ color: 0x2b3140, roughness: 0.8 });
	const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.7, 6, 12), cloth);
	body.position.y = 1.05;
	const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 20, 16), skin);
	head.position.y = 1.62;
	group.add(body, head);
	group.userData.head = head;
	group.userData.fallback = true;
	return group;
}

function findHead(root) {
	let head = null;
	root.traverse((obj) => {
		if (!obj.isBone) return;
		const name = obj.name.toLowerCase();
		if ((name.endsWith('head') || name.includes('head')) && !name.includes('top') && !name.includes('end')) {
			head = obj;
		}
	});
	return head;
}

export async function loadDj(scene) {
	const booth = makeBooth();
	scene.add(booth);

	const holder = new THREE.Group();
	holder.position.set(0, 0, ROOM.djZ);
	scene.add(holder);

	const loader = new GLTFLoader();
	const url = new URL('../models/Michelle.glb', import.meta.url);

	try {
		const gltf = await loader.loadAsync(url.href);
		const model = gltf.scene;
		model.traverse((obj) => {
			if (!obj.isMesh) return;
			obj.castShadow = false;
			obj.frustumCulled = false;
			const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
			for (const material of materials) {
				if (!material) continue;
				material.side = THREE.FrontSide;
				if (material.map) material.map.colorSpace = THREE.SRGBColorSpace;
			}
		});

		const box = new THREE.Box3().setFromObject(model);
		const size = box.getSize(new THREE.Vector3());
		const scale = 1.68 / Math.max(size.y, 0.001);
		model.scale.setScalar(scale);
		box.setFromObject(model);
		model.position.y -= box.min.y;
		model.rotation.y = 0;

		holder.add(model);

		const mixer = new THREE.AnimationMixer(model);
		const clip = gltf.animations.find((item) => item.name === 'SambaDance') || gltf.animations[0];
		if (clip) {
			const action = mixer.clipAction(clip);
			action.play();
		}

		return {
			booth,
			holder,
			model,
			mixer,
			head: findHead(model),
			credit: 'Michelle, Mixamo / Adobe, via exemplos do Three.js'
		};
	} catch (error) {
		console.warn('Falha ao carregar o DJ 3D, usando figura simples.', error);
		const figure = fallbackDj();
		holder.add(figure);
		return {
			booth,
			holder,
			model: figure,
			mixer: null,
			head: figure.userData.head,
			credit: 'Figura provisória'
		};
	}
}

export function headWorldPosition(dj, target = new THREE.Vector3()) {
	if (dj.head) {
		dj.head.getWorldPosition(target);
		return target;
	}
	target.set(0, 1.55, ROOM.djZ);
	return target;
}
