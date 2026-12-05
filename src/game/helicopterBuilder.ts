import * as THREE from "three";

export interface BuiltApacheParts {
  mainRotor: THREE.Group;
  tailRotor: THREE.Group;
  redStrobe: THREE.Mesh;
  blueStrobe: THREE.Mesh;
  cone: THREE.Mesh;
  spotLight: THREE.SpotLight;
}

function makeApacheDecalTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#3b4634";
  ctx.fillRect(0, 0, 256, 64);

  // Subtle tactical police air-wing stencil & star
  ctx.fillStyle = "#e0b636";
  ctx.fillRect(10, 46, 236, 5);
  ctx.fillStyle = "#e8ecef";
  ctx.font = "900 22px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("AH-64  POLICE", 128, 28);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

/**
 * 打造 AH-64 阿帕契武裝直升機多組件立體模型（船頭/機鼻朝向 +Z，機尾朝向 -Z，起落架輪胎落地 Y = 0）
 */
export function buildApacheHelicopter(
  group: THREE.Group,
  spotTarget: THREE.Object3D,
  maxAnisotropy: number
): BuiltApacheParts {
  // Varied PBR materials (matte tactical olive, gunmetal, armored glass, rubber, ordnance)
  const oliveMat = new THREE.MeshStandardMaterial({
    color: 0x3b4634,
    roughness: 0.74,
    metalness: 0.12,
  });
  const oliveDarkMat = new THREE.MeshStandardMaterial({
    color: 0x2b3326,
    roughness: 0.68,
    metalness: 0.2,
  });
  const gunmetalMat = new THREE.MeshStandardMaterial({
    color: 0x262c33,
    roughness: 0.36,
    metalness: 0.72,
  });
  const rotorBladeMat = new THREE.MeshStandardMaterial({
    color: 0x1c2026,
    roughness: 0.55,
    metalness: 0.3,
  });
  const canopyGlassMat = new THREE.MeshStandardMaterial({
    color: 0x182838,
    roughness: 0.08,
    metalness: 0.75,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x141619,
    roughness: 0.92,
    metalness: 0.05,
  });
  const ordnanceMat = new THREE.MeshStandardMaterial({
    color: 0x454f3e,
    roughness: 0.5,
    metalness: 0.35,
  });
  const brassBandMat = new THREE.MeshStandardMaterial({
    color: 0xf4c430,
    roughness: 0.3,
    metalness: 0.65,
  });
  const decalMat = new THREE.MeshStandardMaterial({
    map: makeApacheDecalTexture(maxAnisotropy),
    roughness: 0.65,
    metalness: 0.15,
  });

  // 1. Primary Silhouette: Slender Extruded Apache Fuselage Side Profile (rotated onto Z-Y plane)
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(1.78, 0.44); // Nose tip
  bodyShape.lineTo(1.42, 0.72); // Upper nose avionics deck
  bodyShape.lineTo(0.85, 0.84); // Front cockpit sill
  bodyShape.lineTo(0.25, 1.06); // Rear cockpit deck
  bodyShape.lineTo(-0.78, 1.04); // Transmission cowling aft
  bodyShape.lineTo(-1.35, 0.86); // Tail boom transition
  bodyShape.lineTo(-2.78, 0.8); // Tail fin base
  bodyShape.lineTo(-2.72, 0.56); // Underside tail boom
  bodyShape.lineTo(-1.15, 0.44); // Lower aft fuselage
  bodyShape.lineTo(-0.65, 0.34); // Belly keel
  bodyShape.lineTo(1.25, 0.34); // Forward belly
  bodyShape.lineTo(1.78, 0.44);

  const fuselageGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth: 0.64,
    bevelEnabled: true,
    bevelThickness: 0.07,
    bevelSize: 0.06,
    bevelSegments: 2,
  });
  // Extrude is in XY (X = +Z nose, Y = +Y up, Z = width); map X->Z and Z->X centered
  fuselageGeo.translate(0, 0, -0.32);
  fuselageGeo.rotateY(-Math.PI / 2);
  fuselageGeo.computeVertexNormals();

  const fuselage = new THREE.Mesh(fuselageGeo, oliveMat);
  fuselage.castShadow = true;
  fuselage.receiveShadow = true;
  group.add(fuselage);

  // Signature angular EFABS side avionics cheeks flanking forward fuselage
  [-0.4, 0.4].forEach((sx) => {
    const sponson = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.32, 1.75), oliveDarkMat);
    sponson.position.set(sx, 0.56, 0.38);
    sponson.castShadow = true;
    group.add(sponson);

    const stencilPanel = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.22, 1.05), decalMat);
    stencilPanel.position.set(sx + Math.sign(sx) * 0.11, 0.56, 0.25);
    group.add(stencilPanel);
  });

  // 2. Stepped Tandem Armored Canopy (Gunner front + Pilot rear)
  const frontCanopy = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.32, 0.72), canopyGlassMat);
  frontCanopy.position.set(0, 0.88, 0.92);
  frontCanopy.rotation.x = 0.26;
  frontCanopy.castShadow = true;

  const rearCanopy = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.36, 0.82), canopyGlassMat);
  rearCanopy.position.set(0, 1.04, 0.32);
  rearCanopy.rotation.x = 0.14;
  rearCanopy.castShadow = true;

  const canopySpine = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.08, 0.55), oliveDarkMat);
  canopySpine.position.set(0, 1.18, 0.16);
  const frameBow = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.06, 0.08), oliveDarkMat);
  frameBow.position.set(0, 0.98, 0.62);
  group.add(frontCanopy, rearCanopy, canopySpine, frameBow);

  // 3. Nose TADS/PNVS Electro-Optical Targeting Turret & Chin 30mm M230 Chain Gun
  const tadsBase = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.26, 10), gunmetalMat);
  tadsBase.rotation.x = Math.PI / 2;
  tadsBase.position.set(0, 0.56, 1.84);
  const tadsBall = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 10), gunmetalMat);
  tadsBall.position.set(-0.08, 0.56, 1.96);
  const pnvsDome = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.16, 8), gunmetalMat);
  pnvsDome.position.set(0, 0.76, 1.66);
  const opticLens = new THREE.Mesh(
    new THREE.CylinderGeometry(0.065, 0.065, 0.05, 10),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
  );
  opticLens.rotation.x = Math.PI / 2;
  opticLens.position.set(0.08, 0.56, 1.98);
  group.add(tadsBase, tadsBall, pnvsDome, opticLens);

  // M230 30mm Chain Gun under forward chin
  const gunMount = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.34), gunmetalMat);
  gunMount.position.set(0, 0.26, 0.98);
  const gunBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.042, 0.92, 8), gunmetalMat);
  gunBarrel.rotation.x = Math.PI / 2;
  gunBarrel.position.set(0, 0.22, 1.46);
  group.add(gunMount, gunBarrel);

  // 4. Twin Side-Mounted T700 Turboshaft Engine Nacelles + IR-Suppressor Exhausts
  [-0.54, 0.54].forEach((ex) => {
    const nacelle = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.23, 1.42, 10), oliveDarkMat);
    nacelle.rotation.x = Math.PI / 2;
    nacelle.position.set(ex, 0.98, -0.22);
    nacelle.castShadow = true;

    const intakeRing = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.14, 10), gunmetalMat);
    intakeRing.rotation.x = Math.PI / 2;
    intakeRing.position.set(ex, 0.98, 0.52);

    const exhaustShroud = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.42), gunmetalMat);
    exhaustShroud.position.set(ex + Math.sign(ex) * 0.06, 1.03, -0.92);
    exhaustShroud.rotation.y = Math.sign(ex) * 0.22;
    group.add(nacelle, intakeRing, exhaustShroud);
  });

  // 5. Stub Wings + 4 Ordnance Pylons (Hydra Rocket Pods & Hellfire Missiles) + Wingtip Strobes
  const wingGeo = new THREE.BoxGeometry(3.25, 0.09, 0.56);
  const stubWings = new THREE.Mesh(wingGeo, oliveMat);
  stubWings.position.set(0, 0.66, 0.04);
  stubWings.castShadow = true;
  group.add(stubWings);

  [-1, 1].forEach((side) => {
    // Wingtip fairing pods
    const tipPod = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.68), oliveDarkMat);
    tipPod.position.set(side * 1.62, 0.66, 0.04);
    group.add(tipPod);

    // Inner pylon: 19-tube Hydra-70 Rocket Pod
    const innerPylon = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.28), oliveDarkMat);
    innerPylon.position.set(side * 0.88, 0.55, 0.06);
    const rocketPod = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.82, 12), ordnanceMat);
    rocketPod.rotation.x = Math.PI / 2;
    rocketPod.position.set(side * 0.88, 0.44, 0.1);
    rocketPod.castShadow = true;
    const rocketFace = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.04, 12), gunmetalMat);
    rocketFace.rotation.x = Math.PI / 2;
    rocketFace.position.set(side * 0.88, 0.44, 0.51);
    group.add(innerPylon, rocketPod, rocketFace);

    // Outer pylon: AGM-114 Hellfire Missile Rack (twin stacked missiles)
    const outerPylon = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.28), oliveDarkMat);
    outerPylon.position.set(side * 1.34, 0.55, 0.04);
    const rack = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.42), gunmetalMat);
    rack.position.set(side * 1.34, 0.45, 0.06);
    group.add(outerPylon, rack);

    [-0.06, 0.06].forEach((mx) => {
      const missile = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.78, 8), rotorBladeMat);
      missile.rotation.x = Math.PI / 2;
      missile.position.set(side * 1.34 + mx, 0.39, 0.12);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.06, 8), brassBandMat);
      band.rotation.x = Math.PI / 2;
      band.position.set(side * 1.34 + mx, 0.39, 0.34);
      group.add(missile, band);
    });
  });

  // Wingtip Red & Blue Police Strobes
  const redStrobe = new THREE.Mesh(
    new THREE.SphereGeometry(0.1, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xff2222 })
  );
  redStrobe.position.set(-1.62, 0.76, 0.18);
  const blueStrobe = new THREE.Mesh(
    new THREE.SphereGeometry(0.1, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0x2277ff })
  );
  blueStrobe.position.set(1.62, 0.76, 0.18);
  group.add(redStrobe, blueStrobe);

  // 6. Swept Tail Fin, Low Horizontal Stabilator & Offset X-Scissors 4-Blade Tail Rotor
  const tailFinShape = new THREE.Shape();
  tailFinShape.moveTo(0, 0);
  tailFinShape.lineTo(-0.48, 0);
  tailFinShape.lineTo(-0.88, 0.92);
  tailFinShape.lineTo(-0.46, 0.92);
  tailFinShape.lineTo(0, 0);
  const tailFinGeo = new THREE.ExtrudeGeometry(tailFinShape, {
    depth: 0.1,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 1,
  });
  tailFinGeo.translate(0, 0, -0.05);
  tailFinGeo.rotateY(-Math.PI / 2);
  tailFinGeo.computeVertexNormals();
  const tailFin = new THREE.Mesh(tailFinGeo, oliveMat);
  tailFin.position.set(0, 0.72, -2.28);
  tailFin.castShadow = true;
  group.add(tailFin);

  const stabilator = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.06, 0.34), oliveDarkMat);
  stabilator.position.set(0, 0.7, -2.74);
  group.add(stabilator);

  const tailRotor = new THREE.Group();
  tailRotor.position.set(0.14, 1.46, -2.78);
  const tailHub = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.1, 8), gunmetalMat);
  tailHub.rotation.z = Math.PI / 2;
  const tailPairA = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.92, 0.1), rotorBladeMat);
  tailPairA.rotation.x = 0.52;
  const tailPairB = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.92, 0.1), rotorBladeMat);
  tailPairB.rotation.x = -0.52;
  tailRotor.add(tailHub, tailPairA, tailPairB);
  group.add(tailRotor);

  // 7. 4-Blade Main Rotor + Iconic AN/APG-78 Longbow Fire-Control Radar Mast Dome
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.34, 10), gunmetalMat);
  mast.position.set(0, 1.24, -0.1);
  group.add(mast);

  const mainRotor = new THREE.Group();
  mainRotor.position.set(0, 1.36, -0.1);
  const hubCap = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.14, 10), gunmetalMat);
  const bladeA = new THREE.Mesh(new THREE.BoxGeometry(4.7, 0.035, 0.18), rotorBladeMat);
  bladeA.castShadow = true;
  const bladeB = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.035, 4.7), rotorBladeMat);
  bladeB.castShadow = true;
  mainRotor.add(hubCap, bladeA, bladeB);
  group.add(mainRotor);

  // Longbow Radar Dome perched above rotor hub
  const longbowMast = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.22, 8), gunmetalMat);
  longbowMast.position.set(0, 1.48, -0.1);
  const longbowDome = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.19, 16), oliveDarkMat);
  longbowDome.position.set(0, 1.62, -0.1);
  const longbowBand = new THREE.Mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.07, 16), gunmetalMat);
  longbowBand.position.set(0, 1.62, -0.1);
  group.add(longbowMast, longbowDome, longbowBand);

  // 8. Fixed Tricycle Tail-Dragger Wheeled Landing Gear (Grounded cleanly at Y = 0)
  [-1, 1].forEach((side) => {
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.46, 6), gunmetalMat);
    strut.position.set(side * 0.42, 0.24, 0.56);
    strut.rotation.z = side * 0.48;
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.1, 12), tireMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(side * 0.55, 0.14, 0.56);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.11, 8), gunmetalMat);
    hub.rotation.z = Math.PI / 2;
    hub.position.copy(wheel.position);
    group.add(strut, wheel, hub);
  });

  // Tail wheel
  const tailStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.55, 6), gunmetalMat);
  tailStrut.position.set(0, 0.32, -2.56);
  tailStrut.rotation.x = 0.28;
  const tailWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.07, 10), tireMat);
  tailWheel.rotation.z = Math.PI / 2;
  tailWheel.position.set(0, 0.09, -2.64);
  group.add(tailStrut, tailWheel);

  // 9. Nose Searchlight Cone & SpotLight
  const coneGeo = new THREE.ConeGeometry(3.8, 7.8, 24, 1, true);
  coneGeo.translate(0, -3.9, 0);
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xfff59d,
    transparent: true,
    opacity: 0.28,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const cone = new THREE.Mesh(coneGeo, coneMat);
  cone.position.set(0, 0.42, 1.78);
  cone.visible = false;
  group.add(cone);

  const spotLight = new THREE.SpotLight(0xfff59d, 0, 28, 0.5, 0.45, 1.15);
  spotLight.position.set(0, 0.42, 1.78);
  spotLight.target = spotTarget;
  group.add(spotLight);

  return {
    mainRotor,
    tailRotor,
    redStrobe,
    blueStrobe,
    cone,
    spotLight,
  };
}
