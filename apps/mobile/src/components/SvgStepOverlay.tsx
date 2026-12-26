import React from 'react';
import { View, StyleSheet } from 'react-native';
import Svg, { Circle, Line, Polyline, Path, G } from 'react-native-svg';
import { Step, StepLayer } from '@forma/loomis-core';
import { OverlayColor } from '../services/store';

interface SvgStepOverlayProps {
  step?: Step;
  layers?: StepLayer[];
  fadedLayers?: StepLayer[];
  width: number;
  height: number;
  opacity?: number;
  strokeScale?: number;
  overlayColor?: OverlayColor;
  isFlipped?: boolean;
}

const COLOR_MAP: Record<OverlayColor, string> = {
  black: '#18181A',
  cyan: '#00E5FF',
  red: '#FF334B',
};

export const SvgStepOverlay: React.FC<SvgStepOverlayProps> = ({
  step,
  layers: explicitLayers,
  fadedLayers = [],
  width,
  height,
  opacity = 1.0,
  strokeScale = 1.0,
  overlayColor = 'red',
  isFlipped = false,
}) => {
  const activeColor = COLOR_MAP[overlayColor];
  const activeLayers = explicitLayers || step?.layers || [];

  const renderLayer = (layer: StepLayer, isPrevFaded = false) => {
    // If the layer uses primary accent stroke, tint to current AR color
    const stroke =
      layer.style.stroke === '#D96B43' || layer.style.stroke === '#E05A47'
        ? activeColor
        : layer.style.stroke;

    const layerOp = isPrevFaded ? 0.25 : layer.style.opacity ?? 1;
    const strokeWidth =
      (layer.style.strokeWidth || 0.005) *
      width *
      (isPrevFaded ? Math.max(0.65, strokeScale * 0.7) : strokeScale);
    const strokeDasharray = layer.style.strokeDasharray
      ? layer.style.strokeDasharray
          .split(',')
          .map((v) => parseFloat(v.trim()) * width)
          .join(',')
      : undefined;

    switch (layer.type) {
      case 'circle': {
        const cx = (layer.cx ?? 0.5) * width;
        const cy = (layer.cy ?? 0.5) * height;
        const r = (layer.r ?? 0.2) * width;
        const fill =
          layer.style.fill && layer.style.fill.startsWith('rgba')
            ? overlayColor === 'cyan'
              ? 'rgba(0, 229, 255, 0.12)'
              : overlayColor === 'red'
              ? 'rgba(255, 51, 75, 0.12)'
              : 'rgba(24, 24, 26, 0.10)'
            : layer.style.fill === '#D96B43'
            ? activeColor
            : layer.style.fill || 'none';

        return (
          <Circle
            key={layer.id}
            cx={cx}
            cy={cy}
            r={r}
            stroke={stroke}
            strokeWidth={strokeWidth}
            strokeDasharray={strokeDasharray}
            strokeOpacity={layerOp}
            fill={fill}
          />
        );
      }

      case 'line': {
        if (!layer.points || layer.points.length < 2) return null;
        const x1 = layer.points[0].x * width;
        const y1 = layer.points[0].y * height;
        const x2 = layer.points[1].x * width;
        const y2 = layer.points[1].y * height;

        return (
          <Line
            key={layer.id}
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={stroke}
            strokeWidth={strokeWidth}
            strokeDasharray={strokeDasharray}
            strokeOpacity={layerOp}
            strokeLinecap="round"
          />
        );
      }

      case 'polyline': {
        if (!layer.points || layer.points.length === 0) return null;
        const pts = layer.points
          .map((p) => `${p.x * width},${p.y * height}`)
          .join(' ');
        const fill =
          layer.style.fill && layer.style.fill.startsWith('rgba')
            ? overlayColor === 'cyan'
              ? 'rgba(0, 229, 255, 0.08)'
              : overlayColor === 'red'
              ? 'rgba(255, 51, 75, 0.08)'
              : 'rgba(24, 24, 26, 0.06)'
            : 'none';

        return (
          <Polyline
            key={layer.id}
            points={pts}
            stroke={stroke}
            strokeWidth={strokeWidth}
            strokeDasharray={strokeDasharray}
            strokeOpacity={layerOp}
            strokeLinejoin="round"
            strokeLinecap="round"
            fill={fill}
          />
        );
      }

      case 'path': {
        if (!layer.pathData) return null;
        // Transform normalized path data coords to pixel bounds
        // Format of pathData has tokens "M 0.1234 0.5678" or "A rx ry ..."
        // Scaling with SVG viewBox is much cleaner!
        return (
          <Path
            key={layer.id}
            d={layer.pathData}
            stroke={stroke}
            strokeWidth={(layer.style.strokeWidth || 0.005) * strokeScale}
            strokeDasharray={layer.style.strokeDasharray}
            strokeOpacity={layerOp}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill={layer.style.fill || 'none'}
            vectorEffect="non-scaling-stroke"
          />
        );
      }

      default:
        return null;
    }
  };

  return (
    <View
      style={[
        styles.container,
        { width, height, opacity },
        isFlipped && styles.flipped,
      ]}
      pointerEvents="none"
    >
      <Svg
        width={width}
        height={height}
        viewBox="0 0 1 1"
        preserveAspectRatio="none"
        style={StyleSheet.absoluteFill}
      >
        <G>{fadedLayers.filter((l) => l.type === 'path').map((l) => renderLayer(l, true))}</G>
        <G>{activeLayers.filter((l) => l.type === 'path').map((l) => renderLayer(l, false))}</G>
      </Svg>
      <Svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        style={StyleSheet.absoluteFill}
      >
        <G>{fadedLayers.filter((l) => l.type !== 'path').map((l) => renderLayer(l, true))}</G>
        <G>{activeLayers.filter((l) => l.type !== 'path').map((l) => renderLayer(l, false))}</G>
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
  flipped: {
    transform: [{ scaleX: -1 }],
  },
});

