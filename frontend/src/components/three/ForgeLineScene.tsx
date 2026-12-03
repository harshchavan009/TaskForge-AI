import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import { Bloom, EffectComposer, Vignette } from "@react-three/postprocessing";
import * as THREE from "three";

export const STAGE_POSITIONS = [-5.5, -3.3, -1.1, 1.1, 3.3, 5.5] as const;

interface ForgeLineSceneProps {
  activeStageIndex: number;
  isActive: boolean;
  variant?: "hero" | "ambient";
  theme?: "dark" | "light";
  onQualityDrop?: () => void;
}

function createShaBadgeTexture(shaText: string, isLight: boolean): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = isLight ? "#FAF6EC" : "#12161B";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = isLight ? "#A8470F" : "#F08A3C";
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, canvas.width - 4, canvas.height - 4);
    ctx.fillStyle = isLight ? "#1B1610" : "#F1E9DA";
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
  uniform vec3 uBase;
  uniform vec3 uLine;
  uniform vec3 uAccent;
  varying vec2 vWorldXZ;

  void main() {
    vec2 grid = abs(fract(vWorldXZ * 1.15 - 0.5) - 0.5) / fwidth(vWorldXZ * 1.15);
    float line = 1.0 - min(min(grid.x, grid.y), 1.0);

    float distToRail = abs(vWorldXZ.y);
    float railGlow = exp(-distToRail * 1.15);
    float distToNode = length(vWorldXZ - vec2(uNodeX, 0.0));
    float nodeGlow = exp(-distToNode * 0.85);

    float pulse = 0.88 + 0.12 * sin(uTime * 1.4 - distToNode * 1.2);
    vec3 col = mix(uBase, uLine, line * 0.34);
    col = mix(col, uAccent, clamp((nodeGlow * 0.14 * pulse) + (railGlow * line * 0.08), 0.0, 0.5));

    float vignette = smoothstep(13.5, 3.8, length(vWorldXZ * vec2(0.74, 1.32)));
    gl_FragColor = vec4(col, vignette * 0.94);
  }
`;

function ForgePrecisionBed({
  nodeXRef,
  isLight,
}: {
  nodeXRef: React.MutableRefObject<number>;
  isLight: boolean;
}) {
  const uniforms = useMemo(
    () => ({
      uNodeX: { value: STAGE_POSITIONS[0] },
      uTime: { value: 0 },
      uBase: { value: new THREE.Vector3(0.043, 0.051, 0.063) },
      uLine: { value: new THREE.Vector3(0.16, 0.19, 0.23) },
      uAccent: { value: new THREE.Vector3(0.941, 0.541, 0.235) },
    }),
    [],
  );

  useEffect(() => {
    if (isLight) {
      uniforms.uBase.value.set(0.949, 0.925, 0.878);
      uniforms.uLine.value.set(0.76, 0.70, 0.60);
      uniforms.uAccent.value.set(0.659, 0.278, 0.059);
    } else {
      uniforms.uBase.value.set(0.043, 0.051, 0.063);
      uniforms.uLine.value.set(0.16, 0.19, 0.23);
      uniforms.uAccent.value.set(0.941, 0.541, 0.235);
    }
  }, [isLight, uniforms]);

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
  showShaBadge,
  isLight,
}: {
  targetX: number;
  nodeXRef: React.MutableRefObject<number>;
  showShaBadge: boolean;
  isLight: boolean;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const icoRef = useRef<THREE.Mesh>(null);
  const wireRef = useRef<THREE.Mesh>(null);

  const shaTexture = useMemo(() => createShaBadgeTexture("sha:4f8a91c", isLight), [isLight]);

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
        <icosahedronGeometry args={[0.32, 0]} />
        <meshStandardMaterial
          color={isLight ? "#7E6747" : "#262C33"}
          metalness={isLight ? 0.68 : 0.82}
          roughness={0.28}
          emissive={isLight ? "#8F3A09" : "#CC7229"}
          emissiveIntensity={isLight ? 0.16 : 0.42}
        />
      </mesh>

      <mesh ref={wireRef}>
        <icosahedronGeometry args={[0.40, 0]} />
        <meshStandardMaterial
          color={isLight ? "#A8470F" : "#F08A3C"}
          emissive={isLight ? "#A8470F" : "#F08A3C"}
          emissiveIntensity={isLight ? 0.28 : 0.78}
          wireframe
        />
      </mesh>

      {/* Monospace SHA texture badge shown exclusively on the Hero stage rail */}
      {showShaBadge ? (
        <mesh position={[0, 0.68, 0.08]}>
          <planeGeometry args={[1.08, 0.27]} />
          <meshBasicMaterial map={shaTexture} toneMapped={false} />
        </mesh>
      ) : null}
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
  isLight,
}: {
  x: number;
  isActive: boolean;
  isPassed: boolean;
  isLight: boolean;
}) {
  const testRefs = useRef<Array<THREE.Mesh | null>>([]);
  const enterTimeRef = useRef<number | null>(null);
  const idleBeadColor = isLight ? "#C8BCA8" : "#2D3640";
  const passBeadColor = isLight ? "#1D6B50" : "#5CC7A5";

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
        mat.emissiveIntensity = THREE.MathUtils.lerp(mat.emissiveIntensity, lit ? (isLight ? 0.65 : 1.45) : 0.08, 0.14);
        mat.color.set(lit ? passBeadColor : idleBeadColor);
      });
    } else {
      enterTimeRef.current = null;
      testRefs.current.forEach((mesh) => {
        if (!mesh) return;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        mat.emissiveIntensity = THREE.MathUtils.lerp(mat.emissiveIntensity, 0.06, 0.14);
        mat.color.set(idleBeadColor);
      });
    }
  });

  const frameEmissive = isActive ? passBeadColor : isLight ? "#D8CEBC" : "#181D22";

  return (
    <group position={[x, 0, 0]}>
      {/* Larger, high-clarity glass isolation container */}
      <mesh>
        <boxGeometry args={[1.74, 1.74, 1.74]} />
        <meshPhysicalMaterial
          color={isLight ? "#FDF9F0" : "#8FA3B8"}
          transparent
          opacity={isLight ? 0.28 : 0.22}
          roughness={0.08}
          metalness={isLight ? 0.08 : 0.24}
          clearcoat={0.75}
          clearcoatRoughness={0.1}
          depthWrite={false}
        />
      </mesh>

      {/* Container frame edges */}
      <BoxEdgeOutline
        size={[1.75, 1.75, 1.75]}
        color={isActive || isPassed ? passBeadColor : isLight ? "#9C8464" : "#56616C"}
      />

      {/* Top/Bottom brushed seal plates */}
      <mesh position={[0, 0.91, 0]}>
        <boxGeometry args={[1.84, 0.09, 1.84]} />
        <meshStandardMaterial
          color={isLight ? "#D8CCB6" : "#1D2329"}
          metalness={isLight ? 0.48 : 0.88}
          roughness={isLight ? 0.34 : 0.3}
          emissive={frameEmissive}
          emissiveIntensity={isActive ? 0.35 : 0}
        />
      </mesh>
      <mesh position={[0, -0.82, 0]}>
        <boxGeometry args={[1.84, 0.09, 1.84]} />
        <meshStandardMaterial
          color={isLight ? "#CFC2AA" : "#181D22"}
          metalness={isLight ? 0.48 : 0.88}
          roughness={isLight ? 0.36 : 0.36}
        />
      </mesh>

      {/* Four internal test verification nodes */}
      {[-0.46, -0.15, 0.15, 0.46].map((offsetX, idx) => (
        <mesh
          key={offsetX}
          ref={(el) => {
            testRefs.current[idx] = el;
          }}
          position={[offsetX, -0.58, 0.54]}
        >
          <sphereGeometry args={[0.085, 16, 16]} />
          <meshStandardMaterial
            color={idleBeadColor}
            emissive={passBeadColor}
            emissiveIntensity={0.06}
            roughness={0.25}
          />
        </mesh>
      ))}
    </group>
  );
}

function ExportPackageStation({
  x,
  isActive,
  isLight,
}: {
  x: number;
  isActive: boolean;
  isLight: boolean;
}) {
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
        <boxGeometry args={[1.48, 1.48, 1.48]} />
        <meshStandardMaterial
          color={isLight ? "#FAF6EC" : "#1A2026"}
          transparent
          opacity={0.24}
          roughness={0.18}
          metalness={isLight ? 0.12 : 0.65}
          depthWrite={false}
        />
      </mesh>
      <BoxEdgeOutline
        size={[1.49, 1.49, 1.49]}
        color={isActive ? (isLight ? "#A8470F" : "#E2B96E") : isLight ? "#A59277" : "#444D56"}
      />

      {/* Sealed package that emerges when Export stage is active */}
      <group ref={packageRef} position={[0, -0.18, 0]}>
        <mesh>
          <boxGeometry args={[0.66, 0.66, 0.66]} />
          <meshStandardMaterial
            color={isLight ? "#5E4F3D" : "#20262C"}
            metalness={isLight ? 0.45 : 0.78}
            roughness={0.32}
          />
        </mesh>
        {/* Champagne Gold / Bronze seal strap */}
        <mesh>
          <boxGeometry args={[0.69, 0.11, 0.69]} />
          <meshStandardMaterial
            color={isLight ? "#A8470F" : "#E2B96E"}
            emissive={isLight ? "#8F3A09" : "#CCA052"}
            emissiveIntensity={isActive ? 0.85 : 0.2}
            metalness={0.5}
            roughness={0.28}
          />
        </mesh>
        {/* Verified seal top medallion */}
        <mesh position={[0, 0.34, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.08, 0.16, 24]} />
          <meshStandardMaterial
            color={isLight ? "#1D6B50" : "#5CC7A5"}
            emissive={isLight ? "#1D6B50" : "#5CC7A5"}
            emissiveIntensity={isActive ? 1.1 : 0.2}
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
  isLight,
}: {
  index: number;
  x: number;
  isActive: boolean;
  isPassed: boolean;
  isLight: boolean;
}) {
  const innerRef = useRef<THREE.Mesh>(null);
  const edgeColor = isActive
    ? isLight
      ? "#A8470F"
      : "#E2B96E"
    : isPassed
      ? isLight
        ? "#1D6B50"
        : "#5CC7A5"
      : isLight
        ? "#A28E72"
        : "#454E58";

  useFrame((_, delta) => {
    if (innerRef.current) {
      innerRef.current.rotation.y += Math.min(delta, 0.05) * (isActive ? 0.55 : 0.16);
    }
  });

  if (index === 4) {
    return <SandboxChamber x={x} isActive={isActive} isPassed={isPassed} isLight={isLight} />;
  }
  if (index === 5) {
    return <ExportPackageStation x={x} isActive={isActive} isLight={isLight} />;
  }

  return (
    <group position={[x, 0, 0]}>
      {/* Outer translucent stage housing */}
      <mesh>
        <boxGeometry args={[1.42, 1.42, 1.42]} />
        <meshPhysicalMaterial
          color={isLight ? "#FCF8EF" : "#6C7A89"}
          transparent
          opacity={isLight ? (isActive ? 0.28 : 0.18) : isActive ? 0.18 : 0.11}
          roughness={0.14}
          metalness={isLight ? 0.06 : 0.22}
          depthWrite={false}
        />
      </mesh>
      <BoxEdgeOutline size={[1.43, 1.43, 1.43]} color={edgeColor} />

      {/* Stage-specific geometric tooling */}
      {index === 0 ? (
        <mesh ref={innerRef} rotation={[0, 0, Math.PI / 4]}>
          <torusGeometry args={[0.5, 0.028, 10, 32]} />
          <meshStandardMaterial
            color={isLight ? "#A8470F" : "#E2B96E"}
            emissive={isLight ? "#8F3A09" : "#E2B96E"}
            emissiveIntensity={isActive ? (isLight ? 0.35 : 0.8) : 0.12}
            metalness={0.7}
            roughness={0.28}
          />
        </mesh>
      ) : null}

      {index === 1 ? (
        <mesh ref={innerRef}>
          <octahedronGeometry args={[0.48, 1]} />
          <meshStandardMaterial
            color={isActive ? (isLight ? "#A8470F" : "#E2B96E") : isLight ? "#7A6A56" : "#8FA3B8"}
            emissive={isActive ? (isLight ? "#8F3A09" : "#CC7229") : isLight ? "#C5B7A3" : "#222B35"}
            emissiveIntensity={isActive ? 0.5 : 0.08}
            wireframe
          />
        </mesh>
      ) : null}

      {index === 2 ? (
        <group>
          {[-0.2, 0, 0.2].map((yOffset) => (
            <mesh key={yOffset} position={[0, yOffset, -0.35]}>
              <boxGeometry args={[0.86, 0.045, 0.26]} />
              <meshStandardMaterial
                color={isLight ? "#8C7B65" : "#232930"}
                emissive={isActive ? (isLight ? "#A8470F" : "#E2B96E") : "#000000"}
                emissiveIntensity={isActive ? 0.32 : 0}
                metalness={0.65}
                roughness={0.3}
              />
            </mesh>
          ))}
        </group>
      ) : null}

      {index === 3 ? (
        <group>
          <mesh position={[-0.25, 0, -0.4]}>
            <boxGeometry args={[0.14, 0.96, 0.08]} />
            <meshStandardMaterial color={isLight ? "#B3321F" : "#F2725E"} emissive={isLight ? "#B3321F" : "#F2725E"} emissiveIntensity={isActive ? 0.45 : 0.1} />
          </mesh>
          <mesh position={[0.25, 0, -0.4]}>
            <boxGeometry args={[0.14, 0.96, 0.08]} />
            <meshStandardMaterial color={isLight ? "#1D6B50" : "#5CC7A5"} emissive={isLight ? "#1D6B50" : "#5CC7A5"} emissiveIntensity={isActive ? 0.65 : 0.15} />
          </mesh>
        </group>
      ) : null}
    </group>
  );
}

function RailInfrastructure({
  activeStageIndex,
  isLight,
}: {
  activeStageIndex: number;
  isLight: boolean;
}) {
  const activeLength = Math.max(0.4, STAGE_POSITIONS[activeStageIndex] - STAGE_POSITIONS[0] + 1.4);
  const activeCenterX = STAGE_POSITIONS[0] - 0.7 + activeLength / 2;

  return (
    <group>
      {/* Main brushed metal rail bed */}
      <mesh position={[0, -0.78, 0]}>
        <boxGeometry args={[14.2, 0.1, 0.66]} />
        <meshStandardMaterial
          color={isLight ? "#DFD4BE" : "#181D22"}
          metalness={isLight ? 0.38 : 0.88}
          roughness={isLight ? 0.42 : 0.35}
        />
      </mesh>

      {/* Twin precision guide rails */}
      {[-0.22, 0.22].map((zOffset) => (
        <mesh key={zOffset} position={[0, -0.69, zOffset]}>
          <boxGeometry args={[14.0, 0.045, 0.05]} />
          <meshStandardMaterial
            color={isLight ? "#A58A62" : "#4A545F"}
            metalness={isLight ? 0.72 : 0.92}
            roughness={0.22}
          />
        </mesh>
      ))}

      {/* Active molten ember / bronze energy trace */}
      <mesh position={[activeCenterX, -0.68, 0]}>
        <boxGeometry args={[activeLength, 0.028, 0.06]} />
        <meshStandardMaterial
          color={isLight ? "#A8470F" : "#E2B96E"}
          emissive={isLight ? "#A8470F" : "#F08A3C"}
          emissiveIntensity={isLight ? 0.55 : 1.15}
          toneMapped={false}
        />
      </mesh>

      {/* Cross sleepers */}
      {STAGE_POSITIONS.map((x) => (
        <mesh key={x} position={[x, -0.81, 0]}>
          <boxGeometry args={[0.26, 0.08, 1.88]} />
          <meshStandardMaterial
            color={isLight ? "#CFC1A8" : "#232930"}
            metalness={isLight ? 0.35 : 0.85}
            roughness={0.4}
          />
        </mesh>
      ))}
    </group>
  );
}

function CameraRig({ activeStageIndex }: { activeStageIndex: number }) {
  const { camera, pointer, size } = useThree();
  const isWideDesktop = size.width >= 960;
  const xShift = isWideDesktop ? 1.55 : 0;
  const lookTargetRef = useRef(new THREE.Vector3(STAGE_POSITIONS[0] - xShift, -0.05, 0));

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const stageX = STAGE_POSITIONS[activeStageIndex] ?? 0;

    // On wide viewports keep active stage + adjacent sandbox chamber prominently centered in the right half without right-edge clipping
    const camOffset = isWideDesktop ? 1.95 : 0;
    const lookOffset = isWideDesktop ? 1.35 : 0;
    const baseCamX = stageX - camOffset;
    const parallaxX = pointer.x * 0.22;
    const parallaxY = pointer.y * 0.12;
    const driftX = Math.sin(state.clock.elapsedTime * 0.22) * 0.1;

    camera.position.x = THREE.MathUtils.damp(camera.position.x, baseCamX + parallaxX + driftX, 2.4, dt);
    camera.position.y = THREE.MathUtils.damp(camera.position.y, 1.42 + parallaxY, 2.4, dt);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, isWideDesktop ? 6.35 : 5.9, 2.4, dt);

    const desiredLookX = stageX - lookOffset;
    lookTargetRef.current.x = THREE.MathUtils.damp(lookTargetRef.current.x, desiredLookX, 2.6, dt);
    camera.lookAt(lookTargetRef.current);
  });

  return null;
}

export function ForgeLineScene({
  activeStageIndex,
  variant = "hero",
  theme = "dark",
  onQualityDrop,
}: ForgeLineSceneProps) {
  const clampedStage = Math.max(0, Math.min(STAGE_POSITIONS.length - 1, activeStageIndex));
  const nodeXRef = useRef<number>(STAGE_POSITIONS[clampedStage]);
  const isLight = theme === "light";
  const bg = isLight ? "#F2ECE0" : "#0B0D10";
  const fogColor = isLight ? "#F2ECE0" : "#0B0D10";
  const accent = isLight ? "#A8470F" : "#E2B96E";

  return (
    <>
      <color attach="background" args={[bg]} />
      <fog attach="fog" args={[fogColor, isLight ? 12.0 : 9.0, isLight ? 27.0 : 21.5]} />

      <hemisphereLight
        args={[isLight ? "#FFFDF8" : "#222933", isLight ? "#EAE0CD" : "#0B0D10", isLight ? 1.25 : 0.45]}
      />
      <ambientLight intensity={isLight ? 0.95 : 0.42} color={isLight ? "#FAF6EC" : "#C9D1D9"} />
      <directionalLight position={[6, 9, 7]} intensity={isLight ? 1.95 : 1.45} color={isLight ? "#FFFDF7" : "#F1E9DA"} />
      <directionalLight position={[-7, 4, -4]} intensity={isLight ? 0.85 : 0.72} color={isLight ? "#EFE5D2" : "#9FB4C7"} />
      <pointLight position={[STAGE_POSITIONS[clampedStage], 1.5, 1.8]} intensity={isLight ? 0.75 : 1.65} color={accent} distance={6.5} decay={2} />

      <PerformanceMonitor
        onDecline={() => {
          onQualityDrop?.();
        }}
      />

      <CameraRig activeStageIndex={clampedStage} />
      <ForgePrecisionBed nodeXRef={nodeXRef} isLight={isLight} />
      <RailInfrastructure activeStageIndex={clampedStage} isLight={isLight} />
      <CommitNode
        targetX={STAGE_POSITIONS[clampedStage]}
        nodeXRef={nodeXRef}
        showShaBadge={variant === "hero"}
        isLight={isLight}
      />

      {STAGE_POSITIONS.map((x, idx) => (
        <StageChamber
          key={x}
          index={idx}
          x={x}
          isActive={idx === clampedStage}
          isPassed={idx < clampedStage}
          isLight={isLight}
        />
      ))}

      <EffectComposer multisampling={0}>
        <Bloom luminanceThreshold={isLight ? 1.2 : 0.9} intensity={isLight ? 0.08 : 0.28} mipmapBlur />
        <Vignette offset={0.32} darkness={isLight ? 0.04 : 0.48} />
      </EffectComposer>
    </>
  );
}
