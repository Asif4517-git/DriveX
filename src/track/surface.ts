import * as THREE from 'three';

const cache = new Map<string, THREE.Texture>();

function createProceduralSurfaceCanvas(
  kind: 'asphalt' | 'grass' | 'concrete' | 'asphalt-normal',
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  if (kind === 'asphalt') {
    ctx.fillStyle = '#2d3138';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4500; i++) {
      const x = (i * 73) % 256;
      const y = (i * 139) % 256;
      const v = 36 + ((i * 29) % 26);
      ctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
      ctx.fillRect(x, y, 2, 2);
    }
  } else if (kind === 'grass') {
    ctx.fillStyle = '#4b6b3c';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 3800; i++) {
      const x = (i * 97) % 256;
      const y = (i * 151) % 256;
      const g = 88 + ((i * 31) % 38);
      ctx.fillStyle = `rgb(${Math.round(g * 0.68)},${g},${Math.round(g * 0.5)})`;
      ctx.fillRect(x, y, 2, 3);
    }
  } else if (kind === 'concrete') {
    ctx.fillStyle = '#8b929a';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2400; i++) {
      const x = (i * 61) % 256;
      const y = (i * 113) % 256;
      const v = 125 + ((i * 19) % 30);
      ctx.fillStyle = `rgb(${v},${v},${v + 2})`;
      ctx.fillRect(x, y, 2, 2);
    }
  } else {
    // Normal map neutral blue with micro-grain
    ctx.fillStyle = 'rgb(128,128,255)';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 3000; i++) {
      const x = (i * 83) % 256;
      const y = (i * 149) % 256;
      const nx = 120 + ((i * 17) % 16);
      const ny = 120 + ((i * 23) % 16);
      ctx.fillStyle = `rgb(${nx},${ny},255)`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  return canvas;
}

export function surfaceTexture(
  kind: 'asphalt' | 'grass' | 'concrete' | 'asphalt-normal',
): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const existing = cache.get(kind);
  if (existing) return existing;

  const fallbackCanvas = createProceduralSurfaceCanvas(kind);
  const texture = new THREE.CanvasTexture(fallbackCanvas);
  texture.colorSpace =
    kind === 'asphalt-normal' ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  cache.set(kind, texture);
  return texture;
}
