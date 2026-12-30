import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three/webgpu';
import {
  AUTOS,
  CONVOY,
  FLAG,
  FOOD_STALL_KINDS,
  NET,
  PERSONALITIES,
  PHOTO_SPOTS,
  RULES,
  TRAFFIC_TYPES,
  getCity,
  nearestOnGraph,
  shortestRoute,
  type ConvoyEventMsg,
  type NoticeMsg,
  type PersonalityId,
  type ResetMsg,
  type RideEventMsg,
  type SayMsg,
  type Stall,
  type StallKind,
} from '@autowala/shared';
import type { AudioBus, AudioEngine } from '../audio/AudioEngine.ts';
import { MEME, type MemeEvent } from '../audio/memes.ts';
import { ChaseCamera } from '../camera/ChaseCamera.ts';
import { tr } from '../i18n/index.ts';
import { localLine } from '../i18n/lines/index.ts';
import { Input } from '../input/Input.ts';
import { Net, type Sample, type Track } from '../net/Net.ts';
import type { RoomTarget } from '../net/room.ts';
import { rgb, type RGB } from '../render/geo.ts';
import { labelTexture, skyTexture } from '../render/textures.ts';
import { AUDIO_BUSES, lowerQuality, useGame, type ConvoyView, type MissionView, type Quality, type RoomPlayer } from '../store.ts';
import { AutoModel, CLASSIC_COLORS, type AutoColors } from '../vehicle/AutoModel.ts';
import { AutoPhysics, type AutoInput } from '../vehicle/AutoPhysics.ts';
import { makeTrafficModel, type TrafficModel } from '../vehicle/trafficModels.ts';
import { buildCityMesh } from '../world/cityMesh.ts';
import { PASSENGER_LOOK, makePerson, type Person } from '../world/people.ts';
import { Pedestrians } from '../world/pedestrians.ts';

const H = 1 / 60;

const QUALITY: Record<Quality, { scale: number; maxPixelRatio: number; shadow: number; far: number; peds: number }> = {
  low: { scale: 0.8, maxPixelRatio: 1.25, shadow: 0, far: 240, peds: 14 },
  medium: { scale: 0.85, maxPixelRatio: 1.5, shadow: 1024, far: 360, peds: 26 },
  high: { scale: 1, maxPixelRatio: 2, shadow: 2048, far: 520, peds: 40 },
  ultra: { scale: 1, maxPixelRatio: 2, shadow: 4096, far: 800, peds: 40 },
};

const SPOT_COLOR = 0xa66bff;

/** After a snack the stall hint stays away this long (ms), so it does not look stuck on the stall just used. */
const SNACK_QUIET_MS = 4000;

const PLAYER_PAINT: AutoColors[] = [
  CLASSIC_COLORS,
  { body: rgb(0x1565c0), roof: rgb(0xf7c61a) },
  { body: rgb(0xc62828), roof: rgb(0xf4f1de) },
  { body: rgb(0x6a1b9a), roof: rgb(0xffd23f) },
  { body: rgb(0xef6c00), roof: rgb(0x212121) },
  { body: rgb(0x00838f), roof: rgb(0xf4f1de) },
  { body: rgb(0xad1457), roof: rgb(0xffd23f) },
  { body: rgb(0x37474f), roof: rgb(0xf7c61a) },
];

interface RemoteView {
  group: THREE.Group;
  body: RAPIER.RigidBody;
  traffic?: TrafficModel;
  auto?: AutoModel;
  label?: THREE.Sprite;
  labelName?: string;
  spin: number;
}

interface WaitingView {
  id: string;
  personality: PersonalityId;
  x: number;
  z: number;
  label: string;
  group: THREE.Group;
  person: Person;
  gem: THREE.Mesh;
}

export interface MapData {
  me: { x: number; z: number; yaw: number };
  others: { x: number; z: number }[];
  traffic: { x: number; z: number }[];
  waiting: { x: number; z: number; color: string }[];
  dest: { x: number; z: number } | null;
  route: { x: number; z: number }[];
  /** Group photo spots still open in the running convoy. */
  spots: { x: number; z: number }[];
  /** Food stalls, only while Bhukkad Bhai is on board and still wants a snack. */
  stalls: { x: number; z: number }[];
}

/** Owns the renderer, the physics world and the connection, and runs the frame loop. */
export class Game {
  static current: Game | null = null;
  readonly city = getCity();
  readonly input = new Input();

  private renderer!: THREE.WebGPURenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(60, 1, 0.25, 520);
  private world!: RAPIER.World;
  private auto!: AutoPhysics;
  private model!: AutoModel;
  private chase!: ChaseCamera;
  private net!: Net;
  private sun!: THREE.DirectionalLight;
  private fog!: THREE.Fog;
  private pedestrians!: Pedestrians;

  private readonly trafficViews = new Map<number, RemoteView>();
  private readonly playerViews = new Map<number, RemoteView>();
  private readonly waiting = new Map<string, WaitingView>();
  private beacon!: THREE.Group;
  private readonly spotViews: { id: number; group: THREE.Group }[] = [];
  private lastCount = 0;
  private seated: { personality: PersonalityId; person: Person } | null = null;
  private route: { x: number; z: number }[] = [];
  private roomPlayers: RoomPlayer[] = [];
  /** Stalls where Bhukkad Bhai can eat. */
  private readonly foodStalls: Stall[] = this.city.stalls.filter((s) => FOOD_STALL_KINDS.includes(s.kind));
  /**
   * Ids of stalls this ride's snacks most likely came from. The server does not say which stall it
   * counted, so this is the client's best guess; it only keeps the hint and the map from pointing
   * at a stall that will not pay out again.
   */
  private readonly usedStalls = new Set<number>();
  private snackQuietUntil = 0;

  private readonly prevPos = new THREE.Vector3();
  private readonly currPos = new THREE.Vector3();
  private readonly viewPos = new THREE.Vector3();
  private readonly prevQuat = new THREE.Quaternion();
  private readonly currQuat = new THREE.Quaternion();
  private readonly viewQuat = new THREE.Quaternion();
  private readonly euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly sample: Sample = { t: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, v: 0, steer: 0, flags: 0 };
  private readonly sunDir = new THREE.Vector3(-0.42, 0.78, 0.46).normalize();

  private last = 0;
  private acc = 0;
  private sendAcc = 0;
  private hudAcc = 0;
  private routeAcc = 0;
  private lights = false;
  private hornOn = false;
  private lastBump = 0;
  /** Seconds of driving left before the next clip that plays just because the auto is moving. */
  private driveMemeIn: number = MEME.driveFirst;
  private lastResetRequest = 0;
  private holdT = 0;
  private smoothAccel = 0;
  private prevSpeed = 0;
  private running = false;
  private disposed = false;
  private ready = false;

  // adaptive resolution
  private adaptive = 1;
  private frameCount = 0;
  private frameTime = 0;
  private goodWindows = 0;
  private fps = 60;
  private fpsBeforeDrop = 0;
  private dropsWithoutGain = 0;
  private adaptLocked = false;
  private startedAt = 0;
  /** Milliseconds of this page's own work in the frames of the current window, and the average of the last one. */
  private workTime = 0;
  private workMs = 0;
  /** Windows in a row that were slow with the resolution already as low as it goes. */
  private slowAtFloor = 0;
  private resizeObserver: ResizeObserver | null = null;
  /** The HUD's state. Layout tests reach it through window.__aw to put a passenger card, a bubble or a message on screen. */
  readonly hudStore = useGame;

  private constructor(
    private readonly canvas: HTMLCanvasElement,
    readonly audio: AudioEngine,
  ) {}

  /** `audio` must already have been started from the click that launched the game. */
  static async create(canvas: HTMLCanvasElement, name: string, target: RoomTarget, audio: AudioEngine, progress: (text: string) => void): Promise<Game> {
    const game = new Game(canvas, audio);
    const { volume, volumes } = useGame.getState();
    audio.setVolume(volume);
    for (const bus of AUDIO_BUSES) audio.setBusVolume(bus, volumes[bus]);
    try {
      await game.init(name, target, progress);
    } catch (err) {
      game.dispose();
      throw err;
    }
    Game.current = game;
    (window as unknown as { __aw: Game }).__aw = game;
    return game;
  }

  private async init(name: string, target: RoomTarget, progress: (text: string) => void): Promise<void> {
    const store = useGame.getState();
    const params = new URLSearchParams(location.search);

    progress(tr().loading.engine);
    await RAPIER.init();

    this.renderer = new THREE.WebGPURenderer({
      canvas: this.canvas,
      antialias: store.quality !== 'low',
      forceWebGL: params.has('webgl'),
      powerPreference: 'high-performance',
    });
    await this.renderer.init();
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    const backend = (this.renderer.backend as unknown as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL 2';

    progress(tr().loading.city);
    const sky = skyTexture();
    this.scene.background = sky;
    this.scene.environment = sky;
    this.scene.environmentIntensity = 0.55;
    this.fog = new THREE.Fog(0xe6d9c0, 60, 480);
    this.scene.fog = this.fog;
    this.scene.add(new THREE.HemisphereLight(0xd6e6ff, 0x8f7758, 0.85));
    this.sun = new THREE.DirectionalLight(0xfff1d8, 3.1);
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.05;
    const sc = this.sun.shadow.camera;
    sc.left = -60;
    sc.right = 60;
    sc.top = 60;
    sc.bottom = -60;
    sc.near = 1;
    sc.far = 320;
    this.scene.add(this.sun, this.sun.target);

    const mesh = buildCityMesh(this.city);
    this.scene.add(mesh.group);
    this.pedestrians = new Pedestrians(mesh.walkways, QUALITY.ultra.peds, this.city.seed ^ 0x77);
    this.scene.add(this.pedestrians.group);
    // The stalls, trees and clock tower get their sounds once; the engine fades them by distance.
    this.audio.initAmbience(this.city);

    // --- physics world: ground, buildings, stalls, trees, boundary ---
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = H;
    const fixed = (hx: number, hy: number, hz: number, x: number, y: number, z: number) =>
      this.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setFriction(0.6));
    fixed(400, 0.5, 400, 0, -0.5, 0);
    for (const b of this.city.buildings) fixed(b.w / 2, b.h / 2, b.d / 2, b.x, b.h / 2, b.z);
    for (const s of this.city.stalls) {
      const alongX = s.face >= 2;
      fixed(alongX ? 1.5 : 1.1, 1.2, alongX ? 1.1 : 1.5, s.x, 1.2, s.z);
    }
    for (const t of this.city.trees) fixed(0.28 * t.size, 1.5, 0.28 * t.size, t.x, 1.5, t.z);
    const edge = this.city.half + 1;
    fixed(edge, 4, 0.5, 0, 4, edge);
    fixed(edge, 4, 0.5, 0, 4, -edge);
    fixed(0.5, 4, edge, edge, 4, 0);
    fixed(0.5, 4, edge, -edge, 4, 0);

    progress(tr().loading.server);
    this.net = new Net({
      onSay: (m) => this.onSay(m),
      onRide: (m) => this.onRide(m),
      onReset: (m) => this.onReset(m),
      onConvoy: (m) => this.onConvoy(m),
      onNotice: (m) => this.onNotice(m),
      onState: (s, id) => this.onState(s, id),
      onStatus: (status) => useGame.getState().set({ net: status }),
      onTrafficHorn: (_id, type, x, z) => this.audio.remoteHorn(x, 1.2, z, type),
    });
    await this.net.connect(name, target);
    const spawn = this.net.welcome.spawn;

    progress(tr().loading.meter);
    const spec = AUTOS.classic;
    this.auto = new AutoPhysics(RAPIER, this.world, spec, spawn);
    this.model = new AutoModel(PLAYER_PAINT[(this.net.welcome.nid - 1) % PLAYER_PAINT.length], { withLight: true });
    this.scene.add(this.model.group);
    const t = this.auto.body.translation();
    const r = this.auto.body.rotation();
    this.currPos.set(t.x, t.y, t.z);
    this.prevPos.copy(this.currPos);
    this.currQuat.set(r.x, r.y, r.z, r.w);
    this.prevQuat.copy(this.currQuat);
    this.chase = new ChaseCamera(this.camera, RAPIER, this.world, this.auto.body);

    // destination beacon
    this.beacon = new THREE.Group();
    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(3, 3, 18, 28, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false }),
    );
    pillar.position.y = 9;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(2.6, 3.2, 40),
      new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    this.beacon.add(pillar, ring);
    this.beacon.visible = false;
    this.scene.add(this.beacon);

    // group photo spots: a ring the size of the area the convoy has to park in, and a tall marker
    for (const spot of PHOTO_SPOTS) {
      const group = new THREE.Group();
      const edge = new THREE.Mesh(
        new THREE.RingGeometry(CONVOY.photoRadius - 0.5, CONVOY.photoRadius, 64),
        new THREE.MeshBasicMaterial({ color: SPOT_COLOR, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false }),
      );
      edge.rotation.x = -Math.PI / 2;
      edge.position.y = 0.07;
      const column = new THREE.Mesh(
        new THREE.CylinderGeometry(0.5, 0.5, 26, 16, 1, true),
        new THREE.MeshBasicMaterial({ color: SPOT_COLOR, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }),
      );
      column.position.y = 13;
      const sign = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(tr().game.photoSign(tr().place(spot.label)), '#14110d', 'rgba(255,255,255,0.92)'), transparent: true, depthWrite: false }));
      sign.scale.set(9, 2.25, 1);
      sign.position.y = 6.5;
      group.add(edge, column, sign);
      group.position.set(spot.x, 0, spot.z);
      group.visible = false;
      this.scene.add(group);
      this.spotViews.push({ id: spot.id, group });
    }

    this.input.onAction((a) => {
      const s = useGame.getState();
      // Esc closes whichever sheet is open before it opens the pause menu.
      if (a === 'pause') s.set(s.roomOpen ? { roomOpen: false } : { paused: !s.paused });
      else if (a === 'mute') s.set({ muted: this.audio.toggleMute() });
      else if (s.paused) return;
      else if (a === 'room') s.set({ roomOpen: !s.roomOpen });
      else if (s.roomOpen) return;
      else if (a === 'lights') this.lights = !this.lights;
      else if (a === 'camera') s.set({ cameraMode: this.chase.cycle() });
      else if (a === 'reset') this.requestReset();
    });

    window.addEventListener('resize', this.onResize);
    // A phone being turned reports its new size late, and not always through a resize event. The canvas
    // fills the screen, so watching the canvas itself catches every change.
    this.resizeObserver = new ResizeObserver(this.onResize);
    this.resizeObserver.observe(this.canvas);
    window.addEventListener('pagehide', this.onPageHide);
    this.applyQuality();
    useGame.getState().set({ backend, code: this.net.welcome.code, myNid: this.net.welcome.nid });
    // State that arrived while the scene was still being built was skipped; apply it now.
    this.ready = true;
    if (this.net.room.state) this.onState(this.net.room.state, this.net.room.sessionId);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = this.startedAt = performance.now();
    void this.renderer.setAnimationLoop(this.frame);
  }

  // ------------------------------------------------------------------ settings

  private readonly onResize = () => this.applyQuality();
  // Closing the tab is a deliberate exit, so tell the server rather than leave a ghost auto behind.
  private readonly onPageHide = () => void this.net?.leave();

  /** Leaves the room and waits (briefly) for the server to hear it. */
  async quit(): Promise<void> {
    await Promise.race([this.net.leave(), new Promise((r) => setTimeout(r, 600))]);
    this.dispose();
  }

  applyQuality(): void {
    if (!this.renderer) return;
    const q = QUALITY[useGame.getState().quality];
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const ratio = Math.min(window.devicePixelRatio || 1, q.maxPixelRatio) * q.scale * this.adaptive;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.far = q.far;
    this.camera.updateProjectionMatrix();
    this.fog.far = q.far * 0.94;
    this.fog.near = q.far * 0.16;
    const wantShadow = q.shadow > 0;
    this.sun.castShadow = wantShadow;
    if (wantShadow && this.sun.shadow.mapSize.x !== q.shadow) {
      this.sun.shadow.mapSize.set(q.shadow, q.shadow);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
    this.pedestrians.group.children.forEach((m) => ((m as THREE.InstancedMesh).count = q.peds));
    useGame.getState().set({ renderScale: Math.round(q.scale * this.adaptive * 100) / 100 });
  }

  setVolume(v: number): void {
    this.audio.setVolume(v);
  }

  setBusVolume(bus: AudioBus, v: number): void {
    this.audio.setBusVolume(bus, v);
  }

  requestReset(): void {
    const now = performance.now();
    if (now - this.lastResetRequest < 1200) return;
    this.lastResetRequest = now;
    this.net.requestReset();
  }

  // ------------------------------------------------------------------ network events

  private onSay(m: SayMsg): void {
    const s = useGame.getState();
    // The subtitle is in the player's language. The babble is shaped by the line as the server sent it, so a passenger sounds the same in every language.
    s.set({ bubble: { personality: m.personality, text: localLine(s.lang, m.personality, m.moment, m.text), mood: m.mood, until: performance.now() + 4200 } });
    this.audio.speak(m.personality, m.text, m.moment);
  }

  /** A moment a reaction clip may answer. Does nothing unless a local pack of clips is there. */
  private meme(event: MemeEvent, delay = 0): void {
    this.audio.meme(event, useGame.getState().lang, delay);
  }

  private onRide(m: RideEventMsg): void {
    const s = useGame.getState();
    const all = tr();
    const t = all.game;
    if (m.e === 'pickup') {
      const p = all.passengers[m.personality];
      this.audio.pickup();
      this.audio.meterClick();
      this.meme(`pickup.${m.personality}`, 0.7);
      s.toast({ kind: 'pickup', title: t.pickupTitle(p.name), lines: [t.dest(all.place(m.destLabel)), p.hint, t.fare(m.fare)] }, 6000);
    } else if (m.e === 'drop') {
      this.audio.coins();
      this.audio.stars(m.stars);
      // after the coins and the stars; the reason for the score chooses the clip before the score does
      const why = typeof m.note === 'string' ? '' : m.note.id;
      if (why === 'haggled' || why === 'late' || why === 'dull') this.meme(why, 1.1);
      else if (m.stars >= 4) this.meme('dropGreat', 1.1);
      else if (m.stars <= 2) this.meme('dropBad', 1.1);
      s.toast(
        {
          kind: 'drop',
          title: m.stars >= 4 ? t.dropGreat : m.stars >= 3 ? t.dropOk : t.dropBad,
          // A server started before notes became codes still sends the sentence itself.
          lines: [t.fareTip(m.fare, m.tip), typeof m.note === 'string' ? m.note : all.note(m.note), `+${m.xp} XP`],
          stars: m.stars,
        },
        7000,
      );
    } else if (m.e === 'woke') {
      this.audio.oops();
      this.meme('woke', 0.4);
      s.toast({ kind: 'warn', title: t.wokeTitle, lines: [t.wokeLine] }, 3200);
    } else if (m.e === 'reroute') {
      this.audio.reroute();
      this.meme('reroute', 0.6);
      s.toast({ kind: 'info', title: t.rerouteTitle, lines: [t.newDest(all.place(m.destLabel)), t.newFare(m.fare)] }, 5200);
    } else if (m.e === 'snack') {
      this.audio.snack();
      this.meme('snack', 0.6);
      this.markSnackStall(m.stall);
      this.snackQuietUntil = performance.now() + SNACK_QUIET_MS;
      const full = m.count >= RULES.maxSnacks;
      s.toast(
        {
          kind: 'info',
          title: m.stall === 'chai' || m.stall === 'samosa' || m.stall === 'fruit' ? t.snack[m.stall] : t.snack.other,
          lines: [all.hud.snacks(m.count, RULES.maxSnacks), full ? t.snackFull : t.snackMore],
        },
        4500,
      );
    }
  }

  /** Remembers the stall a snack most likely came from: the nearest unused one of that kind. */
  private markSnackStall(kind: StallKind): void {
    let best: Stall | null = null;
    // A little slack: the auto may have rolled on in the moment the message took to arrive.
    let bestD = RULES.snackRadius + 4;
    for (const st of this.foodStalls) {
      if (st.kind !== kind || this.usedStalls.has(st.id)) continue;
      const d = Math.hypot(st.x - this.currPos.x, st.z - this.currPos.z);
      if (d < bestD) {
        bestD = d;
        best = st;
      }
    }
    if (best) this.usedStalls.add(best.id);
  }

  /** Bhukkad Bhai is on board and still has room for a snack. */
  private wantsSnack(m: MissionView | null): boolean {
    return m?.personality === 'bhukkad' && m.count < RULES.maxSnacks;
  }

  private onReset(m: ResetMsg): void {
    this.auto.teleport(m.x, m.z, m.yaw);
    const t = this.auto.body.translation();
    const r = this.auto.body.rotation();
    this.currPos.set(t.x, t.y, t.z);
    this.prevPos.copy(this.currPos);
    this.currQuat.set(r.x, r.y, r.z, r.w);
    this.prevQuat.copy(this.currQuat);
    this.meme(m.reason === 'invalid-movement' ? 'cheat' : 'reset', 0.2);
    if (m.reason !== 'requested') useGame.getState().toast({ kind: 'warn', title: tr().game.resetTitle, lines: [tr().game.resetLine] }, 3000);
  }

  private onConvoy(m: ConvoyEventMsg): void {
    const s = useGame.getState();
    const all = tr();
    const t = all.game;
    if (m.e === 'countdown') {
      // The host is usually looking at the room sheet when they press start; get it out of the way.
      s.set({ roomOpen: false });
      s.toast({ kind: 'info', title: t.convoySoon, lines: [m.by ? t.calledBy(m.by) : t.calledByHost] }, 3200);
    } else if (m.e === 'start') {
      this.audio.countdownBeep(true);
      this.meme('convoyStart', 0.6);
      s.toast({ kind: 'info', title: t.convoyOn, lines: [t.convoyStay(CONVOY.linkDistance), t.convoyEvery(CONVOY.bonusEvery)] }, 5000);
    } else if (m.e === 'bonus') {
      this.audio.convoyBonus();
    } else if (m.e === 'photo') {
      const label = all.place(PHOTO_SPOTS.find((p) => p.id === m.spot)?.label ?? '');
      if (m.coins > 0) {
        this.audio.shutter();
        this.meme('photo', 0.5);
        s.set({ photoFlash: performance.now() });
        s.toast({ kind: 'drop', title: t.photoTitle, lines: [label, t.photoAll(m.coins)] }, 5000);
      } else {
        s.toast({ kind: 'info', title: t.photoMissedTitle, lines: [t.photoMissed(label)] }, 4000);
      }
    } else {
      if (m.coins > 0) this.audio.coins();
      s.toast(
        {
          kind: 'drop',
          title: t.convoyOver,
          lines: [t.convoyTotal(m.coins), t.convoySummary(m.metres, m.photos, PHOTO_SPOTS.length), m.reason === 'alone' ? t.convoyAlone : t.convoyBack],
        },
        8000,
      );
    }
  }

  private onNotice(m: NoticeMsg): void {
    const s = useGame.getState();
    const t = tr().game;
    if (m.e === 'joined') this.meme('joined', 0.3);
    else if (m.e === 'denied') this.meme('denied', 0.2);
    if (m.e === 'joined') s.toast({ kind: 'info', title: t.joined(m.name), lines: [t.joinedLine] }, 3200);
    else if (m.e === 'left') s.toast({ kind: 'info', title: t.left(m.name), lines: [] }, 3200);
    else if (m.e === 'removed') s.toast({ kind: 'info', title: t.removed(m.name), lines: [t.removedLine] }, 3600);
    else if (m.e === 'host') {
      if (m.nid === this.net.welcome.nid) s.toast({ kind: 'info', title: t.youHost, lines: [t.youHostLine] }, 4500);
      else s.toast({ kind: 'info', title: t.newHost(m.name), lines: [] }, 3200);
    } else if (m.e === 'denied') {
      s.toast({ kind: 'warn', title: t.deniedTitle, lines: [t.denied[m.why]] }, 3600);
    }
  }

  kick(nid: number): void {
    this.net.kick(nid);
  }

  startConvoy(): void {
    this.net.startConvoy();
  }

  endConvoy(): void {
    this.net.endConvoy();
  }

  private onState(state: any, sessionId: string): void {
    if (!this.ready || !state?.players) return;
    const players: RoomPlayer[] = [];
    let mine: any = null;
    state.players.forEach((p: any, id: string) => {
      const me = id === sessionId;
      if (me) mine = p;
      players.push({ nid: p.nid, name: p.name, connected: p.connected, coins: p.coins, me, host: p.nid === state.hostNid, together: !!p.cIn });
    });
    players.sort((a, b) => a.nid - b.nid);
    this.roomPlayers = players;

    // waiting passengers: add new figures, remove the ones who left
    const seen = new Set<string>();
    state.waiting.forEach((w: any, id: string) => {
      seen.add(id);
      if (!this.waiting.has(id)) this.addWaiting(id, w);
    });
    for (const [id, view] of this.waiting) {
      if (!seen.has(id)) {
        this.scene.remove(view.group);
        this.waiting.delete(id);
      }
    }

    const phase = state.convoy as string;
    const convoy: ConvoyView | null =
      phase === 'countdown' || phase === 'on'
        ? {
            phase,
            count: state.cCount,
            metres: state.cMetres,
            photos: state.cPhotos,
            groupSize: state.cGroup,
            together: !!mine?.cIn,
            coins: mine?.cCoins ?? 0,
            gap: useGame.getState().convoy?.gap ?? -1,
          }
        : null;
    if (convoy?.phase === 'countdown' && convoy.count !== this.lastCount && convoy.count > 0) this.audio.countdownBeep(false);
    this.lastCount = convoy?.phase === 'countdown' ? convoy.count : 0;
    for (const v of this.spotViews) v.group.visible = convoy?.phase === 'on' && (convoy.photos & (1 << v.id)) === 0;

    const patch: Partial<ReturnType<typeof useGame.getState>> = {
      players,
      waitingCount: this.waiting.size,
      code: state.code,
      district: state.district,
      isPrivate: !!state.isPrivate,
      hostNid: state.hostNid,
      convoy,
    };
    if (mine) {
      patch.coins = mine.coins;
      patch.xp = mine.xp;
      patch.rides = mine.rides;
      patch.rating = mine.rides > 0 ? mine.starsTotal / mine.rides : 0;
      const mission: MissionView | null = mine.mActive
        ? {
            personality: mine.mPersonality,
            destLabel: mine.mDestLabel,
            destX: mine.mDestX,
            destZ: mine.mDestZ,
            fare: mine.mFare,
            satisfaction: mine.mSatisfaction,
            meter: mine.mMeter,
            timeLeft: mine.mTimeLeft,
            count: mine.mCount ?? 0,
          }
        : null;
      patch.mission = mission;
      this.syncPassenger(mission);
    }
    useGame.getState().set(patch);
  }

  private addWaiting(id: string, w: any): void {
    const personality = w.personality as PersonalityId;
    const def = PERSONALITIES[personality];
    const person = makePerson(PASSENGER_LOOK[personality]);
    const group = new THREE.Group();
    group.position.set(w.x, 0.13, w.z);
    // face the street
    const face = w.face as number;
    person.group.rotation.y = face === 0 ? Math.PI / 2 : face === 1 ? -Math.PI / 2 : face === 2 ? 0 : Math.PI;
    group.add(person.group);
    const color = new THREE.Color(def.color);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.3), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.9, roughness: 0.3 }));
    gem.position.y = 2.45;
    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.16, 11, 10, 1, true),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.32, depthWrite: false, side: THREE.DoubleSide }),
    );
    pillar.position.y = 8.3;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.75, 0.95, 28),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.03;
    group.add(gem, pillar, ring);
    this.scene.add(group);
    this.waiting.set(id, { id, personality, x: w.x, z: w.z, label: w.label, group, person, gem });
  }

  private syncPassenger(mission: MissionView | null): void {
    if (mission && this.seated?.personality !== mission.personality) {
      if (this.seated) this.model.passengerSeat.remove(this.seated.person.group);
      const person = makePerson(PASSENGER_LOOK[mission.personality], true);
      this.model.passengerSeat.add(person.group);
      this.seated = { personality: mission.personality, person };
    } else if (!mission && this.seated) {
      this.model.passengerSeat.remove(this.seated.person.group);
      this.seated = null;
    }
    this.beacon.visible = !!mission;
    if (mission) {
      // Confused Chacha moves the destination mid-ride: redraw the route at once, not at the next half-second tick.
      if (this.beacon.position.x !== mission.destX || this.beacon.position.z !== mission.destZ) this.routeAcc = 1;
      this.beacon.position.set(mission.destX, 0, mission.destZ);
    } else {
      this.route = [];
      this.usedStalls.clear();
    }
  }

  // ------------------------------------------------------------------ remote entities

  private makeRemote(group: THREE.Group, hx: number, hy: number, hz: number, cy: number): RemoteView {
    const body = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -50, 0));
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy, hz).setTranslation(0, cy, 0).setFriction(0.3).setRestitution(0.2), body);
    this.scene.add(group);
    return { group, body, spin: 0 };
  }

  private removeRemote(view: RemoteView): void {
    this.scene.remove(view.group);
    this.world.removeRigidBody(view.body);
  }

  private placeRemote(view: RemoteView, s: Sample, baseY: number): void {
    view.group.position.set(s.x, baseY, s.z);
    this.euler.set(s.pitch, s.yaw, s.roll);
    view.group.quaternion.setFromEuler(this.euler);
    view.body.setNextKinematicTranslation({ x: s.x, y: baseY, z: s.z });
    const q = view.group.quaternion;
    view.body.setNextKinematicRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
  }

  private updateRemote(renderT: number, dt: number): void {
    for (const [id, track] of this.net.traffic) {
      let view = this.trafficViews.get(id);
      if (!view) {
        const type = TRAFFIC_TYPES[track.type];
        const traffic = makeTrafficModel(track.type, id);
        view = this.makeRemote(traffic.group, type.width / 2, type.height / 2, type.length / 2, type.height / 2);
        view.traffic = traffic;
        this.trafficViews.set(id, view);
      }
      if (!track.sample(renderT, this.sample)) continue;
      this.placeRemote(view, this.sample, 0);
      view.spin += (this.sample.v * dt) / 0.2;
      view.traffic?.animate?.(view.spin);
    }

    for (const [nid, track] of this.net.players) {
      let view = this.playerViews.get(nid);
      if (!view) {
        const auto = new AutoModel(PLAYER_PAINT[(nid - 1) % PLAYER_PAINT.length]);
        const group = new THREE.Group();
        group.add(auto.group);
        view = this.makeRemote(group, 0.62, 0.6, 1.3, 0.3);
        view.auto = auto;
        this.playerViews.set(nid, view);
      }
      if (!track.sample(renderT, this.sample)) continue;
      this.placeRemote(view, this.sample, this.sample.y);
      view.spin += (this.sample.v * dt) / 0.2;
      view.auto!.setPose([0.22, 0.22, 0.22], view.spin, this.sample.steer, { roll: 0, pitch: 0 });
      view.auto!.setLights((this.sample.flags & FLAG.lights) !== 0, (this.sample.flags & FLAG.brake) !== 0);
      const info = this.roomPlayers.find((p) => p.nid === nid);
      const wanted = info ? (info.connected ? info.name : tr().game.reconnecting(info.name)) : '';
      if (wanted && view.labelName !== wanted) {
        if (view.label) view.group.remove(view.label);
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(wanted), transparent: true, depthWrite: false }));
        sprite.scale.set(3.2, 0.8, 1);
        sprite.position.y = 2.25;
        view.group.add(sprite);
        view.label = sprite;
        view.labelName = wanted;
      }
    }
    for (const [nid, view] of this.playerViews) {
      if (!this.net.players.has(nid)) {
        this.removeRemote(view);
        this.playerViews.delete(nid);
      }
    }
  }

  // ------------------------------------------------------------------ frame

  private readonly frame = () => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const store = useGame.getState();
    this.input.enabled = !store.paused && !store.roomOpen && store.phase === 'playing';
    const inp = this.input.poll();
    const drive: AutoInput = { throttle: inp.throttle, brake: inp.brake, steer: inp.steer, handbrake: inp.handbrake };

    this.updateRemote(this.net.renderTime(), dt);

    this.acc += dt;
    let steps = 0;
    while (this.acc >= H && steps < 5) {
      this.prevPos.copy(this.currPos);
      this.prevQuat.copy(this.currQuat);
      this.auto.step(H, drive);
      this.world.step();
      const t = this.auto.body.translation();
      const r = this.auto.body.rotation();
      this.currPos.set(t.x, t.y, t.z);
      this.currQuat.set(r.x, r.y, r.z, r.w);
      this.acc -= H;
      steps++;
    }
    if (steps === 5) this.acc = 0;
    const alpha = this.acc / H;
    this.viewPos.lerpVectors(this.prevPos, this.currPos, alpha);
    this.viewQuat.slerpQuaternions(this.prevQuat, this.currQuat, alpha);

    const auto = this.auto;
    const speed = auto.speed;

    // --- the player's auto ---
    this.model.group.position.copy(this.viewPos);
    this.model.group.quaternion.copy(this.viewQuat);
    if (dt > 0) {
      const accel = (speed - this.prevSpeed) / dt;
      this.smoothAccel += (accel - this.smoothAccel) * Math.min(1, dt * 6);
      this.prevSpeed = speed;
    }
    const roll = THREE.MathUtils.clamp(auto.steerAngle * speed * 0.03, -0.17, 0.17);
    const pitch = THREE.MathUtils.clamp(-this.smoothAccel * 0.011, -0.07, 0.07);
    this.model.setPose([auto.suspensionLength(0), auto.suspensionLength(1), auto.suspensionLength(2)], auto.wheelSpin, auto.steerAngle, { roll, pitch });
    this.model.setLights(this.lights, auto.braking);

    // --- impacts, horn, self-righting ---
    const hit = auto.takeImpact();
    if (hit > 0.75 && now - this.lastBump > 260) {
      this.lastBump = now;
      this.audio.bump(hit);
      if (hit >= MEME.crashImpact) this.meme('crash', 0.25);
      this.chase.addShake(Math.min(0.3, hit * 0.035));
    }
    // Driving along: a clip comes round every so often. Only time spent moving counts, and a clip
    // for something that just happened goes first.
    if (Math.abs(speed) > MEME.driveSpeed) {
      this.driveMemeIn -= dt;
      if (this.driveMemeIn <= 0) {
        const [min, max] = MEME.driveEvery;
        const played = this.audio.meme('drive', useGame.getState().lang);
        this.driveMemeIn = played ? min + Math.random() * (max - min) : MEME.driveRetry;
      }
    }
    if (inp.horn !== this.hornOn) {
      this.hornOn = inp.horn;
      this.audio.horn(inp.horn);
    }
    if (auto.upsideDownFor > 2 || this.currPos.y < -4) this.requestReset();

    // --- report to the server ---
    this.sendAcc += dt;
    if (this.sendAcc >= 1 / NET.sendHz) {
      this.sendAcc = Math.min(this.sendAcc - 1 / NET.sendHz, 1 / NET.sendHz);
      this.euler.setFromQuaternion(this.currQuat, 'YXZ');
      let flags = 0;
      if (auto.braking) flags |= FLAG.brake;
      if (this.lights) flags |= FLAG.lights;
      if (inp.horn) flags |= FLAG.horn;
      if (inp.handbrake) flags |= FLAG.handbrake;
      if (auto.reversing) flags |= FLAG.reverse;
      this.net.sendState({
        t: now,
        x: this.currPos.x,
        y: this.currPos.y,
        z: this.currPos.z,
        yaw: this.euler.y,
        pitch: this.euler.x,
        roll: this.euler.z,
        v: speed,
        steer: auto.steerAngle,
        flags,
      });
    }

    // --- world dressing ---
    const serverSec = this.net.serverNow() / 1000;
    this.pedestrians.update(serverSec, dt, this.viewPos.x, this.viewPos.z);
    for (const w of this.waiting.values()) {
      w.person.arm.rotation.z = 2.5 + Math.sin(now * 0.011) * 0.35;
      w.gem.rotation.y = now * 0.003;
      w.gem.position.y = 2.45 + Math.sin(now * 0.004) * 0.12;
    }
    if (this.beacon.visible) {
      const pulse = 1 + Math.sin(now * 0.005) * 0.06;
      this.beacon.scale.set(pulse, 1, pulse);
    }
    for (const v of this.spotViews) if (v.group.visible) v.group.children[1].rotation.y = now * 0.0006;

    // sun follows the player so the shadow map always covers the street around the auto
    const sx = Math.round(this.viewPos.x / 2) * 2;
    const sz = Math.round(this.viewPos.z / 2) * 2;
    this.sun.target.position.set(sx, 0, sz);
    this.sun.position.set(sx + this.sunDir.x * 150, this.sunDir.y * 150, sz + this.sunDir.z * 150);

    const yaw = auto.yaw();
    this.chase.update(dt, this.viewPos, this.viewQuat, yaw, speed, auto.spec.topSpeed, inp.lookBack);
    const slip = Math.max(0, (Math.abs(auto.lateralSpeed) - 1.1) / 3.5) * (auto.wheelsOnGround() > 0 ? 1 : 0);
    this.audio.update(speed, auto.spec.topSpeed, inp.throttle, auto.load, Math.min(1, slip + (inp.handbrake && Math.abs(speed) > 3 ? 0.5 : 0)), dt, auto.braking);
    const cp = this.camera.position;
    this.camera.getWorldDirection(this.tmpDir);
    this.audio.setListener(cp.x, cp.y, cp.z, this.tmpDir.x, this.tmpDir.y, this.tmpDir.z);

    // --- HUD, hints, route ---
    this.updateHints(dt, speed);
    this.routeAcc += dt;
    if (this.routeAcc > 0.5) {
      this.routeAcc = 0;
      const m = store.mission;
      this.route = m ? shortestRoute(this.city, this.viewPos.x, this.viewPos.z, m.destX, m.destZ).points : [];
    }
    this.hudAcc += dt;
    if (this.hudAcc > 0.1) {
      this.hudAcc = 0;
      const hitRoad = nearestOnGraph(this.city, this.viewPos.x, this.viewPos.z);
      const street = hitRoad.dist < 12 ? this.city.lines[this.city.edges[hitRoad.edge].line].name : '';
      const bubble = store.bubble && store.bubble.until < now ? null : store.bubble;
      const toasts = store.toasts.some((t) => t.until < now) ? store.toasts.filter((t) => t.until >= now) : store.toasts;
      const patch: Partial<typeof store> = { speedKmh: Math.abs(speed) * 3.6, reversing: auto.reversing, lights: this.lights, street, fps: this.fps, bubble, toasts };
      if (store.convoy) {
        // How far the nearest other auto is, so a straggler knows how much to catch up.
        let gap = Infinity;
        for (const v of this.playerViews.values()) gap = Math.min(gap, Math.hypot(v.group.position.x - this.viewPos.x, v.group.position.z - this.viewPos.z));
        const rounded = Number.isFinite(gap) ? Math.round(gap) : -1;
        if (rounded !== store.convoy.gap) patch.convoy = { ...store.convoy, gap: rounded };
      }
      store.set(patch);
    }

    void this.renderer.render(this.scene, this.camera);
    this.workTime += performance.now() - now;
    this.trackPerformance(dt);
  };

  private readonly tmpDir = new THREE.Vector3();

  private updateHints(dt: number, speed: number): void {
    const store = useGame.getState();
    const t = tr().game.hint;
    const stopped = Math.abs(speed) < RULES.stopSpeed;
    let hint = '';
    let target = false;
    // Seconds the auto has to stand still for the thing the hint is about.
    let need: number = RULES.stopHold;
    const m = store.mission;
    if (m) {
      const d = Math.hypot(m.destX - this.viewPos.x, m.destZ - this.viewPos.z);
      if (d <= RULES.dropRadius) {
        target = true;
        hint = stopped ? t.dropStopped : t.dropHere;
      } else if (this.wantsSnack(m) && performance.now() > this.snackQuietUntil && this.nearFoodStall()) {
        target = true;
        need = RULES.snackHold;
        hint = stopped ? t.snackStopped : t.snackHere;
      }
    } else if (store.convoy?.phase === 'on') {
      for (const v of this.spotViews) {
        if (!v.group.visible) continue;
        if (Math.hypot(v.group.position.x - this.viewPos.x, v.group.position.z - this.viewPos.z) > CONVOY.photoRadius) continue;
        hint = stopped ? t.photoWait : t.photoHere;
      }
    } else {
      let best = Infinity;
      for (const w of this.waiting.values()) best = Math.min(best, Math.hypot(w.x - this.viewPos.x, w.z - this.viewPos.z));
      if (best <= RULES.pickupRadius) {
        target = true;
        hint = stopped ? t.pickupStopped : t.pickupHere;
      } else if (best < 28) {
        hint = t.pickupNear;
      }
    }
    this.holdT = target && stopped ? Math.min(need, this.holdT + dt) : 0;
    const hold = this.holdT / need;
    if (hint !== store.hint || Math.abs(hold - store.hold) > 0.04) store.set({ hint, hold });
  }

  /** A food stall not yet used on this ride is close enough for a snack stop. */
  private nearFoodStall(): boolean {
    for (const st of this.foodStalls) {
      if (this.usedStalls.has(st.id)) continue;
      if (Math.hypot(st.x - this.viewPos.x, st.z - this.viewPos.z) <= RULES.snackRadius) return true;
    }
    return false;
  }

  /**
   * Steps the graphics quality down one level, unless the player picked the quality themselves or it
   * is already at the lowest. The measuring starts again afterwards. Returns whether it changed.
   */
  private lowerQualityOnce(): boolean {
    const store = useGame.getState();
    const next = store.qualityChosen ? null : lowerQuality(store.quality);
    if (!next) return false;
    this.fpsBeforeDrop = 0;
    this.dropsWithoutGain = 0;
    this.slowAtFloor = 0;
    this.goodWindows = 0;
    // The change itself costs a few slow frames (shadow maps go, materials recompile): look again in 4 s.
    this.startedAt = performance.now() - 2000;
    store.settleQuality(next);
    this.applyQuality();
    return true;
  }

  /**
   * Lowers the render scale when frames run long and restores it when there is headroom.
   * If lowering it does not make frames any faster, the browser itself is holding the
   * frame rate down (battery saver, a 30 Hz display) and resolution is not the problem, so the
   * full scale is restored and left alone.
   */
  private trackPerformance(dt: number): void {
    this.frameCount++;
    this.frameTime += dt;
    if (this.frameTime < 1.5) return;
    const avg = this.frameTime / this.frameCount;
    this.fps = Math.round(1 / avg);
    this.workMs = this.workTime / this.frameCount;
    this.frameCount = 0;
    this.frameTime = 0;
    this.workTime = 0;
    // The first seconds include shader compilation and asset upload; they say nothing about steady speed.
    if (this.adaptLocked || document.hidden || performance.now() - this.startedAt < 6000) return;
    if (this.fpsBeforeDrop > 0) {
      this.dropsWithoutGain = this.fps > this.fpsBeforeDrop * 1.08 ? 0 : this.dropsWithoutGain + 1;
      this.fpsBeforeDrop = 0;
      if (this.dropsWithoutGain >= 1) {
        // Fewer pixels did not help. If this page's own work fills most of a frame, the processor is
        // the limit, and a lower quality (no shadows, fewer people, a nearer horizon) gives it less to do.
        if (this.workMs > 11 && this.lowerQualityOnce()) return;
        this.adaptLocked = true;
        this.adaptive = 1;
        this.applyQuality();
        return;
      }
    }
    if (avg > 1 / 44 && this.adaptive <= 0.6) {
      // As few pixels as the game will draw, and still slow: the graphics chip needs less to do.
      if (++this.slowAtFloor >= 2) this.lowerQualityOnce();
      return;
    }
    this.slowAtFloor = 0;
    if (avg > 1 / 44) {
      this.fpsBeforeDrop = this.fps;
      this.adaptive = Math.max(0.6, this.adaptive - 0.1);
      this.goodWindows = 0;
      this.applyQuality();
    } else if (avg < 1 / 57) {
      if (++this.goodWindows >= 4 && this.adaptive < 1) {
        this.adaptive = Math.min(1, this.adaptive + 0.05);
        this.goodWindows = 0;
        this.applyQuality();
      }
    } else {
      this.goodWindows = 0;
    }
  }

  // ------------------------------------------------------------------ queries

  mapData(): MapData {
    const others: MapData['others'] = [];
    for (const v of this.playerViews.values()) others.push({ x: v.group.position.x, z: v.group.position.z });
    const traffic: MapData['traffic'] = [];
    for (const v of this.trafficViews.values()) traffic.push({ x: v.group.position.x, z: v.group.position.z });
    const waiting: MapData['waiting'] = [];
    for (const w of this.waiting.values()) waiting.push({ x: w.x, z: w.z, color: PERSONALITIES[w.personality].color });
    const m = useGame.getState().mission;
    return {
      me: { x: this.viewPos.x, z: this.viewPos.z, yaw: this.auto?.yaw() ?? 0 },
      others,
      traffic,
      waiting,
      dest: m ? { x: m.destX, z: m.destZ } : null,
      route: this.route,
      spots: this.spotViews.filter((v) => v.group.visible).map((v) => ({ x: v.group.position.x, z: v.group.position.z })),
      stalls: this.wantsSnack(m) ? this.foodStalls.filter((st) => !this.usedStalls.has(st.id)) : [],
    };
  }

  /** Road route from the auto to a point. Used by the automated driving test. */
  routeTo(x: number, z: number): { x: number; z: number }[] {
    return shortestRoute(this.city, this.currPos.x, this.currPos.z, x, z).points;
  }

  /** Numbers for automated smoke tests and the debug readout. */
  debug() {
    const info = this.renderer.info;
    return {
      x: this.currPos.x,
      y: this.currPos.y,
      z: this.currPos.z,
      yaw: this.auto.yaw(),
      speedKmh: this.auto.speed * 3.6,
      wheelsOnGround: this.auto.wheelsOnGround(),
      fps: this.fps,
      drawCalls: info.render.drawCalls ?? info.render.calls,
      triangles: info.render.triangles,
      traffic: this.trafficViews.size,
      remotePlayers: this.playerViews.size,
      waiting: [...this.waiting.values()].map((w) => ({ x: w.x, z: w.z, personality: w.personality })),
      snapshots: this.net.snapshots,
      renderScale: this.adaptive,
      adaptLocked: this.adaptLocked,
      quality: useGame.getState().quality,
      frameWorkMs: Math.round(this.workMs * 10) / 10,
      cameraMode: this.chase.mode,
      mission: useGame.getState().mission,
      coins: useGame.getState().coins,
      rides: useGame.getState().rides,
      code: useGame.getState().code,
      isPrivate: useGame.getState().isPrivate,
      isHost: useGame.getState().hostNid === this.net.welcome.nid,
      players: this.roomPlayers.length,
      convoy: useGame.getState().convoy,
      audio: this.audio.stats(),
    };
  }

  dispose(): void {
    this.disposed = true;
    this.running = false;
    window.removeEventListener('resize', this.onResize);
    this.resizeObserver?.disconnect();
    window.removeEventListener('pagehide', this.onPageHide);
    void this.renderer?.setAnimationLoop(null);
    void this.net?.leave();
    this.input.dispose();
    this.audio.dispose();
    this.renderer?.dispose();
    if (Game.current === this) Game.current = null;
  }
}

export type { RGB };
