import * as THREE from "three";

export interface BuiltOceanSystem {
  seaBed: THREE.Mesh;
  reefShelf: THREE.Mesh;
  oceanMesh: THREE.Mesh;
  updateOcean: (
    time: number,
    waveAmp: number,
    nightFactor: number,
    stormFactor: number,
    skyColor: THREE.Color
  ) => void;
}

/**
 * 同步於 GPU 頂點著色器的多向海浪高度計算公式（供警艇、敵船、浮標精準貼合浪面）
 */
export function computeOceanWaveHeight(x: number, z: number, t: number, amp: number): number {
  const p1 = x * 0.16 + z * 0.08 + t * 1.95;
  const p2 = z * 0.22 - x * 0.09 + t * 1.65;
  const p3 = (x - z) * 0.28 + t * 2.45;
  const p4 = (x + z) * 0.42 - t * 2.9;
  return (
    Math.sin(p1) * 0.22 * amp +
    Math.cos(p2) * 0.17 * amp +
    Math.sin(p3) * 0.1 * amp +
    Math.cos(p4) * 0.055 * amp
  );
}

/**
 * 產生完全無縫循環的切線空間水面波紋法線貼圖（線性色彩空間 NoColorSpace）
 */
function createSeamlessWaterNormalMap(size = 256): THREE.DataTexture {
  const heights = new Float32Array(size * size);
  const octaves = [
    { kx: 2, ky: 1, amp: 0.45, phase: 0.3 },
    { kx: -1, ky: 3, amp: 0.35, phase: 1.4 },
    { kx: 4, ky: -2, amp: 0.24, phase: 2.1 },
    { kx: 3, ky: 5, amp: 0.18, phase: 0.8 },
    { kx: -6, ky: 4, amp: 0.12, phase: 3.7 },
    { kx: 7, ky: -5, amp: 0.08, phase: 1.9 },
    { kx: -9, ky: -7, amp: 0.05, phase: 4.2 },
    { kx: 11, ky: 8, amp: 0.035, phase: 2.8 },
  ];

  const twoPi = Math.PI * 2;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      let h = 0;
      for (let o = 0; o < octaves.length; o++) {
        const oct = octaves[o];
        h += Math.sin(twoPi * (oct.kx * u + oct.ky * v) + oct.phase) * oct.amp;
      }
      heights[y * size + x] = h;
    }
  }

  const data = new Uint8Array(size * size * 4);
  const strength = 2.6;
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;

      const dX = (heights[y * size + xp] - heights[y * size + xm]) * strength;
      const dY = (heights[yp * size + x] - heights[ym * size + x]) * strength;

      let nx = -dX;
      let ny = -dY;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      const idx = (y * size + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 產生帶有太陽焦散光斑的淺海珊瑚沙灘海床貼圖
 */
function createReefSeabedTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;

  ctx.fillStyle = "#c8b282";
  ctx.fillRect(0, 0, 256, 256);

  // Soft sand ripples & sunlit water caustics
  for (let y = 0; y < 256; y += 8) {
    ctx.fillStyle = y % 16 === 0 ? "rgba(255, 246, 210, 0.22)" : "rgba(130, 110, 72, 0.12)";
    ctx.fillRect(0, y, 256, 4);
  }
  ctx.strokeStyle = "rgba(210, 248, 255, 0.28)";
  ctx.lineWidth = 2.5;
  for (let i = 0; i < 24; i++) {
    const cx = ((i * 53) % 230) + 12;
    const cy = ((i * 97) % 230) + 12;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 18 + (i % 9), 10 + (i % 7), (i * 0.6) % Math.PI, 0, Math.PI * 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function buildRealisticOcean(
  scene: THREE.Scene,
  maxAnisotropy: number
): BuiltOceanSystem {
  // 1. Deep abyssal sea floor
  const seaBed = new THREE.Mesh(
    new THREE.PlaneGeometry(260, 260),
    new THREE.MeshStandardMaterial({ color: 0x032638, roughness: 0.95 })
  );
  seaBed.rotation.x = -Math.PI / 2;
  seaBed.position.y = -2.38;
  scene.add(seaBed);

  // 2. Shallow coastal coral sand shelf visible through translucent turquoise water
  const reefTex = createReefSeabedTexture(maxAnisotropy);
  const reefShelf = new THREE.Mesh(
    new THREE.CylinderGeometry(11.3, 24.5, 2.25, 48),
    new THREE.MeshStandardMaterial({
      map: reefTex,
      color: 0xd9c79c,
      roughness: 0.9,
    })
  );
  reefShelf.position.y = -1.28;
  reefShelf.receiveShadow = true;
  scene.add(reefShelf);

  // 3. High-resolution smooth PBR ocean surface with custom Gerstner-like wave shader,
  // dual-scrolling normal ripples, Beer-Lambert depth tinting, shoreline surf foam, whitecaps & Fresnel reflection
  const oceanGeo = new THREE.PlaneGeometry(240, 240, 128, 128);
  oceanGeo.rotateX(-Math.PI / 2);

  const rippleNormalMap = createSeamlessWaterNormalMap(256);
  rippleNormalMap.anisotropy = maxAnisotropy;

  const oceanUniforms = {
    uTime: { value: 0 },
    uWaveAmp: { value: 1.0 },
    uNightFactor: { value: 0 },
    uStormFactor: { value: 0 },
    uSkyColor: { value: new THREE.Color(0x8fd8ff) },
  };

  const oceanMat = new THREE.MeshPhysicalMaterial({
    color: 0x13a3b5,
    normalMap: rippleNormalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.1,
    metalness: 0.14,
    clearcoat: 0.85,
    clearcoatRoughness: 0.08,
    transparent: true,
    opacity: 0.9,
  });

  oceanMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = oceanUniforms.uTime;
    shader.uniforms.uWaveAmp = oceanUniforms.uWaveAmp;
    shader.uniforms.uNightFactor = oceanUniforms.uNightFactor;
    shader.uniforms.uStormFactor = oceanUniforms.uStormFactor;
    shader.uniforms.uSkyColor = oceanUniforms.uSkyColor;

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `
        #include <common>
        uniform float uTime;
        uniform float uWaveAmp;
        varying vec3 vOceanPos;
        varying float vWaveCrest;

        vec3 oceanWave(vec2 xz, float t, float amp) {
          float p1 = xz.x * 0.16 + xz.y * 0.08 + t * 1.95;
          float p2 = xz.y * 0.22 - xz.x * 0.09 + t * 1.65;
          float p3 = (xz.x - xz.y) * 0.28 + t * 2.45;
          float p4 = (xz.x + xz.y) * 0.42 - t * 2.90;

          float a1 = 0.22 * amp;
          float a2 = 0.17 * amp;
          float a3 = 0.10 * amp;
          float a4 = 0.055 * amp;

          float h = sin(p1) * a1 + cos(p2) * a2 + sin(p3) * a3 + cos(p4) * a4;
          float dHdx = cos(p1) * 0.16 * a1 + sin(p2) * 0.09 * a2 + cos(p3) * 0.28 * a3 - sin(p4) * 0.42 * a4;
          float dHdz = cos(p1) * 0.08 * a1 - sin(p2) * 0.22 * a2 - cos(p3) * 0.28 * a3 - sin(p4) * 0.42 * a4;
          return vec3(h, dHdx, dHdz);
        }
        `
      )
      .replace(
        "#include <beginnormal_vertex>",
        `
        vec3 _ow = oceanWave(position.xz, uTime, uWaveAmp);
        vec3 objectNormal = normalize(vec3(-_ow.y, 1.0, -_ow.z));
        #ifdef USE_TANGENT
          vec3 objectTangent = vec3(tangent.xyz);
        #endif
        `
      )
      .replace(
        "#include <begin_vertex>",
        `
        #include <begin_vertex>
        transformed.y += _ow.x;
        vOceanPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWaveCrest = _ow.x / max(0.35, uWaveAmp);
        `
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `
        #include <common>
        uniform float uTime;
        uniform float uWaveAmp;
        uniform float uNightFactor;
        uniform float uStormFactor;
        uniform vec3 uSkyColor;
        varying vec3 vOceanPos;
        varying float vWaveCrest;
        `
      )
      .replace(
        "#include <color_fragment>",
        `
        #include <color_fragment>
        float _rShore = length(vOceanPos.xz);
        float _theta = atan(vOceanPos.z, vOceanPos.x);

        // Depth-based tropical to pelagic ocean color gradient
        vec3 _shallowCol = vec3(0.08, 0.72, 0.71);
        vec3 _midCol = vec3(0.04, 0.40, 0.56);
        vec3 _deepCol = vec3(0.02, 0.19, 0.34);

        vec3 _waterCol = mix(_shallowCol, _midCol, smoothstep(11.8, 19.5, _rShore));
        _waterCol = mix(_waterCol, _deepCol, smoothstep(20.0, 34.0, _rShore));

        // Storm & night-shift atmospheric water tinting
        vec3 _stormWater = vec3(0.06, 0.18, 0.23);
        _waterCol = mix(_waterCol, _stormWater, uStormFactor * 0.62);
        _waterCol = mix(_waterCol, _waterCol * vec3(0.32, 0.42, 0.62), uNightFactor * 0.78);

        // Animated breaking shoreline surf foam hugging the beach
        float _shoreMask = smoothstep(14.0, 11.7, _rShore) * smoothstep(10.6, 11.75, _rShore);
        float _surfRipple = sin(_rShore * 4.8 - uTime * 3.1 + sin(_theta * 8.0 + uTime * 0.9) * 0.75);
        float _foamNoise = 0.5 + 0.5 * sin(vOceanPos.x * 2.1 + vOceanPos.z * 2.4 - uTime * 2.2);
        float _shoreFoam = _shoreMask * smoothstep(0.0, 0.72, _surfRipple * 0.65 + _foamNoise * 0.55);

        // Subtle surf foam around police pier pilings (z ~ 9.5..14.6, |x| < 2.2)
        float _pierDistX = abs(vOceanPos.x);
        float _pierMask = (1.0 - smoothstep(1.1, 2.3, _pierDistX))
          * smoothstep(9.0, 10.2, vOceanPos.z) * smoothstep(15.2, 13.8, vOceanPos.z);
        float _pierFoam = _pierMask * smoothstep(0.15, 0.75, sin(vOceanPos.z * 3.8 - uTime * 2.8) * 0.5 + _foamNoise * 0.65);

        // Open-sea wave-crest whitecaps (intensified during typhoon)
        float _crestPattern = sin(vOceanPos.x * 0.85 + uTime * 1.45) * cos(vOceanPos.z * 0.92 - uTime * 1.15);
        float _whitecap = smoothstep(0.30 - uStormFactor * 0.14, 0.56 - uStormFactor * 0.15, vWaveCrest + _crestPattern * 0.13)
          * (0.28 + uStormFactor * 0.68);

        float _oceanFoam = clamp(_shoreFoam * 0.92 + _pierFoam * 0.68 + _whitecap, 0.0, 1.0);
        vec3 _foamCol = vec3(0.92, 0.97, 1.0) * (1.0 - uNightFactor * 0.55);

        diffuseColor.rgb = mix(_waterCol, _foamCol, _oceanFoam);
        // Shallow water stays translucent to reveal sandy reef shelf below
        float _depthAlpha = mix(0.58, 0.93, smoothstep(11.6, 22.5, _rShore));
        diffuseColor.a = clamp(_depthAlpha + _oceanFoam * 0.45, 0.0, 1.0);
        `
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `
        #include <roughnessmap_fragment>
        roughnessFactor = mix(0.075, 0.85, _oceanFoam);
        `
      )
      .replace(
        "#include <normal_fragment_maps>",
        `
        #ifdef USE_NORMALMAP_TANGENTSPACE
          vec2 _uvRip1 = vOceanPos.xz * 0.068 + vec2(uTime * 0.032, uTime * 0.018);
          vec2 _uvRip2 = vOceanPos.xz * 0.115 + vec2(-uTime * 0.025, uTime * 0.035);
          vec3 _n1 = texture2D( normalMap, _uvRip1 ).xyz * 2.0 - 1.0;
          vec3 _n2 = texture2D( normalMap, _uvRip2 ).xyz * 2.0 - 1.0;
          vec3 mapN = normalize(vec3((_n1.xy + _n2.xy) * 0.5, 1.0));
          mapN.xy *= normalScale * (1.0 + uStormFactor * 0.65);
          normal = normalize( tbn * mapN );
        #endif
        `
      )
      .replace(
        "#include <opaque_fragment>",
        `
        vec3 _viewDirW = normalize(vViewPosition);
        float _fresnel = pow(1.0 - clamp(dot(normal, _viewDirW), 0.0, 1.0), 3.6);
        vec3 _skyRefl = uSkyColor * mix(0.88, 0.42, uNightFactor);
        outgoingLight = mix(outgoingLight, _skyRefl, _fresnel * 0.56 * (1.0 - _oceanFoam));
        diffuseColor.a = clamp(mix(diffuseColor.a, 0.98, _fresnel * 0.72), 0.0, 1.0);
        #include <opaque_fragment>
        `
      );
  };

  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.receiveShadow = true;
  scene.add(oceanMesh);

  return {
    seaBed,
    reefShelf,
    oceanMesh,
    updateOcean: (time, waveAmp, nightFactor, stormFactor, skyColor) => {
      oceanUniforms.uTime.value = time;
      oceanUniforms.uWaveAmp.value = waveAmp;
      oceanUniforms.uNightFactor.value = nightFactor;
      oceanUniforms.uStormFactor.value = stormFactor;
      oceanUniforms.uSkyColor.value.copy(skyColor);
      reefTex.offset.set(Math.sin(time * 0.12) * 0.04, Math.cos(time * 0.1) * 0.04);
    },
  };
}
