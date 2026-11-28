import { Canvas, useFrame, useThree, type ThreeElements, type ThreeEvent } from '@react-three/fiber';
import { Component, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

/**
 * The landing page's 3D scenes, drawn with three.js. Loaded only by the landing page, never by
 * the emergency screens. Everything is built from code: no models, textures or fonts are fetched.
 */

const prefersReducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** If WebGL is missing or the scene fails, the page simply goes on without it. */
class GLBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

/** Runs the scene only while it is on screen, so a scrolled-past canvas costs nothing. */
function useOnScreen<T extends Element>(): [RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: '120px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, visible];
}

/** Soft studio reflections for the glass, generated on the device. */
function StudioLight() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const env = pmrem.fromScene(room, 0.04).texture;
    room.dispose();
    scene.environment = env;
    return () => {
      scene.environment = null;
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);
  return null;
}

/** Pointer position across the window, -1 to 1, shared by the scenes for a little parallax. */
const pointer = { x: 0, y: 0 };
if (typeof window !== 'undefined') {
  window.addEventListener(
    'pointermove',
    (e) => {
      pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
    },
    { passive: true },
  );
}

// ------------------------------------------------------------------------------ the vial

const VIAL_PROFILE = [
  [0, 0],
  [0.38, 0],
  [0.42, 0.05],
  [0.42, 1.0],
  [0.39, 1.1],
  [0.26, 1.19],
  [0.23, 1.24],
  [0.23, 1.3],
  [0, 1.3],
].map(([x, y]) => new THREE.Vector2(x, y));

function useLabel(title: string, sub: string, accent: string): THREE.CanvasTexture {
  const texture = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 256;
    const g = c.getContext('2d')!;
    g.fillStyle = '#f7f7ff';
    g.fillRect(0, 0, 1024, 256);
    g.fillStyle = accent;
    g.fillRect(0, 0, 1024, 40);
    g.fillRect(0, 216, 1024, 40);
    g.textBaseline = 'middle';
    // Written twice, so the label reads from either side of the turning vial.
    for (const x of [36, 548]) {
      g.fillStyle = '#13122b';
      // As large as fits in half the label, so the long names do not run into their copy.
      let size = 62;
      g.font = `800 ${size}px system-ui, "Segoe UI", sans-serif`;
      while (size > 30 && g.measureText(title).width > 440) {
        size -= 2;
        g.font = `800 ${size}px system-ui, "Segoe UI", sans-serif`;
      }
      g.fillText(title, x, 104);
      g.fillStyle = '#46455f';
      g.font = '600 34px system-ui, "Segoe UI", sans-serif';
      g.fillText(sub, x, 168);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }, [title, sub, accent]);
  useEffect(() => () => texture.dispose(), [texture]);
  return texture;
}

function Vial({
  liquid, accent, title, sub, glow = 0.35, ...group
}: { liquid: string; accent: string; title: string; sub: string; glow?: number } & Omit<ThreeElements['group'], 'children'>) {
  const body = useMemo(() => new THREE.LatheGeometry(VIAL_PROFILE, 56), []);
  useEffect(() => () => body.dispose(), [body]);
  const label = useLabel(title, sub, accent);
  return (
    <group {...group}>
      <mesh geometry={body}>
        <meshPhysicalMaterial color="#eef0ff" transmission={1} thickness={0.35} roughness={0.05} ior={1.45} clearcoat={1} clearcoatRoughness={0.04} envMapIntensity={1.4} />
      </mesh>
      <mesh position={[0, 0.39, 0]}>
        <cylinderGeometry args={[0.375, 0.375, 0.7, 48]} />
        <meshPhysicalMaterial color={liquid} emissive={liquid} emissiveIntensity={glow} roughness={0.2} transmission={0.35} thickness={0.6} />
      </mesh>
      <mesh position={[0, 0.6, 0]}>
        <cylinderGeometry args={[0.428, 0.428, 0.46, 56, 1, true]} />
        <meshStandardMaterial map={label} roughness={0.55} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 1.36, 0]}>
        <cylinderGeometry args={[0.27, 0.27, 0.16, 48]} />
        <meshStandardMaterial color="#cfd3e6" metalness={1} roughness={0.25} />
      </mesh>
      <mesh position={[0, 1.465, 0]}>
        <cylinderGeometry args={[0.2, 0.22, 0.06, 48]} />
        <meshStandardMaterial color={accent} roughness={0.35} metalness={0.15} />
      </mesh>
    </group>
  );
}

// ------------------------------------------------------------------------------ the district

interface Tile {
  x: number;
  z: number;
  h: number;
  q: number;
  r: number;
}

const HEX = 0.5;

function buildTiles(): Tile[] {
  const tiles: Tile[] = [];
  const R = 7;
  for (let q = -R; q <= R; q++) {
    for (let r = Math.max(-R, -q - R); r <= Math.min(R, -q + R); r++) {
      const x = HEX * Math.sqrt(3) * (q + r / 2);
      const z = HEX * 1.5 * r;
      // Rolling farm land, and hills to the north-east, like the Murree hills above the plain.
      const wave = (Math.sin(x * 0.7 + 1) + Math.cos(z * 0.6) + Math.sin((x + z) * 0.35)) / 3;
      const hill = 1.25 * Math.exp(-((x - 2.4) ** 2 + (z + 2.2) ** 2) / 3.2);
      const ring = Math.max(Math.abs(q), Math.abs(r), Math.abs(-q - r));
      // Thin the rim so the district has a ragged, natural edge.
      if (ring === R && (q * 7 + r * 13) % 3 === 0) continue;
      tiles.push({ x, z, q, r, h: 0.14 + 0.3 * Math.max(0, wave + 0.45) + hill });
    }
  }
  return tiles;
}

type BeaconKind = 'ok' | 'warn' | 'bad';
const BEACON_COLOR: Record<BeaconKind, string> = { ok: '#22d3ee', warn: '#fbbf24', bad: '#fb7185' };
const BEACONS: { q: number; r: number; kind: BeaconKind; hub?: boolean }[] = [
  { q: 0, r: 0, kind: 'ok', hub: true },
  { q: 3, r: -1, kind: 'ok' },
  { q: -3, r: 2, kind: 'ok' },
  { q: 1, r: 3, kind: 'ok' },
  { q: -2, r: -2, kind: 'warn' },
  { q: 4, r: -4, kind: 'ok' },
  { q: -5, r: 4, kind: 'bad' },
  { q: 2, r: -5, kind: 'ok' },
  { q: -4, r: -1, kind: 'ok' },
];

function Beacon({ position, kind, hub, phase }: { position: THREE.Vector3; kind: BeaconKind; hub?: boolean; phase: number }) {
  const ring = useRef<THREE.Mesh>(null);
  const ringMat = useRef<THREE.MeshBasicMaterial>(null);
  const color = BEACON_COLOR[kind];
  useFrame(({ clock }) => {
    if (!ring.current || !ringMat.current) return;
    const t = (clock.elapsedTime * 0.55 + phase) % 1;
    const s = 1 + t * (hub ? 4 : 3);
    ring.current.scale.set(s, s, s);
    ringMat.current.opacity = 0.75 * (1 - t);
  });
  return (
    <group position={position}>
      <mesh position={[0, hub ? 0.26 : 0.16, 0]}>
        <sphereGeometry args={[hub ? 0.17 : 0.11, 24, 24]} />
        <meshBasicMaterial color={color} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0.9, 0]}>
        <cylinderGeometry args={[0.025, 0.025, 1.6, 8, 1, true]} />
        <meshBasicMaterial color={color} transparent opacity={0.38} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <ringGeometry args={[0.16, 0.2, 40]} />
        <meshBasicMaterial ref={ringMat} color={color} transparent opacity={0.7} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
      <pointLight color={color} intensity={hub ? 3 : 1.2} distance={hub ? 4 : 2.2} position={[0, 0.5, 0]} />
    </group>
  );
}

/** A delivery on the road: a glowing arc from the city hub with vials riding along it. */
function Arc({ from, to, speed, offset }: { from: THREE.Vector3; to: THREE.Vector3; speed: number; offset: number }) {
  const curve = useMemo(() => {
    const mid = from.clone().lerp(to, 0.5);
    mid.y += 0.6 + from.distanceTo(to) * 0.32;
    return new THREE.QuadraticBezierCurve3(from.clone().setY(from.y + 0.2), mid, to.clone().setY(to.y + 0.2));
  }, [from, to]);
  const tube = useMemo(() => new THREE.TubeGeometry(curve, 64, 0.016, 6, false), [curve]);
  useEffect(() => () => tube.dispose(), [tube]);
  const riders = useRef<(THREE.Mesh | null)[]>([]);
  useFrame(({ clock }) => {
    riders.current.forEach((m, i) => {
      if (!m) return;
      const t = (clock.elapsedTime * speed + offset + i * 0.5) % 1;
      m.position.copy(curve.getPointAt(t));
      const s = 0.6 + Math.sin(t * Math.PI) * 0.6;
      m.scale.setScalar(s);
    });
  });
  return (
    <group>
      <mesh geometry={tube}>
        <meshBasicMaterial color="#67e8f9" transparent opacity={0.4} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
      {[0, 1].map((i) => (
        <mesh key={i} ref={(m) => void (riders.current[i] = m)}>
          <sphereGeometry args={[0.06, 16, 16]} />
          <meshBasicMaterial color="#ecfeff" toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

/** Cold air: tiny aqua specks drifting up through the scene. */
function Frost({ count = 260, spread = 16, color = '#a5f3fc' }: { count?: number; spread?: number; color?: string }) {
  const ref = useRef<THREE.Points>(null);
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const p = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      p[i * 3] = (Math.random() - 0.5) * spread;
      p[i * 3 + 1] = Math.random() * 6;
      p[i * 3 + 2] = (Math.random() - 0.5) * spread * 0.7;
    }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    return g;
  }, [count, spread]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame((_, dt) => {
    const attr = ref.current?.geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
    if (!attr) return;
    const a = attr.array as Float32Array;
    for (let i = 0; i < count; i++) {
      a[i * 3 + 1] += dt * (0.12 + (i % 5) * 0.03);
      if (a[i * 3 + 1] > 6) a[i * 3 + 1] = 0;
    }
    attr.needsUpdate = true;
  });
  return (
    <points ref={ref} geometry={geometry}>
      <pointsMaterial color={color} size={0.045} sizeAttenuation transparent opacity={0.75} depthWrite={false} blending={THREE.AdditiveBlending} />
    </points>
  );
}

function glowTexture(inner: string, outer: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, inner);
  grad.addColorStop(1, outer);
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function District({ still }: { still: boolean }) {
  const tiles = useMemo(buildTiles, []);
  const mesh = useRef<THREE.InstancedMesh>(null);
  const group = useRef<THREE.Group>(null);
  const radar = useRef<THREE.Group>(null);
  const geometry = useMemo(() => new THREE.CylinderGeometry(0.47, 0.47, 1, 6).translate(0, 0.5, 0), []);
  const glow = useMemo(() => glowTexture('rgba(109,106,248,0.55)', 'rgba(109,106,248,0)'), []);
  useEffect(
    () => () => {
      geometry.dispose();
      glow.dispose();
    },
    [geometry, glow],
  );

  useEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const o = new THREE.Object3D();
    const low = new THREE.Color('#1c1a52');
    const high = new THREE.Color('#6d6af8');
    const farm = new THREE.Color('#155e75');
    const c = new THREE.Color();
    tiles.forEach((t, i) => {
      o.position.set(t.x, 0, t.z);
      o.scale.set(1, t.h, 1);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      c.copy(low).lerp(high, Math.min(1, t.h / 1.5));
      if ((t.q * 5 + t.r * 3) % 7 === 0) c.lerp(farm, 0.55);
      m.setColorAt(i, c);
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [tiles]);

  const beacons = useMemo(
    () =>
      BEACONS.map((b) => {
        const t = tiles.find((x) => x.q === b.q && x.r === b.r);
        const x = HEX * Math.sqrt(3) * (b.q + b.r / 2);
        const z = HEX * 1.5 * b.r;
        return { ...b, pos: new THREE.Vector3(x, t?.h ?? 0.3, z) };
      }),
    [tiles],
  );
  const hub = beacons[0];

  useFrame(({ clock }, dt) => {
    if (!group.current) return;
    if (!still) group.current.rotation.y += dt * 0.045;
    // A gentle lean toward the pointer, and a little sink as the page scrolls.
    const scroll = Math.min(1, window.scrollY / 700);
    group.current.rotation.x += (pointer.y * 0.05 + scroll * 0.18 - group.current.rotation.x) * 0.05;
    group.current.position.y += (-scroll * 1.2 - group.current.position.y) * 0.08;
    if (radar.current && !still) radar.current.rotation.y = -clock.elapsedTime * 0.12;
  });

  return (
    <group ref={group}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
        <circleGeometry args={[9, 64]} />
        <meshBasicMaterial map={glow} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
      </mesh>
      <instancedMesh ref={mesh} args={[geometry, undefined, tiles.length]}>
        <meshStandardMaterial color="#ffffff" roughness={0.42} metalness={0.25} />
      </instancedMesh>
      <group ref={radar}>
        {[6.9, 7.7].map((r, i) => (
          <mesh key={r} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
            <ringGeometry args={[r, r + 0.025, 128, 1, 0, Math.PI * (i ? 1.3 : 1.7)]} />
            <meshBasicMaterial color="#22d3ee" transparent opacity={0.35} side={THREE.DoubleSide} toneMapped={false} />
          </mesh>
        ))}
      </group>
      {beacons.map((b, i) => (
        <Beacon key={i} position={b.pos} kind={b.kind} hub={b.hub} phase={i * 0.17} />
      ))}
      {beacons.slice(1).filter((b) => b.kind !== 'bad').map((b, i) => (
        <Arc key={i} from={hub.pos} to={b.pos} speed={0.16 + (i % 3) * 0.04} offset={i * 0.23} />
      ))}
    </group>
  );
}

function HeroRig({ still }: { still: boolean }) {
  const { size, camera } = useThree();
  const wide = size.width >= 1024;
  const vial = useRef<THREE.Group>(null);
  const base = useMemo(() => new THREE.Vector3(0, 6.4, 11.5), []);
  const look = useMemo(() => new THREE.Vector3(wide ? -2.6 : 0, wide ? 0.4 : 1.4, 0), [wide]);

  useFrame(({ clock }) => {
    camera.position.x += (base.x + pointer.x * 0.9 - camera.position.x) * 0.04;
    camera.position.y += (base.y - pointer.y * 0.5 - camera.position.y) * 0.04;
    camera.lookAt(look);
    if (vial.current) {
      const t = clock.elapsedTime;
      if (!still) vial.current.rotation.y = t * 0.45;
      vial.current.position.y = (wide ? 2.4 : 3.2) + (still ? 0 : Math.sin(t * 1.1) * 0.18);
    }
  });

  return (
    <>
      <fog attach="fog" args={['#17153d', 12, 26]} />
      <ambientLight intensity={0.35} />
      <directionalLight position={[-6, 10, 6]} intensity={1.6} color="#c7d2fe" />
      <directionalLight position={[8, 3, -6]} intensity={1.2} color="#a78bfa" />
      <StudioLight />
      <District still={still} />
      <group ref={vial} position={[wide ? 1.1 : 1.2, 2.3, wide ? 3.6 : 2.5]} rotation={[0, 0, -0.18]} scale={wide ? 0.95 : 0.8}>
        <Vial liquid="#fbbf24" accent="#4f46e5" title="ANTIVENOM" sub="10 ml · 2–8 °C" glow={0.45} />
      </group>
      <Frost />
    </>
  );
}

/** The hero: a living district map with facilities, deliveries on the road, and a vial. */
export function HeroScene() {
  const [ref, visible] = useOnScreen<HTMLDivElement>();
  const [ok] = useState(webglAvailable);
  const still = prefersReducedMotion();
  if (!ok) return null;
  return (
    <div ref={ref} className="h-full w-full" aria-hidden="true">
      <GLBoundary>
        <Canvas
          frameloop={visible ? 'always' : 'never'}
          dpr={[1, 1.75]}
          gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
          camera={{ position: [0, 6.4, 11.5], fov: 36, near: 0.1, far: 60 }}
          style={{ pointerEvents: 'none' }}
        >
          <HeroRig still={still} />
        </Canvas>
      </GLBoundary>
    </div>
  );
}

// ------------------------------------------------------------------------------ the three medicines

export const MEDICINES = [
  { key: 'asv', title: 'ANTIVENOM', sub: '10 ml · 2–8 °C', liquid: '#fbbf24', accent: '#4f46e5' },
  { key: 'arv', title: 'RABIES VACCINE', sub: 'Days 0 · 3 · 7', liquid: '#22d3ee', accent: '#0e7490' },
  { key: 'rig', title: 'RABIES ANTIBODY', sub: 'RIG · Day 0', liquid: '#c4b5fd', accent: '#7c3aed' },
] as const;

function TrioVial({ index, active, onHover, still }: { index: number; active: boolean; onHover: (i: number) => void; still: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const m = MEDICINES[index];
  const x = (index - 1) * 2.15;
  useFrame(({ clock }, dt) => {
    const g = ref.current;
    if (!g) return;
    const t = clock.elapsedTime;
    if (!still) g.rotation.y += dt * (active ? 1.1 : 0.4);
    g.position.y = still ? 0 : Math.sin(t * 1.2 + index * 1.4) * 0.07 + (active ? 0.12 : 0);
    const s = THREE.MathUtils.lerp(g.scale.x, active ? 1.14 : 0.96, 0.1);
    g.scale.setScalar(s);
  });
  const over = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    onHover(index);
  };
  return (
    <group position={[x, 0, 0]}>
      <mesh position={[0, -0.08, 0]}>
        <cylinderGeometry args={[0.66, 0.74, 0.12, 64]} />
        <meshStandardMaterial color="#1e1b4b" metalness={0.6} roughness={0.3} />
      </mesh>
      <mesh position={[0, -0.015, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.67, 0.016, 12, 96]} />
        <meshBasicMaterial color={m.liquid} toneMapped={false} transparent opacity={active ? 1 : 0.45} />
      </mesh>
      <group ref={ref} onPointerOver={over} onClick={over}>
        <Vial liquid={m.liquid} accent={m.accent} title={m.title} sub={m.sub} glow={active ? 0.7 : 0.3} />
      </group>
    </group>
  );
}

function TrioRig({ active, onHover, still }: { active: number; onHover: (i: number) => void; still: boolean }) {
  const { camera, size } = useThree();
  const narrow = size.width < 640;
  useFrame(() => {
    const z = narrow ? 8.4 : 5.5;
    camera.position.x += (pointer.x * 0.5 - camera.position.x) * 0.05;
    camera.position.y += (1.5 - pointer.y * 0.3 - camera.position.y) * 0.05;
    camera.position.z += (z - camera.position.z) * 0.1;
    camera.lookAt(0, 0.65, 0);
  });
  return (
    <>
      <ambientLight intensity={0.4} />
      <directionalLight position={[-4, 6, 5]} intensity={1.5} color="#e0e7ff" />
      <directionalLight position={[5, 2, -4]} intensity={1.1} color="#a78bfa" />
      <pointLight position={[0, 3, 2]} intensity={2} color="#22d3ee" distance={8} />
      <StudioLight />
      {MEDICINES.map((_, i) => (
        <TrioVial key={i} index={i} active={active === i} onHover={onHover} still={still} />
      ))}
      <Frost count={120} spread={10} />
    </>
  );
}

/** The three medicines BiteLine tracks, turning on their stands. Hover one to bring it forward. */
export function VialTrio({ active, onActive }: { active: number; onActive: (i: number) => void }) {
  const [ref, visible] = useOnScreen<HTMLDivElement>();
  const [ok] = useState(webglAvailable);
  const still = prefersReducedMotion();
  if (!ok) return null;
  return (
    <div ref={ref} className="h-full w-full" aria-hidden="true">
      <GLBoundary>
        <Canvas
          frameloop={visible ? 'always' : 'never'}
          dpr={[1, 1.75]}
          gl={{ antialias: true, alpha: true }}
          camera={{ position: [0, 1.5, 5.5], fov: 34, near: 0.1, far: 40 }}
        >
          <TrioRig active={active} onHover={onActive} still={still} />
        </Canvas>
      </GLBoundary>
    </div>
  );
}
