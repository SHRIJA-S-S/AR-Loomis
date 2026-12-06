import React from 'react';
import { View, StyleSheet } from 'react-native';
import Svg, { Polygon, Line, Circle, Path, G } from 'react-native-svg';
import {
  StepLayer,
  Point2D,
  PaperCornerTuple,
  HomographyMatrix,
  A4_ASPECT_RATIO,
} from '@forma/loomis-core';
import { OverlayColor } from '../services/store';

interface HomographyPaperOverlayProps {
  layers: StepLayer[];
  homography: HomographyMatrix | null;
  paperCorners: PaperCornerTuple;
  viewWidth: number;
  viewHeight: number;
  opacity: number;
  overlayColor: OverlayColor;
  isFlipped: boolean;
  showGrid: boolean;
  isLocked: boolean;
  overlayScale?: number;
  offsetX?: number;
  offsetY?: number;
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
  viewWidth,
  viewHeight,
  opacity,
  overlayColor,
  isFlipped,
  showGrid,
  overlayScale = 0.85,
  offsetX = 0.075,
  offsetY = 0.175,
}) => {
  const activeColor = COLOR_MAP[overlayColor];

  // Helper to map normalized paper coordinates [0, 1] x [0, 1] to screen pixels via homography
  const mapPoint = (p: Point2D): Point2D => {
    let px = p.x;
    if (isFlipped) {
      px = 1 - px;
    }
    // Scale and position proportionally in A4 aspect ratio space [0, 1] x [0, 1.4142]
    const paperX = offsetX + px * overlayScale;
    const paperY = offsetY + p.y * overlayScale * 1.25;

    if (homography) {
      const transformed = homography.transformPoint({ x: paperX, y: paperY });
      return {
        x: transformed.x * viewWidth,
        y: transformed.y * viewHeight,
      };
    }

    // Fallback: bilinear interpolation between paper corners
    const u = Math.max(0, Math.min(1, paperX));
    const v = Math.max(0, Math.min(1, paperY / A4_ASPECT_RATIO));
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
        {/* Paper bounding wireframe */}
        <Polygon
          points={cornerPolyString}
          fill="none"
          stroke="rgba(255, 255, 255, 0.45)"
          strokeWidth={2}
          strokeDasharray="6, 6"
        />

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

