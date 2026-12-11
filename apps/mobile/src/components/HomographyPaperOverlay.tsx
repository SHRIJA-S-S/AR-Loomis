import React from 'react';
import { View, StyleSheet } from 'react-native';
import Svg, { Polygon, Line, Circle, Path, G } from 'react-native-svg';
import Animated, { useAnimatedProps, SharedValue } from 'react-native-reanimated';
import {
  StepLayer,
  Point2D,
  PaperCornerTuple,
  HomographyMatrix,
  PaperOrientation,
  getPaperDimensionsMm,
  mapNormalizedArtToPaperMm,
} from '@forma/loomis-core';
import { OverlayColor } from '../services/store';

const AnimatedPolygon = Animated.createAnimatedComponent(Polygon);

interface HomographyPaperOverlayProps {
  layers: StepLayer[];
  homography: HomographyMatrix | null;
  paperCorners: PaperCornerTuple;
  paperOrientation?: PaperOrientation;
  viewWidth: number;
  viewHeight: number;
  opacity: number;
  overlayColor: OverlayColor;
  isFlipped: boolean;
  showGrid: boolean;
  showAlignmentPattern?: boolean;
  isLocked: boolean;
  overlayScale?: number;
  nudgeXMm?: number;
  nudgeYMm?: number;
  artAspect?: number;
  sharedCornersSV?: SharedValue<number[]>;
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

export const HomographyPaperOverlay: React.FC<HomographyPaperOverlayProps> = ({
  layers,
  homography,
  paperCorners,
  paperOrientation = 'portrait',
  viewWidth,
  viewHeight,
  opacity,
  overlayColor,
  isFlipped,
  showGrid,
  showAlignmentPattern = false,
  overlayScale = 0.9,
  nudgeXMm = 0,
  nudgeYMm = 0,
  artAspect = 0.75,
  sharedCornersSV,
}) => {
  const activeColor = COLOR_MAP[overlayColor];
  const { widthMm, heightMm } = getPaperDimensionsMm(paperOrientation);

  // Maps any point in physical A4 paper millimeters (0..widthMm x 0..heightMm) -> screen pixels
  const mapPaperMm = (mmPt: Point2D): Point2D => {
    if (homography) {
      const transformed = homography.transformPoint(mmPt);
      return {
        x: transformed.x * viewWidth,
        y: transformed.y * viewHeight,
      };
    }

    const u = Math.max(0, Math.min(1, mmPt.x / widthMm));
    const v = Math.max(0, Math.min(1, mmPt.y / heightMm));
    const top = {
      x: paperCorners[0].x + u * (paperCorners[1].x - paperCorners[0].x),
      y: paperCorners[0].y + u * (paperCorners[1].y - paperCorners[0].y),
    };
    const bottom = {
      x: paperCorners[3].x + u * (paperCorners[2].x - paperCorners[3].x),
      y: paperCorners[3].y + u * (paperCorners[2].y - paperCorners[3].y),
    };

    return {
      x: (top.x + v * (bottom.x - top.x)) * viewWidth,
      y: (top.y + v * (bottom.y - top.y)) * viewHeight,
    };
  };

  // Places normalized [0,1]x[0,1] overlay coordinates into paper-mm (10mm margin, mm scale & nudge)
  const mapPoint = (p: Point2D): Point2D => {
    const mmPt = mapNormalizedArtToPaperMm(p, {
      orientation: paperOrientation,
      scale: overlayScale,
      nudgeXMm,
      nudgeYMm,
      artAspect,
      isFlipped,
    });
    return mapPaperMm(mmPt);
  };

  const animatedQuadProps = useAnimatedProps(() => {
    if (!sharedCornersSV || sharedCornersSV.value.length < 8) {
      return { points: '' };
    }
    const c = sharedCornersSV.value;
    const pts = `${(c[0] * viewWidth).toFixed(1)},${(c[1] * viewHeight).toFixed(1)} ${(c[2] * viewWidth).toFixed(1)},${(c[3] * viewHeight).toFixed(1)} ${(c[4] * viewWidth).toFixed(1)},${(c[5] * viewHeight).toFixed(1)} ${(c[6] * viewWidth).toFixed(1)},${(c[7] * viewHeight).toFixed(1)}`;
    return { points: pts };
  }, [viewWidth, viewHeight]);

  // Screen coordinates of the 4 paper corners
  const screenCorners = paperCorners.map((c) => ({
    x: c.x * viewWidth,
    y: c.y * viewHeight,
  }));
  const cornerPolyString = screenCorners.map((c) => `${c.x},${c.y}`).join(' ');

  // Render individual layer warped onto paper
  const renderWarpedLayer = (layer: StepLayer) => {
    const stroke =
      layer.style.stroke === '#D96B43' || layer.style.stroke === '#E05A47'
        ? activeColor
        : layer.style.stroke === '#4A4A4D'
        ? overlayColor === 'black'
          ? '#555558'
          : 'rgba(255,255,255,0.7)'
        : layer.style.stroke;

    const strokeWidth = (layer.style.strokeWidth || 0.005) * viewWidth;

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
      const pts: Point2D[] = [];
      for (let i = 0; i <= numPoints; i++) {
        const theta = (i / numPoints) * 2 * Math.PI;
        const ex = rx * Math.cos(theta);
        const ey = ry * Math.sin(theta);
        const normPt = {
          x: layer.cx + (ex * cosRot - ey * sinRot),
          y: layer.cy + (ex * sinRot + ey * cosRot),
        };
        pts.push(mapPoint(normPt));
      }
      const d = pts
        .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
        .join(' ');

      return (
        <Path
          key={layer.id}
          d={d}
          stroke={stroke}
          strokeWidth={strokeWidth}
          fill="none"
          strokeLinecap="round"
        />
      );
    }

    if (layer.type === 'line' && layer.points && layer.points.length >= 2) {
      const p1 = mapPoint(layer.points[0]);
      const p2 = mapPoint(layer.points[1]);
      return (
        <Line
          key={layer.id}
          x1={p1.x}
          y1={p1.y}
          x2={p2.x}
          y2={p2.y}
          stroke={stroke}
          strokeWidth={strokeWidth}
          strokeDasharray={layer.style.strokeDasharray}
          strokeLinecap="round"
        />
      );
    }

    if (layer.type === 'polyline' && layer.points && layer.points.length > 0) {
      const mapped = layer.points.map(mapPoint);
      const d = mapped
        .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
        .join(' ');
      return (
        <Path
          key={layer.id}
          d={d}
          stroke={stroke}
          strokeWidth={strokeWidth}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      );
    }

    if (layer.type === 'path') {
      let pts = layer.points;
      if ((!pts || pts.length === 0) && layer.pathData) {
        pts = parsePathDataPoints(layer.pathData);
      }
      if (pts && pts.length > 0) {
        const mapped = pts.map(mapPoint);
        const d = mapped
          .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
          .join(' ');
        return (
          <Path
            key={layer.id}
            d={d}
            stroke={stroke}
            strokeWidth={strokeWidth}
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );
      }
    }

    return null;
  };

  return (
    <View
      style={[styles.container, { width: viewWidth, height: viewHeight, opacity }]}
      pointerEvents="none"
    >
      <Svg width={viewWidth} height={viewHeight} style={StyleSheet.absoluteFill}>
        {/* Reanimated UI-thread tracked quad border when Worklet RT mode updates sharedCornersSV */}
        {sharedCornersSV && (
          <AnimatedPolygon
            animatedProps={animatedQuadProps}
            fill="none"
            stroke="rgba(34, 197, 94, 0.72)"
            strokeWidth={2}
          />
        )}

        {/* Paper bounding wireframe */}
        <Polygon
          points={cornerPolyString}
          fill="none"
          stroke="rgba(255, 255, 255, 0.45)"
          strokeWidth={2}
          strokeDasharray="6, 6"
        />

        {/* Phase A Alignment Test Pattern: exact A4 border, 10mm edge ticks, center cross & corner brackets */}
        {showAlignmentPattern && (() => {
          const mmTL = mapPaperMm({ x: 0, y: 0 });
          const mmTR = mapPaperMm({ x: widthMm, y: 0 });
          const mmBR = mapPaperMm({ x: widthMm, y: heightMm });
          const mmBL = mapPaperMm({ x: 0, y: heightMm });
          const mmMidTop = mapPaperMm({ x: widthMm / 2, y: 0 });
          const mmMidBot = mapPaperMm({ x: widthMm / 2, y: heightMm });
          const mmMidL = mapPaperMm({ x: 0, y: heightMm / 2 });
          const mmMidR = mapPaperMm({ x: widthMm, y: heightMm / 2 });

          const centerRingPts: Point2D[] = [];
          for (let i = 0; i <= 24; i++) {
            const th = (i / 24) * Math.PI * 2;
            centerRingPts.push(
              mapPaperMm({ x: widthMm / 2 + 12 * Math.cos(th), y: heightMm / 2 + 12 * Math.sin(th) })
            );
          }
          const centerRingD = centerRingPts
            .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
            .join(' ');

          const tickElements: React.ReactNode[] = [];
          for (let x = 10; x < widthMm; x += 10) {
            const len = x % 50 === 0 ? 9 : 4.5;
            const t1 = mapPaperMm({ x, y: 0 });
            const t2 = mapPaperMm({ x, y: len });
            const b1 = mapPaperMm({ x, y: heightMm });
            const b2 = mapPaperMm({ x, y: heightMm - len });
            tickElements.push(
              <Line key={`tt-${x}`} x1={t1.x} y1={t1.y} x2={t2.x} y2={t2.y} stroke="#22C55E" strokeWidth={x % 50 === 0 ? 1.8 : 1.1} />,
              <Line key={`bt-${x}`} x1={b1.x} y1={b1.y} x2={b2.x} y2={b2.y} stroke="#22C55E" strokeWidth={x % 50 === 0 ? 1.8 : 1.1} />
            );
          }
          for (let y = 10; y < heightMm; y += 10) {
            const len = y % 50 === 0 ? 9 : 4.5;
            const l1 = mapPaperMm({ x: 0, y });
            const l2 = mapPaperMm({ x: len, y });
            const r1 = mapPaperMm({ x: widthMm, y });
            const r2 = mapPaperMm({ x: widthMm - len, y });
            tickElements.push(
              <Line key={`lt-${y}`} x1={l1.x} y1={l1.y} x2={l2.x} y2={l2.y} stroke="#22C55E" strokeWidth={y % 50 === 0 ? 1.8 : 1.1} />,
              <Line key={`rt-${y}`} x1={r1.x} y1={r1.y} x2={r2.x} y2={r2.y} stroke="#22C55E" strokeWidth={y % 50 === 0 ? 1.8 : 1.1} />
            );
          }

          return (
            <G>
              {/* Exact A4 paper border */}
              <Polygon
                points={`${mmTL.x},${mmTL.y} ${mmTR.x},${mmTR.y} ${mmBR.x},${mmBR.y} ${mmBL.x},${mmBL.y}`}
                fill="none"
                stroke="#22C55E"
                strokeWidth={2.5}
              />
              {/* 10mm Safe Margin Box */}
              <Polygon
                points={(() => {
                  const m0 = mapPaperMm({ x: 10, y: 10 });
                  const m1 = mapPaperMm({ x: widthMm - 10, y: 10 });
                  const m2 = mapPaperMm({ x: widthMm - 10, y: heightMm - 10 });
                  const m3 = mapPaperMm({ x: 10, y: heightMm - 10 });
                  return `${m0.x},${m0.y} ${m1.x},${m1.y} ${m2.x},${m2.y} ${m3.x},${m3.y}`;
                })()}
                fill="none"
                stroke="rgba(56, 189, 248, 0.55)"
                strokeWidth={1.2}
                strokeDasharray="4, 4"
              />
              {/* Diagonals & Center Cross */}
              <Line x1={mmTL.x} y1={mmTL.y} x2={mmBR.x} y2={mmBR.y} stroke="rgba(34, 197, 94, 0.45)" strokeWidth={1.2} strokeDasharray="4, 4" />
              <Line x1={mmTR.x} y1={mmTR.y} x2={mmBL.x} y2={mmBL.y} stroke="rgba(34, 197, 94, 0.45)" strokeWidth={1.2} strokeDasharray="4, 4" />
              <Line x1={mmMidTop.x} y1={mmMidTop.y} x2={mmMidBot.x} y2={mmMidBot.y} stroke="#38BDF8" strokeWidth={1.6} />
              <Line x1={mmMidL.x} y1={mmMidL.y} x2={mmMidR.x} y2={mmMidR.y} stroke="#38BDF8" strokeWidth={1.6} />
              <Path d={centerRingD} stroke="#FACC15" strokeWidth={1.6} fill="none" />
              {/* 10mm Ticks along all 4 physical edges */}
              {tickElements}
            </G>
          );
        })()}

        {/* Paper corner crosshairs */}
        {screenCorners.map((c, idx) => (
          <Circle
            key={`corner-${idx}`}
            cx={c.x}
            cy={c.y}
            r={5}
            fill="#FFF"
            stroke={activeColor}
            strokeWidth={2}
          />
        ))}

        {/* Optional 3x3 Composition Grid on the paper */}
        {showGrid && (
          <G stroke="rgba(255, 255, 255, 0.25)" strokeWidth={1} strokeDasharray="4, 4">
            <Line
              x1={mapPoint({ x: 0.33, y: 0 }).x}
              y1={mapPoint({ x: 0.33, y: 0 }).y}
              x2={mapPoint({ x: 0.33, y: 1 }).x}
              y2={mapPoint({ x: 0.33, y: 1 }).y}
            />
            <Line
              x1={mapPoint({ x: 0.67, y: 0 }).x}
              y1={mapPoint({ x: 0.67, y: 0 }).y}
              x2={mapPoint({ x: 0.67, y: 1 }).x}
              y2={mapPoint({ x: 0.67, y: 1 }).y}
            />
            <Line
              x1={mapPoint({ x: 0, y: 0.33 }).x}
              y1={mapPoint({ x: 0, y: 0.33 }).y}
              x2={mapPoint({ x: 1, y: 0.33 }).x}
              y2={mapPoint({ x: 1, y: 0.33 }).y}
            />
            <Line
              x1={mapPoint({ x: 0, y: 0.67 }).x}
              y1={mapPoint({ x: 0, y: 0.67 }).y}
              x2={mapPoint({ x: 1, y: 0.67 }).x}
              y2={mapPoint({ x: 1, y: 0.67 }).y}
            />
          </G>
        )}

        {/* Warped Loomis & Edge Layers */}
        <G>{layers.map(renderWarpedLayer)}</G>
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

