import {
  FacialLandmarks,
  Step,
  StepLayer,
  ImageDataLike,
  PaperCornerTuple,
  HomographyMatrix,
  DetectorType,
  EraseBrushStroke,
  PaperOrientation,
  computeHomography,
  getPaperReferenceCornersMm,
  buildLoomisSteps,
  buildDefaultFullPipelineSteps,
  buildAnySubjectSteps,
  FIXTURES,
  FIXTURE_SIZES,
  FixtureName,
} from '@forma/loomis-core';

export type SubjectType = 'face' | 'any';
export type DrawingMode = 'loomis' | 'edge' | 'combined';
export type OverlayColor = 'black' | 'cyan' | 'red';

export interface AppSessionState {
  // Subject, portrait & detection
  subjectType: SubjectType;
  imageUri: string | null;
  fixtureName: FixtureName | 'custom';
  landmarks: FacialLandmarks;
  loomisSteps: Step[];
  drawingSteps: Step[];
  anySubjectSteps: Step[];
  edgeLayers: StepLayer[];
  decodedImage?: ImageDataLike;
  detectorUsed: DetectorType | 'preset';
  rawLandmarkCount: number;
  lastDetectionMs: number;
  currentStepIndex: number;

  // Any Subject controls (Phase C)
  anySubjectContrast: number;
  anySubjectSaliency: number;
  anySubjectGridSize: number;
  anySubjectEraseStrokes: EraseBrushStroke[];

  // Mode & configuration
  mode: DrawingMode;
  edgeDetail: number; // 0.0 to 1.0

  // Calibration & AR (Phase A paper-mm homography)
  calibratedCorners: PaperCornerTuple;
  liveCorners: PaperCornerTuple;
  paperOrientation: PaperOrientation;
  homography: HomographyMatrix | null;
  isDrifting: boolean;
  lastPaperConfidence: number;
  lastPaperAspectRatio: number;
  reprojectionErrorMaxPx: number;

  // AR Canvas controls
  overlayOpacity: number; // 0.0 to 1.0
  overlayColor: OverlayColor;
  overlayScale: number; // 0.4 to 1.5
  strokeScale: number; // 0.6 to 2.2 line thickness multiplier
  overlayOffsetX: number; // legacy norm offset preserved for backwards compatibility
  overlayOffsetY: number;
  artAspect: number; // artwork width/height aspect ratio
  nudgeXMm: number; // paper-mm nudge
  nudgeYMm: number; // paper-mm nudge
  isFlipped: boolean;
  showGrid: boolean;
  showAlignmentPattern: boolean;
  isLocked: boolean;
  markerMode: boolean;
}

const defaultCorners: PaperCornerTuple = [
  { x: 0.16, y: 0.21 }, // TL
  { x: 0.84, y: 0.21 }, // TR
  { x: 0.86, y: 0.74 }, // BR
  { x: 0.14, y: 0.74 }, // BL
];

function createDefaultState(): AppSessionState {
  const initialLandmarks = FIXTURES.frontal;
  const initialSteps = buildLoomisSteps(initialLandmarks, FIXTURE_SIZES.frontal);
  const initialFullSteps = buildDefaultFullPipelineSteps(initialLandmarks, FIXTURE_SIZES.frontal, {
    hasBody: false,
    hasArms: false,
    hasBackground: false,
    hasHair: true,
  });
  const cornersCopy = defaultCorners.map((c) => ({ ...c })) as PaperCornerTuple;

  return {
    subjectType: 'face',
    imageUri: null,
    fixtureName: 'frontal',
    landmarks: initialLandmarks,
    loomisSteps: initialSteps,
    drawingSteps: initialFullSteps,
    anySubjectSteps: [],
    edgeLayers: [],
    decodedImage: undefined,
    detectorUsed: 'preset',
    rawLandmarkCount: 68,
    lastDetectionMs: 0,
    currentStepIndex: 0,

    anySubjectContrast: 1.15,
    anySubjectSaliency: 0.65,
    anySubjectGridSize: 4,
    anySubjectEraseStrokes: [],

    mode: 'loomis',
    edgeDetail: 0.5,

    calibratedCorners: cornersCopy.map((c) => ({ ...c })) as PaperCornerTuple,
    liveCorners: cornersCopy.map((c) => ({ ...c })) as PaperCornerTuple,
    paperOrientation: 'portrait',
    homography: computeHomography(getPaperReferenceCornersMm('portrait'), cornersCopy),
    isDrifting: false,
    lastPaperConfidence: 0,
    lastPaperAspectRatio: 1.4142,
    reprojectionErrorMaxPx: 0,

    overlayOpacity: 0.85,
    overlayColor: 'red',
    overlayScale: 0.9,
    strokeScale: 1.0,
    overlayOffsetX: 0,
    overlayOffsetY: 0,
    artAspect: 0.75,
    nudgeXMm: 0,
    nudgeYMm: 0,
    isFlipped: false,
    showGrid: false,
    showAlignmentPattern: false,
    isLocked: false,
    markerMode: false,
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
  const fullSteps = buildDefaultFullPipelineSteps(landmarks, size, {
    hasBody: false,
    hasArms: false,
    hasBackground: false,
    hasHair: true,
  });
  updateSession({
    subjectType: 'face',
    imageUri: null,
    decodedImage: undefined,
    fixtureName: fixture,
    landmarks,
    loomisSteps: steps,
    drawingSteps: fullSteps,
    anySubjectSteps: [],
    anySubjectEraseStrokes: [],
    edgeLayers: [],
    detectorUsed: 'preset',
    rawLandmarkCount: 68,
    lastDetectionMs: 0,
    currentStepIndex: 0,
  });
}

export function toggleDrawingStepEnabled(stepId: number): void {
  const next = appState.drawingSteps.map((s) =>
    s.id === stepId ? { ...s, enabled: s.enabled === false } : s
  );
  updateSession({ drawingSteps: next });
}

export function setAllDrawingStepsEnabled(enabled: boolean | 'auto'): void {
  const next = appState.drawingSteps.map((s) => ({
    ...s,
    enabled: enabled === 'auto' ? s.applicable !== false : enabled,
  }));
  updateSession({ drawingSteps: next, currentStepIndex: 0 });
}

export function createSampleStillLifeImage(): ImageDataLike {
  const w = 120;
  const h = 160;
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      // Still-life geometric cylinder + shaded sphere on soft studio backdrop
      const sphereDist = Math.hypot(x - 66, y - 98);
      const boxHit = x >= 24 && x <= 56 && y >= 54 && y <= 128;
      let v = 232 - Math.round((y / h) * 18);
      if (sphereDist < 28) {
        const nx = (x - 66) / 28;
        const ny = (y - 98) / 28;
        v = Math.max(48, Math.min(242, Math.round(165 - nx * 70 - ny * 45)));
      } else if (boxHit) {
        v = x < 40 ? 115 : 155;
      }
      const idx = (y * w + x) * 4;
      d[idx] = v;
      d[idx + 1] = v;
      d[idx + 2] = v;
      d[idx + 3] = 255;
    }
  }
  return { data: d, width: w, height: h };
}

export function rebuildAnySubjectStepsFromState(image?: ImageDataLike): Step[] {
  const src = image || appState.decodedImage;
  if (!src) return [];
  const { steps } = buildAnySubjectSteps(src, {
    detail: appState.edgeDetail,
    contrast: appState.anySubjectContrast,
    centerSaliency: appState.anySubjectSaliency,
    eraseStrokes: appState.anySubjectEraseStrokes,
    gridDivisions: appState.anySubjectGridSize,
    strokeColor: '#D96B43',
  });
  updateSession({ anySubjectSteps: steps });
  return steps;
}
