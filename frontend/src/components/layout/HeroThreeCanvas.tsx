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

    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setClearColor(0x000000, 0);

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || 460;
    renderer.setSize(width, height);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / Math.max(1, height), 0.1, 100);
    camera.position.set(0, 2.2, 11.5);
    camera.lookAt(0, 0, 0);

    // 1. Undulating 3D DodgerBlue & Ice-Blue Particle Wave Field
    const cols = 42;
    const rows = 20;
    const count = cols * rows;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const baseCoords: Array<{ x: number; z: number }> = [];

    const colorPrimary = new THREE.Color('#1E90FF');
    const colorSoft = new THREE.Color('#93c5fd');
    const colorMint = new THREE.Color('#60a5fa');

    let ptr = 0;
    for (let ix = 0; ix < cols; ix++) {
      for (let iz = 0; iz < rows; iz++) {
        const x = (ix - cols / 2) * 0.56;
        const z = (iz - rows / 2) * 0.52;
        baseCoords.push({ x, z });

        positions[ptr * 3] = x;
        positions[ptr * 3 + 1] = 0;
        positions[ptr * 3 + 2] = z;

        const t = ix / cols;
        const c = colorPrimary.clone().lerp(t > 0.5 ? colorSoft : colorMint, Math.abs(0.5 - t) * 1.4);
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
      size: 0.095,
      vertexColors: true,
      transparent: true,
      opacity: 0.36,
      sizeAttenuation: true,
      depthWrite: false,
    });

    const wavePoints = new THREE.Points(particleGeom, particleMat);
    wavePoints.position.set(2.2, -1.5, -2.5);
    wavePoints.rotation.x = 0.25;
    scene.add(wavePoints);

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

    // Smooth mouse parallax state
    const pointer = { x: 0, y: 0, targetX: 0, targetY: 0 };
    const handlePointerMove = (e: MouseEvent) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointer.targetX = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      pointer.targetY = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    };
    window.addEventListener('mousemove', handlePointerMove, { passive: true });

    // Resize observer
    const handleResize = () => {
      if (!container || !renderer) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || 460;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    let rafId = 0;
    let slidePhase = 0;
    const clock = new THREE.Clock();

    const animate = () => {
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
      wavePoints.position.y = -1.5 - pointer.y * 0.25;

      ring1.rotation.z = t * 0.14 + slidePhase * 0.3;
      ring1.rotation.x = 1.1 + pointer.y * 0.18;
      ring2.rotation.z = -t * 0.1 - slidePhase * 0.2;
      ring2.rotation.y = -0.5 + pointer.x * 0.22;

      renderer?.render(scene, camera);
    };

    animate();

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      window.removeEventListener('mousemove', handlePointerMove);
      particleGeom.dispose();
      particleMat.dispose();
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
    />
  );
}
