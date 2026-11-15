import {
  FacialLandmarks,
  Step,
  PaperCornerTuple,
  HomographyMatrix,
  computeHomography,
  buildLoomisSteps,
  FIXTURES,
  FixtureName,
} from '@forma/loomis-core';

export type DrawingMode = 'loomis' | 'edge' | 'combined';
export type OverlayColor = 'black' | 'cyan' | 'red';

export interface AppSessionState {
  // Portrait & detection
  imageUri: string | null;
  fixtureName: FixtureName;
  landmarks: FacialLandmarks;
  loomisSteps: Step[];
  currentStepIndex: number;

  // Mode & configuration
  mode: DrawingMode;
  edgeDetail: number; // 0.0 to 1.0

  // Calibration & AR
  calibratedCorners: PaperCornerTuple;
  liveCorners: PaperCornerTuple;
  homography: HomographyMatrix | null;
  isDrifting: boolean;

  // AR Canvas controls
  overlayOpacity: number; // 0.0 to 1.0
  overlayColor: OverlayColor;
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

const initialLandmarks = FIXTURES.frontal;
const initialSteps = buildLoomisSteps(initialLandmarks);

export const appState: AppSessionState = {
  imageUri: null,
  fixtureName: 'frontal',
  landmarks: initialLandmarks,
  loomisSteps: initialSteps,
  currentStepIndex: 0,

  mode: 'loomis',
  edgeDetail: 0.5,

  calibratedCorners: [...defaultCorners] as PaperCornerTuple,
  liveCorners: [...defaultCorners] as PaperCornerTuple,
  homography: computeHomography(
    [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1.4142 },
      { x: 0, y: 1.4142 },
    ],
    defaultCorners
  ),
  isDrifting: false,

  overlayOpacity: 0.85,
  overlayColor: 'red',
  isFlipped: false,
  showGrid: false,
  isLocked: false,
};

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

export function setPortraitFixture(fixture: FixtureName): void {
  const landmarks = FIXTURES[fixture];
  const steps = buildLoomisSteps(landmarks);
  updateSession({
    fixtureName: fixture,
    landmarks,
    loomisSteps: steps,
    currentStepIndex: 0,
  });
}

