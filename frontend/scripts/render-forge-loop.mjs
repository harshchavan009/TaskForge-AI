#!/usr/bin/env node
/**
 * Deterministic 3D video capture for TaskForge AI ("The Forge Line").
 *
 * Supports dual studio themes (`Foundry Deep` dark and `Ivory and Bronze` light)
 * and two framing presets:
 *  - hero: 6-stage precision pipeline with upright front-facing SHA pin badge
 *  - ambient: right-rail/margin architectural perspective for app backgrounds
 *    (no SHA text mesh, no blurry floating blobs, gentle continuous loop)
 *
 * Usage:
 *   npm run render:video                 # renders both dark and light themes
 *   npm run render:video -- --theme dark
 *   npm run render:video -- --theme light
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
const THREE_ESM_PATH = path.join(FRONTEND_DIR, "node_modules", "three", "build", "three.module.js");

const FPS = 25;
const DURATION_SECONDS = 12;
const DURATION_MS = DURATION_SECONDS * 1000;
const MAX_BYTES = 3 * 1024 * 1024; // 3 MB ceiling per asset

function parseArg(argv, flag, fallback) {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === flag && argv[i + 1]) {
      return argv[i + 1].toLowerCase();
    }
    if (arg.startsWith(`${flag}=`)) {
      return arg.split("=")[1].toLowerCase();
    }
  }
  return fallback;
}

const requestedTheme = parseArg(process.argv.slice(2), "--theme", "all");
const requestedPalette = parseArg(process.argv.slice(2), "--palette", "palette-c");
if (!["dark", "light", "all"].includes(requestedTheme)) {
  console.error(`Invalid --theme "${requestedTheme}". Expected "dark", "light", or "all".`);
  process.exit(1);
}
if (requestedPalette !== "palette-c") {
  console.error(`Invalid --palette "${requestedPalette}". Locked production palette is "palette-c".`);
  process.exit(1);
}

fs.mkdirSync(MEDIA_DIR, { recursive: true });

function renderSceneHtml() {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <style>
    html, body { margin: 0; padding: 0; overflow: hidden; background: #0B0D10; }
    canvas { display: block; width: 100vw; height: 100vh; }
  </style>
</head>
<body>
<script type="module">
import * as THREE from "/three.module.js";

const STAGE_POSITIONS = [-5.5, -3.3, -1.1, 1.1, 3.3, 5.5];

const THEME_PALETTES = {
  dark: {
    bg: "#0B0D10",
    fog: "#0B0D10",
    bedBase: [0.043, 0.051, 0.063],
    bedLine: [0.16, 0.19, 0.23],
    bedAccent: [0.886, 0.725, 0.431],
    railBed: "#181D23",
    railRod: "#4A545F",
    sleeper: "#20262E",
    glassTint: "#8FA3B8",
    glassSandboxTint: "#5CC7A5",
    edgeActive: "#E2B96E",
    edgePassed: "#5CC7A5",
    edgeIdle: "#36404A",
    accent: "#E2B96E",
    accentEmissive: "#CCA052",
    verified: "#5CC7A5",
    boxBody: "#20262E",
    nodeBody: "#262C33",
    ambientLight: "#C9D1D9",
    keyLight: "#F1E9DA",
    coolLight: "#9FB4C7",
    exposure: 1.05,
    ambientExposure: 0.92,
    shaBg: "#12161B",
    shaBorder: "#E2B96E",
    shaText: "#F1E9DA",
  },
  light: {
    bg: "#F2ECE0",
    fog: "#F2ECE0",
    bedBase: [0.949, 0.925, 0.878],
    bedLine: [0.85, 0.79, 0.69],
    bedAccent: [0.659, 0.278, 0.059],
    railBed: "#E0D4BE",
    railRod: "#A58A62",
    sleeper: "#D2C4AC",
    glassTint: "#FDF9F0",
    glassSandboxTint: "#E3EFE9",
    edgeActive: "#A8470F",
    edgePassed: "#1D6B50",
    edgeIdle: "#A59277",
    accent: "#A8470F",
    accentEmissive: "#8F3A09",
    verified: "#1D6B50",
    boxBody: "#5E4F3D",
    nodeBody: "#8F744E",
    ambientLight: "#FFFDF7",
    keyLight: "#FFFDF9",
    coolLight: "#EFE4D0",
    exposure: 1.08,
    ambientExposure: 1.02,
    shaBg: "#FAF6EC",
    shaBorder: "#A8470F",
    shaText: "#1B1610",
  },
};

function makeShaTexture(text, pal) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext("2d");
  ctx.fillStyle = pal.shaBg;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = pal.shaBorder;
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, c.width - 4, c.height - 4);
  ctx.fillStyle = pal.shaText;
  ctx.font = "600 24px ui-monospace, SFMono-Regular, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, c.width / 2, c.height / 2 + 1);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

window.__FORGE_INIT__ = ({ width, height, mode, theme = "dark" }) => {
  const pal = THEME_PALETTES[theme] || THEME_PALETTES.dark;
  const isLight = theme === "light";
  const quiet = mode === "ambient";
  document.documentElement.style.background = pal.bg;
  document.body.style.background = pal.bg;

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    preserveDrawingBuffer: true,
  });
  renderer.setSize(width, height, false);
  renderer.setPixelRatio(1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = quiet ? pal.ambientExposure : pal.exposure;
  document.body.innerHTML = "";
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(pal.bg);
  scene.fog = new THREE.Fog(pal.fog, isLight ? 12.0 : 9.0, isLight ? 27.0 : 21.5);

  const hemiLight = new THREE.HemisphereLight(
    isLight ? "#FFFDF8" : "#222933",
    isLight ? "#EAE0CD" : "#0B0D10",
    isLight ? 1.25 : 0.45,
  );
  scene.add(hemiLight);

  const ambientLight = new THREE.AmbientLight(
    pal.ambientLight,
    isLight ? (quiet ? 0.95 : 1.05) : quiet ? 0.42 : 0.52,
  );
  scene.add(ambientLight);

  const keyLight = new THREE.DirectionalLight(
    pal.keyLight,
    isLight ? (quiet ? 1.85 : 2.1) : quiet ? 1.05 : 1.45,
  );
  keyLight.position.set(6, 9, 7);
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(
    pal.coolLight,
    isLight ? 0.65 : quiet ? 0.45 : 0.72,
  );
  rimLight.position.set(-7, 4, -4);
  scene.add(rimLight);

  // Tight rail-anchored real light source (no wide blurry blobs)
  const copperLight = new THREE.PointLight(
    pal.accent,
    isLight ? (quiet ? 0.55 : 0.95) : quiet ? 0.9 : 1.85,
    isLight ? 4.8 : 5.8,
    2.0,
  );
  copperLight.position.set(0, 1.35, 1.6);
  scene.add(copperLight);

  const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 45);

  // Precision floor grid shader fading smoothly into base background
  const bedUniforms = {
    uNodeX: { value: STAGE_POSITIONS[0] },
    uIntensity: { value: isLight ? (quiet ? 0.11 : 0.16) : quiet ? 0.12 : 0.22 },
    uBase: { value: new THREE.Vector3(...pal.bedBase) },
    uLine: { value: new THREE.Vector3(...pal.bedLine) },
    uAccent: { value: new THREE.Vector3(...pal.bedAccent) },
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
      uniform vec3 uBase;
      uniform vec3 uLine;
      uniform vec3 uAccent;
      varying vec2 vWorldXZ;
      void main() {
        vec2 g = abs(fract(vWorldXZ * 1.1 - 0.5) - 0.5) / 0.025;
        float line = 1.0 - min(min(g.x, g.y), 1.0);
        float dRail = exp(-abs(vWorldXZ.y) * 1.15);
        float dNode = exp(-length(vWorldXZ - vec2(uNodeX, 0.0)) * 0.85);
        vec3 col = mix(uBase, uLine, line * 0.36);
        col = mix(col, uAccent, clamp((dNode * uIntensity * 0.55) + (dRail * line * uIntensity * 0.45), 0.0, 0.65));
        float fade = smoothstep(14.5, 4.0, length(vWorldXZ * vec2(0.72, 1.28)));
        gl_FragColor = vec4(col, fade * 0.94);
      }
    \`,
  });
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(26, 15), bedMat);
  bed.rotation.x = -Math.PI / 2;
  bed.position.y = -0.78;
  scene.add(bed);

  // Precision rail bed + brushed guide rods
  const railBed = new THREE.Mesh(
    new THREE.BoxGeometry(15.8, 0.1, 0.62),
    new THREE.MeshStandardMaterial({
      color: pal.railBed,
      metalness: isLight ? 0.45 : 0.88,
      roughness: isLight ? 0.42 : 0.34,
    }),
  );
  railBed.position.y = -0.72;
  scene.add(railBed);

  for (const z of [-0.22, 0.22]) {
    const rod = new THREE.Mesh(
      new THREE.BoxGeometry(15.6, 0.045, 0.05),
      new THREE.MeshStandardMaterial({
        color: pal.railRod,
        metalness: isLight ? 0.72 : 0.92,
        roughness: isLight ? 0.28 : 0.22,
      }),
    );
    rod.position.set(0, -0.63, z);
    scene.add(rod);
  }

  const copperTraceMat = new THREE.MeshStandardMaterial({
    color: pal.accent,
    emissive: pal.accentEmissive,
    emissiveIntensity: isLight ? 0.35 : quiet ? 0.55 : 0.95,
  });
  const copperTrace = new THREE.Mesh(new THREE.BoxGeometry(1, 0.025, 0.06), copperTraceMat);
  copperTrace.position.set(0, -0.62, 0);
  scene.add(copperTrace);

  // Six architectural stage housings
  const chambers = [];
  const sandboxTests = [];
  let exportBox = null;

  STAGE_POSITIONS.forEach((x, idx) => {
    const sleeper = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.08, 1.72),
      new THREE.MeshStandardMaterial({
        color: pal.sleeper,
        metalness: isLight ? 0.42 : 0.85,
        roughness: 0.4,
      }),
    );
    sleeper.position.set(x, -0.75, 0);
    scene.add(sleeper);

    const group = new THREE.Group();
    group.position.set(x, 0, 0);
    const size = idx === 4 ? 1.74 : idx === 5 ? 1.48 : 1.42;

    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(size, size, size),
      new THREE.MeshPhysicalMaterial({
        color: idx === 4 ? pal.glassSandboxTint : pal.glassTint,
        transparent: true,
        opacity: isLight ? (quiet ? 0.24 : 0.30) : quiet ? 0.12 : idx === 4 ? 0.22 : 0.13,
        roughness: isLight ? 0.12 : 0.12,
        metalness: isLight ? 0.06 : 0.18,
        depthWrite: false,
      }),
    );
    group.add(glass);

    const edgeMat = new THREE.LineBasicMaterial({ color: pal.edgeIdle });
    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(size + 0.01, size + 0.01, size + 0.01)),
      edgeMat,
    );
    group.add(edges);

    if (idx === 4) {
      [-0.42, -0.14, 0.14, 0.42].forEach((ox) => {
        const mat = new THREE.MeshStandardMaterial({
          color: pal.sleeper,
          emissive: pal.verified,
          emissiveIntensity: 0.06,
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
        new THREE.MeshStandardMaterial({
          color: pal.boxBody,
          metalness: isLight ? 0.35 : 0.78,
          roughness: 0.34,
        }),
      );
      const strap = new THREE.Mesh(
        new THREE.BoxGeometry(0.65, 0.1, 0.65),
        new THREE.MeshStandardMaterial({
          color: pal.accent,
          emissive: pal.accentEmissive,
          emissiveIntensity: isLight ? 0.22 : quiet ? 0.4 : 0.72,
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

  // Commit node icosahedron (SHA badge shown strictly in Hero mode)
  const nodeGroup = new THREE.Group();
  const nodeMat = new THREE.MeshStandardMaterial({
    color: pal.nodeBody,
    metalness: isLight ? 0.68 : 0.84,
    roughness: 0.28,
    emissive: pal.accentEmissive,
    emissiveIntensity: isLight ? 0.14 : quiet ? 0.28 : 0.44,
  });
  const ico = new THREE.Mesh(new THREE.IcosahedronGeometry(0.32, 0), nodeMat);
  const wireMat = new THREE.MeshStandardMaterial({
    color: pal.accent,
    emissive: pal.accent,
    emissiveIntensity: isLight ? 0.28 : quiet ? 0.45 : 0.78,
    wireframe: true,
  });
  const wire = new THREE.Mesh(new THREE.IcosahedronGeometry(0.40, 0), wireMat);
  nodeGroup.add(ico, wire);

  let shaBadge = null;
  if (!quiet) {
    shaBadge = new THREE.Mesh(
      new THREE.PlaneGeometry(1.08, 0.27),
      new THREE.MeshBasicMaterial({ map: makeShaTexture("sha:4f8a91c", pal) }),
    );
    shaBadge.position.set(0, 0.68, 0.08);
    nodeGroup.add(shaBadge);
  }
  scene.add(nodeGroup);

  function renderAtPhase(u) {
    const tau = u * Math.PI * 2;
    const sweep = 0.5 - 0.5 * Math.cos(tau);
    const nodeX = STAGE_POSITIONS[0] + sweep * (STAGE_POSITIONS[5] - STAGE_POSITIONS[0]);

    nodeGroup.position.x = nodeX;
    nodeGroup.position.y = Math.sin(tau * 2) * 0.04;
    ico.rotation.y = tau * 2;
    ico.rotation.x = Math.sin(tau) * 0.35;
    wire.rotation.y = -tau;

    bedUniforms.uNodeX.value = nodeX;
    copperLight.position.x = nodeX;

    const traceStart = STAGE_POSITIONS[0] - 0.6;
    const traceLen = Math.max(0.2, nodeX - traceStart + 0.3);
    copperTrace.scale.x = traceLen;
    copperTrace.position.x = traceStart + traceLen / 2;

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
      edgeMat.color.set(
        idx === activeIdx ? pal.edgeActive : idx < activeIdx ? pal.edgePassed : pal.edgeIdle,
      );
    });

    const sandboxStrength = Math.max(0, 1 - Math.abs(nodeX - STAGE_POSITIONS[4]) / 2.4);
    sandboxTests.forEach((mat, i) => {
      const lit = sandboxStrength > 0.25 + i * 0.16;
      mat.color.set(lit ? pal.verified : pal.sleeper);
      mat.emissiveIntensity = lit ? (isLight ? 0.45 : quiet ? 0.6 : 1.15) : 0.04;
    });

    if (exportBox) {
      const exportStrength = Math.max(0, 1 - Math.abs(nodeX - STAGE_POSITIONS[5]) / 2.1);
      exportBox.position.z = exportStrength * 0.42;
      exportBox.position.y = -0.16 + exportStrength * 0.22;
      exportBox.rotation.y = 0.15 + exportStrength * 0.38;
    }

    if (quiet) {
      // Right-rail architectural margin framing: rail & chambers anchor bottom-right,
      // leaving upper-left / central workspace data calm and unobstructed.
      const camX = -2.8 + Math.sin(tau) * 0.32;
      const camY = 1.85 + Math.cos(tau) * 0.09;
      const camZ = 8.4 + Math.sin(tau * 2) * 0.14;
      camera.position.set(camX, camY, camZ);
      camera.lookAt(-2.2, 0.12, 0);
    } else {
      // Hero camera frames active node and larger glass sandbox cleanly inside right half (zero right clipping)
      const camX = nodeX * 0.55 - 1.65;
      const camY = 1.48 + Math.cos(tau) * 0.12;
      const camZ = 6.75 + Math.sin(tau * 2) * 0.14;
      camera.position.set(camX, camY, camZ);
      camera.lookAt(nodeX * 0.55 - 0.95, -0.05, 0);
    }

    renderer.render(scene, camera);
  }

  window.__FORGE_RECORD__ = async ({ durationMs, fps, bitrate, capturePosterPhase }) => {
    const canvas = renderer.domElement;
    renderAtPhase(0);
    const stream = canvas.captureStream(fps);
    const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
      ? "video/webm;codecs=vp9"
      : MediaRecorder.isTypeSupported("video/webm;codecs=vp8")
        ? "video/webm;codecs=vp8"
        : "video/webm";

    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: bitrate,
    });
    const chunks = [];
    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) chunks.push(event.data);
    };

    const donePromise = new Promise((resolve, reject) => {
      recorder.onerror = (e) => reject(e?.error || new Error("MediaRecorder error"));
      recorder.onstop = async () => {
        try {
          const blob = new Blob(chunks, { type: mimeType });
          const buffer = await blob.arrayBuffer();
          const bytes = new Uint8Array(buffer);
          let binary = "";
          const chunkSize = 0x8000;
          for (let i = 0; i < bytes.length; i += chunkSize) {
            binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
          }
          resolve({
            videoBase64: btoa(binary),
            mimeType,
            posterDataUrl: posterUrl,
          });
        } catch (err) {
          reject(err);
        }
      };
    });

    let posterUrl = null;
    if (typeof capturePosterPhase === "number") {
      renderAtPhase(capturePosterPhase);
      posterUrl = canvas.toDataURL("image/webp", 0.9);
      renderAtPhase(0);
    }

    const totalFrames = Math.round((durationMs / 1000) * fps);
    const frameIntervalMs = durationMs / totalFrames;
    recorder.start(250);

    for (let frame = 0; frame < totalFrames; frame += 1) {
      renderAtPhase(frame / totalFrames);
      await new Promise((r) => setTimeout(r, frameIntervalMs));
    }

    recorder.stop();
    stream.getTracks().forEach((t) => t.stop());
    return donePromise;
  };
};
</script>
</body>
</html>`;
}

function transcodeMp4(webmPath, mp4OutPath, bitrateArgs) {
  if (!ffmpegPath) return null;
  execFileSync(
    ffmpegPath,
    [
      "-y",
      "-i",
      webmPath,
      "-an",
      "-c:v",
      "libx264",
      "-preset",
      "slow",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      ...bitrateArgs,
      mp4OutPath,
    ],
    { stdio: "pipe" },
  );
  const size = fs.statSync(mp4OutPath).size;
  if (size > MAX_BYTES) {
    throw new Error(`Transcoded MP4 ${path.basename(mp4OutPath)} exceeded 3 MB: ${size} bytes`);
  }
  return size;
}

async function generateOgBanner(page) {
  await page.setViewportSize({ width: 1200, height: 630 });
  const posterPath = path.join(PUBLIC_DIR, "forge-loop-poster.webp");
  if (!fs.existsSync(posterPath)) return;
  const posterB64 = fs.readFileSync(posterPath).toString("base64");
  await page.setContent(`<!doctype html>
  <html><body style="margin:0;background:#0B0D10;font-family:ui-sans-serif,system-ui,sans-serif;color:#F1E9DA;">
    <div style="position:relative;width:1200px;height:630px;overflow:hidden;">
      <img src="data:image/webp;base64,${posterB64}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0.68;" />
      <div style="position:absolute;inset:0;background:linear-gradient(90deg, rgba(11,13,16,0.96) 0%, rgba(11,13,16,0.82) 55%, rgba(11,13,16,0.35) 100%);"></div>
      <div style="position:relative;z-index:2;padding:72px 80px;max-width:740px;">
        <div style="display:inline-block;padding:6px 12px;border:1px solid rgba(240,138,60,0.5);background:rgba(240,138,60,0.14);border-radius:6px;font-family:ui-monospace,monospace;font-size:14px;color:#F08A3C;letter-spacing:0.08em;text-transform:uppercase;">
          Coding Task Factory
        </div>
        <h1 style="margin:24px 0 18px;font-size:54px;line-height:1.08;letter-spacing:-0.02em;font-weight:700;">
          TaskForge AI
        </h1>
        <p style="margin:0;font-size:24px;line-height:1.45;color:#B3AA99;">
          Immutable snapshots, AST analysis, Docker sandbox validation, and SHA-256 verified benchmark exports.
        </p>
      </div>
    </div>
  </body></html>`);
  await page.screenshot({ path: path.join(PUBLIC_DIR, "og-forge.png"), type: "png" });
}

async function captureVariant(
  page,
  baseUrl,
  { width, height, mode, theme, webmPath, bitrate, posterOutPath },
) {
  await page.setViewportSize({ width, height });
  await page.goto(baseUrl, { waitUntil: "networkidle" });
  await page.evaluate(
    ({ w, h, m, t }) => window.__FORGE_INIT__({ width: w, height: h, mode: m, theme: t }),
    { w: width, h: height, m: mode, t: theme },
  );

  const result = await page.evaluate(
    async ({ durationMs, fps, rate, capturePoster }) =>
      window.__FORGE_RECORD__({
        durationMs,
        fps,
        bitrate: rate,
        capturePosterPhase: capturePoster ? 0.38 : null,
      }),
    { durationMs: DURATION_MS, fps: FPS, rate: bitrate, capturePoster: Boolean(posterOutPath) },
  );

  const webmBuf = Buffer.from(result.videoBase64, "base64");
  if (webmBuf.length > MAX_BYTES) {
    throw new Error(`Recorded WebM ${path.basename(webmPath)} exceeded 3 MB: ${webmBuf.length} bytes`);
  }
  fs.writeFileSync(webmPath, webmBuf);

  if (posterOutPath && result.posterDataUrl) {
    const posterB64 = result.posterDataUrl.split(",")[1];
    fs.writeFileSync(posterOutPath, Buffer.from(posterB64, "base64"));
  }

  return webmBuf.length;
}

function buildTargetsForTheme(theme) {
  const suffix = theme === "light" ? "-light" : "";
  const posterName = theme === "light" ? "forge-loop-light-poster.webp" : "forge-loop-poster.webp";
  return [
    {
      label: `${theme}-hero-1080p`,
      theme,
      width: 1920,
      height: 1080,
      mode: "hero",
      bitrate: 1050_000,
      webm: path.join(MEDIA_DIR, `forge-loop${suffix}-1080p.webm`),
      mp4: path.join(MEDIA_DIR, `forge-loop${suffix}-1080p.mp4`),
      mp4Args: ["-crf", "24", "-maxrate", "1700k", "-bufsize", "2400k"],
      poster: path.join(PUBLIC_DIR, posterName),
    },
    {
      label: `${theme}-hero-720p`,
      theme,
      width: 1280,
      height: 720,
      mode: "hero",
      bitrate: 720_000,
      webm: path.join(MEDIA_DIR, `forge-loop${suffix}-720p.webm`),
      mp4: path.join(MEDIA_DIR, `forge-loop${suffix}-720p.mp4`),
      mp4Args: ["-crf", "25", "-maxrate", "1100k", "-bufsize", "1600k"],
    },
    {
      label: `${theme}-ambient-1080p`,
      theme,
      width: 1920,
      height: 1080,
      mode: "ambient",
      bitrate: 680_000,
      webm: path.join(MEDIA_DIR, `forge-ambient${suffix}-1080p.webm`),
      mp4: path.join(MEDIA_DIR, `forge-ambient${suffix}-1080p.mp4`),
      mp4Args: ["-crf", "26", "-maxrate", "1200k", "-bufsize", "1800k"],
    },
    {
      label: `${theme}-ambient-720p`,
      theme,
      width: 1280,
      height: 720,
      mode: "ambient",
      bitrate: 460_000,
      webm: path.join(MEDIA_DIR, `forge-ambient${suffix}-720p.webm`),
      mp4: path.join(MEDIA_DIR, `forge-ambient${suffix}-720p.mp4`),
      mp4Args: ["-crf", "27", "-maxrate", "850k", "-bufsize", "1200k"],
    },
  ];
}

async function main() {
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

  const themesToRun = requestedTheme === "all" ? ["dark", "light"] : [requestedTheme];
  const targets = themesToRun.flatMap(buildTargetsForTheme);
  const results = [];

  try {
    const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    const page = await context.newPage();

    for (const target of targets) {
      console.log(`Recording ${target.label} via canvas.captureStream() + MediaRecorder (12s)...`);
      const webmBytes = await captureVariant(page, baseUrl, {
        width: target.width,
        height: target.height,
        mode: target.mode,
        theme: target.theme,
        webmPath: target.webm,
        bitrate: target.bitrate,
        posterOutPath: target.poster,
      });
      results.push({
        file: path.relative(FRONTEND_DIR, target.webm),
        bytes: webmBytes,
      });

      if (target.poster) {
        results.push({
          file: path.relative(FRONTEND_DIR, target.poster),
          bytes: fs.statSync(target.poster).size,
        });
      }

      if (ffmpegPath) {
        const mp4Bytes = transcodeMp4(target.webm, target.mp4, target.mp4Args);
        results.push({
          file: path.relative(FRONTEND_DIR, target.mp4),
          bytes: mp4Bytes,
        });
      }
    }

    if (themesToRun.includes("dark")) {
      await generateOgBanner(page);
      results.push({
        file: "public/og-forge.png",
        bytes: fs.statSync(path.join(PUBLIC_DIR, "og-forge.png")).size,
      });
    }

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
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
