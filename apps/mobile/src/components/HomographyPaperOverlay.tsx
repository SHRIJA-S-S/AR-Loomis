import React, { useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import Svg, { Polygon, Path, Circle } from 'react-native-svg';
import Animated, { useAnimatedProps, SharedValue } from 'react-native-reanimated';
import {
  StepLayer,
  Point2D,
  PaperCornerTuple,
  HomographyMatrix,
  PaperOrientation,
  getPaperDimensionsMm,
  mapNormalizedArtToPaperNorm,
  computePaperNormToScreenHomography,
} from '@forma/loomis-core';
import { OverlayColor } from '../services/store';

const AnimatedPolygon = Animated.createAnimatedComponent(Polygon);
const AnimatedPath = Animated.createAnimatedComponent(Path);

interface HomographyPaperOverlayProps {
  layers: StepLayer[];
  /** Optional previous-step layers rendered faded beneath the active step */
  fadedLayers?: StepLayer[];
  homography: HomographyMatrix | null;
  paperCorners: PaperCornerTuple;
  paperOrientation?: PaperOrientation;
  viewWidth: number;
  viewHeight: number;
  opacity: number;
  overlayColor: OverlayColor;
  /** Stroke width multiplier (default 1.0) */
  strokeScale?: number;
  isFlipped: boolean;
  showGrid: boolean;
  showAlignmentPattern?: boolean;
  isLocked: boolean;
  overlayScale?: number;
  nudgeXMm?: number;
  nudgeYMm?: number;
  artAspect?: number;
  sharedCornersSV?: SharedValue<number[]>;
  /** 3x3 row-major matrix mapping normalized paper [0,1]x[0,1] -> screen px */
  sharedHomographySV?: SharedValue<number[]>;
}

const COLOR_MAP: Record<OverlayColor, string> = {
  black: '#141416',
  cyan: '#00E5FF',
  red: '#FF334B',
};

function parsePathDataPoints(d: string): Point2D[] {
  const pts: Point2D[] = [];
  const regex = /([ML])\s*([-\d.]+)\s+([-\d.]+)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(d)) !== null) {
    const x = parseFloat(match[2]);
    const y = parseFloat(match[3]);
    if (!isNaN(x) && !isNaN(y)) {
      pts.push({ x, y });
    }
  }
  return pts;
}

/**
 * Projects flat normalized paper polylines [u0, v0, u1, v1, ...] through a 3x3
 * paper-to-screen homography matrix into an SVG path string inside UI worklet.
 */
function projectPaperPolylinesWorklet(polylines: number[][], h: number[]): string {
  'worklet';
  if (!h || h.length < 9 || polylines.length === 0) return '';
  const h0 = h[0], h1 = h[1], h2 = h[2];
  const h3 = h[3], h4 = h[4], h5 = h[5];
  const h6 = h[6], h7 = h[7], h8 = h[8];
  let out = '';
  for (let p = 0; p < polylines.length; p++) {
    const pts = polylines[p];
    const len = pts.length;
    if (len < 4) continue;
    for (let i = 0; i < len; i += 2) {
      const u = pts[i];
      const v = pts[i + 1];
      const w = h6 * u + h7 * v + h8;
      const invW = Math.abs(w) > 1e-6 ? 1 / w : 1;
      const sx = (h0 * u + h1 * v + h2) * invW;
      const sy = (h3 * u + h4 * v + h5) * invW;
      out += (i === 0 ? 'M' : 'L') + sx.toFixed(1) + ' ' + sy.toFixed(1);
    }
  }
  return out;
}

function layerToPaperPolylines(
  layer: StepLayer,
  toPaperNorm: (p: Point2D) => Point2D
): number[][] {
  const result: number[][] = [];

  if (
    (layer.type === 'circle' || layer.type === 'ellipse' || layer.rx !== undefined) &&
    layer.cx !== undefined &&
    layer.cy !== undefined
  ) {
    const rx = layer.rx !== undefined ? layer.rx : layer.r || 0.1;
    const ry = layer.ry !== undefined ? layer.ry : layer.r || 0.1;
    const rotRad = ((layer.rotation || 0) * Math.PI) / 180;
    const cosRot = Math.cos(rotRad);
    const sinRot = Math.sin(rotRad);
    const numPoints = 32;
    const flat: number[] = [];
    for (let i = 0; i <= numPoints; i++) {
      const theta = (i / numPoints) * 2 * Math.PI;
      const ex = rx * Math.cos(theta);
      const ey = ry * Math.sin(theta);
      const pt = toPaperNorm({
        x: layer.cx + (ex * cosRot - ey * sinRot),
        y: layer.cy + (ex * sinRot + ey * cosRot),
      });
      flat.push(pt.x, pt.y);
    }
    result.push(flat);
    return result;
  }

  if (layer.type === 'line' && layer.points && layer.points.length >= 2) {
    const p1 = toPaperNorm(layer.points[0]);
    const p2 = toPaperNorm(layer.points[1]);
    result.push([p1.x, p1.y, p2.x, p2.y]);
    return result;
  }

  if (layer.type === 'polyline' && layer.points && layer.points.length >= 2) {
    const flat: number[] = [];
    for (let i = 0; i < layer.points.length; i++) {
      const pt = toPaperNorm(layer.points[i]);
      flat.push(pt.x, pt.y);
    }
    result.push(flat);
    return result;
  }

  if (layer.type === 'path') {
    let pts = layer.points;
    if ((!pts || pts.length === 0) && layer.pathData) {
      pts = parsePathDataPoints(layer.pathData);
    }
    if (pts && pts.length >= 2) {
      const flat: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const pt = toPaperNorm(pts[i]);
        flat.push(pt.x, pt.y);
      }
      result.push(flat);
    }
  }

  return result;
}

export const HomographyPaperOverlay: React.FC<HomographyPaperOverlayProps> = ({
  layers,
  fadedLayers = [],
  homography,
  paperCorners,
  paperOrientation = 'portrait',
  viewWidth,
  viewHeight,
  opacity,
  overlayColor,
  strokeScale = 1.0,
  isFlipped,
  showGrid,
  showAlignmentPattern = false,
  overlayScale = 0.9,
  nudgeXMm = 0,
  nudgeYMm = 0,
  artAspect = 0.75,
  sharedCornersSV,
  sharedHomographySV,
}) => {
  const activeColor = COLOR_MAP[overlayColor];
  const secondaryColor =
    overlayColor === 'black' ? '#4B5563' : 'rgba(255, 255, 255, 0.85)';
  const fadedColor =
    overlayColor === 'black'
      ? 'rgba(20, 20, 22, 0.32)'
      : overlayColor === 'cyan'
      ? 'rgba(0, 229, 255, 0.32)'
      : 'rgba(255, 51, 75, 0.32)';

  // Store ALL drawing lines in normalized paper coordinates (0..1, A4 1:1.414)
  const paperPolylines = useMemo(() => {
    const placement = {
      orientation: paperOrientation,
      scale: overlayScale,
      nudgeXMm,
      nudgeYMm,
      artAspect,
      isFlipped,
    };
    const toPaperNorm = (p: Point2D): Point2D =>
      mapNormalizedArtToPaperNorm(p, placement);

    const primary: number[][] = [];
    const secondary: number[][] = [];
    const faded: number[][] = [];

    for (const layer of fadedLayers) {
      faded.push(...layerToPaperPolylines(layer, toPaperNorm));
    }

    for (const layer of layers) {
      const polys = layerToPaperPolylines(layer, toPaperNorm);
      const st = layer.style.stroke;
      const isFadedStyle =
        st.startsWith('rgba') || (layer.style.opacity !== undefined && layer.style.opacity < 0.5);
      if (isFadedStyle) {
        faded.push(...polys);
      } else if (st === '#4A4A4D' || st === '#6B7280' || st === '#4B5563' || layer.style.strokeDasharray) {
        secondary.push(...polys);
      } else {
        primary.push(...polys);
      }
    }

    // 3x3 Composition grid in normalized paper coordinates [0..1]
    const grid: number[][] = [];
    if (showGrid) {
      for (const t of [0.333, 0.667]) {
        const v1 = toPaperNorm({ x: t, y: 0 });
        const v2 = toPaperNorm({ x: t, y: 1 });
        grid.push([v1.x, v1.y, v2.x, v2.y]);
        const h1 = toPaperNorm({ x: 0, y: t });
        const h2 = toPaperNorm({ x: 1, y: t });
        grid.push([h1.x, h1.y, h2.x, h2.y]);
      }
    }

    // Alignment test pattern in normalized paper coordinates [0..1]
    const alignGreen: number[][] = [];
    const alignBlue: number[][] = [];
    if (showAlignmentPattern) {
      const { widthMm, heightMm } = getPaperDimensionsMm(paperOrientation);
      // Outer A4 border [0..1]
      alignGreen.push([0, 0, 1, 0, 1, 1, 0, 1, 0, 0]);
      // 10mm ticks
      for (let x = 10; x < widthMm; x += 10) {
        const u = x / widthMm;
        const lenV = (x % 50 === 0 ? 9 : 4.5) / heightMm;
        alignGreen.push([u, 0, u, lenV]);
        alignGreen.push([u, 1, u, 1 - lenV]);
      }
      for (let y = 10; y < heightMm; y += 10) {
        const v = y / heightMm;
        const lenU = (y % 50 === 0 ? 9 : 4.5) / widthMm;
        alignGreen.push([0, v, lenU, v]);
        alignGreen.push([1, v, 1 - lenU, v]);
      }
      // 10mm safe margin + center cross
      const mx = 10 / widthMm;
      const my = 10 / heightMm;
      alignBlue.push([mx, my, 1 - mx, my, 1 - mx, 1 - my, mx, 1 - my, mx, my]);
      alignBlue.push([0.5, 0, 0.5, 1]);
      alignBlue.push([0, 0.5, 1, 0.5]);
    }

    return { primary, secondary, faded, grid, alignGreen, alignBlue };
  }, [
    layers,
    fadedLayers,
    paperOrientation,
    overlayScale,
    nudgeXMm,
    nudgeYMm,
    artAspect,
    isFlipped,
    showGrid,
    showAlignmentPattern,
  ]);

  // Fallback 3x3 homography from normalized paper [0,1] -> screen px (used on Web / Slow Mode / initial render)
  const fallbackH9 = useMemo(() => {
    const screenQuad = paperCorners.map((c) => ({
      x: c.x * viewWidth,
      y: c.y * viewHeight,
    })) as PaperCornerTuple;
    const normH = computePaperNormToScreenHomography(screenQuad);
    if (normH) {
      const m = normH.matrix;
      return [
        m[0][0], m[0][1], m[0][2],
        m[1][0], m[1][1], m[1][2],
        m[2][0], m[2][1], m[2][2],
      ];
    }
    if (homography) {
      const { widthMm, heightMm } = getPaperDimensionsMm(paperOrientation);
      const pts = [
        homography.transformPoint({ x: 0, y: 0 }),
        homography.transformPoint({ x: widthMm, y: 0 }),
        homography.transformPoint({ x: widthMm, y: heightMm }),
        homography.transformPoint({ x: 0, y: heightMm }),
      ].map((p) => ({ x: p.x * viewWidth, y: p.y * viewHeight })) as PaperCornerTuple;
      const h = computePaperNormToScreenHomography(pts);
      if (h) {
        const m = h.matrix;
        return [
          m[0][0], m[0][1], m[0][2],
          m[1][0], m[1][1], m[1][2],
          m[2][0], m[2][1], m[2][2],
        ];
      }
    }
    return [viewWidth, 0, 0, 0, viewHeight, 0, 0, 0, 1];
  }, [paperCorners, homography, paperOrientation, viewWidth, viewHeight]);

  // UI-thread animated props for quad wireframe + ALL normalized paper layers
  const animatedQuadProps = useAnimatedProps(() => {
    if (sharedCornersSV && sharedCornersSV.value.length >= 8) {
      const c = sharedCornersSV.value;
      return {
        points: `${(c[0] * viewWidth).toFixed(1)},${(c[1] * viewHeight).toFixed(1)} ${(c[2] * viewWidth).toFixed(1)},${(c[3] * viewHeight).toFixed(1)} ${(c[4] * viewWidth).toFixed(1)},${(c[5] * viewHeight).toFixed(1)} ${(c[6] * viewWidth).toFixed(1)},${(c[7] * viewHeight).toFixed(1)}`,
      };
    }
    return { points: '' };
  }, [viewWidth, viewHeight]);

  const animatedPrimaryProps = useAnimatedProps(() => {
    const h =
      sharedHomographySV && sharedHomographySV.value.length === 9
        ? sharedHomographySV.value
        : fallbackH9;
    return { d: projectPaperPolylinesWorklet(paperPolylines.primary, h) };
  }, [paperPolylines.primary, fallbackH9]);

  const animatedSecondaryProps = useAnimatedProps(() => {
    const h =
      sharedHomographySV && sharedHomographySV.value.length === 9
        ? sharedHomographySV.value
        : fallbackH9;
    return { d: projectPaperPolylinesWorklet(paperPolylines.secondary, h) };
  }, [paperPolylines.secondary, fallbackH9]);

  const animatedFadedProps = useAnimatedProps(() => {
    const h =
      sharedHomographySV && sharedHomographySV.value.length === 9
        ? sharedHomographySV.value
        : fallbackH9;
    return { d: projectPaperPolylinesWorklet(paperPolylines.faded, h) };
  }, [paperPolylines.faded, fallbackH9]);

  const animatedGridProps = useAnimatedProps(() => {
    const h =
      sharedHomographySV && sharedHomographySV.value.length === 9
        ? sharedHomographySV.value
        : fallbackH9;
    return { d: projectPaperPolylinesWorklet(paperPolylines.grid, h) };
  }, [paperPolylines.grid, fallbackH9]);

  const animatedAlignGreenProps = useAnimatedProps(() => {
    const h =
      sharedHomographySV && sharedHomographySV.value.length === 9
        ? sharedHomographySV.value
        : fallbackH9;
    return { d: projectPaperPolylinesWorklet(paperPolylines.alignGreen, h) };
  }, [paperPolylines.alignGreen, fallbackH9]);

  const animatedAlignBlueProps = useAnimatedProps(() => {
    const h =
      sharedHomographySV && sharedHomographySV.value.length === 9
        ? sharedHomographySV.value
        : fallbackH9;
    return { d: projectPaperPolylinesWorklet(paperPolylines.alignBlue, h) };
  }, [paperPolylines.alignBlue, fallbackH9]);

  const screenCorners = paperCorners.map((c) => ({
    x: c.x * viewWidth,
    y: c.y * viewHeight,
  }));
  const cornerPolyString = screenCorners.map((c) => `${c.x},${c.y}`).join(' ');

  const baseStrokePx = Math.max(1.8, viewWidth * 0.0055) * strokeScale;

  return (
    <View
      style={[styles.container, { width: viewWidth, height: viewHeight, opacity }]}
      pointerEvents="none"
    >
      <Svg width={viewWidth} height={viewHeight} style={StyleSheet.absoluteFill}>
        {/* Fallback / calibrated wireframe */}
        {!sharedCornersSV && (
          <Polygon
            points={cornerPolyString}
            fill="none"
            stroke="rgba(255, 255, 255, 0.45)"
            strokeWidth={2}
            strokeDasharray="6, 6"
          />
        )}

        {/* Reanimated UI-thread tracked quad border */}
        {sharedCornersSV && (
          <AnimatedPolygon
            animatedProps={animatedQuadProps}
            fill="none"
            stroke="rgba(34, 197, 94, 0.78)"
            strokeWidth={2}
          />
        )}

        {/* Alignment pattern */}
        {showAlignmentPattern && (
          <>
            <AnimatedPath
              animatedProps={animatedAlignGreenProps}
              stroke="#22C55E"
              strokeWidth={2}
              fill="none"
            />
            <AnimatedPath
              animatedProps={animatedAlignBlueProps}
              stroke="#38BDF8"
              strokeWidth={1.3}
              strokeDasharray="4, 4"
              fill="none"
            />
          </>
        )}

        {/* Optional 3x3 grid */}
        {showGrid && (
          <AnimatedPath
            animatedProps={animatedGridProps}
            stroke="rgba(255, 255, 255, 0.3)"
            strokeWidth={1}
            strokeDasharray="4, 4"
            fill="none"
          />
        )}

        {/* Paper corner crosshairs */}
        {!sharedCornersSV &&
          screenCorners.map((c, idx) => (
            <Circle
              key={`corner-${idx}`}
              cx={c.x}
              cy={c.y}
              r={4.5}
              fill="#FFF"
              stroke={activeColor}
              strokeWidth={2}
            />
          ))}

        {/* Previous steps faded */}
        <AnimatedPath
          animatedProps={animatedFadedProps}
          stroke={fadedColor}
          strokeWidth={Math.max(1.1, baseStrokePx * 0.65)}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Secondary guide strokes */}
        <AnimatedPath
          animatedProps={animatedSecondaryProps}
          stroke={secondaryColor}
          strokeWidth={Math.max(1.3, baseStrokePx * 0.78)}
          strokeDasharray="5, 4"
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Active bold step strokes projected through homography on UI thread */}
        <AnimatedPath
          animatedProps={animatedPrimaryProps}
          stroke={activeColor}
          strokeWidth={baseStrokePx}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
});
