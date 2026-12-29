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
			uDebugUv: { value: 0 },
			uAnimOn: { value: 0 },
			uAnimMix: { value: 0.72 },
			uAnimPattern: { value: 0 },
			uAnimTime: { value: 0 },
			uAnimSpeed: { value: 0.55 },
			uColorA: { value: new THREE.Color(0xffb15a) },
			uColorB: { value: new THREE.Color(0xff4d6d) },
			uColorC: { value: new THREE.Color(0x6d5cff) },
			uDjOrigin: { value: new THREE.Vector3(0, 1.6, -3.55) }
		},
		vertexShader: /* glsl */ `
			attribute vec2 uvStruct;
			attribute float camIndex;
			attribute float panelId;
			varying vec2 vUv;
			varying vec2 vUvStruct;
			varying vec3 vWorldPos;
			varying float vCamIndex;
			varying float vPanelId;
			varying float vFacing;

			void main() {
				vUv = uv;
				vUvStruct = uvStruct;
				vCamIndex = camIndex;
				vPanelId = panelId;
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
			uniform float uAnimOn;
			uniform float uAnimMix;
			uniform int uAnimPattern;
			uniform float uAnimTime;
			uniform float uAnimSpeed;
			uniform vec3 uColorA;
			uniform vec3 uColorB;
			uniform vec3 uColorC;
			uniform vec3 uDjOrigin;
			varying vec2 vUv;
			varying vec2 vUvStruct;
			varying vec3 vWorldPos;
			varying float vCamIndex;
			varying float vPanelId;
			varying float vFacing;

			float hash11(float n) {
				return fract(sin(n * 127.1) * 43758.5453);
			}

			vec3 palette(float t) {
				t = fract(t);
				if (t < 0.5) return mix(uColorA, uColorB, t * 2.0);
				return mix(uColorB, uColorC, (t - 0.5) * 2.0);
			}

			vec3 patternColor() {
				float t = uAnimTime * uAnimSpeed;
				if (uAnimPattern == 0) {
					return palette(t * 0.15);
				}
				if (uAnimPattern == 1) {
					return palette(vWorldPos.x * 0.12 + vWorldPos.z * 0.08 + t * 0.12);
				}
				if (uAnimPattern == 2) {
					float wave = sin(vWorldPos.x * 1.4 + vWorldPos.z * 1.1 - t * 2.2);
					return palette(wave * 0.5 + 0.5);
				}
				if (uAnimPattern == 3) {
					float blink = 0.35 + 0.65 * smoothstep(0.15, 0.85, 0.5 + 0.5 * sin(t * 1.6 + hash11(vPanelId) * 6.28));
					return palette(hash11(vPanelId + 3.0)) * blink;
				}
				if (uAnimPattern == 4) {
					float stripe = step(0.5, fract(vWorldPos.y * 1.8 + vWorldPos.x * 0.7 + t * 0.35));
					return mix(uColorA, uColorC, stripe);
				}
				float dist = distance(vWorldPos, uDjOrigin);
				float pulse = 0.5 + 0.5 * sin(dist * 2.4 - t * 2.0);
				return palette(pulse);
			}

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

				if (vFacing < 0.0) color *= 0.58;

				if (uAnimOn > 0.5) {
					color = mix(color, patternColor(), clamp(uAnimMix, 0.0, 1.0));
				}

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
