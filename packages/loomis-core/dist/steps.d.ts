import { FacialLandmarks, Size, Step } from './types';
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
