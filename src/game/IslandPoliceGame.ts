import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { SoundManager } from "../audio/SoundManager";
import {
  ArticulatedWalkerRig,
  createAmericanOfficerMesh,
  createAmericanResidentMesh,
} from "./characterBuilders";
import {
  buildRealisticBossMothership,
  buildRealisticFishingBoat,
  buildRealisticPatrolBoat,
  buildRealisticSmugglerBoat,
} from "./boatBuilders";
import { buildApacheHelicopter } from "./helicopterBuilder";
import {
  buildRealisticOcean,
  BuiltOceanSystem,
  computeOceanWaveHeight,
} from "./oceanBuilder";

export type TimePhase = "dawn" | "day" | "dusk" | "night";

export interface HudSnapshot {
  crime: number;
  money: number;
  stars: number;
  medals: number;
  arrests: number;
  solarLv: number;
  detentionLv: number;
  pierLv: number;
  passiveIncome: number;
  seaMode: "clear" | "typhoon" | "boss" | "sweep";
  timePhase: TimePhase;
  isNightShift: boolean;
  stealthThreats: number;
  sweepTimer: number;
  sweepCooldown: number;
  chasingBoats: number;
  totalBoats: number;
  heliMode: "idle" | "active" | "cooldown";
  heliTimer: number;
  heliCooldown: number;
  emergencyBanner: string | null;
  ended: boolean;
  endOutcome: "win" | "loss" | null;
}

export interface GameCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onToast: (message: string) => void;
  onAchievementUnlock: (achievementId: string) => void;
}

export const UPGRADE_COSTS = {
  solar: [150, 280, 460],
  detention: [220, 380, 620],
  pier: [280, 520],
} as const;

const HELP_PROMPTS = [
  "💼 阿伯掉錢包",
  "🛵 違停檢舉",
  "🐱 貓咪卡樹上",
  "🚲 腳踏車失竊",
  "🧋 外送員迷路",
];

const DAY_CYCLE_DURATION = 84; // seconds per full 24h cycle

const _tmpVec = new THREE.Vector3();
const _tmpColorA = new THREE.Color();
const _tmpColorB = new THREE.Color();
const _pointerNdc = new THREE.Vector2();

interface ParticleItem {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  sizeStart: number;
  sizeEnd: number;
  r: number;
  g: number;
  b: number;
  alphaStart: number;
  gravity: number;
}

class ParticlePool {
  public readonly geo: THREE.BufferGeometry;
  public readonly mat: THREE.ShaderMaterial;
  public readonly points: THREE.Points;
  private readonly maxCount: number;
  private readonly particles: ParticleItem[] = [];
  private cursor = 0;

  constructor(scene: THREE.Scene, maxCount = 2000) {
    this.maxCount = maxCount;
    const positions = new Float32Array(maxCount * 3);
    const colors = new Float32Array(maxCount * 3);
    const sizes = new Float32Array(maxCount);
    const alphas = new Float32Array(maxCount);

    for (let i = 0; i < maxCount; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -100,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        sizeStart: 1,
        sizeEnd: 2,
        r: 1,
        g: 1,
        b: 1,
        alphaStart: 1,
        gravity: 0,
      });
      positions[i * 3 + 1] = -100;
    }

    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    this.geo.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
    this.geo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    this.geo.setAttribute("aAlpha", new THREE.BufferAttribute(alphas, 1));

    this.mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
      },
      vertexShader: `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
        varying vec3 vColor;
        varying float vAlpha;
        uniform float uPixelRatio;
        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uPixelRatio * (260.0 / max(1.0, -mvPosition.z));
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          if (vAlpha <= 0.01) discard;
          float dist = length(gl_PointCoord - vec2(0.5));
          if (dist > 0.5) discard;
          float soft = smoothstep(0.5, 0.12, dist);
          gl_FragColor = vec4(vColor, vAlpha * soft);
        }
      `,
    });

    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  public spawn(opts: {
    x: number;
    y: number;
    z: number;
    vx?: number;
    vy?: number;
    vz?: number;
    maxLife?: number;
    sizeStart?: number;
    sizeEnd?: number;
    r?: number;
    g?: number;
    b?: number;
    alphaStart?: number;
    gravity?: number;
  }): void {
    let p: ParticleItem | null = null;
    for (let k = 0; k < this.maxCount; k++) {
      const idx = (this.cursor + k) % this.maxCount;
      if (!this.particles[idx].active) {
        p = this.particles[idx];
        this.cursor = (idx + 1) % this.maxCount;
        break;
      }
    }
    if (!p) {
      p = this.particles[this.cursor];
      this.cursor = (this.cursor + 1) % this.maxCount;
    }
    p.active = true;
    p.x = opts.x;
    p.y = opts.y;
    p.z = opts.z;
    p.vx = opts.vx ?? 0;
    p.vy = opts.vy ?? 0;
    p.vz = opts.vz ?? 0;
    p.life = 0;
    p.maxLife = opts.maxLife ?? 0.6;
    p.sizeStart = opts.sizeStart ?? 0.8;
    p.sizeEnd = opts.sizeEnd ?? 1.6;
    p.r = opts.r ?? 1;
    p.g = opts.g ?? 1;
    p.b = opts.b ?? 1;
    p.alphaStart = opts.alphaStart ?? 0.9;
    p.gravity = opts.gravity ?? 0;
  }

  public burstCoins(x: number, y: number, z: number, count = 26): void {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.0 + Math.random() * 4.5;
      this.spawn({
        x,
        y: y + 0.6,
        z,
        vx: Math.cos(ang) * spd,
        vy: 4.5 + Math.random() * 4.5,
        vz: Math.sin(ang) * spd,
        maxLife: 0.75 + Math.random() * 0.35,
        sizeStart: 1.0,
        sizeEnd: 0.4,
        r: 1.0,
        g: 0.85,
        b: 0.15,
        alphaStart: 1.0,
        gravity: -12,
      });
    }
  }

  public burstSonic(x: number, y: number, z: number, count = 34): void {
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const spd = 5.5 + Math.random() * 2.5;
      this.spawn({
        x,
        y: y + 0.5,
        z,
        vx: Math.cos(ang) * spd,
        vy: 0.5 + Math.random() * 1.2,
        vz: Math.sin(ang) * spd,
        maxLife: 0.55,
        sizeStart: 1.3,
        sizeEnd: 2.2,
        r: 0.25,
        g: 0.85,
        b: 1.0,
        alphaStart: 0.95,
      });
    }
  }

  public update(dt: number): void {
    const pos = (this.geo.attributes.position as THREE.BufferAttribute).array as Float32Array;
    const col = (this.geo.attributes.aColor as THREE.BufferAttribute).array as Float32Array;
    const siz = (this.geo.attributes.aSize as THREE.BufferAttribute).array as Float32Array;
    const alp = (this.geo.attributes.aAlpha as THREE.BufferAttribute).array as Float32Array;

    for (let i = 0; i < this.maxCount; i++) {
      const p = this.particles[i];
      if (!p.active) {
        alp[i] = 0;
        continue;
      }
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        alp[i] = 0;
        pos[i * 3 + 1] = -100;
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      const t = p.life / p.maxLife;
      pos[i * 3] = p.x;
      pos[i * 3 + 1] = p.y;
      pos[i * 3 + 2] = p.z;

      col[i * 3] = p.r;
      col[i * 3 + 1] = p.g;
      col[i * 3 + 2] = p.b;

      siz[i] = p.sizeStart + (p.sizeEnd - p.sizeStart) * t;
      alp[i] = p.alphaStart * (1 - t);
    }

    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.aColor.needsUpdate = true;
    this.geo.attributes.aSize.needsUpdate = true;
    this.geo.attributes.aAlpha.needsUpdate = true;
  }
}

interface PatrolBoat {
  index: number;
  mesh: THREE.Group;
  radar: THREE.Mesh;
  redLamp: THREE.Mesh;
  blueLamp: THREE.Mesh;
  redLight: THREE.PointLight;
  blueLight: THREE.PointLight;
  headlightLamp: THREE.Mesh;
  headlightBeam: THREE.PointLight;
  windshieldMat: THREE.MeshStandardMaterial;
  towLine: THREE.Line;
  orbitAngle: number;
  orbitR: number;
  heading: number;
  speed: number;
  bankAngle: number;
  knockVx: number;
  knockVz: number;
  fsm: "PATROL" | "CHASE" | "ARREST" | "ESCORT";
  target: EnemyEntity | null;
  arrestTimer: number;
  capturedTarget: EnemyEntity | null;
  wakeAccum: number;
  attackCooldown: number;
}

interface EnemyEntity {
  id: number;
  type: "smuggler" | "fishing" | "boss";
  mesh: THREE.Group;
  hitMesh: THREE.Mesh;
  marker: THREE.Sprite;
  heading: number;
  speed: number;
  status: "ACTIVE" | "ARRESTED" | "TOWED";
  escortBoat: PatrolBoat | null;
  spottedByHeli: boolean;
  nightStealth: boolean;
  revealedBySpotlight: boolean;
  hullMat?: THREE.MeshStandardMaterial;
  // smuggler
  orbitDir?: number;
  wakeAccum?: number;
  // fishing
  sosLamp?: THREE.Mesh;
  rescueRing?: THREE.Mesh;
  rescueProgress?: number;
  rescueMax?: number;
  smokeAccum?: number;
  // boss
  turrets?: THREE.Group[];
  hpBg?: THREE.Mesh;
  hpFill?: THREE.Mesh;
  hp?: number;
  maxHp?: number;
  cannonTimer?: number;
}

interface CitizenWalker {
  mesh: THREE.Group;
  rig: ArticulatedWalkerRig;
  hitMesh: THREE.Mesh;
  angle: number;
  dir: number;
  needsHelp: boolean;
  bubble: THREE.Sprite | null;
  assigned: boolean;
  helpExpire: number;
}

interface OfficerWalker {
  mesh: THREE.Group;
  rig: ArticulatedWalkerRig;
  angle: number;
  speed: number;
  targetCitizen: CitizenWalker | null;
}

export class IslandPoliceGame {
  private readonly container: HTMLElement;
  private readonly sound: SoundManager;
  private readonly callbacks: GameCallbacks;
  private readonly unlockedAchievements: Set<string>;

  private readonly isSoftwareGl: boolean;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly controls: OrbitControls;
  private readonly pmremEnv: THREE.WebGLRenderTarget;

  // Day-night palette
  private readonly dawnSkyColor = new THREE.Color(0xffb88c);
  private readonly daySkyColor = new THREE.Color(0x8fd8ff);
  private readonly duskSkyColor = new THREE.Color(0xf47c5b);
  private readonly nightSkyColor = new THREE.Color(0x0b182e);
  private readonly stormDayColor = new THREE.Color(0x324656);
  private readonly stormNightColor = new THREE.Color(0x09111e);

  private readonly sunLightColor = new THREE.Color(0xfff6e3);
  private readonly duskLightColor = new THREE.Color(0xffa76c);
  private readonly moonLightColor = new THREE.Color(0x9bbcff);

  private readonly hemiLight: THREE.HemisphereLight;
  private readonly dirLight: THREE.DirectionalLight;
  private readonly starField: THREE.Points;
  private readonly starMat: THREE.PointsMaterial;

  // Building night lights
  private readonly stationWindowMat = new THREE.MeshStandardMaterial({
    color: 0x64b5f6,
    roughness: 0.18,
    metalness: 0.4,
    emissive: 0xffd269,
    emissiveIntensity: 0,
  });
  private readonly stationSignMat: THREE.MeshStandardMaterial;
  private readonly stationNightLight: THREE.PointLight;
  private readonly pierNightLight: THREE.PointLight;
  private readonly helipadNightLight: THREE.PointLight;

  private readonly oceanSystem: BuiltOceanSystem;

  private readonly rainLines: THREE.LineSegments;
  private readonly rainGeo: THREE.BufferGeometry;
  private readonly rainMat: THREE.LineBasicMaterial;
  private readonly rainOffsets: Array<{ x: number; y: number; z: number; speed: number }> = [];

  private readonly particles: ParticlePool;
  private readonly activeRings: Array<{
    mesh: THREE.Mesh;
    life: number;
    maxLife: number;
    maxScale: number;
  }> = [];

  // Shared materials
  private readonly whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fbff, roughness: 0.5, metalness: 0.05 });
  private readonly blueMat = new THREE.MeshStandardMaterial({ color: 0x1565c0, roughness: 0.45, metalness: 0.1 });
  private readonly glassMat = new THREE.MeshStandardMaterial({ color: 0x64b5f6, roughness: 0.15, metalness: 0.45 });
  private readonly darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x37474f, roughness: 0.45, metalness: 0.55 });
  private readonly navLightMat = new THREE.MeshBasicMaterial({ color: 0x29b6f6 });

  private readonly islandGroup = new THREE.Group();
  private readonly flagMesh: THREE.Mesh;

  // Upgrade levels
  private readonly solarLevels: THREE.Group[] = [];
  private readonly detentionLevels: THREE.Group[] = [];
  private readonly pierLv2 = new THREE.Group();
  private readonly pierLv3 = new THREE.Group();
  private readonly growAnims: Array<{ obj: THREE.Object3D; t: number; dur: number }> = [];

  // Entities
  private readonly patrolBoats: PatrolBoat[] = [];
  private readonly enemies: EnemyEntity[] = [];
  private readonly officersOnFoot: OfficerWalker[] = [];
  private readonly citizens: CitizenWalker[] = [];
  private readonly clickables: THREE.Object3D[] = [];

  // Helicopter
  private readonly HELIPAD_POS = new THREE.Vector3(7.4, 1.5, 0.5);
  private readonly DOCK_APPROACH = new THREE.Vector3(0, 0, 14.2);
  private readonly heli = {
    group: new THREE.Group(),
    mainRotor: null as THREE.Group | null,
    tailRotor: null as THREE.Group | null,
    cone: null as THREE.Mesh | null,
    spotLight: null as THREE.SpotLight | null,
    spotTarget: new THREE.Object3D(),
    redStrobe: null as THREE.Mesh | null,
    blueStrobe: null as THREE.Mesh | null,
    state: "IDLE" as "IDLE" | "TAKEOFF" | "ACTIVE" | "LANDING",
    timer: 0,
  };

  // Game state
  private state = {
    crime: 32,
    money: 320,
    medals: 0,
    arrests: 0,
    citizenHelpsCompleted: 0,
    solarLv: 0,
    detentionLv: 0,
    pierLv: 1,
    sweepTimer: 0,
    sweepCooldown: 0,
    heliCooldown: 0,
    typhoonActive: false,
    bossActive: false,
    autoEventTimer: 26,
    smugglerSpawnTimer: 4,
    citizenHelpTimer: 5,
    ended: false,
    endOutcome: null as "win" | "loss" | null,
    endless: false,
    waveAmp: 1.0,
    targetWaveAmp: 1.0,
    time: 0,
    cycleProgress: 0.2, // Start in sunny morning
    nightFactor: 0,
    timePhase: "day" as TimePhase,
    notifiedNightShift: false,
    emergencyBanner: null as string | null,
  };

  private readonly raycaster = new THREE.Raycaster();
  private downX = 0;
  private downY = 0;
  private frameId = 0;
  private disposed = false;
  private lastTime = performance.now();
  private uiTimer = 0;
  private initSpawnTimeout = 0;

  constructor(
    container: HTMLElement,
    sound: SoundManager,
    callbacks: GameCallbacks,
    initialUnlockedIds: string[] = []
  ) {
    this.container = container;
    this.sound = sound;
    this.callbacks = callbacks;
    this.unlockedAchievements = new Set(initialUnlockedIds);

    this.isSoftwareGl = (() => {
      const gl = document.createElement("canvas").getContext("webgl2");
      if (!gl) return true;
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.scene = new THREE.Scene();
    this.scene.background = this.daySkyColor.clone();
    this.scene.fog = new THREE.FogExp2(0x8fd8ff, 0.0042);

    this.camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.5, 400);
    this.camera.position.set(0, 31, 41);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: "high-performance",
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    this.pmremEnv = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.pmremEnv.texture;
    pmremGenerator.dispose();

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.065;
    this.controls.target.set(0, 1.2, 0);
    this.controls.maxPolarAngle = Math.PI * 0.455;
    this.controls.minPolarAngle = 0.2;
    this.controls.minDistance = 14;
    this.controls.maxDistance = 88;

    // Sky/sun/moon lighting
    this.hemiLight = new THREE.HemisphereLight(0xe6f7ff, 0x3b7a57, 0.78);
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(0xfff6e3, 1.15);
    this.dirLight.position.set(22, 34, 18);
    this.dirLight.castShadow = !this.isSoftwareGl;
    this.dirLight.shadow.mapSize.width = 2048;
    this.dirLight.shadow.mapSize.height = 2048;
    this.dirLight.shadow.camera.near = 5;
    this.dirLight.shadow.camera.far = 100;
    this.dirLight.shadow.bias = -0.0005;
    this.dirLight.shadow.normalBias = 0.02;
    const d = 28;
    this.dirLight.shadow.camera.left = -d;
    this.dirLight.shadow.camera.right = d;
    this.dirLight.shadow.camera.top = d;
    this.dirLight.shadow.camera.bottom = -d;
    this.scene.add(this.dirLight);

    // Night starfield dome
    const starCount = 320;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI * 0.42;
      const r = 130 + Math.random() * 25;
      starPos[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
      starPos[i * 3 + 1] = Math.cos(phi) * r + 10;
      starPos[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
    this.starMat = new THREE.PointsMaterial({
      color: 0xe8f4ff,
      size: 1.1,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    });
    this.starField = new THREE.Points(starGeo, this.starMat);
    this.scene.add(this.starField);

    // Building night lights
    this.stationSignMat = new THREE.MeshStandardMaterial({
      map: this.makeSignTexture("POLICE 鬥陣所", "#1565c0", "#ffffff", 320, 76, 34),
      roughness: 0.3,
      emissive: 0x42a5f5,
      emissiveIntensity: 0,
    });
    this.stationNightLight = new THREE.PointLight(0xffd480, 0, 16, 1.6);
    this.stationNightLight.position.set(0, 4.2, 2.5);
    this.scene.add(this.stationNightLight);

    this.pierNightLight = new THREE.PointLight(0x4fc3f7, 0, 15, 1.6);
    this.pierNightLight.position.set(0, 2.2, 13.8);
    this.scene.add(this.pierNightLight);

    this.helipadNightLight = new THREE.PointLight(0xffd54f, 0, 12, 1.8);
    this.helipadNightLight.position.set(this.HELIPAD_POS.x, 3.0, this.HELIPAD_POS.z);
    this.scene.add(this.helipadNightLight);

    // Realistic ocean with shallow reef shelf, GPU waves, normal ripples, surf foam & Fresnel
    this.oceanSystem = buildRealisticOcean(
      this.scene,
      this.renderer.capabilities.getMaxAnisotropy()
    );

    // Rain lines
    const RAIN_COUNT = 550;
    const rainPositions = new Float32Array(RAIN_COUNT * 6);
    for (let i = 0; i < RAIN_COUNT; i++) {
      this.rainOffsets.push({
        x: (Math.random() - 0.5) * 84,
        y: Math.random() * 34,
        z: (Math.random() - 0.5) * 84,
        speed: 24 + Math.random() * 14,
      });
    }
    this.rainGeo = new THREE.BufferGeometry();
    this.rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPositions, 3));
    this.rainMat = new THREE.LineBasicMaterial({ color: 0xd9f0ff, transparent: true, opacity: 0.0 });
    this.rainLines = new THREE.LineSegments(this.rainGeo, this.rainMat);
    this.rainLines.visible = false;
    this.scene.add(this.rainLines);

    // Particles
    this.particles = new ParticlePool(this.scene, 2000);

    // Build island, buildings, walkers, boats, helicopter
    this.scene.add(this.islandGroup);
    this.flagMesh = this.buildIslandAndBuildings();
    this.buildWalkers();
    this.syncBoatCount();
    this.buildHelicopter();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.renderer.domElement.addEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.addEventListener("pointerup", this.onPointerUp);
    window.addEventListener("resize", this.onResize);

    this.initSpawnTimeout = window.setTimeout(() => {
      if (this.disposed) return;
      this.createSmugglerBoat();
      this.callbacks.onToast("🚓 局長好！發現海盜走私快艇，點擊敵船或按「全艇出擊」逮捕吧！");
    }, 800);

    this.emitHud();
    this.startLoop();
  }

  private unlockAchievement(id: string): void {
    if (this.unlockedAchievements.has(id)) return;
    this.unlockedAchievements.add(id);
    this.callbacks.onAchievementUnlock(id);
  }

  private getWaveHeight(x: number, z: number, t: number): number {
    return computeOceanWaveHeight(x, z, t, this.state.waveAmp);
  }

  private makeSignTexture(
    text: string,
    bg: string,
    fg: string,
    w = 256,
    h = 64,
    fontSize = 30
  ): THREE.CanvasTexture {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.fillStyle = fg;
    ctx.font = `900 ${fontSize}px "Microsoft JhengHei", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, w / 2, h / 2);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    tex.needsUpdate = true;
    return tex;
  }

  private makeHelipadTexture(): THREE.CanvasTexture {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#455a64";
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = "#fbc02d";
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(128, 128, 96, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 120px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("H", 128, 134);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    return tex;
  }

  private makeBadgeSprite(
    text: string,
    bgColor = "#d32f2f",
    textColor = "#ffffff",
    scale = 1.6
  ): THREE.Sprite {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 96;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = bgColor;
    ctx.beginPath();
    ctx.roundRect(12, 12, 232, 72, 24);
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
    ctx.fillStyle = textColor;
    ctx.font = `900 34px "Microsoft JhengHei", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 128, 50);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
    const sp = new THREE.Sprite(mat);
    sp.scale.set(scale * 2.2, scale * 0.85, 1);
    return sp;
  }

  private buildIslandAndBuildings(): THREE.Mesh {
    const sandMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(10.6, 12.6, 1.3, 28),
      new THREE.MeshStandardMaterial({ color: 0xf4d58d, roughness: 0.92, flatShading: true })
    );
    sandMesh.position.y = 0.15;
    sandMesh.receiveShadow = true;
    this.islandGroup.add(sandMesh);

    const grassMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(8.9, 9.6, 0.95, 24),
      new THREE.MeshStandardMaterial({ color: 0x5cb85c, roughness: 0.85, flatShading: true })
    );
    grassMesh.position.y = 0.85;
    grassMesh.receiveShadow = true;
    this.islandGroup.add(grassMesh);

    const walkwayMat = new THREE.MeshStandardMaterial({
      color: 0xe6edf3,
      roughness: 0.9,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const walkwayRing = new THREE.Mesh(new THREE.RingGeometry(5.6, 7.1, 32), walkwayMat);
    walkwayRing.rotation.x = -Math.PI / 2;
    walkwayRing.position.y = 1.34;
    walkwayRing.receiveShadow = true;
    this.islandGroup.add(walkwayRing);

    const pathToDock = new THREE.Mesh(
      new THREE.BoxGeometry(2.1, 0.06, 4.2),
      new THREE.MeshStandardMaterial({ color: 0xe6edf3, roughness: 0.9 })
    );
    pathToDock.position.set(0, 1.33, 6.8);
    pathToDock.receiveShadow = true;
    this.islandGroup.add(pathToDock);

    const addLowPolyTree = (x: number, z: number, scale = 1) => {
      const g = new THREE.Group();
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18 * scale, 0.25 * scale, 1.1 * scale, 6),
        new THREE.MeshStandardMaterial({ color: 0x795548, roughness: 0.9, flatShading: true })
      );
      trunk.position.y = 0.55 * scale;
      trunk.castShadow = true;
      g.add(trunk);

      const leaf1 = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.75 * scale, 1),
        new THREE.MeshStandardMaterial({ color: 0x388e3c, roughness: 0.8, flatShading: true })
      );
      leaf1.position.y = 1.35 * scale;
      leaf1.castShadow = true;
      g.add(leaf1);

      const leaf2 = new THREE.Mesh(
        new THREE.IcosahedronGeometry(0.52 * scale, 1),
        new THREE.MeshStandardMaterial({ color: 0x66bb6a, roughness: 0.8, flatShading: true })
      );
      leaf2.position.set(0.35 * scale, 1.65 * scale, 0.15 * scale);
      leaf2.castShadow = true;
      g.add(leaf2);

      g.position.set(x, 1.3, z);
      this.islandGroup.add(g);
    };

    addLowPolyTree(-6.5, 4.2, 1.0);
    addLowPolyTree(5.2, -5.6, 1.15);
    addLowPolyTree(-3.2, -6.8, 0.9);
    addLowPolyTree(6.8, 5.1, 0.85);

    // Police Station
    const stationGroup = new THREE.Group();
    stationGroup.position.set(0, 1.33, -0.5);
    this.islandGroup.add(stationGroup);

    const floor1 = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.0, 3.8), this.whiteMat);
    floor1.position.y = 1.0;
    floor1.castShadow = true;
    floor1.receiveShadow = true;
    stationGroup.add(floor1);

    const band1 = new THREE.Mesh(new THREE.BoxGeometry(5.32, 0.36, 3.92), this.blueMat);
    band1.position.y = 2.0;
    stationGroup.add(band1);

    const floor2 = new THREE.Mesh(new THREE.BoxGeometry(4.5, 1.7, 3.3), this.whiteMat);
    floor2.position.y = 2.95;
    floor2.castShadow = true;
    floor2.receiveShadow = true;
    stationGroup.add(floor2);

    const roofRim = new THREE.Mesh(new THREE.BoxGeometry(4.75, 0.32, 3.55), this.blueMat);
    roofRim.position.y = 3.88;
    roofRim.castShadow = true;
    stationGroup.add(roofRim);

    const step1 = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.22, 1.0),
      new THREE.MeshStandardMaterial({ color: 0xcfd8dc, roughness: 0.8 })
    );
    step1.position.set(0, 0.11, 2.25);
    stationGroup.add(step1);

    // Glowing entrance glass & 2nd floor windows
    const doorGlass = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.35, 0.12), this.stationWindowMat);
    doorGlass.position.set(0, 0.85, 1.9);
    stationGroup.add(doorGlass);

    const canopy = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.16, 0.9), this.blueMat);
    canopy.position.set(0, 1.72, 2.25);
    stationGroup.add(canopy);

    const policeSign = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.65, 0.18), this.stationSignMat);
    policeSign.position.set(0, 2.38, 2.05);
    stationGroup.add(policeSign);

    [-1.4, 0, 1.4].forEach((wx) => {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.72, 0.12), this.stationWindowMat);
      win.position.set(wx, 3.05, 1.66);
      stationGroup.add(win);
    });

    // Side & back windows for night illumination
    [-1.66, 1.66].forEach((sz) => {
      if (sz < 0) {
        [-1.2, 1.2].forEach((wx) => {
          const backWin = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.68, 0.1), this.stationWindowMat);
          backWin.position.set(wx, 3.05, sz);
          stationGroup.add(backWin);
        });
      }
    });

    const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 2.1, 8), this.darkMetalMat);
    flagPole.position.set(1.75, 4.95, 0.9);
    stationGroup.add(flagPole);

    const flagMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.15, 0.65, 6, 2),
      new THREE.MeshStandardMaterial({
        map: this.makeSignTexture("★ 警", "#1976d2", "#ffd54f", 128, 72, 36),
        side: THREE.DoubleSide,
      })
    );
    flagMesh.position.set(2.34, 5.6, 0.9);
    stationGroup.add(flagMesh);

    // Water Tower
    const towerGroup = new THREE.Group();
    towerGroup.position.set(-3.4, 1.33, -2.5);
    this.islandGroup.add(towerGroup);
    for (let i = 0; i < 4; i++) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.0, 6), this.darkMetalMat);
      const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
      leg.position.set(Math.cos(ang) * 0.65, 1.0, Math.sin(ang) * 0.65);
      towerGroup.add(leg);
    }
    const tankWhite = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 1.8, 16), this.whiteMat);
    tankWhite.position.y = 2.7;
    tankWhite.castShadow = true;
    towerGroup.add(tankWhite);
    const tankStripe = new THREE.Mesh(new THREE.CylinderGeometry(0.98, 0.98, 0.55, 16), this.blueMat);
    tankStripe.position.y = 2.7;
    towerGroup.add(tankStripe);
    const tankCap = new THREE.Mesh(new THREE.ConeGeometry(1.02, 0.7, 16), this.blueMat);
    tankCap.position.y = 3.95;
    towerGroup.add(tankCap);

    // Helipad
    const helipadBase = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 2.9, 0.5, 20),
      new THREE.MeshStandardMaterial({ color: 0x546e7a, roughness: 0.75 })
    );
    helipadBase.position.set(this.HELIPAD_POS.x, 1.25, this.HELIPAD_POS.z);
    helipadBase.receiveShadow = true;
    this.islandGroup.add(helipadBase);

    const helipadTop = new THREE.Mesh(
      new THREE.CircleGeometry(2.35, 24),
      new THREE.MeshStandardMaterial({
        map: this.makeHelipadTexture(),
        roughness: 0.7,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    helipadTop.rotation.x = -Math.PI / 2;
    helipadTop.position.set(this.HELIPAD_POS.x, 1.52, this.HELIPAD_POS.z);
    this.islandGroup.add(helipadTop);

    // 1. Solar Panels (Lv.1~3)
    const solarGroup = new THREE.Group();
    solarGroup.position.set(-0.3, 4.02, -0.1);
    stationGroup.add(solarGroup);
    const solarPanelMat = new THREE.MeshStandardMaterial({ color: 0x0d47a1, metalness: 0.7, roughness: 0.18 });
    for (let lv = 0; lv < 3; lv++) {
      const lvGrp = new THREE.Group();
      lvGrp.visible = false;
      for (let c = 0; c < 2; c++) {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.72), solarPanelMat);
        panel.position.set(-1.1 + lv * 1.1, 0.24, -0.75 + c * 1.15);
        panel.rotation.x = 0.38;
        panel.castShadow = true;
        const frame = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.05, 0.78), this.darkMetalMat);
        frame.position.copy(panel.position);
        frame.position.y -= 0.03;
        frame.rotation.x = 0.38;
        lvGrp.add(frame, panel);
      }
      solarGroup.add(lvGrp);
      this.solarLevels.push(lvGrp);
    }

    // 2. Detention Center (Lv.1~3)
    const detentionGroup = new THREE.Group();
    detentionGroup.position.set(-5.3, 1.33, 0.2);
    this.islandGroup.add(detentionGroup);

    const detLv1 = new THREE.Group();
    detLv1.visible = false;
    const detBody1 = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 1.6, 2.4),
      new THREE.MeshStandardMaterial({ color: 0xcfd8dc, roughness: 0.7 })
    );
    detBody1.position.y = 0.8;
    detBody1.castShadow = true;
    const detSign = new THREE.Mesh(
      new THREE.BoxGeometry(1.9, 0.42, 0.1),
      new THREE.MeshStandardMaterial({ map: this.makeSignTexture("海島拘留所", "#37474f", "#ffd54f", 200, 50, 26) })
    );
    detSign.position.set(0, 1.4, 1.24);
    const barMat = new THREE.MeshStandardMaterial({ color: 0x263238, metalness: 0.6, roughness: 0.3 });
    for (let b = -0.6; b <= 0.6; b += 0.3) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.65, 6), barMat);
      bar.position.set(b, 0.8, 1.24);
      detLv1.add(bar);
    }
    const detWinGlow = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.55, 0.06), this.stationWindowMat);
    detWinGlow.position.set(0, 0.8, 1.21);
    detLv1.add(detBody1, detWinGlow, detSign);
    detentionGroup.add(detLv1);
    this.detentionLevels.push(detLv1);

    const detLv2 = new THREE.Group();
    detLv2.visible = false;
    const detBody2 = new THREE.Mesh(
      new THREE.BoxGeometry(2.4, 1.3, 2.2),
      new THREE.MeshStandardMaterial({ color: 0xb0bec5, roughness: 0.65 })
    );
    detBody2.position.y = 2.25;
    detBody2.castShadow = true;
    const detBeacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0xff5252 })
    );
    detBeacon.position.set(0, 3.05, 0);
    detLv2.add(detBody2, detBeacon);
    detentionGroup.add(detLv2);
    this.detentionLevels.push(detLv2);

    const detLv3 = new THREE.Group();
    detLv3.visible = false;
    const towerPost = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.8, 0.95), this.blueMat);
    towerPost.position.set(-1.35, 1.8, -0.7);
    towerPost.castShadow = true;
    const towerLight = new THREE.Mesh(
      new THREE.SphereGeometry(0.26, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0x40c4ff })
    );
    towerLight.position.set(-1.35, 2.9, -0.7);
    detLv3.add(towerPost, towerLight);
    detentionGroup.add(detLv3);
    this.detentionLevels.push(detLv3);

    // 3. Pier (Lv.1~3)
    const pierGroup = new THREE.Group();
    pierGroup.position.set(0, 0.6, 8.6);
    this.scene.add(pierGroup);

    const woodMat = new THREE.MeshStandardMaterial({ color: 0x8d6e63, roughness: 0.85 });

    const pierLv1 = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.25, 4.4), woodMat);
    pierLv1.position.set(0, 0.1, 2.0);
    pierLv1.receiveShadow = true;
    pierGroup.add(pierLv1);
    for (let z = 0.6; z <= 3.8; z += 1.6) {
      [-0.95, 0.95].forEach((px) => {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 1.5, 8), woodMat);
        post.position.set(px, -0.3, z);
        pierGroup.add(post);
      });
    }

    this.pierLv2.visible = false;
    const pierDeck2 = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.25, 3.6), woodMat);
    pierDeck2.position.set(0, 0.1, 5.8);
    this.pierLv2.add(pierDeck2);
    [-1.4, 1.4].forEach((px) => {
      const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.6, 8), this.darkMetalMat);
      bollard.position.set(px, 0.45, 7.2);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 8), this.navLightMat);
      bulb.position.set(px, 0.82, 7.2);
      this.pierLv2.add(bollard, bulb);
    });
    pierGroup.add(this.pierLv2);

    this.pierLv3.visible = false;
    [-2.4, 2.4].forEach((px) => {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.24, 1.8), woodMat);
      arm.position.set(px, 0.1, 6.2);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), this.navLightMat);
      lamp.position.set(px * 1.25, 0.65, 6.2);
      this.pierLv3.add(arm, lamp);
    });
    pierGroup.add(this.pierLv3);

    return flagMesh;
  }

  private buildWalkers(): void {
    const WALK_RADIUS = 6.35;
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const createFootOfficer = (angle: number): OfficerWalker => {
      const rig = createAmericanOfficerMesh(maxAniso);
      const g = rig.group;
      g.position.set(Math.cos(angle) * WALK_RADIUS, 1.35, Math.sin(angle) * WALK_RADIUS);
      this.islandGroup.add(g);
      return { mesh: g, rig, angle, speed: 0.48, targetCitizen: null };
    };

    this.officersOnFoot.push(createFootOfficer(0.4));
    this.officersOnFoot.push(createFootOfficer(3.6));

    for (let i = 0; i < 4; i++) {
      const ang = (i / 4) * Math.PI * 2 + 0.9;
      const rig = createAmericanResidentMesh(i, maxAniso);
      const g = rig.group;

      const hitMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.95, 8, 8),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitMesh.position.y = 0.85;
      g.add(hitMesh);

      g.position.set(Math.cos(ang) * WALK_RADIUS, 1.35, Math.sin(ang) * WALK_RADIUS);
      this.islandGroup.add(g);

      const cit: CitizenWalker = {
        mesh: g,
        rig,
        hitMesh,
        angle: ang,
        dir: i % 2 === 0 ? 1 : -1,
        needsHelp: false,
        bubble: null,
        assigned: false,
        helpExpire: 0,
      };
      hitMesh.userData.citizenRef = cit;
      this.clickables.push(hitMesh);
      this.citizens.push(cit);
    }
  }

  private createPatrolBoat(index: number): PatrolBoat {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const {
      root,
      radar,
      redLamp,
      blueLamp,
      redLight,
      blueLight,
      headlightLamp,
      headlightBeam,
      windshieldMat,
    } = buildRealisticPatrolBoat(maxAniso);

    const towLineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, -2),
    ]);
    const towLine = new THREE.Line(
      towLineGeo,
      new THREE.LineBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.9 })
    );
    towLine.visible = false;
    this.scene.add(towLine);

    const startAng = index * 2.1;
    const orbitR = 17.5 + index * 2.4;
    root.position.set(Math.cos(startAng) * orbitR, 0, Math.sin(startAng) * orbitR);
    this.scene.add(root);

    return {
      index,
      mesh: root,
      radar,
      redLamp,
      blueLamp,
      redLight,
      blueLight,
      headlightLamp,
      headlightBeam,
      windshieldMat,
      towLine,
      orbitAngle: startAng,
      orbitR,
      heading: startAng + Math.PI / 2,
      speed: 6.5,
      bankAngle: 0,
      knockVx: 0,
      knockVz: 0,
      fsm: "PATROL",
      target: null,
      arrestTimer: 0,
      capturedTarget: null,
      wakeAccum: 0,
      attackCooldown: 0,
    };
  }

  private syncBoatCount(): void {
    const targetCount = this.state.pierLv;
    while (this.patrolBoats.length < targetCount) {
      this.patrolBoats.push(this.createPatrolBoat(this.patrolBoats.length));
    }
  }

  private buildHelicopter(): void {
    const g = this.heli.group;
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.scene.add(this.heli.spotTarget);

    const parts = buildApacheHelicopter(g, this.heli.spotTarget, maxAniso);
    this.heli.mainRotor = parts.mainRotor;
    this.heli.tailRotor = parts.tailRotor;
    this.heli.redStrobe = parts.redStrobe;
    this.heli.blueStrobe = parts.blueStrobe;
    this.heli.cone = parts.cone;
    this.heli.spotLight = parts.spotLight;

    g.position.copy(this.HELIPAD_POS);
    this.scene.add(g);
  }

  private triggerPopGrow(obj: THREE.Object3D): void {
    obj.visible = true;
    obj.scale.set(0.05, 0.05, 0.05);
    this.growAnims.push({ obj, t: 0, dur: 0.55 });
  }

  private spawnSonicRing(x: number, y: number, z: number, color = 0x29b6f6, maxScale = 4.2): void {
    const geo = new THREE.RingGeometry(0.65, 0.95, 28);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y + 0.45, z);
    this.scene.add(mesh);
    this.activeRings.push({ mesh, life: 0, maxLife: 0.6, maxScale });
  }

  private updateBadgeTexture(sprite: THREE.Sprite, text: string, bgColor: string, textColor: string): void {
    const mat = sprite.material as THREE.SpriteMaterial;
    const oldTex = mat.map;
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 96;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = bgColor;
    ctx.beginPath();
    ctx.roundRect(12, 12, 232, 72, 24);
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
    ctx.fillStyle = textColor;
    ctx.font = `900 34px "Microsoft JhengHei", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 128, 50);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    mat.map = tex;
    mat.needsUpdate = true;
    oldTex?.dispose();
  }

  private createSmugglerBoat(): EnemyEntity {
    const isNightSpawn = this.state.nightFactor > 0.52;
    const nightStealth = isNightSpawn && Math.random() < 0.78;

    const darkHull = new THREE.MeshStandardMaterial({
      color: nightStealth ? 0x0d1522 : 0x212121,
      roughness: 0.45,
      metalness: 0.35,
    });
    const accentRed = new THREE.MeshStandardMaterial({
      color: nightStealth ? 0x3b1f2b : 0xc62828,
      roughness: 0.38,
    });

    const g = buildRealisticSmugglerBoat(nightStealth, darkHull, accentRed);

    const hitMesh = new THREE.Mesh(
      new THREE.SphereGeometry(2.15, 8, 8),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitMesh.position.y = 0.7;

    const marker = nightStealth
      ? this.makeBadgeSprite("❔ 暗夜訊號", "#37474f", "#cfd8dc", 1.0)
      : this.makeBadgeSprite("❗ 走私快艇", "#d32f2f", "#ffffff", 1.15);
    marker.position.set(0, 2.3, 0);
    if (nightStealth) {
      (marker.material as THREE.SpriteMaterial).opacity = 0.36;
    }

    g.add(hitMesh, marker);

    const ang = Math.random() * Math.PI * 2;
    const rad = 28 + Math.random() * 8;
    g.position.set(Math.cos(ang) * rad, 0, Math.sin(ang) * rad);
    this.scene.add(g);

    const obj: EnemyEntity = {
      id: Math.random(),
      type: "smuggler",
      mesh: g,
      hitMesh,
      marker,
      hullMat: darkHull,
      heading: ang + Math.PI * 0.65,
      speed: nightStealth ? 5.1 : 4.8,
      orbitDir: Math.random() < 0.5 ? 1 : -1,
      status: "ACTIVE",
      escortBoat: null,
      spottedByHeli: false,
      nightStealth,
      revealedBySpotlight: false,
      wakeAccum: 0,
    };
    hitMesh.userData.enemyRef = obj;
    this.clickables.push(hitMesh);
    this.enemies.push(obj);
    return obj;
  }

  private createFishingBoat(): EnemyEntity {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const { group: g, sosLamp } = buildRealisticFishingBoat(maxAniso);

    const ringGeo = new THREE.RingGeometry(3.8, 4.3, 36);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x00e676,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
    });
    const rescueRing = new THREE.Mesh(ringGeo, ringMat);
    rescueRing.position.y = 0.35;

    const marker = this.makeBadgeSprite("🆘 遇難漁船", "#f57f17", "#ffffff", 1.25);
    marker.position.set(0, 3.3, 0);

    const hitMesh = new THREE.Mesh(
      new THREE.SphereGeometry(2.55, 8, 8),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    g.add(rescueRing, marker, hitMesh);

    const ang = Math.random() * Math.PI * 2;
    const rad = 29;
    g.position.set(Math.cos(ang) * rad, 0, Math.sin(ang) * rad);
    this.scene.add(g);

    const obj: EnemyEntity = {
      id: Math.random(),
      type: "fishing",
      mesh: g,
      hitMesh,
      marker,
      sosLamp,
      rescueRing,
      heading: ang + Math.PI,
      speed: 0.7,
      rescueProgress: 0,
      rescueMax: 4.0,
      status: "ACTIVE",
      escortBoat: null,
      spottedByHeli: false,
      nightStealth: false,
      revealedBySpotlight: false,
      smokeAccum: 0,
    };
    hitMesh.userData.enemyRef = obj;
    this.clickables.push(hitMesh);
    this.enemies.push(obj);
    return obj;
  }

  private createBossMothership(): EnemyEntity {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const { group: g, turrets } = buildRealisticBossMothership(this.darkMetalMat, maxAniso);

    const hpBg = new THREE.Mesh(
      new THREE.PlaneGeometry(4.2, 0.45),
      new THREE.MeshBasicMaterial({ color: 0x222222, side: THREE.DoubleSide })
    );
    hpBg.position.set(0, 4.45, 0);
    const hpFill = new THREE.Mesh(
      new THREE.PlaneGeometry(4.0, 0.32),
      new THREE.MeshBasicMaterial({ color: 0xff1744, side: THREE.DoubleSide })
    );
    hpFill.position.set(0, 4.45, 0.02);

    const marker = this.makeBadgeSprite("☠️ 走私母艦 Boss", "#b71c1c", "#ffd54f", 1.5);
    marker.position.set(0, 5.4, 0);

    const hitMesh = new THREE.Mesh(
      new THREE.BoxGeometry(4.4, 3.5, 10.6),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitMesh.position.y = 1.6;

    g.add(hpBg, hpFill, marker, hitMesh);

    const ang = Math.random() * Math.PI * 2;
    const rad = 32;
    g.position.set(Math.cos(ang) * rad, 0, Math.sin(ang) * rad);
    this.scene.add(g);

    const obj: EnemyEntity = {
      id: Math.random(),
      type: "boss",
      mesh: g,
      hitMesh,
      marker,
      turrets,
      hpBg,
      hpFill,
      hp: 100,
      maxHp: 100,
      heading: ang + Math.PI / 2,
      speed: 2.35,
      cannonTimer: 1.5,
      status: "ACTIVE",
      escortBoat: null,
      spottedByHeli: false,
      nightStealth: false,
      revealedBySpotlight: false,
      wakeAccum: 0,
    };
    hitMesh.userData.enemyRef = obj;
    this.clickables.push(hitMesh);
    this.enemies.push(obj);
    return obj;
  }

  private revealStealthEnemy(enemy: EnemyEntity, fromHeli: boolean): void {
    if (!enemy.nightStealth || enemy.revealedBySpotlight) return;
    enemy.revealedBySpotlight = true;
    (enemy.marker.material as THREE.SpriteMaterial).opacity = 1;
    this.updateBadgeTexture(enemy.marker, "🔦 鎖定偷渡船", "#d32f2f", "#fff59d");
    enemy.marker.scale.set(1.25 * 2.2, 1.25 * 0.85, 1);
    if (enemy.hullMat) {
      enemy.hullMat.color.setHex(0x37474f);
      enemy.hullMat.emissive.setHex(0x263238);
    }
    this.spawnSonicRing(enemy.mesh.position.x, 0.3, enemy.mesh.position.z, 0xfff59d, 4.0);
    if (fromHeli) {
      this.sound.playArrestBeep();
      this.callbacks.onToast("🔦 直升機探照燈成功揭露暗夜偷渡快艇！警艇全速包抄！");
      this.unlockAchievement("night_owl_spotter");
    }
  }

  private removeEnemy(enemy: EnemyEntity): void {
    const cIdx = this.clickables.indexOf(enemy.hitMesh);
    if (cIdx !== -1) this.clickables.splice(cIdx, 1);
    this.scene.remove(enemy.mesh);
    const eIdx = this.enemies.indexOf(enemy);
    if (eIdx !== -1) this.enemies.splice(eIdx, 1);
  }

  private dispatchBoatsToEnemy(enemy: EnemyEntity, all = false): void {
    let dispatched = 0;
    this.patrolBoats.forEach((b) => {
      if (b.fsm === "PATROL" || (all && b.fsm !== "ESCORT")) {
        b.fsm = "CHASE";
        b.target = enemy;
        dispatched++;
      }
    });
    if (dispatched > 0) {
      this.sound.playSiren(2.4);
    }
  }

  private triggerCitizenHelp(): void {
    const freeCits = this.citizens.filter((c) => !c.needsHelp);
    if (freeCits.length === 0) return;
    const c = freeCits[Math.floor(Math.random() * freeCits.length)];
    c.needsHelp = true;
    c.assigned = false;
    c.helpExpire = 16;
    const label = HELP_PROMPTS[Math.floor(Math.random() * HELP_PROMPTS.length)];
    c.bubble = this.makeBadgeSprite(label, "#ff8f00", "#ffffff", 0.92);
    c.bubble.position.set(0, 1.88, 0);
    c.mesh.add(c.bubble);
  }

  private dispatchOfficerToCitizen(cit: CitizenWalker): void {
    if (!cit.needsHelp || cit.assigned) return;
    const freeOff = this.officersOnFoot.find((o) => !o.targetCitizen) || this.officersOnFoot[0];
    freeOff.targetCitizen = cit;
    cit.assigned = true;
    this.sound.playArrestBeep();
    this.callbacks.onToast("👮 小員警跑步前往協助島上居民！");
  }

  private checkMaxStationAchievement(): void {
    if (this.state.solarLv >= 3 && this.state.detentionLv >= 3 && this.state.pierLv >= 3) {
      this.unlockAchievement("max_station");
    }
  }

  // Public commands invoked by React HUD
  public upgradeSolar(): void {
    if (this.state.solarLv >= 3) return;
    const cost = UPGRADE_COSTS.solar[this.state.solarLv];
    if (this.state.money < cost) return;
    this.state.money -= cost;
    this.triggerPopGrow(this.solarLevels[this.state.solarLv]);
    this.state.solarLv++;
    this.sound.playUpgrade();
    this.callbacks.onToast(`☀️ 屋頂太陽能板升至 Lv.${this.state.solarLv}！經費自動進帳更快了！`);
    this.checkMaxStationAchievement();
    this.emitHud();
  }

  public upgradeDetention(): void {
    if (this.state.detentionLv >= 3) return;
    const cost = UPGRADE_COSTS.detention[this.state.detentionLv];
    if (this.state.money < cost) return;
    this.state.money -= cost;
    this.triggerPopGrow(this.detentionLevels[this.state.detentionLv]);
    this.state.detentionLv++;
    this.sound.playUpgrade();
    this.callbacks.onToast(`🏢 海島拘留所升至 Lv.${this.state.detentionLv}！押解獎金與治安抑止力提升！`);
    this.checkMaxStationAchievement();
    this.emitHud();
  }

  public upgradePier(): void {
    if (this.state.pierLv >= 3) return;
    const cost = UPGRADE_COSTS.pier[this.state.pierLv - 1];
    if (this.state.money < cost) return;
    this.state.money -= cost;
    if (this.state.pierLv === 1) this.triggerPopGrow(this.pierLv2);
    if (this.state.pierLv === 2) this.triggerPopGrow(this.pierLv3);
    this.state.pierLv++;
    this.syncBoatCount();
    this.sound.playUpgrade();
    this.callbacks.onToast(`⚓ 深水警用碼頭升至 Lv.${this.state.pierLv}！第 ${this.state.pierLv} 艘警察巡邏艇下水服役！`);
    this.checkMaxStationAchievement();
    this.emitHud();
  }

  public triggerFleetSweep(): void {
    if (this.state.sweepCooldown > 0) {
      this.callbacks.onToast(`🚨 大掃蕩冷卻中（剩 ${Math.ceil(this.state.sweepCooldown)} 秒）`);
      return;
    }
    this.state.sweepTimer = 10;
    this.state.sweepCooldown = 20;
    this.sound.playSiren(2.6);

    const detectable = this.enemies.find(
      (e) => e.status === "ACTIVE" && (!e.nightStealth || e.revealedBySpotlight)
    );
    const hasStealthOnly =
      !detectable && this.enemies.some((e) => e.status === "ACTIVE" && e.nightStealth && !e.revealedBySpotlight);

    if (detectable) {
      this.dispatchBoatsToEnemy(detectable, true);
      this.callbacks.onToast("🚨 海島大掃蕩啟動！全警艇紅藍爆閃全速攔截 10 秒！");
    } else if (hasStealthOnly) {
      this.callbacks.onToast("🚨 全艇出擊！夜海仍有隱匿偷渡訊號，快呼叫直升機探照燈鎖定！");
    } else {
      this.callbacks.onToast("🚨 海島大掃蕩啟動！全警艇紅藍爆閃巡邏壓制 10 秒！");
    }
    this.emitHud();
  }

  public callHelicopterSupport(): void {
    if (this.state.heliCooldown > 0 || this.heli.state !== "IDLE") {
      this.callbacks.onToast("🚁 直升機正在執勤或冷卻整備中！");
      return;
    }
    this.heli.state = "TAKEOFF";
    this.heli.timer = 15;
    this.sound.setHeliSound(true);
    this.sound.playSiren(1.5);
    if (this.state.nightFactor > 0.52) {
      this.callbacks.onToast("🚁 夜航直升機緊急升空！高空探照燈將掃描並揭露暗夜偷渡船！");
    } else {
      this.callbacks.onToast("🚁 空中警用直升機緊急升空！探照燈準備鎖定目標！");
    }
    this.emitHud();
  }

  public triggerTyphoonEvent(): void {
    if (this.state.typhoonActive) {
      this.callbacks.onToast("🌀 目前已處於颱風警報期間，請先完成漁船救援！");
      return;
    }
    this.state.typhoonActive = true;
    this.state.targetWaveAmp = 2.5;
    this.sound.setStormMode(true);
    this.sound.playWarning();
    this.state.emergencyBanner = "⚠️ 颱風警報發布：海面巨浪來襲，請派警艇靠近救援遇難漁船！";
    this.callbacks.onToast("🌀 颱風來襲！派遣直升機照亮漁船可使救援速度翻倍！");

    const fishing = this.createFishingBoat();
    this.dispatchBoatsToEnemy(fishing, false);
    this.emitHud();
  }

  public triggerBossEvent(): void {
    if (this.state.bossActive) {
      this.callbacks.onToast("🚢 走私母艦已在海域作亂，請集中海空火力合圍！");
      return;
    }
    this.state.bossActive = true;
    this.sound.playWarning();
    this.state.emergencyBanner = "☠️ 緊急警報：重裝走私母艦入侵！請全艇合圍並呼叫直升機干擾砲塔！";
    this.callbacks.onToast("🚢 走私母艦出現！甲板水砲會推開警艇，快呼叫直升機鎖定！");

    const boss = this.createBossMothership();
    this.dispatchBoatsToEnemy(boss, true);
    this.emitHud();
  }

  public continueEndless(): void {
    this.state.ended = false;
    this.state.endOutcome = null;
    this.state.endless = true;
    this.state.crime = 10;
    this.callbacks.onToast("🌊 進入無盡模範執法模式！繼續守護海島和平！");
    this.emitHud();
  }

  public getStormActive(): boolean {
    return this.state.typhoonActive;
  }

  private lerpAngle(a: number, b: number, t: number): number {
    let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * t;
  }

  private findDetectableTarget(): EnemyEntity | null {
    return (
      this.enemies.find(
        (e) => e.status === "ACTIVE" && (!e.nightStealth || e.revealedBySpotlight)
      ) ?? null
    );
  }

  private updatePatrolBoats(dt: number, t: number): void {
    const ISLAND_AVOID_RADIUS = 14.5;
    const fleetSpeedMult = 1 + (this.state.pierLv - 1) * 0.16 + (this.state.sweepTimer > 0 ? 0.35 : 0);
    const nf = this.state.nightFactor;

    this.patrolBoats.forEach((boat) => {
      const pos = boat.mesh.position;
      boat.radar.rotation.y += dt * 4.2;

      // Boat night headlights & cabin glow
      boat.headlightBeam.intensity = nf * 2.5;
      (boat.headlightLamp.material as THREE.MeshBasicMaterial).color.setHex(
        nf > 0.35 ? 0xfff8b0 : 0x90a4ae
      );
      boat.windshieldMat.emissiveIntensity = nf * 1.1;

      const isChasing = boat.fsm !== "PATROL" || this.state.sweepTimer > 0;
      const flashRate = isChasing ? 16 : 4;
      const redOn = Math.sin(t * flashRate + boat.index) > 0;
      (boat.redLamp.material as THREE.MeshBasicMaterial).color.setHex(redOn ? 0xff2222 : 0x550000);
      (boat.blueLamp.material as THREE.MeshBasicMaterial).color.setHex(!redOn ? 0x2288ff : 0x001a55);
      const sirenBoost = 1 + nf * 0.7;
      boat.redLight.intensity = redOn ? (isChasing ? 3.8 : 1.6) * sirenBoost : 0;
      boat.blueLight.intensity = !redOn ? (isChasing ? 3.8 : 1.6) * sirenBoost : 0;

      // Close-range boat bow light reveals stealth boats within 8.5 units
      if (nf > 0.45) {
        for (const e of this.enemies) {
          if (e.status === "ACTIVE" && e.nightStealth && !e.revealedBySpotlight) {
            if (pos.distanceTo(e.mesh.position) < 8.5) {
              this.revealStealthEnemy(e, false);
              this.callbacks.onToast("🔦 警艇探照燈近距離發現暗夜偷渡船！");
            }
          }
        }
      }

      if (boat.target && (boat.target.status !== "ACTIVE" || !this.enemies.includes(boat.target))) {
        if (boat.fsm !== "ESCORT") {
          boat.target = this.findDetectableTarget();
          boat.fsm = boat.target ? "CHASE" : "PATROL";
        }
      }

      if (this.state.sweepTimer > 0 && boat.fsm === "PATROL") {
        const activeTarget = this.findDetectableTarget();
        if (activeTarget) {
          boat.target = activeTarget;
          boat.fsm = "CHASE";
        }
      }

      let desiredVx = 0;
      let desiredVz = 0;
      let moveSpeed = 6.2 * fleetSpeedMult;
      let wakeBoost = 1;

      if (boat.fsm === "PATROL") {
        boat.towLine.visible = false;
        boat.orbitAngle += dt * 0.34;
        const tx = Math.cos(boat.orbitAngle) * boat.orbitR;
        const tz = Math.sin(boat.orbitAngle) * boat.orbitR;
        desiredVx = tx - pos.x;
        desiredVz = tz - pos.z;
        moveSpeed = 5.6 * fleetSpeedMult;
      } else if (boat.fsm === "CHASE" && boat.target) {
        boat.towLine.visible = false;
        wakeBoost = 2.0;
        const stealthPenalty =
          boat.target.nightStealth && !boat.target.revealedBySpotlight ? 0.68 : 1.0;
        moveSpeed = 10.6 * fleetSpeedMult * stealthPenalty;

        const tgtPos = boat.target.mesh.position;
        const toTargetX = tgtPos.x - pos.x;
        const toTargetZ = tgtPos.z - pos.z;
        const dist = Math.hypot(toTargetX, toTargetZ);

        const flankAngle = (boat.index - (this.patrolBoats.length - 1) * 0.5) * 0.85;
        const baseAng = Math.atan2(toTargetZ, toTargetX);
        const flankRadius = boat.target.type === "boss" ? 5.6 : 2.2;
        const aimX = tgtPos.x - Math.cos(baseAng + flankAngle) * (dist > 9 ? flankRadius : 0);
        const aimZ = tgtPos.z - Math.sin(baseAng + flankAngle) * (dist > 9 ? flankRadius : 0);

        desiredVx = aimX - pos.x;
        desiredVz = aimZ - pos.z;

        if (boat.target.type === "smuggler" && dist < 3.1) {
          boat.fsm = "ARREST";
          boat.arrestTimer = boat.target.nightStealth && !boat.target.revealedBySpotlight ? 1.45 : 0.75;
          boat.target.status = "ARRESTED";
          this.spawnSonicRing(tgtPos.x, 0.2, tgtPos.z, 0x29b6f6, 4.5);
          this.particles.burstSonic(tgtPos.x, 0.2, tgtPos.z, 32);
          this.sound.playArrestBeep();
        } else if (boat.target.type === "fishing" && dist < 4.5) {
          const speedMult = boat.target.spottedByHeli ? 2.0 : 1.0;
          boat.target.rescueProgress = (boat.target.rescueProgress ?? 0) + dt * speedMult;
          moveSpeed = 3.2;
          if (boat.target.rescueProgress >= (boat.target.rescueMax ?? 4.0)) {
            boat.target.status = "TOWED";
            boat.target.escortBoat = boat;
            boat.capturedTarget = boat.target;
            boat.fsm = "ESCORT";
            this.sound.playArrestBeep();
            this.callbacks.onToast("🛟 遇難漁船已固定拖帶！正在護送返回警局碼頭！");
          }
        } else if (boat.target.type === "boss" && dist < 7.2) {
          moveSpeed = 6.5 * fleetSpeedMult;
          desiredVx = -toTargetZ * (boat.index % 2 === 0 ? 1 : -1) + toTargetX * 0.15;
          desiredVz = toTargetX * (boat.index % 2 === 0 ? 1 : -1) + toTargetZ * 0.15;

          boat.attackCooldown -= dt;
          if (boat.attackCooldown <= 0) {
            boat.attackCooldown = 0.75;
            const dmg = (boat.target.spottedByHeli ? 14 : 9) * (1 + (this.state.pierLv - 1) * 0.15);
            boat.target.hp = Math.max(0, (boat.target.hp ?? 100) - dmg);
            this.spawnSonicRing(tgtPos.x, 0.4, tgtPos.z, 0x00e5ff, 5.5);
            this.particles.burstSonic(tgtPos.x, 0.5, tgtPos.z, 18);

            if (boat.target.hp <= 0) {
              boat.target.status = "TOWED";
              boat.target.escortBoat = boat;
              boat.capturedTarget = boat.target;
              boat.fsm = "ESCORT";
              this.sound.playArrestBeep();
              this.callbacks.onToast("💥 走私母艦護盾瓦解！正在押解回港扣押！");
            }
          }
        }
      } else if (boat.fsm === "ARREST") {
        moveSpeed = 2.0;
        boat.arrestTimer -= dt;
        if (boat.arrestTimer <= 0) {
          if (boat.target) {
            boat.target.status = "TOWED";
            boat.target.escortBoat = boat;
            boat.capturedTarget = boat.target;
          }
          boat.fsm = "ESCORT";
        }
      } else if (boat.fsm === "ESCORT") {
        wakeBoost = 1.4;
        moveSpeed = 8.4 * fleetSpeedMult;
        desiredVx = this.DOCK_APPROACH.x - pos.x;
        desiredVz = this.DOCK_APPROACH.z - pos.z;

        if (boat.capturedTarget) {
          const cap = boat.capturedTarget;
          const capPos = cap.mesh.position;
          const towTargetX = pos.x - Math.sin(boat.heading) * (cap.type === "boss" ? 6.5 : 3.8);
          const towTargetZ = pos.z - Math.cos(boat.heading) * (cap.type === "boss" ? 6.5 : 3.8);
          capPos.x += (towTargetX - capPos.x) * Math.min(1, dt * 4.5);
          capPos.z += (towTargetZ - capPos.z) * Math.min(1, dt * 4.5);
          cap.mesh.rotation.y = boat.heading;

          const lineArr = (boat.towLine.geometry.attributes.position as THREE.BufferAttribute).array as Float32Array;
          lineArr[0] = pos.x;
          lineArr[1] = pos.y + 0.5;
          lineArr[2] = pos.z;
          lineArr[3] = capPos.x;
          lineArr[4] = capPos.y + 0.6;
          lineArr[5] = capPos.z;
          boat.towLine.geometry.attributes.position.needsUpdate = true;
          boat.towLine.visible = true;
        }

        if (Math.hypot(this.DOCK_APPROACH.x - pos.x, this.DOCK_APPROACH.z - pos.z) < 2.6) {
          if (boat.capturedTarget) {
            const cap = boat.capturedTarget;
            const detMult = [1, 1.4, 1.85, 2.5][this.state.detentionLv];

            if (cap.type === "smuggler") {
              const bonus = cap.nightStealth ? 35 : 0;
              const reward = Math.round(95 * detMult) + bonus;
              this.state.money += reward;
              this.state.crime = Math.max(0, this.state.crime - 9);
              this.state.arrests++;
              this.callbacks.onToast(
                cap.nightStealth
                  ? `🌙 成功押解暗夜偷渡犯！夜班加給入帳 $${reward}，犯罪率 -9%！`
                  : `💰 成功押解走私犯！入帳 $${reward}，犯罪率 -9%！`
              );
              this.unlockAchievement("first_arrest");
            } else if (cap.type === "fishing") {
              const reward = Math.round(240 * detMult);
              this.state.money += reward;
              this.state.crime = Math.max(0, this.state.crime - 12);
              this.state.medals++;
              this.state.typhoonActive = false;
              this.state.targetWaveAmp = 1.0;
              this.sound.setStormMode(false);
              this.state.emergencyBanner = null;
              this.callbacks.onToast(`🏅 成功救援漁船！獲頒治安模範獎章 +$${reward}，天氣放晴啦！`);
              this.unlockAchievement("typhoon_hero");
            } else if (cap.type === "boss") {
              const reward = Math.round(450 * detMult);
              this.state.money += reward;
              this.state.crime = Math.max(0, this.state.crime - 22);
              this.state.medals += 2;
              this.state.arrests += 5;
              this.state.bossActive = false;
              this.state.emergencyBanner = null;
              this.callbacks.onToast(`🏆 走私母艦扣押結案！獲得鉅額獎金 $${reward}，犯罪率大幅降低！`);
              this.unlockAchievement("mothership_slayer");
            }

            if (this.state.sweepTimer > 0) {
              this.unlockAchievement("fleet_commander");
            }

            this.particles.burstCoins(this.DOCK_APPROACH.x, 1.0, this.DOCK_APPROACH.z, 36);
            this.sound.playCash();
            this.removeEnemy(cap);
          }

          boat.capturedTarget = null;
          boat.target = null;
          boat.towLine.visible = false;
          boat.fsm = "PATROL";
        }
      }

      const dLen = Math.hypot(desiredVx, desiredVz) || 1;
      let steerX = desiredVx / dLen;
      let steerZ = desiredVz / dLen;

      const distIsland = Math.hypot(pos.x, pos.z);
      if (distIsland < ISLAND_AVOID_RADIUS) {
        const awayX = pos.x / (distIsland || 1);
        const awayZ = pos.z / (distIsland || 1);
        const push = (ISLAND_AVOID_RADIUS - distIsland) * 0.85;
        steerX += awayX * push + -awayZ * 0.9;
        steerZ += awayZ * push + awayX * 0.9;
      }

      this.patrolBoats.forEach((other) => {
        if (other === boat) return;
        const dx = pos.x - other.mesh.position.x;
        const dz = pos.z - other.mesh.position.z;
        const sepDist = Math.hypot(dx, dz);
        if (sepDist < 5.5 && sepDist > 0.01) {
          const rep = ((5.5 - sepDist) / 5.5) * 2.4;
          steerX += (dx / sepDist) * rep;
          steerZ += (dz / sepDist) * rep;
        }
      });

      const targetHeading = Math.atan2(steerX, steerZ);
      const prevHeading = boat.heading;
      boat.heading = this.lerpAngle(boat.heading, targetHeading, Math.min(1, dt * 4.2));
      let yawDelta = ((boat.heading - prevHeading + Math.PI) % (Math.PI * 2)) - Math.PI;
      if (yawDelta < -Math.PI) yawDelta += Math.PI * 2;

      const targetBank = Math.max(-0.36, Math.min(0.36, -yawDelta * 8.5));
      boat.bankAngle += (targetBank - boat.bankAngle) * Math.min(1, dt * 8);

      pos.x += (Math.sin(boat.heading) * moveSpeed + boat.knockVx) * dt;
      pos.z += (Math.cos(boat.heading) * moveSpeed + boat.knockVz) * dt;
      boat.knockVx *= Math.pow(0.08, dt);
      boat.knockVz *= Math.pow(0.08, dt);

      const postDist = Math.hypot(pos.x, pos.z);
      if (postDist < 12.8) {
        pos.x = (pos.x / postDist) * 12.8;
        pos.z = (pos.z / postDist) * 12.8;
      }

      const waveY = this.getWaveHeight(pos.x, pos.z, t);
      pos.y = waveY;
      boat.mesh.rotation.y = boat.heading;
      boat.mesh.rotation.z = boat.bankAngle + Math.sin(t * 2.5 + boat.index) * 0.04 * this.state.waveAmp;
      boat.mesh.rotation.x = Math.cos(t * 2.2 + boat.index) * 0.05 * this.state.waveAmp;

      const emitRate = 150 * wakeBoost;
      boat.wakeAccum += dt * emitRate;
      const backX = -Math.sin(boat.heading);
      const backZ = -Math.cos(boat.heading);
      const rightX = Math.cos(boat.heading);
      const rightZ = -Math.sin(boat.heading);

      while (boat.wakeAccum >= 1) {
        boat.wakeAccum -= 1;
        const side = Math.random() < 0.5 ? -1 : 1;
        const thrusterOff = side * 0.3;
        const spawnX = pos.x + backX * 1.62 + rightX * thrusterOff;
        const spawnZ = pos.z + backZ * 1.62 + rightZ * thrusterOff;
        const vSpread = (0.65 + Math.random() * 0.85) * side * (wakeBoost > 1.5 ? 1.5 : 1.0);
        const backSpd = 2.2 + Math.random() * 2.0;

        this.particles.spawn({
          x: spawnX + (Math.random() - 0.5) * 0.15,
          y: waveY + 0.18,
          z: spawnZ + (Math.random() - 0.5) * 0.15,
          vx: backX * backSpd + rightX * vSpread,
          vy: 0.3 + Math.random() * 0.4,
          vz: backZ * backSpd + rightZ * vSpread,
          maxLife: 0.58,
          sizeStart: 0.65,
          sizeEnd: wakeBoost > 1.5 ? 1.85 : 1.4,
          r: 0.94,
          g: 0.98,
          b: 1.0,
          alphaStart: 0.72,
        });
      }
    });
  }

  private updateEnemies(dt: number, t: number): void {
    this.enemies.forEach((e) => {
      const pos = e.mesh.position;

      if (e.hpBg && e.hpFill && e.hp !== undefined && e.maxHp !== undefined) {
        e.hpBg.lookAt(this.camera.position);
        e.hpFill.lookAt(this.camera.position);
        const ratio = Math.max(0, e.hp / e.maxHp);
        e.hpFill.scale.x = Math.max(0.001, ratio);
        e.hpFill.position.x = -(1 - ratio) * 2.0;
      }

      if (e.status === "TOWED") {
        pos.y = this.getWaveHeight(pos.x, pos.z, t);
        return;
      }

      const slowFactor = e.spottedByHeli ? 0.6 : 1.0;

      if (e.type === "smuggler") {
        if (e.status === "ACTIVE") {
          // If dawn arrives, stealth boats lose cover
          if (e.nightStealth && !e.revealedBySpotlight && this.state.nightFactor < 0.25) {
            this.revealStealthEnemy(e, false);
          }

          const r = Math.hypot(pos.x, pos.z);
          const tangAng = Math.atan2(pos.z, pos.x) + (Math.PI / 2) * (e.orbitDir ?? 1);
          let desiredHeading = Math.atan2(Math.cos(tangAng), Math.sin(tangAng));
          if (r < 20) desiredHeading = Math.atan2(pos.x, pos.z);
          if (r > 36) desiredHeading = Math.atan2(-pos.x, -pos.z);

          e.heading = this.lerpAngle(e.heading, desiredHeading, dt * 2.2);
          const spd = e.speed * slowFactor;
          pos.x += Math.sin(e.heading) * spd * dt;
          pos.z += Math.cos(e.heading) * spd * dt;
          e.mesh.rotation.y = e.heading;

          // Stealth boats produce minimal wake until revealed
          const wakeRate = e.nightStealth && !e.revealedBySpotlight ? 18 : 75;
          e.wakeAccum = (e.wakeAccum ?? 0) + dt * wakeRate;
          while (e.wakeAccum >= 1) {
            e.wakeAccum -= 1;
            this.particles.spawn({
              x: pos.x - Math.sin(e.heading) * 1.4,
              y: pos.y + 0.16,
              z: pos.z - Math.cos(e.heading) * 1.4,
              vx: -Math.sin(e.heading) * 1.8 + (Math.random() - 0.5) * 1.1,
              vy: 0.25,
              vz: -Math.cos(e.heading) * 1.8 + (Math.random() - 0.5) * 1.1,
              maxLife: 0.5,
              sizeStart: 0.55,
              sizeEnd: 1.2,
              r: 0.9,
              g: 0.96,
              b: 1.0,
              alphaStart: e.nightStealth && !e.revealedBySpotlight ? 0.22 : 0.6,
            });
          }
        }
      } else if (e.type === "fishing") {
        if (e.sosLamp) {
          const sosOn = Math.sin(t * 10) > 0;
          (e.sosLamp.material as THREE.MeshBasicMaterial).color.setHex(sosOn ? 0xffeb3b : 0x554400);
        }
        if (e.rescueRing) {
          e.rescueRing.scale.setScalar(1 + Math.sin(t * 4) * 0.04);
          const pct = Math.min(1, (e.rescueProgress ?? 0) / (e.rescueMax ?? 4.0));
          (e.rescueRing.material as THREE.MeshBasicMaterial).color.setHex(pct > 0.5 ? 0x69f0ae : 0x00e676);
        }

        e.smokeAccum = (e.smokeAccum ?? 0) + dt * 24;
        while (e.smokeAccum >= 1) {
          e.smokeAccum -= 1;
          this.particles.spawn({
            x: pos.x + (Math.random() - 0.5) * 0.4,
            y: pos.y + 1.0,
            z: pos.z - 1.1,
            vx: (Math.random() - 0.5) * 0.9,
            vy: 2.2 + Math.random() * 1.2,
            vz: (Math.random() - 0.5) * 0.9,
            maxLife: 1.1,
            sizeStart: 0.85,
            sizeEnd: 2.4,
            r: 0.28,
            g: 0.3,
            b: 0.34,
            alphaStart: 0.65,
          });
        }
      } else if (e.type === "boss") {
        const tangAng = Math.atan2(pos.z, pos.x) + Math.PI / 2;
        let targetH = Math.atan2(Math.cos(tangAng), Math.sin(tangAng));
        const r = Math.hypot(pos.x, pos.z);
        if (r < 22) targetH = Math.atan2(pos.x, pos.z);
        if (r > 35) targetH = Math.atan2(-pos.x, -pos.z);

        e.heading = this.lerpAngle(e.heading, targetH, dt * 1.0);
        const spd = e.speed * slowFactor;
        pos.x += Math.sin(e.heading) * spd * dt;
        pos.z += Math.cos(e.heading) * spd * dt;
        e.mesh.rotation.y = e.heading;

        let nearestBoat: { b: PatrolBoat; d: number } | null = null;
        for (const b of this.patrolBoats) {
          const d = pos.distanceTo(b.mesh.position);
          if (!nearestBoat || d < nearestBoat.d) {
            nearestBoat = { b, d };
          }
        }

        if (nearestBoat && nearestBoat.d < 14 && !e.spottedByHeli) {
          const aimWorld = nearestBoat.b.mesh.position;
          e.turrets?.forEach((tr) => {
            tr.getWorldPosition(_tmpVec);
            const ang = Math.atan2(aimWorld.x - _tmpVec.x, aimWorld.z - _tmpVec.z);
            tr.rotation.y = ang - e.heading;
          });

          e.cannonTimer = (e.cannonTimer ?? 1.5) - dt;
          if (e.cannonTimer <= 0) {
            e.cannonTimer = 1.65;
            const pushX = aimWorld.x - pos.x;
            const pushZ = aimWorld.z - pos.z;
            const len = Math.hypot(pushX, pushZ) || 1;
            nearestBoat.b.knockVx += (pushX / len) * 9.5;
            nearestBoat.b.knockVz += (pushZ / len) * 9.5;

            for (let k = 0; k < 22; k++) {
              const frac = k / 22;
              this.particles.spawn({
                x: pos.x + pushX * frac * 0.4,
                y: 1.5,
                z: pos.z + pushZ * frac * 0.4,
                vx: (pushX / len) * 14 + (Math.random() - 0.5) * 2,
                vy: 1.2 + Math.random() * 1.5,
                vz: (pushZ / len) * 14 + (Math.random() - 0.5) * 2,
                maxLife: 0.45,
                sizeStart: 0.85,
                sizeEnd: 1.5,
                r: 0.72,
                g: 0.94,
                b: 1.0,
                alphaStart: 0.85,
                gravity: -6,
              });
            }
          }
        }
      }

      const waveY = this.getWaveHeight(pos.x, pos.z, t);
      pos.y = waveY;
      e.mesh.rotation.z = Math.sin(t * 2.1 + e.id) * 0.06 * this.state.waveAmp;
      e.mesh.rotation.x = Math.cos(t * 1.8 + e.id) * 0.05 * this.state.waveAmp;
    });
  }

  private updateHelicopter(dt: number, t: number): void {
    const g = this.heli.group;
    const onOff = Math.sin(t * 14) > 0;
    if (this.heli.redStrobe) {
      (this.heli.redStrobe.material as THREE.MeshBasicMaterial).color.setHex(onOff ? 0xff2222 : 0x440000);
    }
    if (this.heli.blueStrobe) {
      (this.heli.blueStrobe.material as THREE.MeshBasicMaterial).color.setHex(!onOff ? 0x2288ff : 0x001144);
    }

    this.enemies.forEach((e) => {
      e.spottedByHeli = false;
    });

    if (this.heli.state === "IDLE") {
      g.position.lerp(this.HELIPAD_POS, Math.min(1, dt * 4));
      g.rotation.x *= 0.9;
      if (this.heli.cone) this.heli.cone.visible = false;
      if (this.heli.spotLight) this.heli.spotLight.intensity = 0;
      this.sound.setHeliSound(false);
      return;
    }

    if (this.heli.mainRotor) this.heli.mainRotor.rotation.y += dt * 26;
    if (this.heli.tailRotor) this.heli.tailRotor.rotation.x += dt * 32;

    if (this.heli.state === "TAKEOFF") {
      g.position.y += (8.2 - g.position.y) * Math.min(1, dt * 2.8);
      if (g.position.y > 7.7) {
        this.heli.state = "ACTIVE";
      }
    } else if (this.heli.state === "ACTIVE") {
      this.heli.timer -= dt;
      // Prioritize unrevealed night-stealth smugglers so spotlight uncovers them quickly!
      const priorityTarget =
        this.enemies.find((e) => e.status === "ACTIVE" && e.nightStealth && !e.revealedBySpotlight) ||
        this.enemies.find((e) => e.type === "boss" && e.status === "ACTIVE") ||
        this.enemies.find((e) => e.type === "fishing" && e.status === "ACTIVE") ||
        this.enemies.find((e) => e.type === "smuggler" && e.status === "ACTIVE");

      if (priorityTarget) {
        const tp = priorityTarget.mesh.position;
        const dx = tp.x - g.position.x;
        const dz = tp.z - g.position.z;
        const dist = Math.hypot(dx, dz);

        const flySpeed = 15.5;
        if (dist > 0.6) {
          const vx = (dx / dist) * Math.min(flySpeed, dist * 3);
          const vz = (dz / dist) * Math.min(flySpeed, dist * 3);
          g.position.x += vx * dt;
          g.position.z += vz * dt;
          const targetYaw = Math.atan2(dx, dz);
          g.rotation.y = this.lerpAngle(g.rotation.y, targetYaw, dt * 5);
          g.rotation.x += (0.18 - g.rotation.x) * dt * 4;
        } else {
          g.rotation.x += (0 - g.rotation.x) * dt * 4;
        }

        g.position.y = 8.2 + Math.sin(t * 2.6) * 0.25;

        const spotlightActive = dist < 5.2;
        if (this.heli.cone) this.heli.cone.visible = spotlightActive;
        if (this.heli.spotLight) {
          this.heli.spotLight.intensity = spotlightActive ? 4.2 + this.state.nightFactor * 3.0 : 0;
        }
        this.heli.spotTarget.position.set(tp.x, 0, tp.z);
        if (spotlightActive) {
          priorityTarget.spottedByHeli = true;
          if (priorityTarget.nightStealth && !priorityTarget.revealedBySpotlight) {
            this.revealStealthEnemy(priorityTarget, true);
            this.dispatchBoatsToEnemy(priorityTarget, false);
          }
        }
      } else {
        const patAng = t * 0.55;
        const tx = Math.cos(patAng) * 16;
        const tz = Math.sin(patAng) * 16;
        g.position.x += (tx - g.position.x) * dt * 2.2;
        g.position.z += (tz - g.position.z) * dt * 2.2;
        g.position.y = 8.2 + Math.sin(t * 2.6) * 0.25;
        g.rotation.y = this.lerpAngle(g.rotation.y, Math.atan2(tx - g.position.x, tz - g.position.z), dt * 4);
        if (this.heli.cone) this.heli.cone.visible = true;
        if (this.heli.spotLight) this.heli.spotLight.intensity = 2.6 + this.state.nightFactor * 2.4;
        this.heli.spotTarget.position.set(g.position.x, 0, g.position.z);
      }

      if (this.heli.timer <= 0) {
        this.heli.state = "LANDING";
        if (this.heli.cone) this.heli.cone.visible = false;
        if (this.heli.spotLight) this.heli.spotLight.intensity = 0;
        const cdBase = 16 * [1, 0.85, 0.7, 0.55][this.state.solarLv];
        this.state.heliCooldown = cdBase;
        this.callbacks.onToast("🚁 警用直升機油料見底，返航停機坪整備！");
      }
    } else if (this.heli.state === "LANDING") {
      const dx = this.HELIPAD_POS.x - g.position.x;
      const dz = this.HELIPAD_POS.z - g.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.45) {
        g.position.x += (dx / dist) * 11 * dt;
        g.position.z += (dz / dist) * 11 * dt;
        g.position.y += (8.0 - g.position.y) * dt * 2;
        g.rotation.y = this.lerpAngle(g.rotation.y, Math.atan2(dx, dz), dt * 5);
      } else {
        g.position.x = this.HELIPAD_POS.x;
        g.position.z = this.HELIPAD_POS.z;
        g.position.y += (this.HELIPAD_POS.y - g.position.y) * dt * 3.5;
        g.rotation.x *= 0.85;
        if (Math.abs(g.position.y - this.HELIPAD_POS.y) < 0.08) {
          g.position.copy(this.HELIPAD_POS);
          this.heli.state = "IDLE";
          this.sound.setHeliSound(false);
        }
      }
    }
  }

  private updateIslandWalkers(dt: number): void {
    const WALK_RADIUS = 6.35;
    const t = this.state.time;
    this.citizens.forEach((c) => {
      if (!c.needsHelp) {
        c.angle += dt * 0.28 * c.dir;
        const stride = Math.sin(t * 7.2 + c.angle * 3) * 0.48;
        c.rig.leftLeg.rotation.x = stride;
        c.rig.rightLeg.rotation.x = -stride;
        c.rig.leftArm.rotation.x = -stride * 0.85;
        c.rig.rightArm.rotation.x = stride * 0.85;
      } else {
        c.helpExpire -= dt;
        c.rig.leftLeg.rotation.x = 0;
        c.rig.rightLeg.rotation.x = 0;
        c.rig.leftArm.rotation.x = -2.25 + Math.sin(t * 11) * 0.38;
        c.rig.rightArm.rotation.x = -2.25 - Math.sin(t * 11) * 0.38;
        if (c.bubble) c.bubble.position.y = 1.88 + Math.sin(t * 5) * 0.08;
        if (c.helpExpire <= 0) {
          c.needsHelp = false;
          c.assigned = false;
          if (c.bubble) {
            c.mesh.remove(c.bubble);
            c.bubble = null;
          }
        }
      }
      c.mesh.position.set(Math.cos(c.angle) * WALK_RADIUS, 1.35, Math.sin(c.angle) * WALK_RADIUS);
      c.mesh.rotation.y = -c.angle + (c.dir > 0 ? 0 : Math.PI);
    });

    this.officersOnFoot.forEach((off) => {
      const running = Boolean(off.targetCitizen);
      let walkDir = 1;
      if (off.targetCitizen) {
        const cit = off.targetCitizen;
        if (!cit.needsHelp) {
          off.targetCitizen = null;
          return;
        }
        let diff = ((cit.angle - off.angle + Math.PI) % (Math.PI * 2)) - Math.PI;
        if (diff < -Math.PI) diff += Math.PI * 2;
        walkDir = diff >= 0 ? 1 : -1;
        const step = Math.sign(diff) * Math.min(Math.abs(diff), dt * 1.45);
        off.angle += step;
        if (Math.abs(diff) < 0.14) {
          cit.needsHelp = false;
          cit.assigned = false;
          if (cit.bubble) {
            cit.mesh.remove(cit.bubble);
            cit.bubble = null;
          }
          off.targetCitizen = null;
          this.state.money += 40;
          this.state.crime = Math.max(0, this.state.crime - 3);
          this.state.medals++;
          this.state.citizenHelpsCompleted++;
          this.particles.burstCoins(cit.mesh.position.x, 1.8, cit.mesh.position.z, 16);
          this.sound.playCash();
          this.callbacks.onToast("🌟 美式警伯熱心為民服務！經費 +$40、犯罪率 -3%、獎章 +1！");
          if (this.state.citizenHelpsCompleted >= 3) {
            this.unlockAchievement("community_star");
          }
        }
      } else {
        off.angle += dt * off.speed;
      }

      const swingFreq = running ? 13.5 : 8.5;
      const swingAmp = running ? 0.65 : 0.45;
      const stride = Math.sin(t * swingFreq + off.angle * 2) * swingAmp;
      off.rig.leftLeg.rotation.x = stride;
      off.rig.rightLeg.rotation.x = -stride;
      off.rig.leftArm.rotation.x = -stride * 0.85;
      off.rig.rightArm.rotation.x = stride * 0.85;

      off.mesh.position.set(
        Math.cos(off.angle) * WALK_RADIUS,
        1.35 + Math.abs(Math.sin(t * swingFreq)) * 0.04,
        Math.sin(off.angle) * WALK_RADIUS
      );
      off.mesh.rotation.y = -off.angle + (walkDir > 0 ? 0 : Math.PI);
    });
  }

  private updateDayNightAndEnvironment(dt: number, t: number): void {
    // Advance 24h cycle
    this.state.cycleProgress = (this.state.cycleProgress + dt / DAY_CYCLE_DURATION) % 1;
    const p = this.state.cycleProgress;

    // Determine time phase & sky color interpolation
    // 0.00-0.12 Dawn -> Day
    // 0.12-0.46 Day
    // 0.46-0.58 Day -> Dusk -> Night
    // 0.58-0.90 Night
    // 0.90-1.00 Night -> Dawn
    let skyColor: THREE.Color;
    let sunIntensity: number;
    let hemiIntensity: number;
    let nightFactor: number;
    let phase: TimePhase;

    if (p < 0.12) {
      const k = p / 0.12;
      phase = "dawn";
      skyColor = _tmpColorA.copy(this.dawnSkyColor).lerp(this.daySkyColor, k);
      _tmpColorB.copy(this.duskLightColor).lerp(this.sunLightColor, k);
      sunIntensity = 0.65 + k * 0.5;
      hemiIntensity = 0.48 + k * 0.3;
      nightFactor = (1 - k) * 0.35;
    } else if (p < 0.46) {
      phase = "day";
      skyColor = _tmpColorA.copy(this.daySkyColor);
      _tmpColorB.copy(this.sunLightColor);
      sunIntensity = 1.15;
      hemiIntensity = 0.78;
      nightFactor = 0;
    } else if (p < 0.58) {
      const k = (p - 0.46) / 0.12;
      phase = "dusk";
      if (k < 0.5) {
        const k2 = k * 2;
        skyColor = _tmpColorA.copy(this.daySkyColor).lerp(this.duskSkyColor, k2);
        _tmpColorB.copy(this.sunLightColor).lerp(this.duskLightColor, k2);
      } else {
        const k2 = (k - 0.5) * 2;
        skyColor = _tmpColorA.copy(this.duskSkyColor).lerp(this.nightSkyColor, k2);
        _tmpColorB.copy(this.duskLightColor).lerp(this.moonLightColor, k2);
      }
      sunIntensity = 1.15 - k * 0.77;
      hemiIntensity = 0.78 - k * 0.46;
      nightFactor = k;
    } else if (p < 0.9) {
      phase = "night";
      skyColor = _tmpColorA.copy(this.nightSkyColor);
      _tmpColorB.copy(this.moonLightColor);
      sunIntensity = 0.38;
      hemiIntensity = 0.32;
      nightFactor = 1;
    } else {
      const k = (p - 0.9) / 0.1;
      phase = "dawn";
      skyColor = _tmpColorA.copy(this.nightSkyColor).lerp(this.dawnSkyColor, k);
      _tmpColorB.copy(this.moonLightColor).lerp(this.duskLightColor, k);
      sunIntensity = 0.38 + k * 0.27;
      hemiIntensity = 0.32 + k * 0.16;
      nightFactor = 1 - k * 0.65;
    }

    this.state.nightFactor = nightFactor;
    this.state.timePhase = phase;

    // Notify once when entering night shift
    if (phase === "night" && !this.state.notifiedNightShift) {
      this.state.notifiedNightShift = true;
      this.callbacks.onToast("🌙 夜幕降臨！進入夜班執勤，暗夜偷渡船需靠直升機探照燈揭露！");
    } else if (phase === "day") {
      this.state.notifiedNightShift = false;
    }

    // Orbit sun/moon light gently across sky
    const sunAngle = p * Math.PI * 2;
    this.dirLight.position.set(Math.cos(sunAngle) * 28, 18 + Math.abs(Math.sin(sunAngle)) * 18, 18);
    this.dirLight.color.copy(_tmpColorB);

    // Apply typhoon storm tint over day/night cycle
    if (this.state.typhoonActive) {
      const stormTarget = _tmpColorB.copy(this.stormDayColor).lerp(this.stormNightColor, nightFactor);
      skyColor.lerp(stormTarget, 0.85);
      sunIntensity *= 0.48;
      hemiIntensity *= 0.65;
    }

    (this.scene.background as THREE.Color).lerp(skyColor, Math.min(1, dt * 2.5));
    const fog = this.scene.fog as THREE.FogExp2;
    fog.color.copy(this.scene.background as THREE.Color);
    const targetFogDensity = this.state.typhoonActive ? 0.0125 : 0.0042 + nightFactor * 0.0025;
    fog.density += (targetFogDensity - fog.density) * dt * 1.8;

    this.dirLight.intensity += (sunIntensity - this.dirLight.intensity) * dt * 2.2;
    this.hemiLight.intensity += (hemiIntensity - this.hemiLight.intensity) * dt * 2.2;

    // Night stars & building lights
    this.starMat.opacity = this.state.typhoonActive ? 0 : Math.max(0, (nightFactor - 0.3) * 1.3);
    this.starField.rotation.y += dt * 0.006;

    this.stationWindowMat.emissiveIntensity = nightFactor * 1.5;
    this.stationSignMat.emissiveIntensity = nightFactor * 0.65;
    this.stationNightLight.intensity = nightFactor * 2.4;
    this.pierNightLight.intensity = nightFactor * (this.state.pierLv >= 2 ? 2.2 : 1.1);
    this.helipadNightLight.intensity = nightFactor * 1.5;

    // Wave amplitude & realistic GPU ocean uniforms
    this.state.waveAmp += (this.state.targetWaveAmp - this.state.waveAmp) * Math.min(1, dt * 1.4);
    const stormFactor = Math.max(0, Math.min(1, (this.state.waveAmp - 1.0) / 1.5));
    this.oceanSystem.updateOcean(
      t,
      this.state.waveAmp,
      nightFactor,
      stormFactor,
      this.scene.background as THREE.Color
    );

    // Rain lines
    if (this.state.typhoonActive || this.rainMat.opacity > 0.02) {
      this.rainLines.visible = true;
      this.rainMat.opacity += ((this.state.typhoonActive ? 0.6 : 0) - this.rainMat.opacity) * dt * 2.5;
      const arr = (this.rainGeo.attributes.position as THREE.BufferAttribute).array as Float32Array;
      for (let i = 0; i < this.rainOffsets.length; i++) {
        const ro = this.rainOffsets[i];
        ro.y -= ro.speed * dt;
        ro.x -= ro.speed * 0.25 * dt;
        if (ro.y < 0) {
          ro.y = 32 + Math.random() * 5;
          ro.x = (Math.random() - 0.5) * 84;
        }
        const base = i * 6;
        arr[base] = ro.x;
        arr[base + 1] = ro.y;
        arr[base + 2] = ro.z;
        arr[base + 3] = ro.x - 0.35;
        arr[base + 4] = ro.y + 1.45;
        arr[base + 5] = ro.z;
      }
      this.rainGeo.attributes.position.needsUpdate = true;
    } else {
      this.rainLines.visible = false;
    }

    this.flagMesh.rotation.y = Math.sin(t * 5.5) * 0.25;
    for (let i = this.growAnims.length - 1; i >= 0; i--) {
      const ga = this.growAnims[i];
      ga.t += dt;
      const pGrow = Math.min(1, ga.t / ga.dur);
      const s = pGrow < 1 ? 1 + Math.sin(pGrow * Math.PI * 1.4) * 0.24 * (1 - pGrow) : 1;
      const val = Math.max(0.05, pGrow * s);
      ga.obj.scale.set(val, val, val);
      if (pGrow >= 1) {
        ga.obj.scale.set(1, 1, 1);
        this.growAnims.splice(i, 1);
      }
    }

    for (let i = this.activeRings.length - 1; i >= 0; i--) {
      const r = this.activeRings[i];
      r.life += dt;
      const pRing = r.life / r.maxLife;
      r.mesh.scale.setScalar(1 + pRing * r.maxScale);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - pRing);
      if (pRing >= 1) {
        this.scene.remove(r.mesh);
        r.mesh.geometry.dispose();
        (r.mesh.material as THREE.Material).dispose();
        this.activeRings.splice(i, 1);
      }
    }
  }

  private emitHud(): void {
    const stars = 1 + Math.floor((this.state.solarLv + this.state.detentionLv + this.state.pierLv - 1) / 2);
    const passiveIncome = [0, 4, 9, 16][this.state.solarLv];
    const seaMode: HudSnapshot["seaMode"] = this.state.bossActive
      ? "boss"
      : this.state.typhoonActive
        ? "typhoon"
        : this.state.sweepTimer > 0
          ? "sweep"
          : "clear";

    const chasingCount = this.patrolBoats.filter((b) => b.fsm !== "PATROL").length;
    const heliMode: HudSnapshot["heliMode"] =
      this.heli.state === "ACTIVE" || this.heli.state === "TAKEOFF"
        ? "active"
        : this.state.heliCooldown > 0
          ? "cooldown"
          : "idle";

    const stealthThreats = this.enemies.filter(
      (e) => e.status === "ACTIVE" && e.nightStealth && !e.revealedBySpotlight
    ).length;

    this.callbacks.onHudUpdate({
      crime: Math.max(0, Math.min(100, Math.round(this.state.crime))),
      money: Math.floor(this.state.money),
      stars,
      medals: this.state.medals,
      arrests: this.state.arrests,
      solarLv: this.state.solarLv,
      detentionLv: this.state.detentionLv,
      pierLv: this.state.pierLv,
      passiveIncome,
      seaMode,
      timePhase: this.state.timePhase,
      isNightShift: this.state.nightFactor > 0.52,
      stealthThreats,
      sweepTimer: this.state.sweepTimer,
      sweepCooldown: this.state.sweepCooldown,
      chasingBoats: chasingCount || this.patrolBoats.length,
      totalBoats: this.patrolBoats.length,
      heliMode,
      heliTimer: this.heli.timer,
      heliCooldown: this.state.heliCooldown,
      emergencyBanner: this.state.emergencyBanner,
      ended: this.state.ended,
      endOutcome: this.state.endOutcome,
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== "function") {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (status === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop(): void {
    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, (now - this.lastTime) / 1000);
      this.lastTime = now;
      this.state.time += dt;

      if (!this.state.ended) {
        if (this.state.sweepTimer > 0) this.state.sweepTimer = Math.max(0, this.state.sweepTimer - dt);
        if (this.state.sweepCooldown > 0) this.state.sweepCooldown = Math.max(0, this.state.sweepCooldown - dt);
        if (this.state.heliCooldown > 0) this.state.heliCooldown = Math.max(0, this.state.heliCooldown - dt);

        const passivePerSec = [0, 4, 9, 16][this.state.solarLv];
        this.state.money += passivePerSec * dt;

        this.state.smugglerSpawnTimer -= dt;
        const activeSmugglers = this.enemies.filter((e) => e.type === "smuggler").length;
        if (this.state.smugglerSpawnTimer <= 0 && activeSmugglers < 3) {
          this.createSmugglerBoat();
          this.state.smugglerSpawnTimer = 8.5 + Math.random() * 4;
        }

        this.state.citizenHelpTimer -= dt;
        if (this.state.citizenHelpTimer <= 0) {
          this.triggerCitizenHelp();
          this.state.citizenHelpTimer = 9 + Math.random() * 5;
        }

        if (!this.state.typhoonActive && !this.state.bossActive) {
          this.state.autoEventTimer -= dt;
          if (this.state.autoEventTimer <= 0) {
            this.state.autoEventTimer = 34;
            if (Math.random() < 0.5) this.triggerTyphoonEvent();
            else this.triggerBossEvent();
          }
        }

        const activeThreats = this.enemies.filter((e) => e.status === "ACTIVE").length;
        const detDamp = [1.0, 0.85, 0.7, 0.55][this.state.detentionLv];
        if (activeThreats > 0) {
          this.state.crime += activeThreats * 0.48 * detDamp * dt;
        }

        if (!this.state.endless && this.state.crime <= 0) {
          this.state.crime = 0;
          this.state.ended = true;
          this.state.endOutcome = "win";
          this.sound.playUpgrade();
          this.unlockAchievement("peace_keeper");
          this.emitHud();
        } else if (this.state.crime >= 100) {
          this.state.crime = 100;
          this.state.ended = true;
          this.state.endOutcome = "loss";
          this.sound.playWarning();
          this.emitHud();
        }
      }

      this.updateDayNightAndEnvironment(dt, this.state.time);
      this.updatePatrolBoats(dt, this.state.time);
      this.updateEnemies(dt, this.state.time);
      this.updateHelicopter(dt, this.state.time);
      this.updateIslandWalkers(dt);
      this.particles.update(dt);

      this.controls.update();
      this.renderer.render(this.scene, this.camera);

      this.uiTimer += dt;
      if (this.uiTimer >= 0.15) {
        this.uiTimer = 0;
        this.emitHud();
      }

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    this.frameId = requestAnimationFrame(tick);
  }

  private readonly onPointerDown = (e: PointerEvent): void => {
    this.downX = e.clientX;
    this.downY = e.clientY;
  };

  private readonly onPointerUp = (e: PointerEvent): void => {
    const dist = Math.hypot(e.clientX - this.downX, e.clientY - this.downY);
    if (dist > 10) return;

    const rect = this.renderer.domElement.getBoundingClientRect();
    _pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    _pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(_pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.clickables, false);
    if (hits.length > 0) {
      const hitObj = hits[0].object;
      const enemy = hitObj.userData.enemyRef as EnemyEntity | undefined;
      const citizen = hitObj.userData.citizenRef as CitizenWalker | undefined;
      if (enemy && enemy.status === "ACTIVE") {
        this.dispatchBoatsToEnemy(enemy, enemy.type === "boss");
        this.spawnSonicRing(enemy.mesh.position.x, 0.2, enemy.mesh.position.z, 0x4fc3f7, 3.0);
        if (enemy.nightStealth && !enemy.revealedBySpotlight) {
          this.callbacks.onToast("🌙 警艇摸黑前往調查可疑訊號！呼叫直升機探照燈可加速鎖定！");
        } else {
          this.callbacks.onToast(
            enemy.type === "fishing"
              ? "🚤 警艇頂浪全速前往救援漁船！"
              : "🚓 鎖定目標！海上警艇火速包抄攔截！"
          );
        }
      } else if (citizen) {
        this.dispatchOfficerToCitizen(citizen);
      }
    }
  };

  private readonly onResize = (): void => {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    const pr = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2);
    this.renderer.setPixelRatio(pr);
    this.particles.mat.uniforms.uPixelRatio.value = pr;
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    clearTimeout(this.initSpawnTimeout);

    this.renderer.domElement.removeEventListener("pointerdown", this.onPointerDown);
    this.renderer.domElement.removeEventListener("pointerup", this.onPointerUp);
    window.removeEventListener("resize", this.onResize);

    this.controls.dispose();
    this.pmremEnv.dispose();
    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        if (Array.isArray(mesh.material)) {
          mesh.material.forEach((m) => m.dispose());
        } else {
          mesh.material?.dispose();
        }
      }
    });
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
