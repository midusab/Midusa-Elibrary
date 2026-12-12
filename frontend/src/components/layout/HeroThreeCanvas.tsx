import { useEffect, useRef } from 'react';
import * as THREE from 'three';

export interface HeroThreeCanvasProps {
  slideIndex?: number;
}

/**
 * Lightweight, Google-clean Three.js WebGL ambient 3D particle wave & floating geometry
 * rendered with alpha transparency over pure white (#ffffff).
 */
export default function HeroThreeCanvas({ slideIndex = 0 }: HeroThreeCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const slideTargetRef = useRef(0);

  useEffect(() => {
    slideTargetRef.current = slideIndex;
  }, [slideIndex]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const isMobileViewport = typeof window !== 'undefined' && window.innerWidth < 768;
    const hasFinePointer =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(pointer: fine)').matches;

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isMobileViewport,
        alpha: true,
        powerPreference: isMobileViewport ? 'low-power' : 'high-performance',
      });
    } catch {
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, isMobileViewport ? 1.5 : 2);
    renderer.setPixelRatio(dpr);
    renderer.setClearColor(0x000000, 0);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || (isMobileViewport ? 380 : 460);
    renderer.setSize(width, height);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / Math.max(1, height), 0.1, 100);
    camera.position.set(0, 2.2, 11.5);
    camera.lookAt(0, 0, 0);

    // 1. Adaptive 3D DodgerBlue Particle Wave Field (lighter geometry on mobile for 60fps & battery)
    const cols = isMobileViewport ? 24 : 42;
    const rows = isMobileViewport ? 10 : 20;
    const count = cols * rows;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const baseCoords: Array<{ x: number; z: number }> = [];

    const colorPrimary = new THREE.Color('#1E90FF');
    const colorSoft = new THREE.Color('#60a5fa');
    const colorFadedBlue = new THREE.Color('#dbeafe');

    let ptr = 0;
    for (let ix = 0; ix < cols; ix++) {
      for (let iz = 0; iz < rows; iz++) {
        const x = (ix - cols / 2) * 0.56;
        const z = (iz - rows / 2) * 0.52;
        baseCoords.push({ x, z });

        positions[ptr * 3] = x;
        positions[ptr * 3 + 1] = 0;
        positions[ptr * 3 + 2] = z;

        // Blend upper crests in DodgerBlue into a soft faded DodgerBlue mist toward the lower rows
        const depthT = iz / Math.max(1, rows - 1);
        const sideT = ix / cols;
        const baseBlue = colorPrimary.clone().lerp(colorSoft, Math.abs(0.5 - sideT) * 0.75);
        const c = baseBlue.lerp(colorFadedBlue, Math.pow(depthT, 1.1) * 0.85);
        colors[ptr * 3] = c.r;
        colors[ptr * 3 + 1] = c.g;
        colors[ptr * 3 + 2] = c.b;
        ptr++;
      }
    }

    const particleGeom = new THREE.BufferGeometry();
    particleGeom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    particleGeom.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const particleMat = new THREE.PointsMaterial({
      size: 0.105,
      vertexColors: true,
      transparent: true,
      opacity: 0.44,
      sizeAttenuation: true,
      depthWrite: false,
    });

    const wavePoints = new THREE.Points(particleGeom, particleMat);
    wavePoints.position.set(2.0, -1.65, -2.2);
    wavePoints.rotation.x = 0.28;
    scene.add(wavePoints);

    // Subtle faded DodgerBlue undulating wireframe wave sitting beneath the particle crests
    const shadowWaveGeom = new THREE.PlaneGeometry(
      24,
      11,
      isMobileViewport ? 20 : 36,
      isMobileViewport ? 8 : 16
    );
    const shadowWaveMat = new THREE.MeshBasicMaterial({
      color: 0x1e90ff,
      wireframe: true,
      transparent: true,
      opacity: 0.08,
      depthWrite: false,
    });
    const shadowWave = new THREE.Mesh(shadowWaveGeom, shadowWaveMat);
    shadowWave.rotation.x = -Math.PI / 2 + 0.28;
    shadowWave.position.set(1.8, -2.05, -2.4);
    scene.add(shadowWave);
    const shadowBasePos = shadowWaveGeom.attributes.position.array.slice();

    // 2. Two Ultra-Subtle 3D Floating Ribbon Rings (Google geometric accent)
    const ringGeom1 = new THREE.TorusGeometry(2.6, 0.014, 16, 100);
    const ringMat1 = new THREE.MeshBasicMaterial({
      color: 0x1e90ff,
      transparent: true,
      opacity: 0.14,
    });
    const ring1 = new THREE.Mesh(ringGeom1, ringMat1);
    ring1.position.set(4.1, 0.4, -2.2);
    ring1.rotation.set(1.1, 0.35, 0);
    scene.add(ring1);

    const ringGeom2 = new THREE.TorusGeometry(3.5, 0.01, 16, 100);
    const ringMat2 = new THREE.MeshBasicMaterial({
      color: 0x60a5fa,
      transparent: true,
      opacity: 0.11,
    });
    const ring2 = new THREE.Mesh(ringGeom2, ringMat2);
    ring2.position.set(4.1, 0.4, -2.5);
    ring2.rotation.set(0.7, -0.5, 0.2);
    scene.add(ring2);

    // Smooth mouse parallax state (desktop / fine pointer only)
    const pointer = { x: 0, y: 0, targetX: 0, targetY: 0 };
    const handlePointerMove = (e: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointer.targetX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      pointer.targetY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    };
    if (hasFinePointer) {
      window.addEventListener('mousemove', handlePointerMove, { passive: true });
    }

    // Resize observer
    const handleResize = () => {
      if (!container || !renderer) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || (isMobileViewport ? 380 : 460);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    // Pause WebGL render loop automatically when scrolled off-screen or tab is hidden
    let isVisible = true;
    let isTabVisible = typeof document === 'undefined' ? true : !document.hidden;
    let rafId = 0;
    let slidePhase = 0;
    const clock = new THREE.Clock();

    const startLoop = () => {
      if (rafId || !isVisible || !isTabVisible) return;
      rafId = requestAnimationFrame(animate);
    };

    const stopLoop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const intersectionObserver = new IntersectionObserver(
      ([entry]) => {
        isVisible = Boolean(entry?.isIntersecting);
        if (isVisible && isTabVisible) startLoop();
        else stopLoop();
      },
      { threshold: 0.01 }
    );
    intersectionObserver.observe(container);

    const handleVisibilityChange = () => {
      isTabVisible = !document.hidden;
      if (isVisible && isTabVisible) startLoop();
      else stopLoop();
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const animate = () => {
      rafId = 0;
      if (!isVisible || !isTabVisible) return;
      rafId = requestAnimationFrame(animate);
      const t = prefersReducedMotion ? 0 : clock.getElapsedTime();

      // Smoothly interpolate pointer & slide-based phase shift
      pointer.x += (pointer.targetX - pointer.x) * 0.04;
      pointer.y += (pointer.targetY - pointer.y) * 0.04;
      slidePhase += (slideTargetRef.current * 0.85 - slidePhase) * 0.04;

      const posAttr = particleGeom.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < count; i++) {
        const { x, z } = baseCoords[i];
        const y =
          Math.sin(x * 0.55 + t * 0.85 + slidePhase) * 0.34 +
          Math.cos(z * 0.65 + t * 0.65 - slidePhase * 0.5) * 0.24;
        posAttr.setY(i, y);
      }
      posAttr.needsUpdate = true;

      wavePoints.rotation.y = pointer.x * 0.12 + slidePhase * 0.06;
      wavePoints.position.y = -1.65 - pointer.y * 0.25;

      // Animate the dark wireframe wave beneath in sync with the particle wave
      const swAttr = shadowWaveGeom.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < swAttr.count; i++) {
        const sx = shadowBasePos[i * 3];
        const sy = shadowBasePos[i * 3 + 1];
        const sz =
          Math.sin(sx * 0.5 + t * 0.8 + slidePhase) * 0.32 +
          Math.cos(sy * 0.6 + t * 0.6 - slidePhase * 0.5) * 0.22;
        swAttr.setZ(i, sz);
      }
      swAttr.needsUpdate = true;
      shadowWave.rotation.z = pointer.x * 0.06;

      ring1.rotation.z = t * 0.14 + slidePhase * 0.3;
      ring1.rotation.x = 1.1 + pointer.y * 0.18;
      ring2.rotation.z = -t * 0.1 - slidePhase * 0.2;
      ring2.rotation.y = -0.5 + pointer.x * 0.22;

      renderer?.render(scene, camera);
    };

    startLoop();

    return () => {
      stopLoop();
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (hasFinePointer) {
        window.removeEventListener('mousemove', handlePointerMove);
      }
      particleGeom.dispose();
      particleMat.dispose();
      shadowWaveGeom.dispose();
      shadowWaveMat.dispose();
      ringGeom1.dispose();
      ringMat1.dispose();
      ringGeom2.dispose();
      ringMat2.dispose();
      renderer?.dispose();
      if (renderer?.domElement && renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="absolute inset-0 pointer-events-none z-0 overflow-hidden"
    >
      {/* Smooth faded DodgerBlue wash sitting beneath the Three.js waves */}
      <div
        className="absolute inset-x-0 bottom-0 h-36 sm:h-44 pointer-events-none z-10"
        style={{
          background:
            'linear-gradient(to top, rgba(30, 144, 255, 0.13) 0%, rgba(30, 144, 255, 0.045) 48%, rgba(255, 255, 255, 0) 100%)',
        }}
      />
    </div>
  );
}
