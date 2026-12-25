import React, { useEffect, useMemo, useRef } from 'react';
import { Platform, StyleSheet } from 'react-native';
import Constants from 'expo-constants';
import type { SharedValue } from 'react-native-reanimated';
import {
  createWorkletTrackerState,
  stepWorkletPaperTracker,
  WorkletPaperResult,
} from '../worklets/paperWorkletDetector';

let VisionCameraMod: any = null;
let ResizePluginMod: any = null;
let WorkletsCoreMod: any = null;
let SensorsMod: any = null;

if (Platform.OS !== 'web') {
  try {
    VisionCameraMod = require('react-native-vision-camera');
    ResizePluginMod = require('vision-camera-resize-plugin');
    WorkletsCoreMod = require('react-native-worklets-core');
  } catch {
    VisionCameraMod = null;
  }
  try {
    SensorsMod = require('expo-sensors');
  } catch {
    SensorsMod = null;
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
  /** Optional 4-ArUco marker mode for plain white paper on white desks */
  markerMode?: boolean;
  /** Seeded corners from calibration [tlX, tlY, trX, trY, brX, brY, blX, blY] */
  seedCorners?: number[];
  /** Seeded orientation (1=portrait, 2=landscape) */
  seedOrientationCode?: number;
  /** When true, freezes tracker output on locked pose */
  isLocked?: boolean;
  /** Reanimated SharedValue holding [tlX, tlY, trX, trY, brX, brY, blX, blY] */
  sharedCorners?: SharedValue<number[]>;
  /** Reanimated SharedValue holding 9-element row-major H matrix (paper [0,1] -> screen px) */
  sharedHomography?: SharedValue<number[]>;
  onWorkletResult: (res: WorkletPaperResult) => void;
}

/**
 * Real-time VisionCamera + OpenCV + Lucas-Kanade + Gyroscope tracker (Dev Client / APK).
 * Runs at ~25-30 FPS, pushes 3x3 normalized-paper-to-screen homography directly to Reanimated
 * SharedValues with zero React re-renders per frame, and throttles JS telemetry callbacks.
 */
export const VisionCameraPaperTracker: React.FC<VisionCameraTrackerProps> = ({
  isActive,
  previewWidth,
  previewHeight,
  markerMode = false,
  seedCorners,
  seedOrientationCode = 1,
  isLocked = false,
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

  const gyroSV = useMemo(() => Worklets.createSharedValue([0, 0, 0]), [Worklets]);
  const markerModeSV = useMemo(() => Worklets.createSharedValue(markerMode), [Worklets]);
  const lockedSV = useMemo(() => Worklets.createSharedValue(isLocked), [Worklets]);
  const seedVersionSV = useMemo(() => Worklets.createSharedValue(0), [Worklets]);
  const seedCornersSV = useMemo(
    () => Worklets.createSharedValue(seedCorners || []),
    [Worklets]
  );
  const seedOrientSV = useMemo(
    () => Worklets.createSharedValue(seedOrientationCode),
    [Worklets]
  );

  const lastJsNotifyRef = useRef<number>(0);
  const lastLostRef = useRef<boolean>(false);
  const lastSourceRef = useRef<string>('none');

  useEffect(() => {
    markerModeSV.value = markerMode;
  }, [markerMode, markerModeSV]);

  useEffect(() => {
    lockedSV.value = isLocked;
  }, [isLocked, lockedSV]);

  useEffect(() => {
    if (seedCorners && seedCorners.length === 8) {
      seedCornersSV.value = seedCorners;
      seedOrientSV.value = seedOrientationCode;
      seedVersionSV.value = seedVersionSV.value + 1;
    }
  }, [seedCorners, seedOrientationCode, seedCornersSV, seedOrientSV, seedVersionSV]);

  // Subscribe to device Gyroscope at ~60Hz for inter-frame motion compensation
  useEffect(() => {
    if (!isActive || !SensorsMod?.Gyroscope) return;
    let sub: { remove: () => void } | null = null;
    try {
      SensorsMod.Gyroscope.setUpdateInterval(16);
      sub = SensorsMod.Gyroscope.addListener((m: { x: number; y: number; z: number }) => {
        gyroSV.value = [m.x || 0, m.y || 0, m.z || 0];
      });
    } catch {
      sub = null;
    }
    return () => {
      try {
        sub?.remove();
      } catch {
        // Ignore cleanup failure
      }
    };
  }, [isActive, gyroSV]);

  const handleWorkletTick = useMemo(
    () =>
      Worklets.createRunOnJS((res: WorkletPaperResult) => {
        // Immediately push corners & 3x3 paper->screen homography to Reanimated UI thread
        if (!isLocked) {
          if (res.corners.length === 8 && sharedCorners) {
            sharedCorners.value = res.corners;
          }
          if (res.homographyPx.length === 9 && sharedHomography) {
            sharedHomography.value = res.homographyPx;
          }
        }

        // Throttle React state telemetry updates (~8Hz) unless state transitions
        const now = Date.now();
        const stateChanged =
          res.isLost !== lastLostRef.current || res.source !== lastSourceRef.current;
        if (stateChanged || now - lastJsNotifyRef.current >= 120) {
          lastJsNotifyRef.current = now;
          lastLostRef.current = res.isLost;
          lastSourceRef.current = res.source;
          onWorkletResult(res);
        }
      }),
    [Worklets, isLocked, sharedCorners, sharedHomography, onWorkletResult]
  );

  const frameProcessor = useFrameProcessor(
    (frame: any) => {
      'worklet';
      runAtTargetFps(28, () => {
        'worklet';
        const t0 = Date.now();
        const g: any = globalThis;
        if (!g.__arLoomisTrackerState) {
          g.__arLoomisTrackerState = createWorkletTrackerState();
          g.__arLoomisSeedVersion = -1;
        }
        const trackerState = g.__arLoomisTrackerState;

        // Apply calibrated seed corners if updated
        if (
          seedVersionSV.value !== g.__arLoomisSeedVersion &&
          seedCornersSV.value &&
          seedCornersSV.value.length === 8
        ) {
          g.__arLoomisSeedVersion = seedVersionSV.value;
          trackerState.corners = [...seedCornersSV.value];
          trackerState.orientationCode = seedOrientSV.value || 1;
          trackerState.hasTracking = true;
          trackerState.lastGoodTsMs = t0;
          trackerState.vel = [0, 0, 0, 0, 0, 0, 0, 0];
        }

        const scaledW = frame.width >= frame.height ? 160 : 120;
        const scaledH = frame.width >= frame.height ? 120 : 160;
        const resized: Uint8Array = resize(frame, {
          scale: { width: scaledW, height: scaledH },
          pixelFormat: 'rgb',
          dataType: 'uint8',
        });

        const gyro = gyroSV.value;
        const res = stepWorkletPaperTracker(
          trackerState,
          resized,
          scaledW,
          scaledH,
          previewWidth,
          previewHeight,
          t0,
          {
            markerMode: markerModeSV.value,
            gyroWx: gyro[0] || 0,
            gyroWy: gyro[1] || 0,
            gyroWz: gyro[2] || 0,
            lossTimeoutMs: 2000,
          }
        );

        handleWorkletTick(res);
      });
    },
    [
      previewWidth,
      previewHeight,
      resize,
      handleWorkletTick,
      gyroSV,
      markerModeSV,
      seedVersionSV,
      seedCornersSV,
      seedOrientSV,
    ]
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
