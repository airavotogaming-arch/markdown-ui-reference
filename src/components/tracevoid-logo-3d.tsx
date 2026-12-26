import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { cn } from "@/lib/utils";
import { BrandMark } from "./brand-mark";

// Pre-allocated math helpers (zero GC inside animation loop)
const _dummy = new THREE.Object3D();
const _orbitPos = new THREE.Vector3();

function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    if (!gl) return true;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function makeShape(points: Array<[number, number]>): THREE.Shape {
  const shape = new THREE.Shape();
  const first = points[0];
  if (!first) return shape;
  shape.moveTo(first[0], first[1]);
  for (let i = 1; i < points.length; i++) {
    const pt = points[i];
    if (pt) shape.lineTo(pt[0], pt[1]);
  }
  shape.closePath();
  return shape;
}

function extrudeBevel(
  points: Array<[number, number]>,
  depth: number,
  bevelThickness = 0.045,
  bevelSize = 0.028,
): THREE.ExtrudeGeometry {
  const geo = new THREE.ExtrudeGeometry(makeShape(points), {
    depth,
    bevelEnabled: true,
    bevelThickness,
    bevelSize,
    bevelSegments: 4,
    curveSegments: 24,
  });
  geo.translate(0, 0, -depth / 2);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Interactive 3D TraceVoid Sentinel Emblem built with procedural Three.js geometry.
 * Original circular segmented-wing crest inspired by tactical defense medallions.
 * Responds to pointer hover (3D magnetic tilt + sweeping rim light) and click (energy pulse spin).
 */
export function TraceVoidLogo3D({
  size = 164,
  className,
  nonInteractive = false,
}: {
  size?: number;
  className?: string;
  nonInteractive?: boolean;
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const pointerRef = useRef({ x: 0, y: 0, inside: false });
  const pulseRef = useRef(0);
  const spinBoostRef = useRef(0);
  const [webglReady, setWebglReady] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container || typeof window === "undefined") return;

    const isSoftwareGl = detectSoftwareGl();
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(size, size);
    renderer.setClearColor(0x000000, 0);
    renderer.domElement.style.display = "block";
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);
    camera.position.set(0, 0, 5.4);

    // Studio environment map for crisp metallic reflections on every device
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTex = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    pmremGenerator.dispose();

    // Balanced studio 3-point warm/cool lighting rig
    const hemi = new THREE.HemisphereLight(0xd8b4fe, 0x1a1328, 0.9);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff4e8, 2.4);
    keyLight.position.set(3.5, 4.2, 5.5);
    scene.add(keyLight);

    const rimLight = new THREE.PointLight(0xa855f7, 7.5, 16, 2);
    rimLight.position.set(-2.8, -1.6, 2.4);
    scene.add(rimLight);

    const accentLight = new THREE.PointLight(0x38bdf8, 3.8, 14, 2);
    accentLight.position.set(2.8, 1.8, -1.8);
    scene.add(accentLight);

    // Materials (varied roughness & metalness across adjacent parts)
    const titaniumMat = new THREE.MeshPhysicalMaterial({
      color: 0xd9d4ea,
      metalness: 0.94,
      roughness: 0.22,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
      iridescence: 0.45,
      iridescenceIOR: 1.4,
    });

    const bladeDarkMat = new THREE.MeshPhysicalMaterial({
      color: 0x3b2c59,
      metalness: 0.88,
      roughness: 0.28,
      clearcoat: 0.7,
      clearcoatRoughness: 0.18,
    });

    const obsidianMat = new THREE.MeshStandardMaterial({
      color: 0x14111a,
      metalness: 0.35,
      roughness: 0.64,
    });

    const glowMat = new THREE.MeshStandardMaterial({
      color: 0xc084fc,
      emissive: 0x9333ea,
      emissiveIntensity: 1.65,
      metalness: 0.4,
      roughness: 0.2,
    });

    const coreCrystalMat = new THREE.MeshPhysicalMaterial({
      color: 0xf3e8ff,
      emissive: 0xa855f7,
      emissiveIntensity: 2.0,
      metalness: 0.2,
      roughness: 0.08,
      clearcoat: 1.0,
    });

    const gyroVioletMat = new THREE.MeshStandardMaterial({
      color: 0xc084fc,
      emissive: 0x7c3aed,
      emissiveIntensity: 1.15,
      metalness: 0.85,
      roughness: 0.25,
      transparent: true,
      opacity: 0.9,
    });

    const gyroSilverMat = new THREE.MeshStandardMaterial({
      color: 0x93c5fd,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.55,
      metalness: 0.92,
      roughness: 0.18,
      transparent: true,
      opacity: 0.68,
    });

    const nodeMat = new THREE.MeshStandardMaterial({
      color: 0xe9d5ff,
      emissive: 0xa855f7,
      emissiveIntensity: 1.2,
      metalness: 0.5,
      roughness: 0.2,
    });

    // Track geometries for clean disposal
    const geometries: THREE.BufferGeometry[] = [];
    const track = <T extends THREE.BufferGeometry>(g: T): T => {
      geometries.push(g);
      return g;
    };

    // Root hero assembly
    const root = new THREE.Group();
    scene.add(root);

    const emblem = new THREE.Group();
    root.add(emblem);

    // 1. Outer beveled titanium frame ring
    const outerRingShape = new THREE.Shape();
    outerRingShape.absarc(0, 0, 1.48, 0, Math.PI * 2, false);
    const outerHole = new THREE.Path();
    outerHole.absarc(0, 0, 1.28, 0, Math.PI * 2, true);
    outerRingShape.holes.push(outerHole);
    const outerRingGeo = track(
      new THREE.ExtrudeGeometry(outerRingShape, {
        depth: 0.2,
        bevelEnabled: true,
        bevelThickness: 0.05,
        bevelSize: 0.035,
        bevelSegments: 4,
        curveSegments: 64,
      }),
    );
    outerRingGeo.translate(0, 0, -0.1);
    emblem.add(new THREE.Mesh(outerRingGeo, titaniumMat));

    // 2. Glowing inner violet energy channel ring
    const innerGlowGeo = track(new THREE.TorusGeometry(1.24, 0.032, 16, 72));
    emblem.add(new THREE.Mesh(innerGlowGeo, glowMat));

    // 3. Obsidian recessed backing disc
    const backDiscGeo = track(new THREE.CylinderGeometry(1.26, 1.26, 0.08, 64));
    backDiscGeo.rotateX(Math.PI / 2);
    const backDisc = new THREE.Mesh(backDiscGeo, obsidianMat);
    backDisc.position.z = -0.05;
    emblem.add(backDisc);

    // 4. Precision outer perimeter micro-bolts (InstancedMesh: 12 nodes)
    const boltGeo = track(new THREE.CylinderGeometry(0.036, 0.036, 0.29, 8));
    boltGeo.rotateX(Math.PI / 2);
    const bolts = new THREE.InstancedMesh(boltGeo, titaniumMat, 12);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      _dummy.position.set(Math.cos(a) * 1.38, Math.sin(a) * 1.38, 0);
      _dummy.rotation.set(0, 0, a);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();
      bolts.setMatrixAt(i, _dummy.matrix);
    }
    bolts.instanceMatrix.needsUpdate = true;
    bolts.computeBoundingSphere();
    emblem.add(bolts);

    // Helper for symmetric crest & blade armor extruded on BOTH front and back feel
    const crestZ = 0.08;

    // 5. Central armored sentinel crown / upper swept shoulders
    const crownGeo = track(
      extrudeBevel(
        [
          [0, 1.06],
          [0.24, 0.65],
          [0.92, 0.44],
          [0.62, 0.06],
          [0, 0.3],
          [-0.62, 0.06],
          [-0.92, 0.44],
          [-0.24, 0.65],
        ],
        0.15,
        0.045,
        0.025,
      ),
    );
    const crownMesh = new THREE.Mesh(crownGeo, titaniumMat);
    crownMesh.position.z = crestZ;
    emblem.add(crownMesh);

    // 6. Central lower armored shield wedge
    const wedgeGeo = track(
      extrudeBevel(
        [
          [0, 0.14],
          [0.42, -0.06],
          [0.25, -0.96],
          [0, -1.08],
          [-0.25, -0.96],
          [-0.42, -0.06],
        ],
        0.14,
        0.04,
        0.022,
      ),
    );
    const wedgeMesh = new THREE.Mesh(wedgeGeo, titaniumMat);
    wedgeMesh.position.z = crestZ - 0.01;
    emblem.add(wedgeMesh);

    // 7. Inner glowing core crystal diamond inside the sentinel crown
    const coreGeo = track(
      extrudeBevel(
        [
          [0, 0.77],
          [0.14, 0.56],
          [0, 0.38],
          [-0.14, 0.56],
        ],
        0.1,
        0.03,
        0.015,
      ),
    );
    const coreMesh = new THREE.Mesh(coreGeo, coreCrystalMat);
    coreMesh.position.z = crestZ + 0.09;
    emblem.add(coreMesh);

    // 8. Center vertical energy spine strip down the lower shield wedge
    const spineGeo = track(
      extrudeBevel(
        [
          [0, 0.02],
          [0.065, -0.06],
          [0.04, -0.78],
          [0, -0.88],
          [-0.04, -0.78],
          [-0.065, -0.06],
        ],
        0.06,
        0.015,
        0.01,
      ),
    );
    const spineMesh = new THREE.Mesh(spineGeo, glowMat);
    spineMesh.position.z = crestZ + 0.08;
    emblem.add(spineMesh);

    // 9. Six symmetric beveled segmented wing blades (3 left, 3 right)
    const wingBladeSets: Array<Array<[number, number]>> = [
      // Outer blade
      [
        [1.06, 0.28],
        [0.84, 0.14],
        [0.71, -0.58],
        [0.95, -0.44],
      ],
      // Middle blade
      [
        [0.78, 0.08],
        [0.58, -0.02],
        [0.48, -0.79],
        [0.66, -0.66],
      ],
      // Inner blade
      [
        [0.54, -0.06],
        [0.37, -0.14],
        [0.31, -0.92],
        [0.44, -0.84],
      ],
    ];

    wingBladeSets.forEach((pts, idx) => {
      const mat = idx === 1 ? bladeDarkMat : titaniumMat;
      const rightGeo = track(extrudeBevel(pts, 0.12, 0.036, 0.02));
      const rightMesh = new THREE.Mesh(rightGeo, mat);
      rightMesh.position.z = crestZ - idx * 0.012;
      emblem.add(rightMesh);

      const leftPts = pts
        .map(([x, y]): [number, number] => [-x, y])
        .reverse();
      const leftGeo = track(extrudeBevel(leftPts, 0.12, 0.036, 0.02));
      const leftMesh = new THREE.Mesh(leftGeo, mat);
      leftMesh.position.z = crestZ - idx * 0.012;
      emblem.add(leftMesh);
    });

    // 10. Counter-rotating holographic gyroscope rings around the emblem
    const gyroOuter = new THREE.Group();
    const arcGeo1 = track(new THREE.TorusGeometry(1.78, 0.018, 12, 84, Math.PI * 1.45));
    const arcMesh1 = new THREE.Mesh(arcGeo1, gyroVioletMat);
    gyroOuter.add(arcMesh1);
    gyroOuter.rotation.set(0.55, 0.35, 0);
    root.add(gyroOuter);

    const gyroInner = new THREE.Group();
    const arcGeo2 = track(new THREE.TorusGeometry(1.66, 0.013, 12, 80, Math.PI * 1.15));
    const arcMesh2 = new THREE.Mesh(arcGeo2, gyroSilverMat);
    gyroInner.add(arcMesh2);
    gyroInner.rotation.set(-0.62, 0.85, 0.4);
    root.add(gyroInner);

    // 11. Orbiting telemetry micro-particles (InstancedMesh: 36 nodes)
    const particleCount = 36;
    const particleGeo = track(new THREE.OctahedronGeometry(0.028, 0));
    const particles = new THREE.InstancedMesh(particleGeo, nodeMat, particleCount);
    particles.frustumCulled = false;
    const particleSeeds = Array.from({ length: particleCount }, (_, i) => ({
      angle: (i / particleCount) * Math.PI * 2,
      radius: 1.62 + (i % 5) * 0.12,
      speed: 0.25 + (i % 7) * 0.06,
      tilt: (i % 3 - 1) * 0.45,
      phase: i * 1.37,
    }));
    root.add(particles);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    setWebglReady(true);

    // Animation loop (paced with afterDraw on software WebGL)
    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();
    let rotX = 0;
    let rotY = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function tick() {
      if (disposed) return;
      const delta = Math.min(clock.getDelta(), 0.05);
      const t = clock.getElapsedTime();

      // Decay click pulse & spin boost
      pulseRef.current = THREE.MathUtils.damp(pulseRef.current, 0, 3.2, delta);
      spinBoostRef.current = THREE.MathUtils.damp(spinBoostRef.current, 0, 2.8, delta);

      const p = pointerRef.current;
      const targetRotY = prefersReducedMotion
        ? 0
        : p.inside
          ? p.x * 0.65
          : Math.sin(t * 0.72) * 0.34;
      const targetRotX = prefersReducedMotion
        ? 0
        : p.inside
          ? -p.y * 0.45
          : Math.cos(t * 0.55) * 0.14;

      rotY = THREE.MathUtils.damp(rotY, targetRotY + spinBoostRef.current, 6.0, delta);
      rotX = THREE.MathUtils.damp(rotX, targetRotX, 6.0, delta);

      emblem.rotation.y = rotY;
      emblem.rotation.x = rotX;
      emblem.rotation.z = prefersReducedMotion ? 0 : Math.sin(t * 0.4) * 0.04;
      emblem.position.y = prefersReducedMotion ? 0 : Math.sin(t * 1.45) * 0.075;

      const scalePulse = 1 + pulseRef.current * 0.09;
      emblem.scale.setScalar(scalePulse);

      // Gyroscope rings counter-rotate cleanly
      gyroOuter.rotation.z += delta * (0.45 + pulseRef.current * 2.2);
      gyroOuter.rotation.y = Math.sin(t * 0.35) * 0.55 + 0.35;
      gyroInner.rotation.z -= delta * (0.62 + pulseRef.current * 2.6);
      gyroInner.rotation.x = Math.cos(t * 0.42) * 0.42 - 0.55;

      // Sweeping rim light tracks pointer for metallic glint
      rimLight.position.x = THREE.MathUtils.damp(
        rimLight.position.x,
        p.inside ? p.x * 3.4 : Math.sin(t * 0.9) * 2.6,
        5,
        delta,
      );
      rimLight.position.y = THREE.MathUtils.damp(
        rimLight.position.y,
        p.inside ? p.y * 2.8 : Math.cos(t * 0.7) * 1.8,
        5,
        delta,
      );
      glowMat.emissiveIntensity = 1.4 + Math.sin(t * 2.4) * 0.35 + pulseRef.current * 2.4;
      coreCrystalMat.emissiveIntensity = 1.8 + Math.sin(t * 3.1) * 0.4 + pulseRef.current * 2.8;

      // Update orbiting micro-nodes
      for (let i = 0; i < particleCount; i++) {
        const seed = particleSeeds[i];
        if (!seed) continue;
        const ang = seed.angle + t * seed.speed + pulseRef.current * 1.6;
        _orbitPos.set(
          Math.cos(ang) * seed.radius,
          Math.sin(ang) * seed.radius * Math.cos(seed.tilt) + Math.sin(t + seed.phase) * 0.08,
          Math.sin(ang) * Math.sin(seed.tilt) * 0.95,
        );
        _dummy.position.copy(_orbitPos);
        _dummy.rotation.set(t * 1.2 + seed.phase, t * 0.9, 0);
        const s = 0.65 + Math.sin(t * 2.5 + seed.phase) * 0.3 + pulseRef.current * 0.55;
        _dummy.scale.setScalar(s);
        _dummy.updateMatrix();
        particles.setMatrixAt(i, _dummy.matrix);
      }
      particles.instanceMatrix.needsUpdate = true;

      renderer.render(scene, camera);

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      geometries.forEach((g) => g.dispose());
      titaniumMat.dispose();
      bladeDarkMat.dispose();
      obsidianMat.dispose();
      glowMat.dispose();
      coreCrystalMat.dispose();
      gyroVioletMat.dispose();
      gyroSilverMat.dispose();
      nodeMat.dispose();
      envTex.dispose();
      renderer.dispose();
    };
  }, [size]);

  const content = (
    <>
      {/* Subtle ambient glow behind the floating 3D crest */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-3 rounded-full bg-[radial-gradient(circle,color-mix(in_oklab,var(--primary-glow)_42%,transparent)_0%,transparent_72%)] blur-xl transition-opacity duration-300 group-hover:opacity-100"
      />
      <div ref={mountRef} className="relative size-full" />
      {!webglReady && (
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center p-3">
          <BrandMark className="size-full drop-shadow-[0_0_24px_var(--primary-glow)]" />
        </span>
      )}
    </>
  );

  if (nonInteractive) {
    return (
      <div
        role="img"
        aria-label="TraceVoid 3D emblem"
        style={{ width: size, height: size }}
        className={cn(
          "group relative shrink-0 select-none rounded-full",
          className,
        )}
      >
        {content}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => {
        pulseRef.current = 1.0;
        spinBoostRef.current += Math.PI * 2;
      }}
      onPointerMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
        const y = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
        pointerRef.current = { x, y, inside: true };
      }}
      onPointerLeave={() => {
        pointerRef.current = { x: 0, y: 0, inside: false };
      }}
      aria-label="TraceVoid interactive 3D emblem — click to pulse spin"
      title="Move cursor to tilt · Click to pulse spin"
      style={{ width: size, height: size }}
      className={cn(
        "group relative shrink-0 cursor-pointer select-none rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-primary",
        className,
      )}
    >
      {content}
    </button>
  );
}
