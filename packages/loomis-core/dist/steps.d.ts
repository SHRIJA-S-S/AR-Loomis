import { FacialLandmarks, Size, Step, StepCategory, StepLayer } from './types';
/**
 * Builds the canonical 5-step Andrew Loomis head construction guidelines.
 * All coordinates are normalized to [0, 1] relative to the supplied image size.
 *
 * Step 1: Cranium Circle (the basic cranial sphere)
 * Step 2: Side Cuts (~1/6th width slices representing the temple planes)
 * Step 3: Center Line & Brow Line (facial cross: sagittal midline + brow equator)
 * Step 4: Proportional Thirds (hairline, brow line, nose base, and chin line)
 * Step 5: Jaw & Cheekbones (zygomatic arch down to jaw angles and chin box)
 */
export declare function buildLoomisSteps(landmarks: FacialLandmarks, size?: Size): Step[];
export interface PipelineStepTemplate {
    id: number;
    title: string;
    hint: string;
    category: StepCategory;
}
/**
 * Default 18-step full drawing pipeline starting with Loomis head construction.
 */
export declare const DEFAULT_18_STEP_TEMPLATES: PipelineStepTemplate[];
/**
 * Returns only active (enabled) steps from a dynamic step array.
 */
export declare function getActiveSteps(steps: Step[]): Step[];
/**
 * Collects layers from all active steps before currentIdx (for faded previous-step rendering).
 */
export declare function getPreviousFadedLayers(steps: Step[], currentIdx: number): StepLayer[];
/**
 * Builds the default 18-step dynamic pipeline directly from FacialLandmarks
 * (used for presets and as the landmark foundation before pixel-based segmentation runs).
 */
export declare function buildDefaultFullPipelineSteps(landmarks: FacialLandmarks, size?: Size, applicability?: {
    hasBody?: boolean;
    hasArms?: boolean;
    hasBackground?: boolean;
    hasHair?: boolean;
}): Step[];
