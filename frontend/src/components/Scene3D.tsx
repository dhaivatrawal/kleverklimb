import { Canvas, useFrame } from "@react-three/fiber";
import { Float, MeshDistortMaterial, Icosahedron, Torus, Points, PointMaterial } from "@react-three/drei";
import { useRef, useMemo, Suspense } from "react";
import * as THREE from "three";

/**
 * Animated 3D background (WebGL via React Three Fiber).
 * Floating distorted shapes + a drifting particle field, in the brand palette.
 * Pointer-reactive, lazy-loaded, and purely decorative (aria-hidden).
 */

function Particles() {
  const ref = useRef<THREE.Points>(null);
  const positions = useMemo(() => {
    const n = 900;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 16;
      arr[i * 3 + 1] = (Math.random() - 0.5) * 12;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 10;
    }
    return arr;
  }, []);
  useFrame((_, dt) => {
    if (ref.current) {
      ref.current.rotation.y += dt * 0.03;
      ref.current.rotation.x += dt * 0.01;
    }
  });
  return (
    <Points ref={ref} positions={positions} stride={3} frustumCulled={false}>
      <PointMaterial transparent color="#8b7bff" size={0.035} sizeAttenuation depthWrite={false} opacity={0.7} />
    </Points>
  );
}

function FloatingShapes() {
  const group = useRef<THREE.Group>(null);
  useFrame((state) => {
    if (group.current) {
      // gentle pointer parallax
      group.current.rotation.y = THREE.MathUtils.lerp(group.current.rotation.y, state.pointer.x * 0.3, 0.03);
      group.current.rotation.x = THREE.MathUtils.lerp(group.current.rotation.x, -state.pointer.y * 0.2, 0.03);
    }
  });
  return (
    <group ref={group}>
      <Float speed={1.4} rotationIntensity={1.1} floatIntensity={1.6}>
        <Icosahedron args={[1.25, 1]} position={[-3, 1, -1]}>
          <MeshDistortMaterial color="#6d5efc" emissive="#3a2db0" emissiveIntensity={0.35} roughness={0.25} metalness={0.6} distort={0.35} speed={1.6} />
        </Icosahedron>
      </Float>

      <Float speed={1.1} rotationIntensity={0.8} floatIntensity={1.2}>
        <Icosahedron args={[0.9, 1]} position={[3.2, -1.2, -0.5]}>
          <MeshDistortMaterial color="#22d3ee" emissive="#0e7490" emissiveIntensity={0.3} roughness={0.2} metalness={0.7} distort={0.4} speed={2} />
        </Icosahedron>
      </Float>

      <Float speed={1.7} rotationIntensity={1.4} floatIntensity={1}>
        <Torus args={[0.7, 0.22, 24, 80]} position={[2.2, 1.8, -2]}>
          <meshStandardMaterial color="#9fe05a" emissive="#4d8f28" emissiveIntensity={0.25} roughness={0.3} metalness={0.5} />
        </Torus>
      </Float>

      <Float speed={1.2} rotationIntensity={0.6} floatIntensity={1.3}>
        <Icosahedron args={[0.5, 0]} position={[-2.4, -1.8, 0.5]}>
          <meshStandardMaterial color="#f472b6" emissive="#be185d" emissiveIntensity={0.25} roughness={0.35} metalness={0.5} flatShading />
        </Icosahedron>
      </Float>
    </group>
  );
}

export default function Scene3D() {
  return (
    <div className="scene3d" aria-hidden>
      <Canvas camera={{ position: [0, 0, 6], fov: 50 }} dpr={[1, 1.8]} gl={{ antialias: true, alpha: true }}>
        <Suspense fallback={null}>
          <ambientLight intensity={0.6} />
          <directionalLight position={[5, 5, 5]} intensity={1.1} />
          <pointLight position={[-5, -3, 2]} intensity={0.8} color="#6d5efc" />
          <FloatingShapes />
          <Particles />
        </Suspense>
      </Canvas>
    </div>
  );
}
