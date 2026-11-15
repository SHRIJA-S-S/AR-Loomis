import { buildLoomisSteps } from '../steps';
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
});

