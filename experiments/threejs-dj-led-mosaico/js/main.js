import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GUI } from 'three/addons/libs/lil-gui.module.min.js';
import { loadDj, headWorldPosition } from './dj.js';
import {
	MAP_FRONTAL,
	MAP_MOSAIC,
	MAP_MULTI,
	createLedMaterial,
	updateMappingMatrix
} from './mapping.js';
import {
	LAYOUTS,
	ROOM,
	STRUCTURE_DEFAULTS,
	buildLedStructure,
	closingViewpoint,
	layoutFromLabel
} from './structure.js';
import { buildTrussObject } from './truss.js';
import {
	VIEW_PRESETS,
	createBlend,
	createFlyController,
	presetPose,
	startBlend,
	stepBlend
} from './cameras.js';

const statusEl = document.getElementById('dj-status');
const hintEl = document.getElementById('dj-hint');
const previewCanvas = document.getElementById('dj-preview');
const previewWebcam = document.getElementById('dj-preview-webcam');
const previewLabel = document.getElementById('dj-preview-label');
const webcamVideo = document.getElementById('dj-webcam');
const stage = document.getElementById('dj-stage');

const params = {
	fonte: 'Câmera virtual',
	mapeamento: 'Mosaico',
	vista: 'Frente do DJ',
	navegacao: 'Órbita',
	layout: LAYOUTS.croqui.label,
	tamanhoPainel: '0,5 m',
	folga: STRUCTURE_DEFAULTS.gap,
	largura: STRUCTURE_DEFAULTS.width,
	raio: STRUCTURE_DEFAULTS.radius,
	arco: STRUCTURE_DEFAULTS.arcDeg,
	semente: STRUCTURE_DEFAULTS.seed,
	caos: STRUCTURE_DEFAULTS.chaos,
	intensidade: 2.550,
	grade: true,
	mostrarFechamento: false,
	mostrarTruss: true,
	animacao: false,
	mistura: 0.72,
	padrao: 'Ciclo',
	velocidade: 0.55,
	paleta: 'Âmbar',
	autoPadrao: false,
	paineis: ''
};

const PATTERNS = ['Ciclo', 'Degradê', 'Onda', 'Pisca', 'Listras', 'Pulso'];
const PALETTES = {
	Âmbar: [0xffb15a, 0xff4d6d, 0x6d5cff],
	Oceano: [0x3dd6c6, 0x3d7bff, 0x9b6bff],
	Neon: [0xf4ff6d, 0xff3df0, 0x3dfff3],
	Branco: [0xfff6ea, 0xffd2a1, 0xffffff]
};
let mobileUi = window.matchMedia('(max-width: 820px), (pointer: coarse)').matches;
let activePreset = 'frente';
let userMovedCamera = false;

const structureParams = { ...STRUCTURE_DEFAULTS };

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x07080c);
scene.fog = null;

const camera = new THREE.PerspectiveCamera(62, 1, 0.08, 80);

function fovForAspect(aspect) {
	if (aspect < 0.72) return 94;
	if (aspect < 1.05) return 70;
	return 58;
}
camera.position.set(0, 1.68, ROOM.djZ + 3.3);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobileUi ? 1.25 : 1.75));
renderer.domElement.style.touchAction = 'none';
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
stage.appendChild(renderer.domElement);

const previewRenderer = new THREE.WebGLRenderer({
	canvas: previewCanvas,
	antialias: false,
	alpha: false
});
previewRenderer.setPixelRatio(1);
previewRenderer.setSize(320, 180, false);
previewRenderer.outputColorSpace = THREE.SRGBColorSpace;

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.target.set(0, 1.45, ROOM.djZ);
controls.minPolarAngle = 0.08;
controls.maxPolarAngle = Math.PI * 0.92;
controls.minDistance = 1.2;
controls.maxDistance = 36;
controls.enablePan = true;
controls.touches.ONE = THREE.TOUCH.ROTATE;
controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;
controls.addEventListener('start', () => {
	userMovedCamera = true;
});

const fly = createFlyController(camera, renderer.domElement);
const blend = createBlend();

const hemi = new THREE.HemisphereLight(0x8ea0c8, 0x1a120c, 0.85);
scene.add(hemi);
const key = new THREE.DirectionalLight(0xffe2c4, 2.4);
key.position.set(2.4, 5.2, ROOM.djZ + 4.5);
scene.add(key);
const fill = new THREE.PointLight(0x89a7ff, 16, 18, 2);
fill.position.set(-2.2, 2.4, ROOM.djZ + 1.6);
scene.add(fill);
const rim = new THREE.PointLight(0xffb15a, 12, 14, 2);
rim.position.set(1.8, 2.1, ROOM.djZ - 0.8);
scene.add(rim);
const faceLight = new THREE.PointLight(0xfff1dd, 18, 8, 2);
faceLight.position.set(0, 1.7, ROOM.djZ + 1.4);
scene.add(faceLight);

function addRoom() {
	const floor = new THREE.Mesh(
		new THREE.PlaneGeometry(ROOM.width, ROOM.depth),
		new THREE.MeshStandardMaterial({ color: 0x0c0e14, roughness: 0.92, metalness: 0.04 })
	);
	floor.rotation.x = -Math.PI / 2;
	scene.add(floor);

	const wallMat = new THREE.MeshStandardMaterial({
		color: 0x090b10,
		roughness: 0.95,
		metalness: 0,
		side: THREE.BackSide
	});
	const room = new THREE.Mesh(
		new THREE.BoxGeometry(ROOM.width, ROOM.height, ROOM.depth),
		wallMat
	);
	room.position.y = ROOM.height * 0.5;
	scene.add(room);

	const grid = new THREE.GridHelper(ROOM.width, 10, 0x1c2230, 0x12161f);
	grid.position.y = 0.01;
	scene.add(grid);
}

addRoom();

const atlasSize = mobileUi ? 512 : 640;
const djFeed = new THREE.WebGLRenderTarget(640, 360, {
	colorSpace: THREE.SRGBColorSpace
});
const atlasFeed = new THREE.WebGLRenderTarget(atlasSize, atlasSize, {
	colorSpace: THREE.SRGBColorSpace
});

const djCam = new THREE.PerspectiveCamera(30, 16 / 9, 0.05, 20);
const angleCams = [0, 1, 2, 3].map(() => new THREE.PerspectiveCamera(32, 1, 0.05, 20));

const mappingCam = new THREE.PerspectiveCamera(62, 16 / 9, 0.08, 80);
const mappingHelper = new THREE.CameraHelper(mappingCam);
mappingHelper.visible = true;
scene.add(mappingHelper);

const ledMaterial = createLedMaterial();
ledMaterial.uniforms.uMap.value = djFeed.texture;
ledMaterial.uniforms.uAtlas.value = atlasFeed.texture;

let ledMesh = new THREE.Mesh(new THREE.BufferGeometry(), ledMaterial);
scene.add(ledMesh);
let trussGroup = null;

const closingMarker = new THREE.Mesh(
	new THREE.RingGeometry(0.28, 0.38, 32),
	new THREE.MeshBasicMaterial({ color: 0xffb15a, side: THREE.DoubleSide })
);
closingMarker.rotation.x = -Math.PI / 2;
closingMarker.position.y = 0.03;
scene.add(closingMarker);

let dj = null;
let webcamTexture = null;
let webcamStream = null;
let sourceMode = 'virtual';
let mapMode = MAP_MOSAIC;
let atlasTick = 0;
const clock = new THREE.Clock();
const headPos = new THREE.Vector3();
const scratch = new THREE.Vector3();

function setStatus(text) {
	statusEl.textContent = text;
}

function structureFromUi() {
	structureParams.layout = layoutFromLabel(params.layout).id;
	structureParams.panelSize = params.tamanhoPainel === '1 m' ? 1 : 0.5;
	structureParams.gap = params.folga;
	structureParams.width = params.largura;
	structureParams.radius = params.raio;
	structureParams.arcDeg = params.arco;
	structureParams.seed = Math.round(params.semente);
	structureParams.chaos = params.caos;
	return structureParams;
}

function syncStructureControls() {
	const loose = layoutFromLabel(params.layout).loose;
	curveControllers.forEach((controller) => controller.show(!loose));
	looseControllers.forEach((controller) => controller.show(loose));
}

function refreshPanelLabel() {
	if (gui) gui.controllersRecursive().forEach((c) => c.updateDisplay());
}

function rebuildStructure() {
	const built = buildLedStructure(structureFromUi());
	ledMesh.geometry.dispose();
	ledMesh.geometry = built.geometry;
	if (trussGroup) {
		scene.remove(trussGroup);
		trussGroup.traverse((obj) => {
			if (obj.geometry) obj.geometry.dispose();
		});
		trussGroup = null;
	}
	if (built.truss) {
		trussGroup = buildTrussObject(built.truss);
		trussGroup.visible = params.mostrarTruss;
		scene.add(trussGroup);
	}
	params.paineis = built.rows > 1
		? `${built.cols} × ${built.rows}  (${built.total})`
		: `${built.total}`;
	placeMappingCamera();
	if (params.vista === VIEW_PRESETS.fechamento.label) goToPreset('fechamento', true);
	if (gui) gui.controllersRecursive().forEach((c) => c.updateDisplay());
}

function placeMappingCamera() {
	const pose = closingViewpoint(structureFromUi());
	mappingCam.position.copy(pose.position);
	mappingCam.lookAt(pose.target);
	mappingCam.fov = camera.fov;
	mappingCam.aspect = camera.aspect;
	mappingCam.updateProjectionMatrix();
	mappingCam.updateMatrixWorld();
	mappingHelper.update();
	closingMarker.position.set(pose.position.x, 0.03, pose.position.z);
	updateMappingMatrix(mappingCam, ledMaterial.uniforms.uMappingMatrix.value);
}

function currentFeedTexture() {
	if (sourceMode === 'webcam' && webcamTexture) return webcamTexture;
	return djFeed.texture;
}

function applyMapMode() {
	if (params.mapeamento === 'Frontal') mapMode = MAP_FRONTAL;
	else if (params.mapeamento === 'Multiângulo') mapMode = MAP_MULTI;
	else mapMode = MAP_MOSAIC;
	ledMaterial.uniforms.uMode.value = mapMode;
	ledMaterial.uniforms.uUseAtlas.value = mapMode === MAP_MULTI && sourceMode === 'virtual' ? 1 : 0;
	ledMaterial.uniforms.uMap.value = currentFeedTexture();
}

function setHint() {
	if (params.navegacao === 'Voo') {
		hintEl.textContent = mobileUi
			? 'Voo: arraste para olhar. Use os botões para andar, subir e descer.'
			: 'Voo: clique na cena para capturar o mouse. WASD move, Q/E sobe e desce, Shift acelera, Esc solta o mouse.';
	} else {
		hintEl.textContent = mobileUi
			? 'Órbita: um dedo gira, dois dedos aproximam e deslocam.'
			: 'Órbita: arraste para girar, scroll para aproximar. Teclas 1–6 mudam o ponto de vista.';
	}
	const flyPad = document.getElementById('dj-fly-pad');
	if (flyPad) flyPad.hidden = !(mobileUi && params.navegacao === 'Voo');
}

function goToPreset(id, instant = false) {
	placeMappingCamera();
	const pose = id === 'fechamento'
		? { position: mappingCam.position.clone(), target: closingViewpoint(structureFromUi()).target }
		: presetPose(id, structureFromUi(), camera.aspect, camera.fov);
	activePreset = id;
	userMovedCamera = false;
	params.vista = VIEW_PRESETS[id].label;
	if (gui) gui.controllersRecursive().forEach((c) => c.updateDisplay());
	if (params.navegacao === 'Voo') {
		camera.position.copy(pose.position);
		camera.lookAt(pose.target);
		controls.target.copy(pose.target);
		fly.syncFromCamera();
		return;
	}
	if (instant) {
		camera.position.copy(pose.position);
		controls.target.copy(pose.target);
		if (id === 'fechamento') camera.quaternion.copy(mappingCam.quaternion);
		else camera.lookAt(pose.target);
		controls.update();
		return;
	}
	startBlend(blend, camera, controls, { ...pose, holdClosing: id === 'fechamento' });
}

function holdClosingPose() {
	camera.position.copy(mappingCam.position);
	camera.quaternion.copy(mappingCam.quaternion);
	controls.target.copy(closingViewpoint(structureFromUi()).target);
}

async function enableWebcam() {
	if (!navigator.mediaDevices?.getUserMedia) {
		setStatus('Este navegador não libera a webcam.');
		params.fonte = 'Câmera virtual';
		sourceMode = 'virtual';
		applyMapMode();
		return;
	}
	try {
		webcamStream = await navigator.mediaDevices.getUserMedia({
			video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
			audio: false
		});
		webcamVideo.srcObject = webcamStream;
		previewWebcam.srcObject = webcamStream;
		await webcamVideo.play();
		await previewWebcam.play();
		webcamTexture = new THREE.VideoTexture(webcamVideo);
		webcamTexture.colorSpace = THREE.SRGBColorSpace;
		webcamTexture.flipY = true;
		sourceMode = 'webcam';
		previewCanvas.hidden = true;
		previewWebcam.hidden = false;
		previewLabel.textContent = 'Webcam';
		ledMaterial.uniforms.uFlipY.value = 1;
		setStatus('Painéis alimentados pela webcam.');
		applyMapMode();
	} catch (error) {
		console.warn(error);
		params.fonte = 'Câmera virtual';
		sourceMode = 'virtual';
		setStatus('Não foi possível abrir a webcam. Seguimos com a câmera virtual.');
		applyMapMode();
		if (gui) gui.controllersRecursive().forEach((c) => c.updateDisplay());
	}
}

function disableWebcam() {
	sourceMode = 'virtual';
	previewCanvas.hidden = false;
	previewWebcam.hidden = true;
	previewWebcam.srcObject = null;
	previewLabel.textContent = 'Câmera virtual';
	ledMaterial.uniforms.uFlipY.value = 0;
	if (webcamStream) {
		for (const track of webcamStream.getTracks()) track.stop();
		webcamStream = null;
	}
	webcamVideo.srcObject = null;
	if (webcamTexture) {
		webcamTexture.dispose();
		webcamTexture = null;
	}
	applyMapMode();
}

function updateDjCamera() {
	if (!dj) return;
	headWorldPosition(dj, headPos);
	const tight = mapMode === MAP_MOSAIC;
	djCam.fov = tight ? 17 : 30;
	djCam.aspect = djFeed.width / Math.max(djFeed.height, 1);
	djCam.updateProjectionMatrix();
	djCam.position.set(headPos.x, headPos.y + 0.03, headPos.z + (tight ? 0.52 : 1.05));
	djCam.lookAt(headPos.x, headPos.y + (tight ? 0.07 : -0.12), headPos.z);
	faceLight.position.set(headPos.x, headPos.y + 0.15, headPos.z + 1.1);
	djCam.updateMatrixWorld();

	const offsets = [
		[0, 0.04, 1.35],
		[-1.25, 0.08, 0.55],
		[1.25, 0.08, 0.55],
		[0.15, 0.85, 1.55]
	];
	angleCams.forEach((cam, i) => {
		cam.position.set(headPos.x + offsets[i][0], headPos.y + offsets[i][1], headPos.z + offsets[i][2]);
		cam.lookAt(headPos);
		cam.updateMatrixWorld();
	});
}

function renderDjFeeds() {
	const hidden = [ledMesh, mappingHelper, closingMarker, trussGroup].filter(Boolean);
	for (const obj of hidden) obj.visible = false;

	renderer.setRenderTarget(djFeed);
	renderer.render(scene, djCam);

	if (mapMode === MAP_MULTI && sourceMode === 'virtual') {
		atlasTick = (atlasTick + 1) % 2;
		if (atlasTick === 0) {
			const size = atlasSize / 2;
			for (let i = 0; i < 4; i++) {
				const x = (i % 2) * size;
				const y = Math.floor(i / 2) * size;
				renderer.setRenderTarget(atlasFeed);
				renderer.setViewport(x, y, size, size);
				renderer.setScissor(x, y, size, size);
				renderer.setScissorTest(true);
				renderer.render(scene, angleCams[i]);
			}
			renderer.setScissorTest(false);
			renderer.setViewport(0, 0, renderer.domElement.width, renderer.domElement.height);
		}
	}

	renderer.setRenderTarget(null);
	for (const obj of hidden) obj.visible = obj === mappingHelper || obj === closingMarker
		? params.mostrarFechamento
		: true;
	ledMesh.visible = true;
	if (trussGroup) trussGroup.visible = params.mostrarTruss;
}

function drawPreview() {
	if (sourceMode === 'webcam') return;
	const hidden = [ledMesh, mappingHelper, closingMarker, trussGroup].filter(Boolean);
	for (const obj of hidden) obj.visible = false;
	previewRenderer.render(scene, djCam);
	ledMesh.visible = true;
	if (trussGroup) trussGroup.visible = params.mostrarTruss;
	mappingHelper.visible = params.mostrarFechamento;
	closingMarker.visible = params.mostrarFechamento;
}

function syncFeedTarget() {
	const aspect = camera.aspect || 16 / 9;
	const longSide = mobileUi ? 512 : 720;
	let width;
	let height;
	if (aspect >= 1) {
		width = longSide;
		height = Math.max(2, Math.round(longSide / aspect));
	} else {
		height = longSide;
		width = Math.max(2, Math.round(longSide * aspect));
	}
	if (djFeed.width !== width || djFeed.height !== height) djFeed.setSize(width, height);
	previewCanvas.width = width;
	previewCanvas.height = height;
	previewRenderer.setSize(width, height, false);
}

function resize() {
	mobileUi = window.matchMedia('(max-width: 820px), (pointer: coarse)').matches;
	renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobileUi ? 1.25 : 1.75));
	const width = stage.clientWidth || window.innerWidth;
	const height = stage.clientHeight || window.innerHeight;
	camera.aspect = width / Math.max(height, 1);
	camera.fov = fovForAspect(camera.aspect);
	camera.updateProjectionMatrix();
	renderer.setSize(width, height, false);
	syncFeedTarget();
	placeMappingCamera();
	if (params.navegacao === 'Órbita' && !userMovedCamera) {
		if (params.vista === VIEW_PRESETS.fechamento.label) holdClosingPose();
		else if (activePreset) goToPreset(activePreset, true);
	}
	setHint();
}

function setNavigation(mode) {
	params.navegacao = mode;
	if (mode === 'Voo') {
		controls.enabled = false;
		fly.enable();
	} else {
		fly.disable();
		controls.enabled = true;
		scratch.copy(camera.position);
		camera.getWorldDirection(scratch);
		controls.target.copy(camera.position).addScaledVector(scratch, 4);
	}
	setHint();
}

const gui = new GUI({ title: 'Controles do palco' });
gui.add(params, 'fonte', ['Câmera virtual', 'Webcam']).name('Fonte da imagem').onChange((value) => {
	if (value === 'Webcam') enableWebcam();
	else {
		disableWebcam();
		setStatus('Painéis alimentados pela câmera virtual.');
	}
});
gui.add(params, 'mapeamento', ['Mosaico', 'Frontal', 'Multiângulo']).name('Mapeamento').onChange(applyMapMode);
gui.add(params, 'vista', Object.values(VIEW_PRESETS).map((item) => item.label)).name('Ponto de vista').onChange((label) => {
	const id = Object.keys(VIEW_PRESETS).find((key) => VIEW_PRESETS[key].label === label);
	if (id) goToPreset(id);
});
gui.add(params, 'navegacao', ['Órbita', 'Voo']).name('Navegação').onChange(setNavigation);

const pastaEstrutura = gui.addFolder('Estrutura');
pastaEstrutura.add(params, 'layout', Object.values(LAYOUTS).map((item) => item.label)).name('Layout').onChange(() => {
	syncStructureControls();
	rebuildStructure();
	const id = Object.keys(VIEW_PRESETS).find((key) => VIEW_PRESETS[key].label === params.vista);
	if (id) goToPreset(id, true);
});
pastaEstrutura.add(params, 'tamanhoPainel', ['0,5 m', '1 m']).name('Tamanho do painel').onChange(rebuildStructure);
const folgaController = pastaEstrutura.add(params, 'folga', 0.01, 0.18, 0.005).name('Folga (m)').onChange(rebuildStructure);
const larguraController = pastaEstrutura.add(params, 'largura', 3.2, 7.2, 0.1).name('Largura (m)').onChange(rebuildStructure);
const raioController = pastaEstrutura.add(params, 'raio', 2.2, 4.0, 0.05).name('Raio / altura (m)').onChange(rebuildStructure);
const arcoController = pastaEstrutura.add(params, 'arco', 80, 150, 1).name('Arco (graus)').onChange(rebuildStructure);
const sementeController = pastaEstrutura.add(params, 'semente', 1, 99, 1).name('Semente').onChange(rebuildStructure);
const caosController = pastaEstrutura.add(params, 'caos', 0, 1, 0.01).name('Caos').onChange(rebuildStructure);
pastaEstrutura.add(params, 'paineis').name('Painéis').disable();
const curveControllers = [folgaController, larguraController, raioController, arcoController];
const looseControllers = [sementeController, caosController];
syncStructureControls();

const pastaVisual = gui.addFolder('Visual');
pastaVisual.add(params, 'intensidade', 0.6, 3.2, 0.01).name('Brilho LED').onChange((value) => {
	ledMaterial.uniforms.uIntensity.value = value;
});
pastaVisual.add(params, 'grade').name('Grade de pixels').onChange((value) => {
	ledMaterial.uniforms.uPixelGrid.value = value ? 1 : 0;
});
pastaVisual.add(params, 'mostrarFechamento').name('Mostrar ponto de fechamento').onChange((value) => {
	mappingHelper.visible = value;
	closingMarker.visible = value;
});
pastaVisual.add(params, 'mostrarTruss').name('Mostrar truss').onChange((value) => {
	if (trussGroup) trussGroup.visible = value;
});

const pastaAnim = gui.addFolder('Animação');
pastaAnim.add(params, 'animacao').name('Padrões automáticos').onChange(applyAnimation);
pastaAnim.add(params, 'mistura', 0, 1, 0.01).name('Mistura').onChange(applyAnimation);
pastaAnim.add(params, 'padrao', PATTERNS).name('Padrão').onChange(applyAnimation);
pastaAnim.add(params, 'velocidade', 0.1, 1.6, 0.01).name('Velocidade').onChange(applyAnimation);
pastaAnim.add(params, 'paleta', Object.keys(PALETTES)).name('Paleta').onChange(applyAnimation);
pastaAnim.add(params, 'autoPadrao').name('Trocar padrão sozinho');

function applyAnimation() {
	ledMaterial.uniforms.uAnimOn.value = params.animacao ? 1 : 0;
	ledMaterial.uniforms.uAnimMix.value = params.mistura;
	ledMaterial.uniforms.uAnimPattern.value = Math.max(0, PATTERNS.indexOf(params.padrao));
	ledMaterial.uniforms.uAnimSpeed.value = params.velocidade;
	const colors = PALETTES[params.paleta] || PALETTES.Âmbar;
	ledMaterial.uniforms.uColorA.value.setHex(colors[0]);
	ledMaterial.uniforms.uColorB.value.setHex(colors[1]);
	ledMaterial.uniforms.uColorC.value.setHex(colors[2]);
	if (gui) gui.controllersRecursive().forEach((c) => c.updateDisplay());
}

function setupMobileUi() {
	if (!mobileUi) return;
	const sheet = document.getElementById('dj-sheet');
	const toggle = document.getElementById('dj-menu-toggle');
	const body = document.getElementById('dj-sheet-body');
	const layoutSelect = document.getElementById('dj-quick-layout');
	const vistaSelect = document.getElementById('dj-quick-vista');
	const patternSelect = document.getElementById('dj-quick-pattern');
	const fullBtn = document.getElementById('dj-full-toggle');

	for (const item of Object.values(LAYOUTS)) layoutSelect.add(new Option(item.label, item.label));
	for (const item of Object.values(VIEW_PRESETS)) vistaSelect.add(new Option(item.label, item.label));
	for (const name of PATTERNS) patternSelect.add(new Option(name, name));

	function syncQuick() {
		layoutSelect.value = params.layout;
		vistaSelect.value = params.vista;
		patternSelect.value = params.padrao;
	}

	layoutSelect.addEventListener('change', () => {
		params.layout = layoutSelect.value;
		syncStructureControls();
		rebuildStructure();
		const id = Object.keys(VIEW_PRESETS).find((key) => VIEW_PRESETS[key].label === params.vista);
		if (id) goToPreset(id, true);
	});
	vistaSelect.addEventListener('change', () => {
		const id = Object.keys(VIEW_PRESETS).find((key) => VIEW_PRESETS[key].label === vistaSelect.value);
		if (id) goToPreset(id);
	});
	patternSelect.addEventListener('change', () => {
		params.padrao = patternSelect.value;
		params.animacao = true;
		applyAnimation();
		const animBox = body.querySelector('input[data-key="animacao"]');
		if (animBox) animBox.checked = true;
	});

	const fields = [
		['fonte', 'Fonte', ['Câmera virtual', 'Webcam']],
		['mapeamento', 'Mapeamento', ['Mosaico', 'Frontal', 'Multiângulo']],
		['navegacao', 'Navegação', ['Órbita', 'Voo']],
		['tamanhoPainel', 'Painel', ['0,5 m', '1 m']],
		['paleta', 'Paleta', Object.keys(PALETTES)]
	];
	for (const [key, label, options] of fields) {
		const wrap = document.createElement('label');
		wrap.textContent = label;
		const select = document.createElement('select');
		for (const option of options) select.add(new Option(option, option));
		select.value = params[key];
		select.addEventListener('change', () => {
			params[key] = select.value;
			if (key === 'fonte') {
				if (select.value === 'Webcam') enableWebcam();
				else disableWebcam();
			} else if (key === 'mapeamento') applyMapMode();
			else if (key === 'navegacao') setNavigation(select.value);
			else if (key === 'tamanhoPainel') rebuildStructure();
			else applyAnimation();
			if (gui) gui.controllersRecursive().forEach((c) => c.updateDisplay());
		});
		wrap.appendChild(select);
		body.appendChild(wrap);
	}

	function addCheck(key, label, onChange) {
		const wrap = document.createElement('label');
		const input = document.createElement('input');
		input.type = 'checkbox';
		input.dataset.key = key;
		input.checked = Boolean(params[key]);
		input.addEventListener('change', () => {
			params[key] = input.checked;
			onChange(input.checked);
		});
		wrap.append(input, document.createTextNode(' ' + label));
		body.appendChild(wrap);
	}
	addCheck('animacao', 'Padrões automáticos', applyAnimation);
	addCheck('mostrarTruss', 'Mostrar truss', (value) => {
		if (trussGroup) trussGroup.visible = value;
	});
	addCheck('autoPadrao', 'Trocar padrão sozinho', () => {});

	function addRange(key, label, min, max, step, onChange) {
		const wrap = document.createElement('label');
		wrap.textContent = label;
		const input = document.createElement('input');
		input.type = 'range';
		input.min = min;
		input.max = max;
		input.step = step;
		input.value = params[key];
		input.addEventListener('input', () => {
			params[key] = Number(input.value);
			onChange();
		});
		wrap.appendChild(input);
		body.appendChild(wrap);
	}
	addRange('mistura', 'Mistura', 0, 1, 0.01, applyAnimation);
	addRange('velocidade', 'Velocidade', 0.1, 1.6, 0.01, applyAnimation);
	addRange('caos', 'Caos', 0, 1, 0.01, rebuildStructure);

	function setSheet(open) {
		sheet.hidden = !open;
		toggle.setAttribute('aria-expanded', String(open));
		toggle.textContent = open ? 'Fechar' : 'Menu';
		if (open) syncQuick();
	}

	toggle.addEventListener('click', () => setSheet(sheet.hidden));
	document.getElementById('dj-sheet-close')?.addEventListener('click', () => setSheet(false));

	if (document.documentElement.requestFullscreen) {
		fullBtn.hidden = false;
		fullBtn.addEventListener('click', () => {
			if (document.fullscreenElement) document.exitFullscreen?.();
			else document.documentElement.requestFullscreen?.();
		});
	}

	const pad = document.getElementById('dj-fly-pad');
	const held = new Set();
	function refreshFly() {
		const x = (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0);
		const y = (held.has('fwd') ? 1 : 0) - (held.has('back') ? 1 : 0);
		const up = (held.has('up') ? 1 : 0) - (held.has('down') ? 1 : 0);
		fly.setTouchMove(x, y, up);
	}
	pad.querySelectorAll('button').forEach((button) => {
		const key = button.dataset.fly;
		button.addEventListener('pointerdown', (event) => {
			event.preventDefault();
			held.add(key);
			refreshFly();
		});
		button.addEventListener('pointerup', () => {
			held.delete(key);
			refreshFly();
		});
		button.addEventListener('pointerleave', () => {
			held.delete(key);
			refreshFly();
		});
	});

	syncQuick();
	window.djStageSyncQuick = syncQuick;
}

window.addEventListener('keydown', (event) => {
	if (event.target instanceof HTMLInputElement) return;
	const map = { 1: 'frente', 2: 'fechamento', 3: 'pista', 4: 'fundo', 5: 'topo', 6: 'lateral' };
	if (map[event.key]) goToPreset(map[event.key]);
});

window.addEventListener('resize', resize);

function applyQueryOverrides() {
	const query = new URLSearchParams(window.location.search);
	const map = query.get('map');
	const vista = query.get('vista');
	const layout = query.get('layout');
	if (layout && LAYOUTS[layout]) {
		params.layout = LAYOUTS[layout].label;
		syncStructureControls();
		rebuildStructure();
	}
	if (map === 'frontal') params.mapeamento = 'Frontal';
	if (map === 'multi') params.mapeamento = 'Multiângulo';
	if (map === 'mosaico') params.mapeamento = 'Mosaico';
	applyMapMode();
	if (query.get('debug') === 'uv') ledMaterial.uniforms.uDebugUv.value = 1;
	if (query.get('anim') === '1') {
		params.animacao = true;
		if (query.get('padrao') && PATTERNS.includes(query.get('padrao'))) params.padrao = query.get('padrao');
		applyAnimation();
	}
	if (vista && VIEW_PRESETS[vista]) goToPreset(vista, true);
	if (gui) gui.controllersRecursive().forEach((c) => c.updateDisplay());
}

async function boot() {
	resize();
	rebuildStructure();
	applyMapMode();
	ledMaterial.uniforms.uPixelGrid.value = params.grade ? 1 : 0;
	applyAnimation();
	setupMobileUi();
	setHint();
	goToPreset('frente', true);
	dj = await loadDj(scene);
	applyQueryOverrides();
	setStatus('DJ no palco · Michelle / Mixamo');
	refreshPanelLabel();
}

function tick() {
	const dt = Math.min(clock.getDelta(), 0.05);
	if (dj?.mixer) dj.mixer.update(dt);
	if (dj?.model?.userData.fallback) {
		dj.model.rotation.y = Math.sin(clock.elapsedTime * 1.6) * 0.25;
		dj.model.position.y = Math.abs(Math.sin(clock.elapsedTime * 3.2)) * 0.04;
	}

	updateDjCamera();
	if (dj) ledMaterial.uniforms.uDjOrigin.value.copy(headPos);
	ledMaterial.uniforms.uAnimTime.value = clock.elapsedTime;
	if (params.animacao && params.autoPadrao) {
		const next = PATTERNS[Math.floor(clock.elapsedTime / 8) % PATTERNS.length];
		if (next !== params.padrao) {
			params.padrao = next;
			applyAnimation();
		}
	}
	renderDjFeeds();
	ledMaterial.uniforms.uMap.value = currentFeedTexture();
	if (webcamTexture) webcamTexture.needsUpdate = true;

	if (params.navegacao === 'Órbita') {
		const blending = stepBlend(blend, camera, controls, dt);
		if (!blending) {
			if (params.vista === VIEW_PRESETS.fechamento.label && blend.holdClosing) {
				holdClosingPose();
				blend.holdClosing = false;
			}
			controls.update();
			camera.position.y = Math.max(0.45, camera.position.y);
		}
	} else {
		fly.update(dt);
	}

	mappingHelper.visible = params.mostrarFechamento;
	closingMarker.visible = params.mostrarFechamento;

	renderer.render(scene, camera);
	drawPreview();
	requestAnimationFrame(tick);
}

boot().then(() => {
	tick();
}).catch((error) => {
	console.error(error);
	setStatus('Falha ao iniciar o simulador.');
});

window.djStage = {
	params,
	goToPreset,
	rebuildStructure,
	get camera() { return camera; },
	get mappingCam() { return mappingCam; }
};
