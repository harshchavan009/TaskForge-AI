#!/usr/bin/env node
/**
 * Deterministic offline 3D renderer for TaskForge AI ("The Forge Line").
 * Captures exact-timestep frames from a Three.js scene in headless Chromium
 * and encodes 12-second seamless loops (< 3 MB each) in VP9 WebM and H.264 MP4
 * at 1920x1080 and 1280x720, plus the WebP poster and PNG Open Graph card.
 *
 * Usage:
 *   npm run render:video
 */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import ffmpegPath from "ffmpeg-static";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(FRONTEND_DIR, "public");
const MEDIA_DIR = path.join(PUBLIC_DIR, "media");
const TMP_DIR = path.join(FRONTEND_DIR, ".render-tmp");
const THREE_ESM_PATH = path.join(FRONTEND_DIR, "node_modules", "three", "build", "three.module.js");

const FPS = 25;
const DURATION_SECONDS = 12;
const TOTAL_FRAMES = FPS * DURATION_SECONDS; // 300 frames -> 12s seamless loop
const MAX_BYTES = 3 * 1024 * 1024; // 3 MB limit per asset

fs.mkdirSync(MEDIA_DIR, { recursive: true });
fs.mkdirSync(TMP_DIR, { recursive: true });

function renderSceneHtml() {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <style>
    html, body { margin: 0; padding: 0; overflow: hidden; background: #0B0D0F; }
    canvas { display: block; width: 100vw; height: 100vh; }
  </style>
</head>
<body>
<script type="module">
import * as THREE from "/three.module.js";

const STAGE_POSITIONS = [-6.25, -3.75, -1.25, 1.25, 3.75, 6.25];

function makeShaTexture(text) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#12161A";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = "#E8863A";
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, c.width - 4, c.height - 4);
  ctx.fillStyle = "#ECE6DA";
  ctx.font = "600 24px ui-monospace, SFMono-Regular, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, c.width / 2, c.height / 2 + 1);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

window.__FORGE_INIT__ = ({ width, height, mode }) => {
  const quiet = mode === "ambient";
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
  });
  renderer.setSize(width, height, false);
  renderer.setPixelRatio(1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = quiet ? 0.62 : 1.08;
  document.body.innerHTML = "";
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#0B0D0F");
  scene.fog = new THREE.Fog("#0B0D0F", quiet ? 6.5 : 9.5, quiet ? 16.5 : 22.0);

  const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 45);

  const ambientLight = new THREE.AmbientLight("#C9D1D9", quiet ? 0.22 : 0.45);
  scene.add(ambientLight);

  const keyLight = new THREE.DirectionalLight("#ECE6DA", quiet ? 0.55 : 1.35);
  keyLight.position.set(6, 8, 6);
  scene.add(keyLight);

  const coolLight = new THREE.DirectionalLight("#8FA3B8", quiet ? 0.25 : 0.68);
  coolLight.position.set(-7, 4, -4);
  scene.add(coolLight);

  const copperLight = new THREE.PointLight("#E8863A", quiet ? 0.75 : 2.3, 9, 1.8);
  copperLight.position.set(0, 2.1, 2.4);
  scene.add(copperLight);

  // Precision floor grid shader
  const bedUniforms = {
    uNodeX: { value: STAGE_POSITIONS[0] },
    uIntensity: { value: quiet ? 0.08 : 0.22 },
  };
  const bedMat = new THREE.ShaderMaterial({
    uniforms: bedUniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: \`
      varying vec2 vWorldXZ;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorldXZ = w.xz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    \`,
    fragmentShader: \`
      uniform float uNodeX;
      uniform float uIntensity;
      varying vec2 vWorldXZ;
      void main() {
        vec2 g = abs(fract(vWorldXZ * 1.15 - 0.5) - 0.5) / 0.03;
        float line = 1.0 - min(min(g.x, g.y), 1.0);
        float dRail = exp(-abs(vWorldXZ.y) * 0.9);
        float dNode = exp(-length(vWorldXZ - vec2(uNodeX, 0.0)) * 0.65);
        vec3 col = mix(vec3(0.043, 0.051, 0.059), vec3(0.16, 0.19, 0.22), line * 0.35);
        col += vec3(0.91, 0.525, 0.227) * (dNode * uIntensity + dRail * line * uIntensity * 0.45);
        float fade = smoothstep(13.5, 3.5, length(vWorldXZ * vec2(0.75, 1.35)));
        gl_FragColor = vec4(col, fade * 0.95);
      }
    \`,
  });
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(24, 14), bedMat);
  bed.rotation.x = -Math.PI / 2;
  bed.position.y = -0.78;
  scene.add(bed);

  // Rail bed + twin precision guide bars
  const railBed = new THREE.Mesh(
    new THREE.BoxGeometry(15.8, 0.1, 0.62),
    new THREE.MeshStandardMaterial({ color: "#181D22", metalness: 0.88, roughness: 0.35 }),
  );
  railBed.position.y = -0.72;
  scene.add(railBed);

  for (const z of [-0.22, 0.22]) {
    const rod = new THREE.Mesh(
      new THREE.BoxGeometry(15.6, 0.045, 0.05),
      new THREE.MeshStandardMaterial({ color: "#4A545F", metalness: 0.92, roughness: 0.22 }),
    );
    rod.position.set(0, -0.63, z);
    scene.add(rod);
  }

  const copperTraceMat = new THREE.MeshStandardMaterial({
    color: "#E8863A",
    emissive: "#E8863A",
    emissiveIntensity: quiet ? 0.35 : 1.05,
  });
  const copperTrace = new THREE.Mesh(new THREE.BoxGeometry(1, 0.025, 0.06), copperTraceMat);
  copperTrace.position.set(0, -0.62, 0);
  scene.add(copperTrace);

  // Stage housings
  const chambers = [];
  const sandboxTests = [];
  let exportBox = null;

  STAGE_POSITIONS.forEach((x, idx) => {
    const sleeper = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.08, 1.72),
      new THREE.MeshStandardMaterial({ color: "#232930", metalness: 0.85, roughness: 0.4 }),
    );
    sleeper.position.set(x, -0.75, 0);
    scene.add(sleeper);

    const group = new THREE.Group();
    group.position.set(x, 0, 0);
    const size = idx === 4 ? 1.55 : idx === 5 ? 1.38 : 1.32;

    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(size, size, size),
      new THREE.MeshPhysicalMaterial({
        color: idx === 4 ? "#8FA3B8" : "#6C7A89",
        transparent: true,
        opacity: quiet ? 0.09 : idx === 4 ? 0.18 : 0.12,
        roughness: 0.1,
        metalness: 0.2,
        depthWrite: false,
      }),
    );
    group.add(glass);

    const edgeMat = new THREE.LineBasicMaterial({ color: quiet ? "#363E47" : "#4A545E" });
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(size + 0.01, size + 0.01, size + 0.01)),
      edgeMat,
    );
    group.add(edges);

    if (idx === 4) {
      [-0.42, -0.14, 0.14, 0.42].forEach((ox) => {
        const mat = new THREE.MeshStandardMaterial({
          color: "#2D3640",
          emissive: "#4FB89A",
          emissiveIntensity: 0.05,
        });
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.075, 16, 16), mat);
        orb.position.set(ox, -0.52, 0.48);
        group.add(orb);
        sandboxTests.push(mat);
      });
    } else if (idx === 5) {
      const boxGroup = new THREE.Group();
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.62, 0.62, 0.62),
        new THREE.MeshStandardMaterial({ color: "#20262C", metalness: 0.78, roughness: 0.32 }),
      );
      const strap = new THREE.Mesh(
        new THREE.BoxGeometry(0.65, 0.1, 0.65),
        new THREE.MeshStandardMaterial({
          color: "#E8863A",
          emissive: "#CC7229",
          emissiveIntensity: quiet ? 0.25 : 0.8,
        }),
      );
      boxGroup.add(box, strap);
      boxGroup.position.set(0, -0.16, 0);
      group.add(boxGroup);
      exportBox = boxGroup;
    }

    scene.add(group);
    chambers.push({ edgeMat, idx, x });
  });

  // Commit node icosahedron + SHA badge
  const nodeGroup = new THREE.Group();
  const nodeMat = new THREE.MeshStandardMaterial({
    color: "#262C33",
    metalness: 0.82,
    roughness: 0.28,
    emissive: "#CC7229",
    emissiveIntensity: quiet ? 0.18 : 0.48,
  });
  const ico = new THREE.Mesh(new THREE.IcosahedronGeometry(0.34, 0), nodeMat);
  const wireMat = new THREE.MeshStandardMaterial({
    color: "#E8863A",
    emissive: "#E8863A",
    emissiveIntensity: quiet ? 0.28 : 0.85,
    wireframe: true,
  });
  const wire = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 0), wireMat);
  nodeGroup.add(ico, wire);

  if (!quiet) {
    const shaBadge = new THREE.Mesh(
      new THREE.PlaneGeometry(1.08, 0.27),
      new THREE.MeshBasicMaterial({ map: makeShaTexture("sha:4f8a91c") }),
    );
    shaBadge.position.set(0, 0.68, 0.08);
    nodeGroup.add(shaBadge);
  }
  scene.add(nodeGroup);

  window.__FORGE_RENDER_FRAME__ = (u) => {
    // Closed periodic parametric motion over u in [0, 1) where u=0 equals u=1
    const tau = u * Math.PI * 2;
    const sweep = 0.5 - 0.5 * Math.cos(tau); // 0 -> 1 -> 0 seamlessly!
    const nodeX = STAGE_POSITIONS[0] + sweep * (STAGE_POSITIONS[5] - STAGE_POSITIONS[0]);

    nodeGroup.position.x = nodeX;
    nodeGroup.position.y = Math.sin(tau * 2) * 0.05;
    ico.rotation.y = tau * 2;
    ico.rotation.x = Math.sin(tau) * 0.4;
    wire.rotation.y = -tau;

    bedUniforms.uNodeX.value = nodeX;
    copperLight.position.x = nodeX;

    // Trace stretches from start to current node cleanly
    const traceStart = STAGE_POSITIONS[0] - 0.6;
    const traceLen = Math.max(0.2, nodeX - traceStart + 0.3);
    copperTrace.scale.x = traceLen;
    copperTrace.position.x = traceStart + traceLen / 2;

    // Highlight nearest stage & trigger sandbox / export states cleanly
    let activeIdx = 0;
    let bestDist = Infinity;
    STAGE_POSITIONS.forEach((sx, i) => {
      const d = Math.abs(nodeX - sx);
      if (d < bestDist) {
        bestDist = d;
        activeIdx = i;
      }
    });

    chambers.forEach(({ edgeMat, idx }) => {
      if (quiet) {
        edgeMat.color.set(idx === activeIdx ? "#8A542B" : "#2B323A");
      } else {
        edgeMat.color.set(idx === activeIdx ? "#E8863A" : idx < activeIdx ? "#4FB89A" : "#4A545E");
      }
    });

    const sandboxStrength = Math.max(0, 1 - Math.abs(nodeX - STAGE_POSITIONS[4]) / 2.4);
    sandboxTests.forEach((mat, i) => {
      const lit = sandboxStrength > 0.25 + i * 0.16;
      mat.color.set(lit ? "#4FB89A" : "#2D3640");
      mat.emissiveIntensity = lit ? (quiet ? 0.35 : 1.35) : 0.05;
    });

    if (exportBox) {
      const exportStrength = Math.max(0, 1 - Math.abs(nodeX - STAGE_POSITIONS[5]) / 2.1);
      exportBox.position.z = exportStrength * 0.45;
      exportBox.position.y = -0.16 + exportStrength * 0.24;
      exportBox.rotation.y = 0.15 + exportStrength * 0.4;
    }

    // Smooth closed-loop camera orbit framing rail + copper light
    const camX = (quiet ? 0.2 : -0.7) + Math.sin(tau) * (quiet ? 0.8 : 1.5);
    const camY = (quiet ? 2.1 : 1.75) + Math.cos(tau) * 0.18;
    const camZ = (quiet ? 8.8 : 7.6) + Math.sin(tau * 2) * 0.22;
    camera.position.set(camX, camY, camZ);
    camera.lookAt(nodeX * 0.25 - 0.35, 0.0, 0);

    renderer.render(scene, camera);
    return renderer.domElement.toDataURL("image/png");
  };
};
</script>
</body>
</html>`;
}

function encodeVariant(framesDir, outPath, width, height, codecArgs) {
  const args = [
    "-y",
    "-framerate",
    String(FPS),
    "-i",
    path.join(framesDir, "frame_%04d.png"),
    "-vf",
    `scale=${width}:${height}:flags=lanczos`,
    "-an",
    ...codecArgs,
    outPath,
  ];
  execFileSync(ffmpegPath, args, { stdio: "pipe" });
  const size = fs.statSync(outPath).size;
  if (size > MAX_BYTES) {
    throw new Error(`Encoded asset ${path.basename(outPath)} exceeded 3 MB: ${size} bytes`);
  }
  return size;
}

async function renderSequence(page, mode, framesDir) {
  fs.mkdirSync(framesDir, { recursive: true });
  await page.evaluate(
    ({ width, height, mode }) => window.__FORGE_INIT__({ width, height, mode }),
    { width: 1920, height: 1080, mode },
  );

  for (let i = 0; i < TOTAL_FRAMES; i++) {
    const u = i / TOTAL_FRAMES;
    const dataUrl = await page.evaluate((phase) => window.__FORGE_RENDER_FRAME__(phase), u);
    const base64 = dataUrl.split(",")[1];
    fs.writeFileSync(
      path.join(framesDir, `frame_${String(i).padStart(4, "0")}.png`),
      Buffer.from(base64, "base64"),
    );
  }
}

async function generateOgBanner(page) {
  await page.setViewportSize({ width: 1200, height: 630 });
  const posterPath = path.join(PUBLIC_DIR, "forge-loop-poster.webp");
  const posterB64 = fs.readFileSync(posterPath).toString("base64");
  await page.setContent(`<!doctype html>
  <html><body style="margin:0;background:#0B0D0F;font-family:ui-sans-serif,system-ui,sans-serif;color:#ECE6DA;">
    <div style="position:relative;width:1200px;height:630px;overflow:hidden;">
      <img src="data:image/webp;base64,${posterB64}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0.65;" />
      <div style="position:absolute;inset:0;background:linear-gradient(90deg, rgba(11,13,15,0.96) 0%, rgba(11,13,15,0.82) 55%, rgba(11,13,15,0.35) 100%);"></div>
      <div style="position:relative;z-index:2;padding:72px 80px;max-width:740px;">
        <div style="display:inline-block;padding:6px 12px;border:1px solid rgba(232,134,58,0.5);background:rgba(232,134,58,0.14);border-radius:6px;font-family:ui-monospace,monospace;font-size:14px;color:#E8863A;letter-spacing:0.08em;text-transform:uppercase;">
          Coding Task Factory
        </div>
        <h1 style="margin:24px 0 18px;font-size:54px;line-height:1.08;letter-spacing:-0.02em;font-weight:700;">
          TaskForge AI
        </h1>
        <p style="margin:0;font-size:24px;line-height:1.45;color:#A39E93;">
          Immutable snapshots, AST analysis, Docker sandbox validation, and SHA-256 verified benchmark exports.
        </p>
      </div>
    </div>
  </body></html>`);
  await page.screenshot({ path: path.join(PUBLIC_DIR, "og-forge.png"), type: "png" });
}

async function main() {
  if (!ffmpegPath) {
    throw new Error("ffmpeg-static binary could not be located.");
  }

  const server = http.createServer((req, res) => {
    if (req.url === "/three.module.js") {
      res.writeHead(200, { "Content-Type": "application/javascript" });
      fs.createReadStream(THREE_ESM_PATH).pipe(res);
      return;
    }
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end(renderSceneHtml());
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/`;

  const browser = await chromium.launch({
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });

  try {
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    const page = await context.newPage();

    // 1. Hero loop frames + WebP poster (take frame ~120 where commit node illuminates sandbox/middle rail)
    const heroFramesDir = path.join(TMP_DIR, "hero");
    await page.goto(baseUrl, { waitUntil: "networkidle" });
    console.log("Rendering hero frames (300 frames)...");
    await renderSequence(page, "hero", heroFramesDir);

    const posterSrc = path.join(heroFramesDir, "frame_0115.png");
    const posterOut = path.join(PUBLIC_DIR, "forge-loop-poster.webp");
    execFileSync(
      ffmpegPath,
      ["-y", "-i", posterSrc, "-c:v", "libwebp", "-quality", "86", posterOut],
      { stdio: "pipe" },
    );

    const results = [
      {
        file: "public/forge-loop-poster.webp",
        bytes: fs.statSync(posterOut).size,
      },
      {
        file: "public/media/forge-loop-1080p.webm",
        bytes: encodeVariant(heroFramesDir, path.join(MEDIA_DIR, "forge-loop-1080p.webm"), 1920, 1080, [
          "-c:v", "libvpx-vp9", "-b:v", "1100k", "-maxrate", "1600k", "-bufsize", "2200k",
          "-crf", "33", "-pix_fmt", "yuv420p", "-row-mt", "1", "-deadline", "good", "-cpu-used", "2",
        ]),
      },
      {
        file: "public/media/forge-loop-720p.webm",
        bytes: encodeVariant(heroFramesDir, path.join(MEDIA_DIR, "forge-loop-720p.webm"), 1280, 720, [
          "-c:v", "libvpx-vp9", "-b:v", "750k", "-maxrate", "1100k", "-bufsize", "1500k",
          "-crf", "34", "-pix_fmt", "yuv420p", "-row-mt", "1", "-deadline", "good", "-cpu-used", "2",
        ]),
      },
      {
        file: "public/media/forge-loop-1080p.mp4",
        bytes: encodeVariant(heroFramesDir, path.join(MEDIA_DIR, "forge-loop-1080p.mp4"), 1920, 1080, [
          "-c:v", "libx264", "-preset", "slow", "-crf", "24", "-maxrate", "1700k", "-bufsize", "2400k",
          "-pix_fmt", "yuv420p", "-movflags", "+faststart",
        ]),
      },
      {
        file: "public/media/forge-loop-720p.mp4",
        bytes: encodeVariant(heroFramesDir, path.join(MEDIA_DIR, "forge-loop-720p.mp4"), 1280, 720, [
          "-c:v", "libx264", "-preset", "slow", "-crf", "25", "-maxrate", "1100k", "-bufsize", "1600k",
          "-pix_fmt", "yuv420p", "-movflags", "+faststart",
        ]),
      },
    ];

    // 2. Quiet dashboard ambient variant frames
    const ambientFramesDir = path.join(TMP_DIR, "ambient");
    await page.goto(baseUrl, { waitUntil: "networkidle" });
    console.log("Rendering quiet dashboard ambient frames (300 frames)...");
    await renderSequence(page, "ambient", ambientFramesDir);

    results.push(
      {
        file: "public/media/forge-ambient-1080p.webm",
        bytes: encodeVariant(ambientFramesDir, path.join(MEDIA_DIR, "forge-ambient-1080p.webm"), 1920, 1080, [
          "-c:v", "libvpx-vp9", "-b:v", "650k", "-maxrate", "1100k", "-bufsize", "1600k",
          "-crf", "35", "-pix_fmt", "yuv420p", "-row-mt", "1", "-deadline", "good", "-cpu-used", "2",
        ]),
      },
      {
        file: "public/media/forge-ambient-720p.webm",
        bytes: encodeVariant(ambientFramesDir, path.join(MEDIA_DIR, "forge-ambient-720p.webm"), 1280, 720, [
          "-c:v", "libvpx-vp9", "-b:v", "450k", "-maxrate", "800k", "-bufsize", "1200k",
          "-crf", "36", "-pix_fmt", "yuv420p", "-row-mt", "1", "-deadline", "good", "-cpu-used", "2",
        ]),
      },
      {
        file: "public/media/forge-ambient-1080p.mp4",
        bytes: encodeVariant(ambientFramesDir, path.join(MEDIA_DIR, "forge-ambient-1080p.mp4"), 1920, 1080, [
          "-c:v", "libx264", "-preset", "slow", "-crf", "26", "-maxrate", "1200k", "-bufsize", "1800k",
          "-pix_fmt", "yuv420p", "-movflags", "+faststart",
        ]),
      },
      {
        file: "public/media/forge-ambient-720p.mp4",
        bytes: encodeVariant(ambientFramesDir, path.join(MEDIA_DIR, "forge-ambient-720p.mp4"), 1280, 720, [
          "-c:v", "libx264", "-preset", "slow", "-crf", "27", "-maxrate", "800k", "-bufsize", "1200k",
          "-pix_fmt", "yuv420p", "-movflags", "+faststart",
        ]),
      },
    );

    // 3. OG share banner
    await generateOgBanner(page);
    results.push({
      file: "public/og-forge.png",
      bytes: fs.statSync(path.join(PUBLIC_DIR, "og-forge.png")).size,
    });

    console.table(
      results.map((r) => ({
        file: r.file,
        sizeMB: (r.bytes / (1024 * 1024)).toFixed(3),
        under3MB: r.bytes <= MAX_BYTES,
      })),
    );
  } finally {
    await browser.close();
    server.close();
    fs.rmSync(TMP_DIR, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
