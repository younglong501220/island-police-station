import * as THREE from "three";

/**
 * 根據船隻平面輪廓建立立體倒角船殼幾何體（船頭朝向 +Z，船尾朝向 -Z，底部於 Y = 0）
 */
function createBoatPlanformGeometry(
  sternHalfW: number,
  midHalfW: number,
  bowLen: number,
  sternLen: number,
  height: number,
  bevelThickness = 0.08,
  bevelSize = 0.08,
  sharpBow = true
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-sternHalfW, -sternLen);
  shape.lineTo(sternHalfW, -sternLen);
  // Starboard side curve to midship beam and flared bow
  shape.quadraticCurveTo(midHalfW * 1.08, -sternLen * 0.25, midHalfW, bowLen * 0.22);
  if (sharpBow) {
    shape.quadraticCurveTo(midHalfW * 0.65, bowLen * 0.72, 0, bowLen);
    shape.quadraticCurveTo(-midHalfW * 0.65, bowLen * 0.72, -midHalfW, bowLen * 0.22);
  } else {
    shape.quadraticCurveTo(midHalfW * 0.85, bowLen * 0.8, 0, bowLen);
    shape.quadraticCurveTo(-midHalfW * 0.85, bowLen * 0.8, -midHalfW, bowLen * 0.22);
  }
  shape.quadraticCurveTo(-midHalfW * 1.08, -sternLen * 0.25, -sternHalfW, -sternLen);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelThickness,
    bevelSize,
    bevelSegments: 3,
    curveSegments: 14,
  });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, height + bevelThickness, 0);
  geo.computeVertexNormals();
  return geo;
}

function makeWoodPlankTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#9c7453";
  ctx.fillRect(0, 0, 128, 128);
  for (let x = 0; x < 128; x += 16) {
    ctx.fillStyle = x % 32 === 0 ? "rgba(70,45,25,0.22)" : "rgba(255,230,190,0.08)";
    ctx.fillRect(x, 0, 14, 128);
    ctx.fillStyle = "#4b311e";
    ctx.fillRect(x + 14, 0, 2, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makeContainerTexture(baseHex: string, maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 128, 64);
  for (let x = 4; x < 128; x += 8) {
    ctx.fillStyle = "rgba(0,0,0,0.2)";
    ctx.fillRect(x, 4, 3, 56);
    ctx.fillStyle = "rgba(255,255,255,0.12)";
    ctx.fillRect(x + 3, 4, 2, 56);
  }
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.fillRect(10, 14, 22, 8);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function makePoliceSideDecalTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#0e2a4d";
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = "#f4c430";
  ctx.fillRect(0, 48, 256, 8);
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 32px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("POLICE  PATROL", 128, 27);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export interface BuiltPatrolBoatParts {
  root: THREE.Group;
  radar: THREE.Mesh;
  redLamp: THREE.Mesh;
  blueLamp: THREE.Mesh;
  redLight: THREE.PointLight;
  blueLight: THREE.PointLight;
  headlightLamp: THREE.Mesh;
  headlightBeam: THREE.PointLight;
  windshieldMat: THREE.MeshStandardMaterial;
}

/**
 * 逼真現代海岸警衛隊雙引擎 V 型巡邏艇
 */
export function buildRealisticPatrolBoat(maxAnisotropy: number): BuiltPatrolBoatParts {
  const root = new THREE.Group();

  const hullWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf4f8fc, roughness: 0.32, metalness: 0.08 });
  const navyKeelMat = new THREE.MeshStandardMaterial({ color: 0x0d2847, roughness: 0.42, metalness: 0.15 });
  const deckGreyMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.82 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdbe4ee, roughness: 0.18, metalness: 0.88 });
  const darkEngineMat = new THREE.MeshStandardMaterial({ color: 0x222933, roughness: 0.4, metalness: 0.5 });
  const orangeRescueMat = new THREE.MeshStandardMaterial({ color: 0xff6d00, roughness: 0.5 });
  const decalMat = new THREE.MeshStandardMaterial({
    map: makePoliceSideDecalTexture(maxAnisotropy),
    roughness: 0.4,
  });

  // 1. Lower tapered navy V-hull keel
  const keelGeo = createBoatPlanformGeometry(0.5, 0.62, 1.95, 1.35, 0.24, 0.08, 0.06, true);
  const keelMesh = new THREE.Mesh(keelGeo, navyKeelMat);
  keelMesh.position.y = -0.14;
  keelMesh.castShadow = true;
  root.add(keelMesh);

  // 2. Main upper flared white hull
  const upperGeo = createBoatPlanformGeometry(0.62, 0.76, 2.15, 1.42, 0.3, 0.07, 0.09, true);
  const upperMesh = new THREE.Mesh(upperGeo, hullWhiteMat);
  upperMesh.position.y = 0.08;
  upperMesh.castShadow = true;
  upperMesh.receiveShadow = true;
  root.add(upperMesh);

  // Non-slip deck inlay
  const deckGeo = createBoatPlanformGeometry(0.5, 0.62, 1.85, 1.28, 0.06, 0.02, 0.02, true);
  const deckMesh = new THREE.Mesh(deckGeo, deckGreyMat);
  deckMesh.position.y = 0.44;
  deckMesh.receiveShadow = true;
  root.add(deckMesh);

  // Police side stripe decals
  [-0.78, 0.78].forEach((sx) => {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 1.75), decalMat);
    stripe.position.set(sx, 0.34, -0.15);
    root.add(stripe);
  });

  // 3. Stainless Bow Pulpit Handrails
  const railPoints = [
    new THREE.Vector3(-0.56, 0.66, 0.65),
    new THREE.Vector3(-0.42, 0.72, 1.35),
    new THREE.Vector3(0, 0.76, 2.05),
    new THREE.Vector3(0.42, 0.72, 1.35),
    new THREE.Vector3(0.56, 0.66, 0.65),
  ];
  const bowRailCurve = new THREE.CatmullRomCurve3(railPoints);
  const bowRail = new THREE.Mesh(new THREE.TubeGeometry(bowRailCurve, 18, 0.024, 6, false), chromeMat);
  root.add(bowRail);
  railPoints.forEach((pt) => {
    const stanchion = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.24, 6), chromeMat);
    stanchion.position.set(pt.x, pt.y - 0.12, pt.z);
    root.add(stanchion);
  });

  // 4. Raked Pilothouse Cabin with wrap-around windshields
  const cabinBase = new THREE.Mesh(new THREE.BoxGeometry(0.98, 0.58, 1.22), hullWhiteMat);
  cabinBase.position.set(0, 0.75, 0.08);
  cabinBase.castShadow = true;
  root.add(cabinBase);

  const cabinRoof = new THREE.Mesh(new THREE.BoxGeometry(1.08, 0.1, 1.38), hullWhiteMat);
  cabinRoof.position.set(0, 1.12, 0.04);
  cabinRoof.castShadow = true;
  root.add(cabinRoof);

  const windshieldMat = new THREE.MeshStandardMaterial({
    color: 0x3b82c4,
    roughness: 0.1,
    metalness: 0.55,
    emissive: 0xffe082,
    emissiveIntensity: 0,
  });
  const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.32, 0.12), windshieldMat);
  frontGlass.position.set(0, 0.9, 0.68);
  frontGlass.rotation.x = -0.22;
  root.add(frontGlass);

  [-0.49, 0.49].forEach((wx) => {
    const sideWin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.26, 0.8), windshieldMat);
    sideWin.position.set(wx, 0.88, 0.08);
    root.add(sideWin);
  });

  // Orange Rescue Lifebuoy Ring on cabin side
  const lifebuoy = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.045, 8, 16), orangeRescueMat);
  lifebuoy.rotation.y = Math.PI / 2;
  lifebuoy.position.set(0.52, 0.72, -0.25);
  root.add(lifebuoy);

  // 5. Roof Radar Arch, Spinning Scanner, Lightbar & Bow Spotlight
  const archLeft = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.14), chromeMat);
  archLeft.position.set(-0.42, 1.28, -0.25);
  const archRight = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.34, 0.14), chromeMat);
  archRight.position.set(0.42, 1.28, -0.25);
  const archBar = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.08, 0.16), chromeMat);
  archBar.position.set(0, 1.44, -0.25);
  root.add(archLeft, archRight, archBar);

  const radar = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.14), hullWhiteMat);
  radar.position.set(0, 1.54, -0.25);
  root.add(radar);

  // Red & Blue Emergency Lightbar
  const lightbarHousing = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.09, 0.18), darkEngineMat);
  lightbarHousing.position.set(0, 1.21, 0.42);
  root.add(lightbarHousing);

  const redLamp = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.1, 0.19),
    new THREE.MeshBasicMaterial({ color: 0xff2a2a })
  );
  redLamp.position.set(-0.22, 1.22, 0.42);
  const blueLamp = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.1, 0.19),
    new THREE.MeshBasicMaterial({ color: 0x2979ff })
  );
  blueLamp.position.set(0.22, 1.22, 0.42);
  root.add(redLamp, blueLamp);

  const redLight = new THREE.PointLight(0xff2233, 0, 14, 1.8);
  redLight.position.set(-0.3, 1.55, 0.42);
  const blueLight = new THREE.PointLight(0x2277ff, 0, 14, 1.8);
  blueLight.position.set(0.3, 1.55, 0.42);
  root.add(redLight, blueLight);

  // Bow Searchlight
  const headlightLamp = new THREE.Mesh(
    new THREE.CylinderGeometry(0.1, 0.12, 0.18, 10),
    new THREE.MeshBasicMaterial({ color: 0x90a4ae })
  );
  headlightLamp.rotation.x = Math.PI / 2;
  headlightLamp.position.set(0, 1.22, 0.64);
  root.add(headlightLamp);

  const headlightBeam = new THREE.PointLight(0xfff5c0, 0, 13, 1.65);
  headlightBeam.position.set(0, 1.1, 2.5);
  root.add(headlightBeam);

  // 6. Twin Outboard Motors at Transom
  [-0.3, 0.3].forEach((tx) => {
    const cowling = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.34, 0.36), darkEngineMat);
    cowling.position.set(tx, 0.5, -1.56);
    cowling.castShadow = true;
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.36, 0.14), chromeMat);
    shaft.position.set(tx, 0.22, -1.58);
    root.add(cowling, shaft);
  });

  return {
    root,
    radar,
    redLamp,
    blueLamp,
    redLight,
    blueLight,
    headlightLamp,
    headlightBeam,
    windshieldMat,
  };
}

/**
 * 逼真高速走私快艇（流線深V競速艇＋雙舷外機＋違禁品貨箱）
 */
export function buildRealisticSmugglerBoat(
  nightStealth: boolean,
  hullMat: THREE.MeshStandardMaterial,
  accentMat: THREE.MeshStandardMaterial
): THREE.Group {
  const g = new THREE.Group();
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.3, metalness: 0.75 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.12, metalness: 0.7 });
  const crateMat = new THREE.MeshStandardMaterial({
    color: nightStealth ? 0x2e2a25 : 0x8d6e63,
    roughness: 0.85,
  });

  // Deep-V cigarette speedboat hull
  const keelGeo = createBoatPlanformGeometry(0.46, 0.56, 2.1, 1.35, 0.2, 0.06, 0.06, true);
  const keelMesh = new THREE.Mesh(keelGeo, hullMat);
  keelMesh.position.y = -0.1;
  keelMesh.castShadow = true;

  const hullGeo = createBoatPlanformGeometry(0.55, 0.65, 2.25, 1.4, 0.24, 0.05, 0.07, true);
  const hullMesh = new THREE.Mesh(hullGeo, hullMat);
  hullMesh.position.y = 0.1;
  hullMesh.castShadow = true;
  g.add(keelMesh, hullMesh);

  // Racing deck stripe
  const stripeGeo = createBoatPlanformGeometry(0.18, 0.2, 1.75, 0.2, 0.04, 0.01, 0.01, true);
  const stripeMesh = new THREE.Mesh(stripeGeo, accentMat);
  stripeMesh.position.set(0, 0.39, 0.1);
  g.add(stripeMesh);

  // Swept low-profile racing windscreen & console
  const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.36, 0.75), hullMat);
  consoleBox.position.set(0, 0.54, 0.15);
  const windscreen = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.22, 0.45), glassMat);
  windscreen.position.set(0, 0.68, 0.32);
  windscreen.rotation.x = -0.45;
  g.add(consoleBox, windscreen);

  // Contraband tarp crates in aft cockpit
  const crate1 = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.28, 0.58), crateMat);
  crate1.position.set(-0.14, 0.48, -0.7);
  const crate2 = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.24, 0.44), accentMat);
  crate2.position.set(0.2, 0.46, -0.78);
  g.add(crate1, crate2);

  // Twin high-power outboard motors
  [-0.24, 0.24].forEach((ox) => {
    const motor = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.34, 0.32), chromeMat);
    motor.position.set(ox, 0.42, -1.5);
    g.add(motor);
  });

  return g;
}

/**
 * 逼真遠洋木質漁船（寬體漁船殼＋木板甲板＋船首駕駛艙＋A字拖網吊架）
 */
export function buildRealisticFishingBoat(maxAnisotropy: number): {
  group: THREE.Group;
  sosLamp: THREE.Mesh;
} {
  const g = new THREE.Group();
  const hullBlueWood = new THREE.MeshStandardMaterial({ color: 0x3b5c73, roughness: 0.75 });
  const redLowerHull = new THREE.MeshStandardMaterial({ color: 0x7c2d2d, roughness: 0.82 });
  const deckWoodMat = new THREE.MeshStandardMaterial({
    map: makeWoodPlankTexture(maxAnisotropy),
    roughness: 0.88,
  });
  const cabinWhite = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.6 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.2, metalness: 0.4 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x546e7a, roughness: 0.45, metalness: 0.6 });
  const netMat = new THREE.MeshStandardMaterial({ color: 0x2e7d32, roughness: 0.92 });

  // Lower hull + broad beam upper hull
  const lowerGeo = createBoatPlanformGeometry(0.68, 0.85, 2.0, 1.65, 0.26, 0.08, 0.08, false);
  const lowerHull = new THREE.Mesh(lowerGeo, redLowerHull);
  lowerHull.position.y = -0.14;
  lowerHull.castShadow = true;

  const upperGeo = createBoatPlanformGeometry(0.78, 0.96, 2.2, 1.75, 0.34, 0.08, 0.1, false);
  const upperHull = new THREE.Mesh(upperGeo, hullBlueWood);
  upperHull.position.y = 0.12;
  upperHull.castShadow = true;
  upperHull.receiveShadow = true;

  const deckGeo = createBoatPlanformGeometry(0.66, 0.82, 1.95, 1.55, 0.06, 0.02, 0.02, false);
  const deckMesh = new THREE.Mesh(deckGeo, deckWoodMat);
  deckMesh.position.y = 0.52;
  deckMesh.receiveShadow = true;
  g.add(lowerHull, upperHull, deckMesh);

  // Wheelhouse cabin (forward)
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.95, 1.15), cabinWhite);
  cabin.position.set(0, 1.05, 0.45);
  cabin.castShadow = true;
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.1, 1.32), hullBlueWood);
  roof.position.set(0, 1.56, 0.45);
  const frontGlass = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.36, 0.08), glassMat);
  frontGlass.position.set(0, 1.24, 1.04);
  g.add(cabin, roof, frontGlass);

  // Mast + SOS beacon
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 1.1, 8), steelMat);
  mast.position.set(0, 2.05, 0.35);
  const sosLamp = new THREE.Mesh(
    new THREE.SphereGeometry(0.22, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xffeb3b })
  );
  sosLamp.position.set(0, 2.6, 0.35);
  g.add(mast, sosLamp);

  // Aft A-Frame Trawler Gantry & Coiled Net + Fish Crates
  [-0.55, 0.55].forEach((gx) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 1.35, 6), steelMat);
    leg.position.set(gx, 1.15, -1.25);
    leg.rotation.z = gx > 0 ? 0.18 : -0.18;
    g.add(leg);
  });
  const crossBar = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.09, 0.1), steelMat);
  crossBar.position.set(0, 1.78, -1.25);
  const netPile = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 0), netMat);
  netPile.scale.set(1.2, 0.65, 1.0);
  netPile.position.set(-0.2, 0.72, -0.8);
  const crate = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.32, 0.42),
    new THREE.MeshStandardMaterial({ color: 0xff8f00, roughness: 0.7 })
  );
  crate.position.set(0.36, 0.72, -0.65);
  g.add(crossBar, netPile, crate);

  return { group: g, sosLamp };
}

/**
 * 逼真重裝走私鋼鐵母艦 Boss（大型遠洋貨輪船身＋貨櫃＋多層艦橋煙囪＋雙反擊水砲塔）
 */
export function buildRealisticBossMothership(
  darkMetalMat: THREE.MeshStandardMaterial,
  maxAnisotropy: number
): {
  group: THREE.Group;
  turrets: THREE.Group[];
} {
  const g = new THREE.Group();
  const hullSteelMat = new THREE.MeshStandardMaterial({ color: 0x1b222c, roughness: 0.45, metalness: 0.58 });
  const waterlineRedMat = new THREE.MeshStandardMaterial({ color: 0x6b1d1d, roughness: 0.65, metalness: 0.2 });
  const deckMat = new THREE.MeshStandardMaterial({ color: 0x333c48, roughness: 0.72 });
  const bridgeWhiteMat = new THREE.MeshStandardMaterial({ color: 0xdbe2ea, roughness: 0.5 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x3b82c4,
    roughness: 0.15,
    metalness: 0.5,
    emissive: 0xffd54f,
    emissiveIntensity: 0.35,
  });

  // 1. Red waterline hull + dark steel cargo hull
  const lowerGeo = createBoatPlanformGeometry(1.45, 1.85, 5.4, 4.4, 0.52, 0.14, 0.14, false);
  const lowerHull = new THREE.Mesh(lowerGeo, waterlineRedMat);
  lowerHull.position.y = -0.25;
  lowerHull.castShadow = true;

  const mainGeo = createBoatPlanformGeometry(1.62, 2.02, 5.8, 4.6, 0.92, 0.12, 0.14, false);
  const mainHull = new THREE.Mesh(mainGeo, hullSteelMat);
  mainHull.position.y = 0.28;
  mainHull.castShadow = true;
  mainHull.receiveShadow = true;

  const deckGeo = createBoatPlanformGeometry(1.48, 1.84, 5.4, 4.35, 0.08, 0.02, 0.02, false);
  const deckMesh = new THREE.Mesh(deckGeo, deckMat);
  deckMesh.position.y = 1.3;
  deckMesh.receiveShadow = true;
  g.add(lowerHull, mainHull, deckMesh);

  // Raised forecastle bow deck
  const fcShape = new THREE.Shape();
  fcShape.moveTo(-1.45, 2.1);
  fcShape.lineTo(1.45, 2.1);
  fcShape.quadraticCurveTo(1.38, 4.4, 0, 5.45);
  fcShape.quadraticCurveTo(-1.38, 4.4, -1.45, 2.1);
  const forecastleGeo = new THREE.ExtrudeGeometry(fcShape, {
    depth: 0.34,
    bevelEnabled: true,
    bevelThickness: 0.05,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  forecastleGeo.rotateX(Math.PI / 2);
  forecastleGeo.translate(0, 0.39, 0);
  forecastleGeo.computeVertexNormals();
  const forecastle = new THREE.Mesh(forecastleGeo, hullSteelMat);
  forecastle.position.set(0, 1.32, 0);
  g.add(forecastle);

  // 2. Ribbed Cargo Containers on mid-deck
  const contColors = ["#b71c1c", "#d84315", "#37474f"];
  for (let i = 0; i < 3; i++) {
    const cMat = new THREE.MeshStandardMaterial({
      map: makeContainerTexture(contColors[i], maxAnisotropy),
      roughness: 0.55,
      metalness: 0.25,
    });
    const cont = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.92, 1.65), cMat);
    cont.position.set(0, 1.82, -1.35 + i * 1.82);
    cont.castShadow = true;
    g.add(cont);
  }

  // 3. Multi-tier Aft Bridge Superstructure & Smokestack Funnel
  const bridgeTier1 = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.1, 1.65), bridgeWhiteMat);
  bridgeTier1.position.set(0, 1.9, -3.25);
  bridgeTier1.castShadow = true;

  const bridgeWing = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.55, 1.2), bridgeWhiteMat);
  bridgeWing.position.set(0, 2.7, -3.15);
  bridgeWing.castShadow = true;

  const bridgeWindows = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.28, 1.24), glassMat);
  bridgeWindows.position.set(0, 2.76, -3.15);

  const bridgeRoof = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.14, 1.35), hullSteelMat);
  bridgeRoof.position.set(0, 3.04, -3.15);

  // Funnel smokestack
  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 1.2, 10), hullSteelMat);
  funnel.position.set(0, 2.7, -4.1);
  const funnelBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.35, 0.37, 0.26, 10),
    new THREE.MeshStandardMaterial({ color: 0xc62828, roughness: 0.5 })
  );
  funnelBand.position.set(0, 3.1, -4.1);
  g.add(bridgeTier1, bridgeWing, bridgeWindows, bridgeRoof, funnel, funnelBand);

  // 4. Two Armored Water-Cannon Turrets
  const turrets: THREE.Group[] = [];
  [
    { z: -2.25, y: 1.55 },
    { z: 3.65, y: 1.76 },
  ].forEach(({ z, y }) => {
    const tGrp = new THREE.Group();
    tGrp.position.set(0, y, z);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.58, 0.42, 12), darkMetalMat);
    const shield = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.45, 0.72), hullSteelMat);
    shield.position.y = 0.25;
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.14, 1.35, 8),
      new THREE.MeshStandardMaterial({ color: 0xb0bec5, metalness: 0.8, roughness: 0.22 })
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.26, 0.68);
    tGrp.add(base, shield, barrel);
    g.add(tGrp);
    turrets.push(tGrp);
  });

  return { group: g, turrets };
}
