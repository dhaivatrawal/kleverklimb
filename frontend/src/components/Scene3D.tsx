import { Canvas, useFrame } from "@react-three/fiber";
import { Stars } from "@react-three/drei";
import { useRef, useMemo, Suspense } from "react";
import * as THREE from "three";

/**
 * Premium galaxy background (WebGL via React Three Fiber):
 *  - a generated spiral galaxy of thousands of coloured stars
 *  - a deep drei starfield
 *  - orbiting, self-rotating planets with soft atmosphere glow
 * Pointer-reactive, lazy-loaded, decorative (aria-hidden).
 */

/* ---------- Spiral galaxy particle system ---------- */
function Galaxy() {
  const ref = useRef<THREE.Points>(null);

  const { positions, colors } = useMemo(() => {
    const COUNT = 9000;
    const ARMS = 4;
    const RADIUS = 9;
    const SPIN = 1.1;
    const RANDOMNESS = 0.5;
    const RAND_POWER = 2.6;
    const inside = new THREE.Color("#a99bff");  // violet core
    const outside = new THREE.Color("#22d3ee");  // cyan edge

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
    return { positions: pos, colors: col };
  }, []);

  useFrame((_, dt) => {
    if (ref.current) ref.current.rotation.y += dt * 0.045;
  });

  return (
    <points ref={ref} rotation={[Math.PI * 0.28, 0, 0]}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-color" args={[colors, 3]} />
      </bufferGeometry>
      <pointsMaterial
        size={0.055}
        sizeAttenuation
        depthWrite={false}
        vertexColors
        transparent
        opacity={0.95}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

/* ---------- A shaded, orbiting planet with atmosphere glow ---------- */
function Planet({
  radius, color, emissive, orbit, speed, tilt, startAngle, y = 0, ring,
}: {
  radius: number; color: string; emissive: string; orbit: number; speed: number;
  tilt: number; startAngle: number; y?: number; ring?: boolean;
}) {
  const group = useRef<THREE.Group>(null);
  const mesh = useRef<THREE.Mesh>(null);
  useFrame((state) => {
    const t = state.clock.elapsedTime * speed + startAngle;
    if (group.current) group.current.position.set(Math.cos(t) * orbit, y + Math.sin(t) * orbit * 0.25, Math.sin(t) * orbit);
    if (mesh.current) mesh.current.rotation.y += 0.004;
  });
  return (
    <group ref={group}>
      <mesh ref={mesh} rotation={[tilt, 0, 0]}>
        <sphereGeometry args={[radius, 48, 48]} />
        <meshStandardMaterial color={color} emissive={emissive} emissiveIntensity={0.35} roughness={0.55} metalness={0.25} />
      </mesh>
      {/* atmosphere glow */}
      <mesh scale={1.22}>
        <sphereGeometry args={[radius, 32, 32]} />
        <meshBasicMaterial color={emissive} transparent opacity={0.14} side={THREE.BackSide} />
      </mesh>
      {ring && (
        <mesh rotation={[Math.PI / 2.1, 0, 0]}>
          <ringGeometry args={[radius * 1.5, radius * 2.2, 64]} />
          <meshBasicMaterial color={color} transparent opacity={0.35} side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
}

/* ---------- Pointer parallax wrapper ---------- */
function Parallax({ children }: { children: React.ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame((state) => {
    if (ref.current) {
      ref.current.rotation.y = THREE.MathUtils.lerp(ref.current.rotation.y, state.pointer.x * 0.25, 0.03);
      ref.current.rotation.x = THREE.MathUtils.lerp(ref.current.rotation.x, -state.pointer.y * 0.15, 0.03);
    }
  });
  return <group ref={ref}>{children}</group>;
}

export default function Scene3D() {
  return (
    <div className="scene3d" aria-hidden>
      <Canvas camera={{ position: [0, 2.2, 11], fov: 55 }} dpr={[1, 1.8]} gl={{ antialias: true, alpha: true }}>
        <Suspense fallback={null}>
          <ambientLight intensity={0.5} />
          <pointLight position={[0, 0, 0]} intensity={2.4} color="#a99bff" distance={30} />
          <directionalLight position={[6, 4, 6]} intensity={0.7} />

          <Stars radius={70} depth={50} count={2600} factor={4} saturation={0} fade speed={0.6} />

          <Parallax>
            <Galaxy />
            {/* glowing galactic core */}
            <mesh>
              <sphereGeometry args={[0.5, 32, 32]} />
              <meshBasicMaterial color="#d8d0ff" />
            </mesh>
            <mesh scale={2.4}>
              <sphereGeometry args={[0.5, 24, 24]} />
              <meshBasicMaterial color="#8b7bff" transparent opacity={0.18} side={THREE.BackSide} />
            </mesh>

            <Planet radius={0.7} color="#6d5efc" emissive="#3a2db0" orbit={4.2} speed={0.18} tilt={0.4} startAngle={0} ring />
            <Planet radius={0.45} color="#22d3ee" emissive="#0e7490" orbit={6.2} speed={0.12} tilt={0.2} startAngle={2.2} y={0.6} />
            <Planet radius={0.3} color="#f472b6" emissive="#be185d" orbit={7.8} speed={0.09} tilt={0.5} startAngle={4.1} y={-0.4} />
          </Parallax>
        </Suspense>
      </Canvas>
    </div>
  );
}
