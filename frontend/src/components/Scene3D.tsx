import { Canvas, useFrame } from "@react-three/fiber";
import { Stars } from "@react-three/drei";
import { useRef, useMemo, Suspense } from "react";
import * as THREE from "three";

/**
 * Premium galaxy background (WebGL via React Three Fiber):
 *  - a generated spiral galaxy of thousands of coloured stars
 *  - a deep drei starfield
 *  - "live" planets with PROCEDURAL textures drawn in code (gas-giant bands,
 *    rocky surfaces, swirling clouds) — no external assets, zero licensing risk
 * Pointer-reactive, lazy-loaded, decorative (aria-hidden).
 */

/* ---------- Procedural texture helpers (canvas → THREE.Texture) ---------- */

function makeCanvas(w = 512, h = 256) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return c;
}

// Fallback flat-colour texture if 2D canvas is unavailable for any reason.
function flatTexture(color: string): THREE.Texture {
  const c = makeCanvas(2, 2);
  const ctx = c.getContext("2d");
  if (ctx) { ctx.fillStyle = color; ctx.fillRect(0, 0, 2, 2); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Simple value-noise field for organic detail.
function noise2(x: number, y: number, seed: number) {
  const n = Math.sin(x * 12.9898 + y * 78.233 + seed * 37.719) * 43758.5453;
  return n - Math.floor(n);
}

function gasGiantTexture(bands: [number, string][], seed: number): THREE.Texture {
  const c = makeCanvas(512, 256);
  const ctx = c.getContext("2d");
  if (!ctx) return flatTexture(bands[0]?.[1] ?? "#888");
  // horizontal bands
  for (let y = 0; y < 256; y++) {
    const t = y / 256;
    // pick nearest band colour with smooth blend
    let col = bands[0][1];
    for (let i = 0; i < bands.length; i++) if (t >= bands[i][0]) col = bands[i][1];
    ctx.fillStyle = col;
    ctx.fillRect(0, y, 512, 1);
  }
  // wavy turbulence overlay
  const img = ctx.getImageData(0, 0, 512, 256);
  const d = img.data;
  for (let y = 0; y < 256; y++) {
    const warp = Math.sin(y * 0.08 + seed) * 10;
    for (let x = 0; x < 512; x++) {
      const nx = (x + warp + 512) % 512;
      const s = 0.82 + 0.36 * noise2(nx * 0.05, y * 0.12, seed);
      const i = (y * 512 + x) * 4;
      const j = (y * 512 + Math.floor(nx)) * 4;
      d[i] = Math.min(255, img.data[j] * s);
      d[i + 1] = Math.min(255, img.data[j + 1] * s);
      d[i + 2] = Math.min(255, img.data[j + 2] * s);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function rockyTexture(base: string, spot: string, seed: number): THREE.Texture {
  const c = makeCanvas(512, 256);
  const ctx = c.getContext("2d");
  if (!ctx) return flatTexture(base);
  ctx.fillStyle = base; ctx.fillRect(0, 0, 512, 256);
  // mottled continents / craters
  for (let i = 0; i < 1400; i++) {
    const x = Math.random() * 512, y = Math.random() * 256;
    const r = 2 + noise2(x, y, seed) * 16;
    const a = 0.05 + noise2(x * 0.3, y * 0.3, seed) * 0.25;
    ctx.beginPath();
    ctx.fillStyle = spot;
    ctx.globalAlpha = a;
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function cloudTexture(seed: number): THREE.Texture {
  const c = makeCanvas(512, 256);
  const ctx = c.getContext("2d");
  if (!ctx) return flatTexture("rgba(255,255,255,0)");
  ctx.clearRect(0, 0, 512, 256);
  for (let i = 0; i < 300; i++) {
    const x = Math.random() * 512, y = Math.random() * 256;
    const r = 6 + noise2(x, y, seed) * 26;
    ctx.beginPath();
    ctx.fillStyle = "#ffffff";
    ctx.globalAlpha = 0.04 + noise2(x * 0.2, y * 0.2, seed) * 0.12;
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ---------- Spiral galaxy (geometry built imperatively — robust) ---------- */
function Galaxy() {
  const ref = useRef<THREE.Points>(null);

  // Build the BufferGeometry in code rather than via <bufferAttribute args=…>,
  // which is version-fragile in R3F and was failing silently.
  const geometry = useMemo(() => {
    const COUNT = 9000, ARMS = 4, RADIUS = 9, SPIN = 1.1, RANDOMNESS = 0.5, RAND_POWER = 2.6;
    const inside = new THREE.Color("#a99bff");
    const outside = new THREE.Color("#22d3ee");
    const pos = new Float32Array(COUNT * 3);
    const col = new Float32Array(COUNT * 3);
    for (let i = 0; i < COUNT; i++) {
      const i3 = i * 3;
      const radius = Math.pow(Math.random(), 0.7) * RADIUS;
      const armAngle = ((i % ARMS) / ARMS) * Math.PI * 2;
      const spinAngle = radius * SPIN;
      const rx = Math.pow(Math.random(), RAND_POWER) * (Math.random() < 0.5 ? 1 : -1) * RANDOMNESS * radius;
      const ry = Math.pow(Math.random(), RAND_POWER) * (Math.random() < 0.5 ? 1 : -1) * RANDOMNESS * radius * 0.4;
      const rz = Math.pow(Math.random(), RAND_POWER) * (Math.random() < 0.5 ? 1 : -1) * RANDOMNESS * radius;
      pos[i3] = Math.cos(armAngle + spinAngle) * radius + rx;
      pos[i3 + 1] = ry;
      pos[i3 + 2] = Math.sin(armAngle + spinAngle) * radius + rz;
      const mixed = inside.clone().lerp(outside, radius / RADIUS);
      col[i3] = mixed.r; col[i3 + 1] = mixed.g; col[i3 + 2] = mixed.b;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return g;
  }, []);

  const material = useMemo(() => new THREE.PointsMaterial({
    size: 0.055, sizeAttenuation: true, depthWrite: false,
    vertexColors: true, transparent: true, opacity: 0.95,
    blending: THREE.AdditiveBlending,
  }), []);

  useFrame((_, dt) => { if (ref.current) ref.current.rotation.y += dt * 0.04; });

  return <points ref={ref} geometry={geometry} material={material} rotation={[Math.PI * 0.28, 0, 0]} />;
}

/* ---------- A textured, orbiting planet ---------- */
type PlanetKind = "gas" | "rocky" | "ice";
function Planet({
  radius, kind, glow, orbit, speed, tilt, startAngle, y = 0, ring, clouds, spin = 0.05,
}: {
  radius: number; kind: PlanetKind; glow: string; orbit: number; speed: number;
  tilt: number; startAngle: number; y?: number; ring?: string; clouds?: boolean; spin?: number;
}) {
  const group = useRef<THREE.Group>(null);
  const surface = useRef<THREE.Mesh>(null);
  const cloudRef = useRef<THREE.Mesh>(null);

  const tex = useMemo(() => {
    if (kind === "gas") return gasGiantTexture([
      [0, "#c9a27a"], [0.18, "#e7c9a0"], [0.32, "#b88a5e"], [0.5, "#ddb888"],
      [0.66, "#a9743f"], [0.8, "#e3c59a"], [0.92, "#9c6a3c"],
    ], 1.3);
    if (kind === "ice") return gasGiantTexture([
      [0, "#9fd8e6"], [0.25, "#cdeef5"], [0.5, "#7cc3d6"], [0.72, "#bfe8f1"], [0.9, "#6fb4c9"],
    ], 4.7);
    return rockyTexture("#b86a4a", "#7a3f2c", 2.9);
  }, [kind]);

  const cloudTex = useMemo(() => (clouds ? cloudTexture(3.3) : null), [clouds]);

  useFrame((state) => {
    const t = state.clock.elapsedTime * speed + startAngle;
    if (group.current) group.current.position.set(Math.cos(t) * orbit, y + Math.sin(t) * orbit * 0.25, Math.sin(t) * orbit);
    if (surface.current) surface.current.rotation.y += spin * 0.016;
    if (cloudRef.current) cloudRef.current.rotation.y += spin * 0.024;
  });

  return (
    <group ref={group}>
      <group rotation={[tilt, 0, 0]}>
        <mesh ref={surface}>
          <sphereGeometry args={[radius, 64, 64]} />
          <meshStandardMaterial map={tex} roughness={0.85} metalness={0.05} />
        </mesh>
        {clouds && cloudTex && (
          <mesh ref={cloudRef} scale={1.03}>
            <sphereGeometry args={[radius, 48, 48]} />
            <meshStandardMaterial map={cloudTex} transparent opacity={0.6} depthWrite={false} />
          </mesh>
        )}
        {ring && (
          <mesh rotation={[Math.PI / 2.1, 0, 0]}>
            <ringGeometry args={[radius * 1.5, radius * 2.3, 96]} />
            <meshBasicMaterial color={ring} transparent opacity={0.4} side={THREE.DoubleSide} />
          </mesh>
        )}
      </group>
      {/* atmosphere glow */}
      <mesh scale={1.25}>
        <sphereGeometry args={[radius, 32, 32]} />
        <meshBasicMaterial color={glow} transparent opacity={0.16} side={THREE.BackSide} />
      </mesh>
    </group>
  );
}

function Parallax({ children }: { children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame((state) => {
    if (ref.current) {
      ref.current.rotation.y = THREE.MathUtils.lerp(ref.current.rotation.y, state.pointer.x * 0.22, 0.03);
      ref.current.rotation.x = THREE.MathUtils.lerp(ref.current.rotation.x, -state.pointer.y * 0.13, 0.03);
    }
  });
  return <group ref={ref}>{children}</group>;
}

export default function Scene3D() {
  return (
    <div className="scene3d" aria-hidden>
      <Canvas camera={{ position: [0, 2.2, 11], fov: 55 }} dpr={[1, 1.8]} gl={{ antialias: true, alpha: true }}>
        <Suspense fallback={null}>
          <ambientLight intensity={0.55} />
          <pointLight position={[0, 0, 0]} intensity={2.2} color="#cbb8ff" distance={40} />
          <directionalLight position={[8, 5, 6]} intensity={1.1} color="#ffffff" />

          <Stars radius={70} depth={50} count={2600} factor={4} saturation={0} fade speed={0.6} />

          <Parallax>
            <Galaxy />
            {/* glowing galactic core */}
            <mesh><sphereGeometry args={[0.5, 32, 32]} /><meshBasicMaterial color="#e5deff" /></mesh>
            <mesh scale={2.6}><sphereGeometry args={[0.5, 24, 24]} /><meshBasicMaterial color="#8b7bff" transparent opacity={0.18} side={THREE.BackSide} /></mesh>

            {/* Live textured planets */}
            <Planet kind="gas"   radius={0.9}  glow="#e7c9a0" orbit={4.6} speed={0.16} tilt={0.35} startAngle={0}   ring="#d8b48a" clouds spin={0.6} />
            <Planet kind="ice"   radius={0.55} glow="#9fd8e6" orbit={6.6} speed={0.11} tilt={0.5}  startAngle={2.2} y={0.7} spin={0.4} />
            <Planet kind="rocky" radius={0.4}  glow="#e59b7a" orbit={8.2} speed={0.085} tilt={0.3} startAngle={4.1} y={-0.5} clouds spin={0.5} />
          </Parallax>
        </Suspense>
      </Canvas>
    </div>
  );
}
