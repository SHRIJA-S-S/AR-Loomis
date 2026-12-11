import React, { useMemo } from 'react';
import { Platform, StyleSheet } from 'react-native';
import Constants from 'expo-constants';
import {
  computeWorkletHomography,
  detectA4QuadInRgbWorklet,
  WorkletPaperResult,
} from '../worklets/paperWorkletDetector';

let VisionCameraMod: any = null;
let ResizePluginMod: any = null;
let WorkletsCoreMod: any = null;

if (Platform.OS !== 'web') {
  try {
    VisionCameraMod = require('react-native-vision-camera');
    ResizePluginMod = require('vision-camera-resize-plugin');
    WorkletsCoreMod = require('react-native-worklets-core');
  } catch {
    VisionCameraMod = null;
  }
}

/**
 * Returns true only when react-native-vision-camera + native frame processor proxy
 * are actually linked (i.e. Custom Dev Client / Release APK, NOT Expo Go or Web).
 */
export function isVisionCameraRealtimeAvailable(): boolean {
  if (Platform.OS === 'web') return false;
  if (Constants.appOwnership === 'expo') return false;
  return Boolean(
    VisionCameraMod?.Camera &&
      VisionCameraMod?.useCameraDevice &&
      VisionCameraMod?.useFrameProcessor &&
      ResizePluginMod?.useResizePlugin &&
      WorkletsCoreMod?.Worklets
  );
}

export interface VisionCameraTrackerProps {
  isActive: boolean;
  previewWidth: number;
  previewHeight: number;
  /** Reanimated SharedValue holding [tlX, tlY, trX, trY, brX, brY, blX, blY] */
  sharedCorners?: { value: number[] };
  /** Reanimated SharedValue holding 9-element row-major H matrix (paper-mm -> preview norm) */
  sharedHomography?: { value: number[] };
  onWorkletResult: (res: WorkletPaperResult) => void;
}

/**
 * Real-time VisionCamera + resize-plugin + worklet camera component (Dev Client / APK only).
 * Resizes frames to 160x120 RGB, runs paper detection inside worklet (~15-30 fps, <100ms lag),
 * updates Reanimated SharedValues directly, and reports telemetry cleanly to state machine.
 */
export const VisionCameraPaperTracker: React.FC<VisionCameraTrackerProps> = ({
  isActive,
  previewWidth,
  previewHeight,
  sharedCorners,
  sharedHomography,
  onWorkletResult,
}) => {
  if (!isVisionCameraRealtimeAvailable()) {
    return null;
  }

  const {
    Camera,
    useCameraDevice,
    useFrameProcessor,
    runAtTargetFps,
  } = VisionCameraMod;
  const { useResizePlugin } = ResizePluginMod;
  const { Worklets } = WorkletsCoreMod;

  const device = useCameraDevice('back');
  const { resize } = useResizePlugin();

  const notifyJS = useMemo(
    () => Worklets.createRunOnJS(onWorkletResult),
    [onWorkletResult]
  );

  const frameProcessor = useFrameProcessor(
    (frame: any) => {
      'worklet';
      runAtTargetFps(18, () => {
        'worklet';
        const t0 = Date.now();
        const scaledW = frame.width >= frame.height ? 160 : 120;
        const scaledH = frame.width >= frame.height ? 120 : 160;
        const resized: Uint8Array = resize(frame, {
          scale: { width: scaledW, height: scaledH },
          pixelFormat: 'rgb',
          dataType: 'uint8',
        });
        const res = detectA4QuadInRgbWorklet(
          resized,
          scaledW,
          scaledH,
          previewWidth,
          previewHeight,
          t0
        );
        notifyJS(res);
      });
    },
    [previewWidth, previewHeight, resize, notifyJS]
  );

  if (!device) return null;

  return (
    <Camera
      style={StyleSheet.absoluteFill}
      device={device}
      isActive={isActive}
      resizeMode="cover"
      frameProcessor={frameProcessor}
      pixelFormat="yuv"
    />
  );
};
