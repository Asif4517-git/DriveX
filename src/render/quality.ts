export type GraphicsPreset = 'potato' | 'low' | 'medium' | 'high' | 'ultra';
export interface RenderQuality {
  antialias: boolean;
  pixelRatioCap: number;
  shadows: boolean;
  shadowSize: number;
  drawDistance: number;
  vegetationDensity: number;
}

const PRESETS: Record<GraphicsPreset, RenderQuality> = {
  potato: {
    antialias: false,
    pixelRatioCap: 0.65,
    shadows: false,
    shadowSize: 256,
    drawDistance: 400,
    vegetationDensity: 0.25,
  },
  low: {
    antialias: false,
    pixelRatioCap: 0.85,
    shadows: false,
    shadowSize: 512,
    drawDistance: 650,
    vegetationDensity: 0.45,
  },
  medium: {
    antialias: false,
    pixelRatioCap: 1.2,
    shadows: true,
    shadowSize: 1024,
    drawDistance: 1000,
    vegetationDensity: 0.75,
  },
  high: {
    antialias: true,
    pixelRatioCap: 1.5,
    shadows: true,
    shadowSize: 2048,
    drawDistance: 1400,
    vegetationDensity: 1.0,
  },
  ultra: {
    antialias: true,
    pixelRatioCap: 2,
    shadows: true,
    shadowSize: 3072,
    drawDistance: 1800,
    vegetationDensity: 1.25,
  },
};

export function renderQuality(value: string | null): RenderQuality {
  const key = value ?? '';
  return Object.prototype.hasOwnProperty.call(PRESETS, key)
    ? PRESETS[key as GraphicsPreset]
    : PRESETS.medium;
}
