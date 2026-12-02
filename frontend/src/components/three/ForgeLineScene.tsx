import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import { Bloom, EffectComposer, Vignette } from "@react-three/postprocessing";
import * as THREE from "three";

export const STAGE_POSITIONS = [-6.25, -3.75, -1.25, 1.25, 3.75, 6.25] as const;

interface ForgeLineSceneProps {
  activeStageIndex: number;
  isActive: boolean;
  onQualityDrop?: () => void;
}

function createShaBadgeTexture(shaText: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#12161A";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#E8863A";
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);
    ctx.fillStyle = "#ECE6DA";
    ctx.font = "600 24px 'Geist Mono', ui-monospace, SFMono-Regular, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(shaText, canvas.width / 2, canvas.height / 2 + 1);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

const BED_VERTEX_SHADER = `
  varying vec2 vWorldXZ;
  void main() {
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldXZ = worldPos.xz;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const BED_FRAGMENT_SHADER = `
  uniform float uNodeX;
  uniform float uTime;
  varying vec2 vWorldXZ;

  void main() {
    vec2 grid = abs(fract(vWorldXZ * 1.2 - 0.5) - 0.5) / fwidth(vWorldXZ * 1.2);
    float line = 1.0 - min(min(grid.x, grid.y), 1.0);

    float distToRail = abs(vWorldXZ.y);
    float railGlow = exp(-distToRail * 0.9);
    float distToNode = length(vWorldXZ - vec2(uNodeX, 0.0));
    float nodeGlow = exp(-distToNode * 0.65);

    vec3 base = vec3(0.043, 0.051, 0.059);
    vec3 lineColor = vec3(0.16, 0.19, 0.22);
    vec3 copper = vec3(0.91, 0.525, 0.227);

    float pulse = 0.85 + 0.15 * sin(uTime * 1.4 - distToNode * 1.2);
    vec3 col = mix(base, lineColor, line * 0.34);
    col += copper * nodeGlow * 0.18 * pulse;
    col += copper * railGlow * line * 0.09;

    float vignette = smoothstep(13.0, 3.5, length(vWorldXZ * vec2(0.75, 1.35)));
    gl_FragColor = vec4(col, vignette * 0.92);
  }
`;

function ForgePrecisionBed({ nodeXRef }: { nodeXRef: React.MutableRefObject<number> }) {
  const uniforms = useMemo(
    () => ({
      uNodeX: { value: STAGE_POSITIONS[0] },
      uTime: { value: 0 },
    }),
    [],
  );

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms,
        vertexShader: BED_VERTEX_SHADER,
        fragmentShader: BED_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
      }),
    [uniforms],
  );

  useEffect(() => {
    return () => {
      material.dispose();
    };
  }, [material]);

  useFrame(({ clock }) => {
    material.uniforms.uNodeX.value = nodeXRef.current;
    material.uniforms.uTime.value = clock.getElapsedTime();
  });

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.78, 0]} material={material}>
      <planeGeometry args={[24, 14]} />
    </mesh>
  );
}

function CommitNode({
  targetX,
  nodeXRef,
}: {
  targetX: number;
  nodeXRef: React.MutableRefObject<number>;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const icoRef = useRef<THREE.Mesh>(null);
  const wireRef = useRef<THREE.Mesh>(null);

  const shaTexture = useMemo(() => createShaBadgeTexture("sha:4f8a91c"), []);

  useEffect(() => {
    return () => {
      shaTexture.dispose();
    };
  }, [shaTexture]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const current = nodeXRef.current;
    const next = THREE.MathUtils.damp(current, targetX, 3.6, dt);
    nodeXRef.current = next;

    if (groupRef.current) {
      groupRef.current.position.x = next;
      groupRef.current.position.y = Math.sin(state.clock.elapsedTime * 1.4) * 0.04;
    }
    if (icoRef.current) {
      icoRef.current.rotation.y += dt * 0.55;
      icoRef.current.rotation.x += dt * 0.25;
    }
    if (wireRef.current) {
      wireRef.current.rotation.y -= dt * 0.35;
    }
  });

  return (
    <group ref={groupRef} position={[targetX, 0, 0]}>
      <pointLight color="#E8863A" intensity={2.1} distance={4.5} decay={2} />

      <mesh ref={icoRef}>
        <icosahedronGeometry args={[0.34, 0]} />
        <meshStandardMaterial
          color="#262C33"
          metalness={0.82}
          roughness={0.28}
          emissive="#CC7229"
          emissiveIntensity={0.42}
        />
      </mesh>

      <mesh ref={wireRef}>
        <icosahedronGeometry args={[0.42, 0]} />
        <meshStandardMaterial
          color="#E8863A"
          emissive="#E8863A"
          emissiveIntensity={0.85}
          wireframe
        />
      </mesh>

      {/* Monospace SHA texture badge above commit node */}
      <mesh position={[0, 0.68, 0.08]}>
        <planeGeometry args={[1.08, 0.27]} />
        <meshBasicMaterial map={shaTexture} toneMapped={false} />
      </mesh>
    </group>
  );
}

function BoxEdgeOutline({
  size,
  color,
}: {
  size: [number, number, number];
  color: string;
}) {
  const [w, h, d] = size;
  const geometry = useMemo(() => {
    const box = new THREE.BoxGeometry(w, h, d);
    const edges = new THREE.EdgesGeometry(box);
    box.dispose();
    return edges;
  }, [w, h, d]);

  useEffect(() => {
    return () => {
      geometry.dispose();
    };
  }, [geometry]);

  return (
    <lineSegments geometry={geometry}>
      <lineBasicMaterial color={color} />
    </lineSegments>
  );
}

function SandboxChamber({
  x,
  isActive,
  isPassed,
}: {
  x: number;
  isActive: boolean;
  isPassed: boolean;
}) {
  const testRefs = useRef<Array<THREE.Mesh | null>>([]);
  const enterTimeRef = useRef<number | null>(null);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (isActive || isPassed) {
      if (enterTimeRef.current === null) {
        enterTimeRef.current = t;
      }
      const elapsed = isPassed ? 10 : t - enterTimeRef.current;
      testRefs.current.forEach((mesh, idx) => {
        if (!mesh) return;
        const lit = elapsed > idx * 0.32;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        mat.emissiveIntensity = THREE.MathUtils.lerp(mat.emissiveIntensity, lit ? 1.45 : 0.08, 0.14);
        mat.color.set(lit ? "#4FB89A" : "#2D3640");
      });
    } else {
      enterTimeRef.current = null;
      testRefs.current.forEach((mesh) => {
        if (!mesh) return;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        mat.emissiveIntensity = THREE.MathUtils.lerp(mat.emissiveIntensity, 0.06, 0.14);
        mat.color.set("#2D3640");
      });
    }
  });

  const frameEmissive = isActive ? "#4FB89A" : "#181D22";

  return (
    <group position={[x, 0, 0]}>
      {/* Glass isolation container */}
      <mesh>
        <boxGeometry args={[1.55, 1.55, 1.55]} />
        <meshPhysicalMaterial
          color="#8FA3B8"
          transparent
          opacity={0.2}
          roughness={0.08}
          metalness={0.25}
          clearcoat={0.6}
          clearcoatRoughness={0.12}
          depthWrite={false}
        />
      </mesh>

      {/* Container frame edges */}
      <BoxEdgeOutline
        size={[1.56, 1.56, 1.56]}
        color={isActive || isPassed ? "#4FB89A" : "#56616C"}
      />

      {/* Top/Bottom brushed seal plates */}
      <mesh position={[0, 0.82, 0]}>
        <boxGeometry args={[1.64, 0.08, 1.64]} />
        <meshStandardMaterial
          color="#1D2329"
          metalness={0.88}
          roughness={0.3}
          emissive={frameEmissive}
          emissiveIntensity={isActive ? 0.35 : 0}
        />
      </mesh>
      <mesh position={[0, -0.72, 0]}>
        <boxGeometry args={[1.64, 0.08, 1.64]} />
        <meshStandardMaterial color="#181D22" metalness={0.88} roughness={0.36} />
      </mesh>

      {/* Four internal test verification nodes */}
      {[-0.42, -0.14, 0.14, 0.42].map((offsetX, idx) => (
        <mesh
          key={offsetX}
          ref={(el) => {
            testRefs.current[idx] = el;
          }}
          position={[offsetX, -0.52, 0.48]}
        >
          <sphereGeometry args={[0.075, 16, 16]} />
          <meshStandardMaterial
            color="#2D3640"
            emissive="#4FB89A"
            emissiveIntensity={0.06}
            roughness={0.25}
          />
        </mesh>
      ))}
    </group>
  );
}

function ExportPackageStation({ x, isActive }: { x: number; isActive: boolean }) {
  const packageRef = useRef<THREE.Group>(null);

  useFrame((_, delta) => {
    if (!packageRef.current) return;
    const dt = Math.min(delta, 0.05);
    const targetZ = isActive ? 0.48 : 0.0;
    const targetY = isActive ? 0.08 : -0.18;
    packageRef.current.position.z = THREE.MathUtils.damp(packageRef.current.position.z, targetZ, 4, dt);
    packageRef.current.position.y = THREE.MathUtils.damp(packageRef.current.position.y, targetY, 4, dt);
    packageRef.current.rotation.y = THREE.MathUtils.damp(
      packageRef.current.rotation.y,
      isActive ? 0.38 : 0.1,
      3.5,
      dt,
    );
  });

  return (
    <group position={[x, 0, 0]}>
      {/* Export housing */}
      <mesh>
        <boxGeometry args={[1.38, 1.38, 1.38]} />
        <meshStandardMaterial
          color="#1A2026"
          transparent
          opacity={0.24}
          roughness={0.18}
          metalness={0.65}
          depthWrite={false}
        />
      </mesh>
      <BoxEdgeOutline size={[1.39, 1.39, 1.39]} color={isActive ? "#E8863A" : "#444D56"} />

      {/* Sealed package that emerges when Export stage is active */}
      <group ref={packageRef} position={[0, -0.18, 0]}>
        <mesh>
          <boxGeometry args={[0.62, 0.62, 0.62]} />
          <meshStandardMaterial color="#20262C" metalness={0.78} roughness={0.32} />
        </mesh>
        {/* Copper seal strap */}
        <mesh>
          <boxGeometry args={[0.65, 0.1, 0.65]} />
          <meshStandardMaterial
            color="#E8863A"
            emissive="#CC7229"
            emissiveIntensity={isActive ? 0.95 : 0.2}
            metalness={0.5}
            roughness={0.28}
          />
        </mesh>
        {/* Verified seal top medallion */}
        <mesh position={[0, 0.32, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.08, 0.16, 24]} />
          <meshStandardMaterial
            color="#4FB89A"
            emissive="#4FB89A"
            emissiveIntensity={isActive ? 1.3 : 0.2}
          />
        </mesh>
      </group>
    </group>
  );
}

function StageChamber({
  index,
  x,
  isActive,
  isPassed,
}: {
  index: number;
  x: number;
  isActive: boolean;
  isPassed: boolean;
}) {
  const innerRef = useRef<THREE.Mesh>(null);
  const edgeColor = isActive ? "#E8863A" : isPassed ? "#4FB89A" : "#454E58";

  useFrame((_, delta) => {
    if (innerRef.current) {
      innerRef.current.rotation.y += Math.min(delta, 0.05) * (isActive ? 0.55 : 0.16);
    }
  });

  if (index === 4) {
    return <SandboxChamber x={x} isActive={isActive} isPassed={isPassed} />;
  }
  if (index === 5) {
    return <ExportPackageStation x={x} isActive={isActive} />;
  }

  return (
    <group position={[x, 0, 0]}>
      {/* Outer translucent stage housing */}
      <mesh>
        <boxGeometry args={[1.32, 1.32, 1.32]} />
        <meshPhysicalMaterial
          color="#6C7A89"
          transparent
          opacity={isActive ? 0.18 : 0.11}
          roughness={0.14}
          metalness={0.22}
          depthWrite={false}
        />
      </mesh>
      <BoxEdgeOutline size={[1.33, 1.33, 1.33]} color={edgeColor} />

      {/* Stage-specific geometric tooling */}
      {index === 0 ? (
        <mesh ref={innerRef} rotation={[0, 0, Math.PI / 4]}>
          <torusGeometry args={[0.48, 0.025, 10, 32]} />
          <meshStandardMaterial
            color="#E8863A"
            emissive="#E8863A"
            emissiveIntensity={isActive ? 0.8 : 0.15}
            metalness={0.7}
            roughness={0.3}
          />
        </mesh>
      ) : null}

      {index === 1 ? (
        <mesh ref={innerRef}>
          <octahedronGeometry args={[0.46, 1]} />
          <meshStandardMaterial
            color={isActive ? "#E8863A" : "#8FA3B8"}
            emissive={isActive ? "#CC7229" : "#222B35"}
            emissiveIntensity={isActive ? 0.7 : 0.1}
            wireframe
          />
        </mesh>
      ) : null}

      {index === 2 ? (
        <group>
          {[-0.2, 0, 0.2].map((yOffset) => (
            <mesh key={yOffset} position={[0, yOffset, -0.35]}>
              <boxGeometry args={[0.82, 0.04, 0.25]} />
              <meshStandardMaterial
                color="#232930"
                emissive={isActive ? "#E8863A" : "#000000"}
                emissiveIntensity={isActive ? 0.35 : 0}
                metalness={0.75}
                roughness={0.3}
              />
            </mesh>
          ))}
        </group>
      ) : null}

      {index === 3 ? (
        <group>
          <mesh position={[-0.25, 0, -0.4]}>
            <boxGeometry args={[0.14, 0.92, 0.08]} />
            <meshStandardMaterial color="#E5604D" emissive="#E5604D" emissiveIntensity={isActive ? 0.45 : 0.1} />
          </mesh>
          <mesh position={[0.25, 0, -0.4]}>
            <boxGeometry args={[0.14, 0.92, 0.08]} />
            <meshStandardMaterial color="#4FB89A" emissive="#4FB89A" emissiveIntensity={isActive ? 0.65 : 0.15} />
          </mesh>
        </group>
      ) : null}
    </group>
  );
}

function RailInfrastructure({ activeStageIndex }: { activeStageIndex: number }) {
  const activeLength = Math.max(0.4, STAGE_POSITIONS[activeStageIndex] - STAGE_POSITIONS[0] + 1.4);
  const activeCenterX = STAGE_POSITIONS[0] - 0.7 + activeLength / 2;

  return (
    <group>
      {/* Main brushed dark metal rail bed */}
      <mesh position={[0, -0.72, 0]}>
        <boxGeometry args={[15.8, 0.1, 0.62]} />
        <meshStandardMaterial color="#181D22" metalness={0.88} roughness={0.35} />
      </mesh>

      {/* Twin precision guide rails */}
      {[-0.22, 0.22].map((zOffset) => (
        <mesh key={zOffset} position={[0, -0.63, zOffset]}>
          <boxGeometry args={[15.6, 0.045, 0.05]} />
          <meshStandardMaterial color="#4A545F" metalness={0.92} roughness={0.22} />
        </mesh>
      ))}

      {/* Active molten copper energy trace */}
      <mesh position={[activeCenterX, -0.62, 0]}>
        <boxGeometry args={[activeLength, 0.025, 0.06]} />
        <meshStandardMaterial
          color="#E8863A"
          emissive="#E8863A"
          emissiveIntensity={1.15}
          toneMapped={false}
        />
      </mesh>

      {/* Cross sleepers */}
      {STAGE_POSITIONS.map((x) => (
        <mesh key={x} position={[x, -0.75, 0]}>
          <boxGeometry args={[0.24, 0.08, 1.72]} />
          <meshStandardMaterial color="#232930" metalness={0.85} roughness={0.4} />
        </mesh>
      ))}
    </group>
  );
}

function CameraRig({ activeStageIndex }: { activeStageIndex: number }) {
  const { camera, pointer, size } = useThree();
  const isWideDesktop = size.width >= 960;
  const xShift = isWideDesktop ? 2.55 : 0;
  const lookTargetRef = useRef(new THREE.Vector3(STAGE_POSITIONS[0] - xShift, 0.0, 0));

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const stageX = STAGE_POSITIONS[activeStageIndex] ?? 0;

    // On desktop, position camera left of the active stage so the node and rail sit cleanly
    // in the right half of the viewport, clear of the editorial headline column.
    const camOffset = isWideDesktop ? 2.85 : 0;
    const lookOffset = isWideDesktop ? 2.45 : 0;
    const baseCamX = stageX - camOffset;
    const parallaxX = pointer.x * 0.24;
    const parallaxY = pointer.y * 0.14;
    const driftX = Math.sin(state.clock.elapsedTime * 0.22) * 0.12;

    camera.position.x = THREE.MathUtils.damp(camera.position.x, baseCamX + parallaxX + driftX, 2.4, dt);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, 1.65 + parallaxY, 2.4, dt);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, isWideDesktop ? 7.4 : 6.4, 2.4, dt);

    const desiredLookX = stageX - lookOffset;
    lookTargetRef.current.x = THREE.MathUtils.damp(lookTargetRef.current.x, desiredLookX, 2.6, dt);
    camera.lookAt(lookTargetRef.current);
  });

  return null;
}

function AmbientMotes({ activeStageIndex }: { activeStageIndex: number }) {
  const pointsRef = useRef<THREE.Points>(null);

  const positions = useMemo(() => {
    const count = 140;
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i += 1) {
      // Deterministic quasi-random distribution along the forge rail corridor
      const u = ((i * 73) % 140) / 140;
      const v = ((i * 41) % 100) / 100;
      const w = ((i * 97) % 100) / 100;
      arr[i * 3] = (u - 0.5) * 18.0;
      arr[i * 3 + 1] = -0.45 + v * 3.2;
      arr[i * 3 + 2] = (w - 0.5) * 5.6;
    }
    return arr;
  }, []);

  useFrame((state) => {
    if (!pointsRef.current) return;
    const t = state.clock.elapsedTime;
    pointsRef.current.position.y = Math.sin(t * 0.35) * 0.08;
    pointsRef.current.position.x = (STAGE_POSITIONS[activeStageIndex] ?? 0) * 0.08;
  });

  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute
          attach="attributes-position"
          count={positions.length / 3}
          array={positions}
          itemSize={3}
        />
      </bufferGeometry>
      <pointsMaterial
        color="#E8863A"
        size={0.036}
        transparent
        opacity={0.42}
        depthWrite={false}
        sizeAttenuation
      />
    </points>
  );
}

function VolumetricStageHaze({ x }: { x: number }) {
  const coneRef = useRef<THREE.Mesh>(null);
  const targetXRef = useRef(x);
  targetXRef.current = x;

  useFrame(({ clock }, delta) => {
    if (!coneRef.current) return;
    const dt = Math.min(delta, 0.05);
    coneRef.current.position.x = THREE.MathUtils.damp(
      coneRef.current.position.x,
      targetXRef.current,
      3.5,
      dt,
    );
    const mat = coneRef.current.material as THREE.MeshBasicMaterial;
    mat.opacity = 0.075 + Math.sin(clock.elapsedTime * 1.4) * 0.015;
  });

  return (
    <mesh ref={coneRef} position={[x, 1.35, 0]}>
      <cylinderGeometry args={[0.38, 1.48, 4.2, 28, 1, true]} />
      <meshBasicMaterial
        color="#E8863A"
        transparent
        opacity={0.08}
        depthWrite={false}
        side={THREE.DoubleSide}
        blending={THREE.AdditiveBlending}
      />
    </mesh>
  );
}

export function ForgeLineScene({
  activeStageIndex,
  onQualityDrop,
}: ForgeLineSceneProps) {
  const clampedStage = Math.max(0, Math.min(STAGE_POSITIONS.length - 1, activeStageIndex));
  const nodeXRef = useRef<number>(STAGE_POSITIONS[clampedStage]);

  return (
    <>
      <color attach="background" args={["#0B0D0F"]} />
      <fog attach="fog" args={["#0B0D0F", 8.5, 20]} />

      <ambientLight intensity={0.46} color="#C9D1D9" />
      <directionalLight position={[6, 8, 6]} intensity={1.45} color="#ECE6DA" />
      <directionalLight position={[-7, 4, -4]} intensity={0.72} color="#8FA3B8" />
      <pointLight position={[STAGE_POSITIONS[clampedStage], 2.2, 2.5]} intensity={2.0} color="#E8863A" distance={8} />

      <PerformanceMonitor
        onDecline={() => {
          onQualityDrop?.();
        }}
      />

      <CameraRig activeStageIndex={clampedStage} />
      <ForgePrecisionBed nodeXRef={nodeXRef} />
      <AmbientMotes activeStageIndex={clampedStage} />
      <VolumetricStageHaze x={STAGE_POSITIONS[clampedStage]} />
      <RailInfrastructure activeStageIndex={clampedStage} />
      <CommitNode targetX={STAGE_POSITIONS[clampedStage]} nodeXRef={nodeXRef} />

      {STAGE_POSITIONS.map((x, idx) => (
        <StageChamber
          key={x}
          index={idx}
          x={x}
          isActive={idx === clampedStage}
          isPassed={idx < clampedStage}
        />
      ))}

      <EffectComposer multisampling={0}>
        <Bloom luminanceThreshold={0.78} intensity={0.48} mipmapBlur />
        <Vignette offset={0.28} darkness={0.55} />
      </EffectComposer>
    </>
  );
}
