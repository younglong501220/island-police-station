import * as THREE from "three";

export interface ArticulatedWalkerRig {
  group: THREE.Group;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
}

function makeTexture(canvas: HTMLCanvasElement, maxAnisotropy: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function makeAmericanUncleFaceTexture(
  skinHex: string,
  hairHex: string,
  hasStubble: boolean,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d")!;

  // Base tanned Caucasian skin
  ctx.fillStyle = skinHex;
  ctx.fillRect(0, 0, 128, 128);

  // Rosy uncle cheeks
  ctx.fillStyle = "rgba(215, 110, 95, 0.25)";
  ctx.beginPath();
  ctx.arc(32, 74, 14, 0, Math.PI * 2);
  ctx.arc(96, 74, 14, 0, Math.PI * 2);
  ctx.fill();

  // Sideburns
  ctx.fillStyle = hairHex;
  ctx.fillRect(0, 32, 12, 42);
  ctx.fillRect(116, 32, 12, 42);

  // Expressive bushy eyebrows
  ctx.fillStyle = hairHex;
  ctx.fillRect(26, 38, 26, 7);
  ctx.fillRect(76, 38, 26, 7);

  // Eyes (underneath sunglasses for extra depth)
  ctx.fillStyle = "#1f2933";
  ctx.beginPath();
  ctx.arc(40, 54, 5, 0, Math.PI * 2);
  ctx.arc(88, 54, 5, 0, Math.PI * 2);
  ctx.fill();

  // Stubble jawline
  if (hasStubble) {
    ctx.fillStyle = "rgba(70, 55, 45, 0.22)";
    ctx.fillRect(10, 82, 108, 42);
  }

  // Confident mouth
  ctx.strokeStyle = "#7b4338";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(48, 96);
  ctx.quadraticCurveTo(64, 102, 80, 96);
  ctx.stroke();

  return makeTexture(c, maxAnisotropy);
}

function makePoliceShirtTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d")!;

  // Deep LAPD/NYPD navy blue
  ctx.fillStyle = "#162a45";
  ctx.fillRect(0, 0, 128, 128);

  // Center button placket & tie
  ctx.fillStyle = "#0e1b2e";
  ctx.fillRect(58, 0, 12, 128);
  ctx.fillStyle = "#11161f";
  ctx.fillRect(60, 8, 8, 86);

  // Two chest pockets
  ctx.strokeStyle = "#26436b";
  ctx.lineWidth = 3;
  ctx.strokeRect(18, 34, 30, 34);
  ctx.strokeRect(80, 34, 30, 34);

  // Gold buttons
  ctx.fillStyle = "#f4c430";
  [22, 46, 70, 94].forEach((y) => {
    ctx.beginPath();
    ctx.arc(64, y, 2.5, 0, Math.PI * 2);
    ctx.fill();
  });

  // Silver name plate above right pocket
  ctx.fillStyle = "#d9e2ec";
  ctx.fillRect(20, 22, 26, 7);

  return makeTexture(c, maxAnisotropy);
}

function makeResidentShirtTexture(
  variant: number,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d")!;

  if (variant === 0) {
    // Hawaiian Aloha floral shirt
    ctx.fillStyle = "#ff6f59";
    ctx.fillRect(0, 0, 128, 128);
    const flowers = [
      [22, 26],
      [88, 22],
      [54, 62],
      [20, 98],
      [96, 94],
    ];
    flowers.forEach(([fx, fy]) => {
      ctx.fillStyle = "#2ec4b6";
      ctx.beginPath();
      ctx.arc(fx - 8, fy + 6, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff8e7";
      ctx.beginPath();
      ctx.arc(fx, fy, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffb703";
      ctx.beginPath();
      ctx.arc(fx, fy, 4, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (variant === 1) {
    // Classic American red-navy plaid flannel
    ctx.fillStyle = "#b71c1c";
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = "rgba(18, 38, 68, 0.72)";
    for (let x = 0; x < 128; x += 32) {
      ctx.fillRect(x, 0, 14, 128);
    }
    for (let y = 0; y < 128; y += 32) {
      ctx.fillRect(0, y, 128, 14);
    }
    ctx.fillStyle = "rgba(255, 255, 255, 0.25)";
    for (let i = 16; i < 128; i += 32) {
      ctx.fillRect(i, 0, 2, 128);
      ctx.fillRect(0, i, 128, 2);
    }
  } else if (variant === 2) {
    // Pastel resort striped polo
    ctx.fillStyle = "#48cae4";
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = "#ffffff";
    for (let y = 12; y < 128; y += 24) {
      ctx.fillRect(0, y, 128, 7);
    }
    ctx.fillStyle = "#023e8a";
    ctx.fillRect(46, 0, 36, 20);
  } else {
    // Coastal USA graphic tee
    ctx.fillStyle = "#f4f6f8";
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = "#1d3557";
    ctx.fillRect(0, 36, 128, 26);
    ctx.fillStyle = "#e63946";
    ctx.fillRect(0, 62, 128, 14);
    ctx.fillStyle = "#457b9d";
    ctx.fillRect(0, 76, 128, 10);
  }

  return makeTexture(c, maxAnisotropy);
}

/**
 * 打造美式警服＋美國大叔外型的海島員警（多組件複合模型）
 */
export function createAmericanOfficerMesh(maxAnisotropy: number): ArticulatedWalkerRig {
  const g = new THREE.Group();

  const navyUniformMat = new THREE.MeshStandardMaterial({ color: 0x162a45, roughness: 0.78 });
  const trousersMat = new THREE.MeshStandardMaterial({ color: 0x101d30, roughness: 0.8 });
  const leatherMat = new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.3, metalness: 0.15 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf4c430, roughness: 0.2, metalness: 0.85 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xf0c29c, roughness: 0.68 });
  const mustacheMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.85 });
  const visorMat = new THREE.MeshStandardMaterial({ color: 0x0b0d12, roughness: 0.14, metalness: 0.45 });
  const lensMat = new THREE.MeshStandardMaterial({ color: 0x10161e, roughness: 0.08, metalness: 0.8 });

  // 1. Legs & Boots (pivot at hip y = 0.42)
  const buildLeg = (xOff: number) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(xOff, 0.42, 0);
    const pant = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.32, 0.18), trousersMat);
    pant.position.y = -0.16;
    pant.castShadow = true;
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.12, 0.23), leatherMat);
    boot.position.set(0, -0.36, 0.025);
    boot.castShadow = true;
    legPivot.add(pant, boot);
    return legPivot;
  };
  const leftLeg = buildLeg(-0.1);
  const rightLeg = buildLeg(0.1);
  g.add(leftLeg, rightLeg);

  // 2. Torso with American police shirt texture, duty belt, gold shield badge & shoulder patches
  const shirtMat = new THREE.MeshStandardMaterial({
    map: makePoliceShirtTexture(maxAnisotropy),
    roughness: 0.75,
  });
  const torso = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.5, 0.28),
    [navyUniformMat, navyUniformMat, navyUniformMat, navyUniformMat, shirtMat, navyUniformMat]
  );
  torso.position.y = 0.67;
  torso.castShadow = true;
  g.add(torso);

  // Gold Shield Badge on left chest
  const shieldBadge = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.04, 0.03, 6), goldMat);
  shieldBadge.rotation.x = Math.PI / 2;
  shieldBadge.position.set(0.12, 0.74, 0.15);
  g.add(shieldBadge);

  // Sam Browne Leather Belt + Brass Buckle + Radio/Holster
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.09, 0.31), leatherMat);
  belt.position.y = 0.45;
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.03), goldMat);
  buckle.position.set(0, 0.45, 0.16);
  const holster = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.11), leatherMat);
  holster.position.set(-0.26, 0.4, 0.02);
  const radioPouch = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.14, 0.09), leatherMat);
  radioPouch.position.set(0.26, 0.42, -0.02);
  g.add(belt, buckle, holster, radioPouch);

  // 3. Arms + Shoulder Patches
  const buildArm = (xOff: number) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(xOff, 0.88, 0);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.22, 0.15), navyUniformMat);
    sleeve.position.y = -0.11;
    sleeve.castShadow = true;
    const patch = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.08, 0.08), goldMat);
    patch.position.set(Math.sign(xOff) * 0.07, -0.08, 0);
    const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.2, 0.12), skinMat);
    forearm.position.y = -0.31;
    armPivot.add(sleeve, patch, forearm);
    return armPivot;
  };
  const leftArm = buildArm(-0.3);
  const rightArm = buildArm(0.3);
  g.add(leftArm, rightArm);

  // 4. Head — American Uncle Face + Bushy Mustache + Aviator Sunglasses + Peaked Police Cap
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.09, 0);

  const faceTex = makeAmericanUncleFaceTexture("#f0c29c", "#5c4033", true, maxAnisotropy);
  const faceFrontMat = new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.65 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.85 });

  const headMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.34, 0.34, 0.34),
    [skinMat, skinMat, hairMat, skinMat, faceFrontMat, hairMat]
  );
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  // Sculpted Nose & Bushy American Uncle Mustache
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.08, 0.08), skinMat);
  nose.position.set(0, -0.02, 0.18);
  const mustache = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.065, 0.065), mustacheMat);
  mustache.position.set(0, -0.075, 0.18);
  headGroup.add(nose, mustache);

  // Classic American Cop Aviator Sunglasses
  const leftLens = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.085, 0.03), lensMat);
  leftLens.position.set(-0.075, 0.035, 0.18);
  const rightLens = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.085, 0.03), lensMat);
  rightLens.position.set(0.075, 0.035, 0.18);
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.02, 0.035), goldMat);
  bridge.position.set(0, 0.065, 0.182);
  headGroup.add(leftLens, rightLens, bridge);

  // LAPD / NYPD Eight-Point Peaked Cap
  const capBand = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.19, 0.08, 8), navyUniformMat);
  capBand.rotation.y = Math.PI / 8;
  capBand.position.y = 0.18;
  const capCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.19, 0.09, 8), navyUniformMat);
  capCrown.rotation.y = Math.PI / 8;
  capCrown.position.set(0, 0.24, -0.01);
  const capVisor = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.03, 0.15), visorMat);
  capVisor.position.set(0, 0.15, 0.21);
  capVisor.rotation.x = 0.18;
  const capGoldBadge = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.03, 0.03, 6), goldMat);
  capGoldBadge.rotation.x = Math.PI / 2;
  capGoldBadge.position.set(0, 0.21, 0.19);
  headGroup.add(capBand, capCrown, capVisor, capGoldBadge);

  g.add(headGroup);

  return { group: g, leftArm, rightArm, leftLeg, rightLeg };
}

/**
 * 打造老美海島居民外觀（花襯衫草帽大叔、格子襯衫棒球帽大叔、度假太陽帽女郎、美式衝浪背心青年）
 */
export function createAmericanResidentMesh(
  variantIndex: number,
  maxAnisotropy: number
): ArticulatedWalkerRig {
  const variant = variantIndex % 4;
  const g = new THREE.Group();

  const skinPalette = [0xf2c6a0, 0xebc09a, 0xf7d2b4, 0xebbc95];
  const hairPalette = [0x8d8d8d, 0x6b4423, 0xd4a348, 0xc89b3c];
  const pantsPalette = [0xc2b280, 0x2b4c7e, 0xf5f5f5, 0xb8a878];
  const shoePalette = [0x8d6e63, 0x5d4037, 0xffffff, 0x263238];

  const skinMat = new THREE.MeshStandardMaterial({ color: skinPalette[variant], roughness: 0.68 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairPalette[variant], roughness: 0.84 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: pantsPalette[variant], roughness: 0.8 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: shoePalette[variant], roughness: 0.6 });

  // 1. Legs (shorts for variants 0,2,3; jeans for variant 1)
  const buildLeg = (xOff: number) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(xOff, 0.4, 0);
    if (variant === 1) {
      const jean = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.3, 0.16), pantsMat);
      jean.position.y = -0.15;
      jean.castShadow = true;
      legPivot.add(jean);
    } else {
      const shortPart = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.17, 0.17), pantsMat);
      shortPart.position.y = -0.08;
      shortPart.castShadow = true;
      const calf = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.15, 0.12), skinMat);
      calf.position.y = -0.23;
      legPivot.add(shortPart, calf);
    }
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.09, 0.21), shoeMat);
    shoe.position.set(0, -0.35, 0.02);
    legPivot.add(shoe);
    return legPivot;
  };
  const leftLeg = buildLeg(-0.095);
  const rightLeg = buildLeg(0.095);
  g.add(leftLeg, rightLeg);

  // 2. Torso with procedural American casual shirt texture
  const shirtTex = makeResidentShirtTexture(variant, maxAnisotropy);
  const shirtMat = new THREE.MeshStandardMaterial({ map: shirtTex, roughness: 0.74 });
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.48, 0.25), shirtMat);
  torso.position.y = 0.64;
  torso.castShadow = true;
  g.add(torso);

  // Denim vest for variant 3
  if (variant === 3) {
    const denimMat = new THREE.MeshStandardMaterial({ color: 0x2c4a70, roughness: 0.85 });
    [-0.14, 0.14].forEach((vx) => {
      const vestPanel = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.46, 0.27), denimMat);
      vestPanel.position.set(vx, 0.64, 0);
      g.add(vestPanel);
    });
  }

  // 3. Arms
  const buildArm = (xOff: number) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(xOff, 0.84, 0);
    const sleeveMat = variant === 1 ? shirtMat : shirtMat;
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.17, 0.13), sleeveMat);
    sleeve.position.y = -0.085;
    sleeve.castShadow = true;
    const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.22, 0.1), skinMat);
    forearm.position.y = -0.26;
    armPivot.add(sleeve, forearm);
    return armPivot;
  };
  const leftArm = buildArm(-0.27);
  const rightArm = buildArm(0.27);
  g.add(leftArm, rightArm);

  // 4. Head + Face + Hats/Hairstyles
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.04, 0);

  const faceTex = makeAmericanUncleFaceTexture(
    `#${skinPalette[variant].toString(16).padStart(6, "0")}`,
    `#${hairPalette[variant].toString(16).padStart(6, "0")}`,
    variant === 1,
    maxAnisotropy
  );
  const faceMat = new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.66 });
  const headMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 0.32, 0.32),
    [skinMat, skinMat, hairMat, skinMat, faceMat, hairMat]
  );
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 0.06), skinMat);
  nose.position.set(0, -0.02, 0.17);
  headGroup.add(nose);

  // Sunglasses for variants 0, 2, 3
  if (variant !== 1) {
    const lensMat = new THREE.MeshStandardMaterial({
      color: variant === 2 ? 0x4a2c2a : 0x161c24,
      roughness: 0.12,
      metalness: 0.65,
    });
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.07, 0.03), lensMat);
    frame.position.set(0, 0.03, 0.165);
    headGroup.add(frame);
  }

  // Mustache / beard for variants 0 and 1
  if (variant === 0 || variant === 1) {
    const beard = new THREE.Mesh(
      new THREE.BoxGeometry(variant === 1 ? 0.24 : 0.18, variant === 1 ? 0.11 : 0.055, 0.055),
      hairMat
    );
    beard.position.set(0, variant === 1 ? -0.1 : -0.07, 0.165);
    headGroup.add(beard);
  }

  // Distinct American hats / hairstyles
  if (variant === 0) {
    // Panama Straw Hat
    const strawMat = new THREE.MeshStandardMaterial({ color: 0xebd399, roughness: 0.9 });
    const ribbonMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.7 });
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.34, 0.03, 14), strawMat);
    brim.position.y = 0.16;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.19, 0.13, 12), strawMat);
    crown.position.y = 0.23;
    const ribbon = new THREE.Mesh(new THREE.CylinderGeometry(0.195, 0.195, 0.04, 12), ribbonMat);
    ribbon.position.y = 0.19;
    headGroup.add(brim, crown, ribbon);
  } else if (variant === 1) {
    // American Baseball Cap
    const capRedMat = new THREE.MeshStandardMaterial({ color: 0xc62828, roughness: 0.75 });
    const capDome = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), capRedMat);
    capDome.position.y = 0.12;
    const bill = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.028, 0.16), capRedMat);
    bill.position.set(0, 0.14, 0.2);
    headGroup.add(capDome, bill);
  } else if (variant === 2) {
    // Wide Beach Sunhat + Blonde Hair
    const hatMat = new THREE.MeshStandardMaterial({ color: 0xf4e1b0, roughness: 0.88 });
    const hairBack = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.22, 0.12), hairMat);
    hairBack.position.set(0, -0.02, -0.14);
    const wideBrim = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.4, 0.025, 16), hatMat);
    wideBrim.position.y = 0.16;
    const hatTop = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.11, 12), hatMat);
    hatTop.position.y = 0.22;
    headGroup.add(hairBack, wideBrim, hatTop);
  } else {
    // Tousled surfer blonde hair
    const topHair = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.1, 0.35), hairMat);
    topHair.position.y = 0.18;
    const waveLock = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.14), hairMat);
    waveLock.position.set(0.03, 0.21, 0.14);
    waveLock.rotation.x = -0.25;
    headGroup.add(topHair, waveLock);
  }

  g.add(headGroup);

  return { group: g, leftArm, rightArm, leftLeg, rightLeg };
}
