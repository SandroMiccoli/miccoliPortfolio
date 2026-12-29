import * as THREE from 'three';

export const MAP_MOSAIC = 0;
export const MAP_FRONTAL = 1;
export const MAP_MULTI = 2;

export function createLedMaterial() {
	return new THREE.ShaderMaterial({
		side: THREE.DoubleSide,
		toneMapped: false,
		uniforms: {
			uMap: { value: null },
			uAtlas: { value: null },
			uMappingMatrix: { value: new THREE.Matrix4() },
			uMode: { value: MAP_MOSAIC },
			uIntensity: { value: 2.55 },
			uPixelGrid: { value: 1 },
			uUseAtlas: { value: 0 },
			uFlipY: { value: 0 },
			uDebugUv: { value: 0 }
		},
		vertexShader: /* glsl */ `
			attribute vec2 uvStruct;
			attribute float camIndex;
			varying vec2 vUv;
			varying vec2 vUvStruct;
			varying vec3 vWorldPos;
			varying float vCamIndex;
			varying float vFacing;

			void main() {
				vUv = uv;
				vUvStruct = uvStruct;
				vCamIndex = camIndex;
				vec4 world = modelMatrix * vec4(position, 1.0);
				vWorldPos = world.xyz;
				vec3 worldNormal = normalize(mat3(modelMatrix) * normal);
				vFacing = dot(worldNormal, cameraPosition - world.xyz);
				gl_Position = projectionMatrix * viewMatrix * world;
			}
		`,
		fragmentShader: /* glsl */ `
			uniform sampler2D uMap;
			uniform sampler2D uAtlas;
			uniform mat4 uMappingMatrix;
			uniform int uMode;
			uniform float uIntensity;
			uniform float uPixelGrid;
			uniform float uUseAtlas;
			uniform float uFlipY;
			uniform float uDebugUv;
			varying vec2 vUv;
			varying vec2 vUvStruct;
			varying vec3 vWorldPos;
			varying float vCamIndex;
			varying float vFacing;

			vec2 feedUv(vec2 uv) {
				uv = clamp(uv, 0.001, 0.999);
				if (uFlipY > 0.5) uv.y = 1.0 - uv.y;
				return uv;
			}

			vec3 sampleFeed(vec2 uv) {
				return texture2D(uMap, feedUv(uv)).rgb;
			}

			vec3 sampleAtlas(vec2 uv, float index) {
				float slot = mod(index, 4.0);
				vec2 cell = vec2(mod(slot, 2.0), floor(slot / 2.0));
				vec2 atlasUv = (feedUv(uv) * 0.96 + 0.02 + cell) * 0.5;
				return texture2D(uAtlas, atlasUv).rgb;
			}

			void main() {
				vec3 color = vec3(0.02);

				if (uMode == 0) {
					vec4 clip = uMappingMatrix * vec4(vWorldPos, 1.0);
					if (clip.w > 0.0) {
						vec2 uv = clip.xy / clip.w * 0.5 + 0.5;
						if (uDebugUv > 1.5) {
							color = sampleFeed(vUvStruct);
						} else if (uDebugUv > 0.5) {
							color = vec3(uv, clip.w * 0.05);
						} else if (uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0) {
							color = sampleFeed(uv);
						} else {
							color = sampleFeed(vUvStruct) * 0.18;
						}
					} else if (uDebugUv > 0.5) {
						color = vec3(1.0, 0.0, 0.0);
					}
				} else if (uMode == 1) {
					color = sampleFeed(vUvStruct);
				} else {
					if (uUseAtlas > 0.5) {
						color = sampleAtlas(vUv, vCamIndex);
					} else {
						color = sampleFeed(vUv);
					}
				}

				if (uPixelGrid > 0.5) {
					vec2 grid = abs(fract(vUv * 28.0) - 0.5);
					float line = smoothstep(0.46, 0.5, max(grid.x, grid.y));
					color *= mix(1.0, 0.78, line);
					float diode = smoothstep(0.42, 0.18, length(grid));
					color *= mix(0.9, 1.0, diode);
				}

				float bezel = smoothstep(0.0, 0.045, vUv.x) * smoothstep(0.0, 0.045, vUv.y)
					* smoothstep(0.0, 0.045, 1.0 - vUv.x) * smoothstep(0.0, 0.045, 1.0 - vUv.y);
				color *= mix(0.08, 1.0, bezel);

				if (vFacing < 0.0) color *= 0.22;

				color *= uIntensity;
				gl_FragColor = vec4(color, 1.0);
			}
		`
	});
}

export function updateMappingMatrix(camera, targetMatrix) {
	camera.updateMatrixWorld();
	camera.updateProjectionMatrix();
	targetMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
}
