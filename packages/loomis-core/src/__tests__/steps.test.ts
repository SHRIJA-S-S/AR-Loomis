import {
  buildLoomisSteps,
  buildDefaultFullPipelineSteps,
  getActiveSteps,
  getPreviousFadedLayers,
  DEFAULT_18_STEP_TEMPLATES,
} from '../steps';
import { FIXTURES, FixtureName } from '../detectors';

describe('buildLoomisSteps', () => {
  const fixtures: FixtureName[] = ['frontal', 'slight_tilt', 'wide_face'];

  test.each(fixtures)('generates valid steps 1-5 for fixture %s', (name) => {
    const landmarks = FIXTURES[name];
    const startTime = performance.now();
    const steps = buildLoomisSteps(landmarks, { width: 1, height: 1 });
    const duration = performance.now() - startTime;

    // Must be lightning fast (< 10ms, easily passing < 3000ms requirement)
    expect(duration).toBeLessThan(50);
    expect(steps).toHaveLength(5);

    // Verify step numbers and titles
    expect(steps[0].id).toBe(1);
    expect(steps[0].title).toContain('1. Cranium Sphere');
    expect(steps[0].instruction).toBeTruthy();
    expect(steps[0].tip).toBeTruthy();
    expect(steps[0].layers.length).toBeGreaterThan(0);

    expect(steps[1].id).toBe(2);
    expect(steps[1].title).toContain('2. Side Plane Cuts');
    expect(steps[1].layers.length).toBeGreaterThan(1);

    expect(steps[2].id).toBe(3);
    expect(steps[2].title).toContain('3. Center Line & Brow Line');
    expect(steps[2].layers.length).toBeGreaterThan(1);

    expect(steps[3].id).toBe(4);
    expect(steps[3].title).toContain('4. The Rule of Thirds');
    expect(steps[3].layers.length).toBeGreaterThan(1);

    expect(steps[4].id).toBe(5);
    expect(steps[4].title).toContain('5. Jaw & Cheekbones');
    expect(steps[4].layers.length).toBeGreaterThan(1);
  });

  test('frontal fixture produces aligned cranium and jaw', () => {
    const steps = buildLoomisSteps(FIXTURES.frontal, { width: 1, height: 1 });

    // Step 1: Cranial sphere center should be around x=0.5 (midline)
    const sphereLayer = steps[0].layers.find((l) => l.id === 'step1-cranial-sphere');
    expect(sphereLayer).toBeDefined();
    expect(sphereLayer?.cx).toBeCloseTo(0.5, 1);
    expect(sphereLayer?.r).toBeGreaterThan(0.15);
    expect(sphereLayer?.r).toBeLessThan(0.40);

    // Step 2: Side cuts should be symmetrical around x=0.5
    const leftCut = steps[1].layers.find((l) => l.id === 'step2-left-cut');
    const rightCut = steps[1].layers.find((l) => l.id === 'step2-right-cut');
    expect(leftCut).toBeDefined();
    expect(rightCut).toBeDefined();
    expect(leftCut?.cx).toBeLessThan(0.5);
    expect(rightCut?.cx).toBeGreaterThan(0.5);
    const leftDist = Math.abs(0.5 - (leftCut?.cx ?? 0));
    const rightDist = Math.abs((rightCut?.cx ?? 0) - 0.5);
    expect(leftDist).toBeCloseTo(rightDist, 2);

    // Step 3: Brow line should be roughly horizontal for frontal
    const browLine = steps[2].layers.find((l) => l.id === 'step3-brow-line');
    expect(browLine?.points).toBeDefined();
    if (browLine?.points) {
      expect(browLine.points[0].y).toBeCloseTo(browLine.points[1].y, 1);
    }
  });

  test('slight_tilt fixture accounts for head roll angle', () => {
    const steps = buildLoomisSteps(FIXTURES.slight_tilt, { width: 1, height: 1 });
    const leftCut = steps[1].layers.find((l) => l.id === 'step2-left-cut');
    expect(leftCut?.rotation).toBeDefined();
    expect(leftCut?.rotation).not.toBe(0);
  });

  test('wide_face fixture scales cranium and cheekbone bounds appropriately', () => {
    const frontalSteps = buildLoomisSteps(FIXTURES.frontal, { width: 1, height: 1 });
    const wideSteps = buildLoomisSteps(FIXTURES.wide_face, { width: 1, height: 1 });

    const frontalSphere = frontalSteps[0].layers.find((l) => l.id === 'step1-cranial-sphere');
    const wideSphere = wideSteps[0].layers.find((l) => l.id === 'step1-cranial-sphere');

    expect(wideSphere?.r).toBeGreaterThanOrEqual(frontalSphere?.r ?? 0);
  });

  test('handles scaled image dimensions cleanly', () => {
    const size = { width: 1920, height: 1080 };
    const scaledLandmarks = {
      ...FIXTURES.frontal,
      chin: { x: FIXTURES.frontal.chin.x * size.width, y: FIXTURES.frontal.chin.y * size.height },
      browCenter: { x: FIXTURES.frontal.browCenter.x * size.width, y: FIXTURES.frontal.browCenter.y * size.height },
      noseBase: { x: FIXTURES.frontal.noseBase.x * size.width, y: FIXTURES.frontal.noseBase.y * size.height },
      leftCheek: { x: FIXTURES.frontal.leftCheek.x * size.width, y: FIXTURES.frontal.leftCheek.y * size.height },
      rightCheek: { x: FIXTURES.frontal.rightCheek.x * size.width, y: FIXTURES.frontal.rightCheek.y * size.height },
      leftPupil: { x: FIXTURES.frontal.leftPupil.x * size.width, y: FIXTURES.frontal.leftPupil.y * size.height },
      rightPupil: { x: FIXTURES.frontal.rightPupil.x * size.width, y: FIXTURES.frontal.rightPupil.y * size.height },
    };

    const steps = buildLoomisSteps(scaledLandmarks, size);
    const sphere = steps[0].layers[0];
    // Coordinates must remain normalized within 0-1
    expect(sphere.cx).toBeGreaterThan(0);
    expect(sphere.cx).toBeLessThan(1);
    expect(sphere.cy).toBeGreaterThan(0);
    expect(sphere.cy).toBeLessThan(1);
  });

  test('Step 5 jaw polygon never extends below chin into neck or shoulders', () => {
    fixtures.forEach((name) => {
      const landmarks = FIXTURES[name];
      const steps = buildLoomisSteps(landmarks, { width: 1, height: 1 });
      const jawLayer = steps[4].layers.find((l) => l.id === 'step5-jaw-structure');

      expect(jawLayer).toBeDefined();
      expect(jawLayer?.points).toBeDefined();

      const jawPts = jawLayer!.points!;
      const chinY = landmarks.chin.y;

      // In human anatomy, no part of the jaw polygon can drop below the chin into the neck
      for (const pt of jawPts) {
        expect(pt.y).toBeLessThanOrEqual(chinY + 0.005);
      }

      // Gonion (jaw corner) must be positioned above chin tip
      const leftGonion = jawPts[1];
      const rightGonion = jawPts[5];
      expect(leftGonion.y).toBeLessThan(chinY);
      expect(rightGonion.y).toBeLessThan(chinY);
    });
  });

  test('Step 3 sagittal midline passes through brow center, nose base, and chin', () => {
    const steps = buildLoomisSteps(FIXTURES.frontal, { width: 1, height: 1 });
    const midlineLayer = steps[2].layers.find((l) => l.id === 'step3-center-midline');

    expect(midlineLayer).toBeDefined();
    expect(midlineLayer?.points).toBeDefined();

    const pts = midlineLayer!.points!;
    expect(pts.length).toBeGreaterThanOrEqual(5);

    // Frontal midline points must be closely aligned horizontally (x ≈ 0.50, no zig-zag)
    for (const pt of pts) {
      expect(pt.x).toBeCloseTo(0.50, 1);
    }

    // Midline points should be monotonically ordered from top of skull to chin
    for (let i = 1; i < pts.length; i++) {
      expect(pts[i].y).toBeGreaterThanOrEqual(pts[i - 1].y - 0.01);
    }
  });

  test('Step 1 cranial sphere bottom aligns with nose base and top with skull vertex', () => {
    const steps = buildLoomisSteps(FIXTURES.frontal, { width: 1, height: 1 });
    const sphere = steps[0].layers.find((l) => l.id === 'step1-cranial-sphere')!;

    const cx = sphere.cx!;
    const cy = sphere.cy!;
    const r = sphere.r!;

    // Bottom of the cranial sphere touches the base of the nose (0.63 in frontal)
    const bottomY = cy + r;
    expect(bottomY).toBeCloseTo(FIXTURES.frontal.noseBase.y, 1);

    // Top of cranial sphere reaches above brow into upper skull (0.15 - 0.25)
    const topY = cy - r;
    expect(topY).toBeLessThan(FIXTURES.frontal.browCenter.y);
    expect(topY).toBeGreaterThan(0.10);
  });

  test('Geometric consistency across all 5 Loomis stages', () => {
    const steps = buildLoomisSteps(FIXTURES.frontal, { width: 1, height: 1 });

    const step1Sphere = steps[0].layers.find((l) => l.id === 'step1-cranial-sphere')!;
    const step2Faded = steps[1].layers.find((l) => l.id === 'step2-cranium-faded')!;

    // Faded sphere in Step 2 matches Step 1 sphere center and radius
    expect(step2Faded.cx).toEqual(step1Sphere.cx);
    expect(step2Faded.cy).toEqual(step1Sphere.cy);
    expect(step2Faded.r).toEqual(step1Sphere.r);

    // Step 4 brow line and Step 3 brow line match
    const step3Brow = steps[2].layers.find((l) => l.id === 'step3-brow-line')!;
    const step4Brow = steps[3].layers.find((l) => l.id === 'step4-browline')!;
    expect(step4Brow.points).toEqual(step3Brow.points);
  });

  test('Correctly handles synthetic elongated and wide face shapes', () => {
    // Elongated face (long chin)
    const elongatedLandmarks = {
      ...FIXTURES.frontal,
      chin: { x: 0.50, y: 0.92 },
      noseBase: { x: 0.50, y: 0.68 },
    };
    const elongatedSteps = buildLoomisSteps(elongatedLandmarks, { width: 1, height: 1 });
    const elongatedJaw = elongatedSteps[4].layers.find((l) => l.id === 'step5-jaw-structure')!;
    for (const pt of elongatedJaw.points!) {
      expect(pt.y).toBeLessThanOrEqual(0.92 + 0.005);
    }

    // Wide face (broad cheekbones)
    const wideLandmarks = {
      ...FIXTURES.frontal,
      leftCheek: { x: 0.18, y: 0.54 },
      rightCheek: { x: 0.82, y: 0.54 },
    };
    const wideSteps = buildLoomisSteps(wideLandmarks, { width: 1, height: 1 });
    const wideSphere = wideSteps[0].layers.find((l) => l.id === 'step1-cranial-sphere')!;
    expect(wideSphere.r).toBeGreaterThan(0.20);
  });

  test('buildDefaultFullPipelineSteps creates all 18 steps in canonical order with auto-skip & faded history', () => {
    expect(DEFAULT_18_STEP_TEMPLATES).toHaveLength(18);
    const fullSteps = buildDefaultFullPipelineSteps(FIXTURES.frontal, { width: 1, height: 1 }, {
      hasBody: false,
      hasArms: false,
      hasBackground: false,
      hasHair: true,
    });
    expect(fullSteps).toHaveLength(18);
    expect(fullSteps[0].title).toContain('Loomis sphere and jaw');
    expect(fullSteps[10].title).toContain('Shoulders and torso');
    expect(fullSteps[17].title).toContain('Final detailing');

    // Face-only portrait automatically skips body, arms, clothing, background steps
    expect(fullSteps[10].enabled).toBe(false);
    expect(fullSteps[11].enabled).toBe(false);
    expect(fullSteps[13].enabled).toBe(false);

    const active = getActiveSteps(fullSteps);
    expect(active.length).toBe(13);
    expect(active[0].id).toBe(1);
    expect(active[active.length - 1].id).toBe(18);

    const fadedForStep3 = getPreviousFadedLayers(active, 2);
    expect(fadedForStep3.length).toBeGreaterThan(0);
    expect(fadedForStep3.every((l) => l.style.opacity === 0.28)).toBe(true);
  });
});

