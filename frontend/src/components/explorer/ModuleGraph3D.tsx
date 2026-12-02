import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Html, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { ModuleGraphEdge, ModuleGraphNode } from "../../types/api";
import { Forge3DErrorBoundary } from "../three/Forge3DErrorBoundary";

export interface PositionedGraphNode extends ModuleGraphNode {
  sizeBytes: number;
  degree: number;
  radius: number;
  position: [number, number, number];
}

export interface ModuleGraph3DProps {
  nodes: ModuleGraphNode[];
  edges: ModuleGraphEdge[];
  fileSizes: Map<string, number>;
  selectedNodeId: string | null;
  onSelectNode: (nodeId: string | null) => void;
  internalOnly: boolean;
  maxDpr: number;
}

const NODE_CAP = 60;

/**
 * Deterministic spring/spherical layout built strictly from real backend nodes and edges.
 */
function computeLayout(
  nodes: ModuleGraphNode[],
  edges: ModuleGraphEdge[],
  fileSizes: Map<string, number>,
): PositionedGraphNode[] {
  const degreeMap = new Map<string, number>();
  for (const edge of edges) {
    if (!edge.is_internal) continue;
    degreeMap.set(edge.source, (degreeMap.get(edge.source) || 0) + 1);
    degreeMap.set(edge.target, (degreeMap.get(edge.target) || 0) + 1);
  }

  // Cap largest repositories deterministically by degree + symbols so UI never freezes
  const capped = [...nodes]
    .sort((a, b) => {
      const degDiff = (degreeMap.get(b.id) || 0) - (degreeMap.get(a.id) || 0);
      if (degDiff !== 0) return degDiff;
      return b.symbol_count - a.symbol_count || a.path.localeCompare(b.path);
    })
    .slice(0, NODE_CAP);

  const count = capped.length;
  const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
  const coords = capped.map((_node, idx) => {
    const t = count <= 1 ? 0.5 : idx / (count - 1);
    const y = (1 - 2 * t) * 2.4;
    const r = Math.sqrt(Math.max(0.08, 1 - Math.pow(1 - 2 * t, 2))) * 3.6;
    const theta = GOLDEN_ANGLE * idx;
    return {
      x: Math.cos(theta) * r,
      y,
      z: Math.sin(theta) * r,
    };
  });

  const indexById = new Map(capped.map((n, i) => [n.id, i]));
  const internalEdges = edges.filter(
    (e) => e.is_internal && indexById.has(e.source) && indexById.has(e.target),
  );

  // Bounded 36-step force relaxation so connected modules gravitate closer cleanly
  for (let step = 0; step < 36; step++) {
    for (let i = 0; i < count; i++) {
      for (let j = i + 1; j < count; j++) {
        const dx = coords[j].x - coords[i].x;
        const dy = coords[j].y - coords[i].y;
        const dz = coords[j].z - coords[i].z;
        const distSq = dx * dx + dy * dy + dz * dz + 0.15;
        const repulse = 0.28 / distSq;
        coords[i].x -= dx * repulse;
        coords[i].y -= dy * repulse;
        coords[i].z -= dz * repulse;
        coords[j].x += dx * repulse;
        coords[j].y += dy * repulse;
        coords[j].z += dz * repulse;
      }
    }
    for (const edge of internalEdges) {
      const a = coords[indexById.get(edge.source)!];
      const b = coords[indexById.get(edge.target)!];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dz = b.z - a.z;
      const attract = 0.045;
      a.x += dx * attract;
      a.y += dy * attract;
      a.z += dz * attract;
      b.x -= dx * attract;
      b.y -= dy * attract;
      b.z -= dz * attract;
    }
    // Gentle center pull to keep camera framing tight
    for (let i = 0; i < count; i++) {
      coords[i].x *= 0.96;
      coords[i].y *= 0.96;
      coords[i].z *= 0.96;
    }
  }

  return capped.map((node, i) => {
    const sizeBytes = fileSizes.get(node.path) || 0;
    const weightMetric = sizeBytes > 0 ? Math.log10(sizeBytes + 50) : Math.log10((node.symbol_count || 1) * 80 + 50);
    const radius = Math.max(0.16, Math.min(0.46, 0.12 + weightMetric * 0.075));
    return {
      ...node,
      sizeBytes,
      degree: degreeMap.get(node.id) || 0,
      radius,
      position: [coords[i].x, coords[i].y, coords[i].z],
    };
  });
}

function GraphEdgesLines({
  edges,
  nodeMap,
  selectedNodeId,
}: {
  edges: ModuleGraphEdge[];
  nodeMap: Map<string, PositionedGraphNode>;
  selectedNodeId: string | null;
}) {
  const { activeGeo, baseGeo } = useMemo(() => {
    const activePts: number[] = [];
    const basePts: number[] = [];

    for (const edge of edges) {
      const s = nodeMap.get(edge.source);
      const t = nodeMap.get(edge.target);
      if (!s || !t) continue;
      const highlighted =
        selectedNodeId !== null &&
        (edge.source === selectedNodeId || edge.target === selectedNodeId);
      const target = highlighted ? activePts : basePts;
      target.push(...s.position, ...t.position);
    }

    const gActive = new THREE.BufferGeometry();
    gActive.setAttribute("position", new THREE.Float32BufferAttribute(activePts, 3));
    const gBase = new THREE.BufferGeometry();
    gBase.setAttribute("position", new THREE.Float32BufferAttribute(basePts, 3));
    return { activeGeo: gActive, baseGeo: gBase };
  }, [edges, nodeMap, selectedNodeId]);

  useEffect(() => {
    return () => {
      activeGeo.dispose();
      baseGeo.dispose();
    };
  }, [activeGeo, baseGeo]);

  return (
    <>
      <lineSegments geometry={baseGeo}>
        <lineBasicMaterial color="#586777" transparent opacity={selectedNodeId ? 0.22 : 0.42} />
      </lineSegments>
      <lineSegments geometry={activeGeo}>
        <lineBasicMaterial color="#E8863A" transparent opacity={0.92} />
      </lineSegments>
    </>
  );
}

function GraphNodeMesh({
  node,
  isSelected,
  isNeighbor,
  showLabel,
  onSelect,
}: {
  node: PositionedGraphNode;
  isSelected: boolean;
  isNeighbor: boolean;
  showLabel: boolean;
  onSelect: () => void;
}) {
  const meshRef = useRef<THREE.Mesh>(null);
  const [hovered, setHovered] = useState(false);

  useFrame((_, delta) => {
    if (!meshRef.current) return;
    const targetScale = isSelected || hovered ? 1.18 : 1.0;
    const s = THREE.MathUtils.damp(meshRef.current.scale.x, targetScale, 8, Math.min(delta, 0.05));
    meshRef.current.scale.setScalar(s);
  });

  const color = isSelected ? "#E8863A" : isNeighbor ? "#4FB89A" : "#8FA3B8";
  const emissive = isSelected ? "#CC7229" : isNeighbor ? "#1F7A63" : "#181D22";
  const shortName = node.path.split("/").pop() || node.path;

  return (
    <group position={node.position}>
      <mesh
        ref={meshRef}
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          setHovered(true);
          document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          setHovered(false);
          document.body.style.cursor = "auto";
        }}
      >
        <icosahedronGeometry args={[node.radius, 1]} />
        <meshStandardMaterial
          color={color}
          emissive={emissive}
          emissiveIntensity={isSelected ? 0.9 : isNeighbor ? 0.5 : 0.18}
          metalness={0.55}
          roughness={0.32}
        />
      </mesh>

      {showLabel || hovered || isSelected ? (
        <Html distanceFactor={10} position={[0, node.radius + 0.16, 0]} center>
          <div className="pointer-events-none whitespace-nowrap rounded-[4px] border border-[rgba(236,228,214,0.2)] bg-[#0B0D0F]/90 px-1.5 py-0.5 font-mono text-[10px] text-[#ECE6DA]">
            {shortName}
          </div>
        </Html>
      ) : null}
    </group>
  );
}

export default function ModuleGraph3D({
  nodes,
  edges,
  fileSizes,
  selectedNodeId,
  onSelectNode,
  internalOnly,
  maxDpr,
}: ModuleGraph3DProps) {
  const [contextLost, setContextLost] = useState(false);

  const positionedNodes = useMemo(
    () => computeLayout(nodes, edges, fileSizes),
    [nodes, edges, fileSizes],
  );

  const nodeMap = useMemo(
    () => new Map(positionedNodes.map((n) => [n.id, n])),
    [positionedNodes],
  );

  const neighborIds = useMemo(() => {
    const set = new Set<string>();
    if (!selectedNodeId) return set;
    for (const edge of edges) {
      if (internalOnly && !edge.is_internal) continue;
      if (edge.source === selectedNodeId) set.add(edge.target);
      if (edge.target === selectedNodeId) set.add(edge.source);
    }
    return set;
  }, [edges, internalOnly, selectedNodeId]);

  const showLabelsLod = positionedNodes.length <= 28;

  if (contextLost) {
    return (
      <div className="flex h-[380px] items-center justify-center rounded-[8px] border border-border bg-[#0B0D0F] p-6 text-center font-mono text-[12.5px] text-[#A39E93]">
        WebGL context lost. Switch to 2D List & Graph view above to continue exploring modules.
      </div>
    );
  }

  return (
    <Forge3DErrorBoundary
      fallback={
        <div className="flex h-[380px] items-center justify-center rounded-[8px] border border-border bg-[#0B0D0F] p-6 text-center font-mono text-[12.5px] text-[#A39E93]">
          3D graph could not initialize. Use the 2D List & Graph toggle above.
        </div>
      }
    >
      <div className="relative h-[400px] w-full overflow-hidden rounded-[8px] border border-border-strong bg-[#0B0D0F]">
        <Canvas
          dpr={[1, Math.min(maxDpr, 1.75)]}
          camera={{ position: [0, 2.2, 8.2], fov: 45, near: 0.1, far: 60 }}
          gl={{ antialias: true, powerPreference: "high-performance" }}
          onPointerMissed={() => onSelectNode(null)}
          onCreated={({ gl }) => {
            gl.domElement.addEventListener("webglcontextlost", (e) => {
              e.preventDefault();
              setContextLost(true);
            });
          }}
        >
          <color attach="background" args={["#0B0D0F"]} />
          <ambientLight intensity={0.65} color="#ECE6DA" />
          <directionalLight position={[6, 8, 6]} intensity={1.1} color="#ECE6DA" />
          <pointLight position={[-5, -3, 4]} intensity={0.9} color="#E8863A" />

          <GraphEdgesLines edges={edges} nodeMap={nodeMap} selectedNodeId={selectedNodeId} />

          {positionedNodes.map((node) => (
            <GraphNodeMesh
              key={node.id}
              node={node}
              isSelected={node.id === selectedNodeId}
              isNeighbor={neighborIds.has(node.id)}
              showLabel={showLabelsLod}
              onSelect={() => onSelectNode(node.id === selectedNodeId ? null : node.id)}
            />
          ))}

          <OrbitControls enableDamping dampingFactor={0.08} minDistance={3.2} maxDistance={18} />
        </Canvas>

        <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-[rgba(236,228,214,0.14)] bg-[#0B0D0F]/85 px-3 py-1.5 font-mono text-[11px] text-[#A39E93]">
          <span>
            3D Topology ({positionedNodes.length} of {nodes.length} modules
            {nodes.length > NODE_CAP ? `, capped at ${NODE_CAP}` : ""})
          </span>
          <span>Drag to orbit | Scroll to zoom | Click node to inspect</span>
        </div>
      </div>
    </Forge3DErrorBoundary>
  );
}
