import {
  FacialLandmarks,
  Step,
  StepLayer,
  ImageDataLike,
  PaperCornerTuple,
  HomographyMatrix,
  DetectorType,
  computeHomography,
  buildLoomisSteps,
  FIXTURES,
  FIXTURE_SIZES,
  FixtureName,
} from '@forma/loomis-core';

export type DrawingMode = 'loomis' | 'edge' | 'combined';
export type OverlayColor = 'black' | 'cyan' | 'red';

export interface AppSessionState {
  // Portrait & detection
  imageUri: string | null;
  fixtureName: FixtureName | 'custom';
  landmarks: FacialLandmarks;
  loomisSteps: Step[];
  edgeLayers: StepLayer[];
  decodedImage?: ImageDataLike;
  detectorUsed: DetectorType | 'preset';
  rawLandmarkCount: number;
  lastDetectionMs: number;
  currentStepIndex: number;

  // Mode & configuration
  mode: DrawingMode;
  edgeDetail: number; // 0.0 to 1.0

  // Calibration & AR
  calibratedCorners: PaperCornerTuple;
  liveCorners: PaperCornerTuple;
  homography: HomographyMatrix | null;
  isDrifting: boolean;
  lastPaperConfidence: number;
  lastPaperAspectRatio: number;

  // AR Canvas controls
  overlayOpacity: number; // 0.0 to 1.0
  overlayColor: OverlayColor;
  overlayScale: number; // 0.4 to 1.5
  overlayOffsetX: number; // -0.5 to 0.5
  overlayOffsetY: number; // -0.5 to 0.5
  isFlipped: boolean;
  showGrid: boolean;
  isLocked: boolean;
}

const defaultCorners: PaperCornerTuple = [
  { x: 0.15, y: 0.18 }, // TL
  { x: 0.85, y: 0.18 }, // TR
  { x: 0.88, y: 0.82 }, // BR
  { x: 0.12, y: 0.82 }, // BL
];

function createDefaultState(): AppSessionState {
  const initialLandmarks = FIXTURES.frontal;
  const initialSteps = buildLoomisSteps(initialLandmarks, FIXTURE_SIZES.frontal);
  const cornersCopy = defaultCorners.map((c) => ({ ...c })) as PaperCornerTuple;

  return {
    imageUri: null,
    fixtureName: 'frontal',
    landmarks: initialLandmarks,
    loomisSteps: initialSteps,
    edgeLayers: [],
    decodedImage: undefined,
    detectorUsed: 'preset',
    rawLandmarkCount: 68,
    lastDetectionMs: 0,
    currentStepIndex: 0,

    mode: 'loomis',
    edgeDetail: 0.5,

    calibratedCorners: cornersCopy.map((c) => ({ ...c })) as PaperCornerTuple,
    liveCorners: cornersCopy.map((c) => ({ ...c })) as PaperCornerTuple,
    homography: computeHomography(
      [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 1, y: 1.4142 },
        { x: 0, y: 1.4142 },
      ],
      cornersCopy
    ),
    isDrifting: false,
    lastPaperConfidence: 0,
    lastPaperAspectRatio: 1.4142,

    overlayOpacity: 0.85,
    overlayColor: 'red',
    overlayScale: 0.85,
    overlayOffsetX: 0.075,
    overlayOffsetY: 0.175,
    isFlipped: false,
    showGrid: false,
    isLocked: false,
  };
}

export const appState: AppSessionState = createDefaultState();

type Listener = () => void;
const listeners = new Set<Listener>();

export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function notify(): void {
  listeners.forEach((l) => l());
}

export function updateSession(updates: Partial<AppSessionState>): void {
  Object.assign(appState, updates);
  notify();
}

export function resetSession(): void {
  Object.assign(appState, createDefaultState());
  notify();
}

export function setPortraitFixture(fixture: FixtureName): void {
  const landmarks = FIXTURES[fixture];
  const size = FIXTURE_SIZES[fixture] || { width: 1, height: 1 };
  const steps = buildLoomisSteps(landmarks, size);
  updateSession({
    imageUri: null,
    decodedImage: undefined,
    fixtureName: fixture,
    landmarks,
    loomisSteps: steps,
    edgeLayers: [],
    detectorUsed: 'preset',
    rawLandmarkCount: 68,
    lastDetectionMs: 0,
    currentStepIndex: 0,
  });
}
