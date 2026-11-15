import {
  FacialLandmarks,
  Size,
  Step,
  StepLayer,
  Point2D,
} from './types';
import {
  distance,
  midpoint,
  lerp,
  rotatePoint,
  createEllipsePath,
  createPolylinePath,
  normalize,
} from './geometry';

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
export function buildLoomisSteps(
  landmarks: FacialLandmarks,
  size: Size = { width: 1, height: 1 }
): Step[] {
  // 1. Core anatomical landmarks (normalize to 0-1)
  const chin = { x: landmarks.chin.x / size.width, y: landmarks.chin.y / size.height };
  const browCenter = { x: landmarks.browCenter.x / size.width, y: landmarks.browCenter.y / size.height };
  const noseBase = { x: landmarks.noseBase.x / size.width, y: landmarks.noseBase.y / size.height };
  const leftCheek = { x: landmarks.leftCheek.x / size.width, y: landmarks.leftCheek.y / size.height };
  const rightCheek = { x: landmarks.rightCheek.x / size.width, y: landmarks.rightCheek.y / size.height };
  const leftPupil = { x: landmarks.leftPupil.x / size.width, y: landmarks.leftPupil.y / size.height };
  const rightPupil = { x: landmarks.rightPupil.x / size.width, y: landmarks.rightPupil.y / size.height };

  // 2. Head orientation (roll tilt angle)
  const tiltAngle = Math.atan2(rightPupil.y - leftPupil.y, rightPupil.x - leftPupil.x);
  const tiltDeg = (tiltAngle * 180) / Math.PI;

  // Axial unit vector pointing from brow towards chin
  const browToChinVec = { x: chin.x - browCenter.x, y: chin.y - browCenter.y };
  const downVec = normalize(browToChinVec);
  // Upward vector (from brow towards skull top)
  const upVec = { x: -downVec.x, y: -downVec.y };
  // Perpendicular vector across face pointing from subject's right to left (image screen left-to-right, +x)
  const acrossVec = { x: downVec.y, y: -downVec.x };

  // 3. Proportions
  const browToNoseDist = distance(browCenter, noseBase);
  const noseToChinDist = distance(noseBase, chin);
  // One Loomis Third unit
  const thirdUnit = (browToNoseDist + noseToChinDist) / 2 || 0.18;
  const cheekWidth = distance(leftCheek, rightCheek) || 0.38;

  // Sphere radius: Loomis cranial ball is typically slightly wider than cheekbones before side cuts
  const craniumRadius = Math.max(cheekWidth * 0.58, thirdUnit * 1.55);

  // Cranium center: slightly above brow center along the cranial axis
  const craniumCenter: Point2D = {
    x: browCenter.x + upVec.x * (craniumRadius * 0.28),
    y: browCenter.y + upVec.y * (craniumRadius * 0.28),
  };

  // Hairline position: 1 thirdUnit above brow
  const hairlinePos: Point2D = {
    x: browCenter.x + upVec.x * thirdUnit,
    y: browCenter.y + upVec.y * thirdUnit,
  };

  // Top of skull: craniumCenter + upVec * craniumRadius
  const skullTopPos: Point2D = {
    x: craniumCenter.x + upVec.x * craniumRadius,
    y: craniumCenter.y + upVec.y * craniumRadius,
  };

  // Colors & styles
  const primaryStroke = '#D96B43'; // warm terracotta
  const secondaryStroke = '#4A4A4D'; // charcoal
  const accentLight = 'rgba(217, 107, 67, 0.12)';
  const fadedStroke = 'rgba(74, 74, 77, 0.35)';

  // ==========================================
  // STEP 1: Cranium Circle (Sphere)
  // ==========================================
  const step1Layers: StepLayer[] = [
    {
      id: 'step1-cranial-sphere',
      type: 'circle',
      cx: craniumCenter.x,
      cy: craniumCenter.y,
      r: craniumRadius,
      style: {
        stroke: primaryStroke,
        strokeWidth: 0.005,
        fill: accentLight,
      },
      label: 'Cranial Sphere',
    },
    {
      id: 'step1-cranial-center',
      type: 'circle',
      cx: craniumCenter.x,
      cy: craniumCenter.y,
      r: 0.006,
      style: {
        stroke: primaryStroke,
        strokeWidth: 0.002,
        fill: primaryStroke,
      },
      label: 'Sphere Center',
    },
  ];

  // ==========================================
  // STEP 2: Side Cuts (~1/6th width)
  // ==========================================
  // In Loomis, side cuts slice ~1/6th off both sides of the cranium sphere.
  // The side circle/ellipse radius is roughly 2/3 of craniumRadius.
  const sideEllipseRx = craniumRadius * 0.28;
  const sideEllipseRy = craniumRadius * 0.65;
  const cutOffset = craniumRadius * 0.72;

  const leftSideCenter: Point2D = {
    x: craniumCenter.x - acrossVec.x * cutOffset,
    y: craniumCenter.y - acrossVec.y * cutOffset,
  };
  const rightSideCenter: Point2D = {
    x: craniumCenter.x + acrossVec.x * cutOffset,
    y: craniumCenter.y + acrossVec.y * cutOffset,
  };

  const step2Layers: StepLayer[] = [
    // Retain step 1 cranium faintly
    {
      id: 'step2-cranium-faded',
      type: 'circle',
      cx: craniumCenter.x,
      cy: craniumCenter.y,
      r: craniumRadius,
      style: {
        stroke: fadedStroke,
        strokeWidth: 0.003,
        strokeDasharray: '0.01, 0.01',
      },
    },
    // Left side cut plane
    {
      id: 'step2-left-cut',
      type: 'path',
      pathData: createEllipsePath(leftSideCenter, sideEllipseRx, sideEllipseRy, tiltDeg),
      cx: leftSideCenter.x,
      cy: leftSideCenter.y,
      rx: sideEllipseRx,
      ry: sideEllipseRy,
      rotation: tiltDeg,
      style: {
        stroke: primaryStroke,
        strokeWidth: 0.004,
        fill: 'rgba(217, 107, 67, 0.08)',
      },
      label: 'Left Side Cut',
    },
    // Right side cut plane
    {
      id: 'step2-right-cut',
      type: 'path',
      pathData: createEllipsePath(rightSideCenter, sideEllipseRx, sideEllipseRy, tiltDeg),
      cx: rightSideCenter.x,
      cy: rightSideCenter.y,
      rx: sideEllipseRx,
      ry: sideEllipseRy,
      rotation: tiltDeg,
      style: {
        stroke: primaryStroke,
        strokeWidth: 0.004,
        fill: 'rgba(217, 107, 67, 0.08)',
      },
      label: 'Right Side Cut',
    },
    // Side cut internal cross (temple alignment axes)
    {
      id: 'step2-left-cross-v',
      type: 'line',
      points: [
        {
          x: leftSideCenter.x + upVec.x * sideEllipseRy,
          y: leftSideCenter.y + upVec.y * sideEllipseRy,
        },
        {
          x: leftSideCenter.x + downVec.x * sideEllipseRy,
          y: leftSideCenter.y + downVec.y * sideEllipseRy,
        },
      ],
      style: { stroke: fadedStroke, strokeWidth: 0.002, strokeDasharray: '0.005, 0.005' },
    },
    {
      id: 'step2-right-cross-v',
      type: 'line',
      points: [
        {
          x: rightSideCenter.x + upVec.x * sideEllipseRy,
          y: rightSideCenter.y + upVec.y * sideEllipseRy,
        },
        {
          x: rightSideCenter.x + downVec.x * sideEllipseRy,
          y: rightSideCenter.y + downVec.y * sideEllipseRy,
        },
      ],
      style: { stroke: fadedStroke, strokeWidth: 0.002, strokeDasharray: '0.005, 0.005' },
    },
  ];

  // ==========================================
  // STEP 3: Center Line + Brow Line
  // ==========================================
  // Sagittal center line runs from skull top through browCenter, noseBase, down to chin
  const centerLinePoints: Point2D[] = [
    skullTopPos,
    hairlinePos,
    browCenter,
    noseBase,
    chin,
  ];

  // Brow line curve across the front of the cranium sphere between side cut centers
  const browLineLeft: Point2D = {
    x: browCenter.x - acrossVec.x * (craniumRadius * 0.85),
    y: browCenter.y - acrossVec.y * (craniumRadius * 0.85),
  };
  const browLineRight: Point2D = {
    x: browCenter.x + acrossVec.x * (craniumRadius * 0.85),
    y: browCenter.y + acrossVec.y * (craniumRadius * 0.85),
  };

  const step3Layers: StepLayer[] = [
    ...step2Layers.map((l) => ({ ...l, style: { ...l.style, stroke: fadedStroke } })),
    // Brow line arc
    {
      id: 'step3-brow-line',
      type: 'line',
      points: [browLineLeft, browLineRight],
      style: {
        stroke: primaryStroke,
        strokeWidth: 0.005,
      },
      label: 'Brow Equator',
    },
    // Center midline
    {
      id: 'step3-center-midline',
      type: 'polyline',
      points: centerLinePoints,
      style: {
        stroke: primaryStroke,
        strokeWidth: 0.005,
      },
      label: 'Sagittal Midline',
    },
  ];

  // ==========================================
  // STEP 4: Nose-Base + Chin Lines (The Thirds)
  // ==========================================
  const thirdsSpan = craniumRadius * 0.75;
  const hairlineLine: [Point2D, Point2D] = [
    { x: hairlinePos.x - acrossVec.x * thirdsSpan, y: hairlinePos.y - acrossVec.y * thirdsSpan },
    { x: hairlinePos.x + acrossVec.x * thirdsSpan, y: hairlinePos.y + acrossVec.y * thirdsSpan },
  ];
  const noseBaseLine: [Point2D, Point2D] = [
    { x: noseBase.x - acrossVec.x * (thirdsSpan * 0.9), y: noseBase.y - acrossVec.y * (thirdsSpan * 0.9) },
    { x: noseBase.x + acrossVec.x * (thirdsSpan * 0.9), y: noseBase.y + acrossVec.y * (thirdsSpan * 0.9) },
  ];
  const chinLine: [Point2D, Point2D] = [
    { x: chin.x - acrossVec.x * (thirdsSpan * 0.55), y: chin.y - acrossVec.y * (thirdsSpan * 0.55) },
    { x: chin.x + acrossVec.x * (thirdsSpan * 0.55), y: chin.y + acrossVec.y * (thirdsSpan * 0.55) },
  ];

  const step4Layers: StepLayer[] = [
    ...step3Layers.map((l) => ({ ...l, style: { ...l.style, stroke: fadedStroke } })),
    // Hairline
    {
      id: 'step4-hairline',
      type: 'line',
      points: hairlineLine,
      style: { stroke: secondaryStroke, strokeWidth: 0.004, strokeDasharray: '0.008, 0.008' },
      label: 'Hairline (1/3)',
    },
    // Brow line
    {
      id: 'step4-browline',
      type: 'line',
      points: [browLineLeft, browLineRight],
      style: { stroke: primaryStroke, strokeWidth: 0.004 },
      label: 'Brow Line (2/3)',
    },
    // Nose base line
    {
      id: 'step4-nose-base',
      type: 'line',
      points: noseBaseLine,
      style: { stroke: primaryStroke, strokeWidth: 0.004 },
      label: 'Nose Base Line (3/3)',
    },
    // Chin line
    {
      id: 'step4-chin-line',
      type: 'line',
      points: chinLine,
      style: { stroke: primaryStroke, strokeWidth: 0.004 },
      label: 'Chin Line',
    },
  ];

  // ==========================================
  // STEP 5: Jaw from Landmarks + Cheekbone Width
  // ==========================================
  // Jaw construction connects:
  // Cheekbone / side cut bottom -> jaw corner (gonion) -> chin box
  const jawlinePoints = landmarks.jawline.map((p) => ({
    x: p.x / size.width,
    y: p.y / size.height,
  }));

  // Cheekbone width line across zygomatic arches
  const cheekboneLine: [Point2D, Point2D] = [leftCheek, rightCheek];

  // Construct structured Loomis jaw polygonal planes
  const leftGonion = jawlinePoints[3] || {
    x: leftSideCenter.x + downVec.x * sideEllipseRy * 1.3,
    y: leftSideCenter.y + downVec.y * sideEllipseRy * 1.3,
  };
  const rightGonion = jawlinePoints[13] || {
    x: rightSideCenter.x + downVec.x * sideEllipseRy * 1.3,
    y: rightSideCenter.y + downVec.y * sideEllipseRy * 1.3,
  };

  const chinLeft = jawlinePoints[7] || {
    x: chin.x - acrossVec.x * (thirdUnit * 0.25),
    y: chin.y - acrossVec.y * (thirdUnit * 0.25),
  };
  const chinRight = jawlinePoints[9] || {
    x: chin.x + acrossVec.x * (thirdUnit * 0.25),
    y: chin.y + acrossVec.y * (thirdUnit * 0.25),
  };

  const jawPolygon: Point2D[] = [
    leftCheek,
    leftGonion,
    chinLeft,
    chin,
    chinRight,
    rightGonion,
    rightCheek,
  ];

  const step5Layers: StepLayer[] = [
    // Retain Step 4 guides
    ...step4Layers,
    // Cheekbone span
    {
      id: 'step5-cheekbone-span',
      type: 'line',
      points: cheekboneLine,
      style: { stroke: secondaryStroke, strokeWidth: 0.004, strokeDasharray: '0.006, 0.006' },
      label: 'Cheekbone Width',
    },
    // Loomis structured jaw plane
    {
      id: 'step5-jaw-structure',
      type: 'polyline',
      points: jawPolygon,
      style: {
        stroke: primaryStroke,
        strokeWidth: 0.006,
        fill: 'rgba(217, 107, 67, 0.06)',
      },
      label: 'Jaw Construction',
    },
    // Chin plane box
    {
      id: 'step5-chin-box',
      type: 'line',
      points: [chinLeft, chinRight],
      style: { stroke: primaryStroke, strokeWidth: 0.006 },
      label: 'Chin Plane',
    },
  ];

  return [
    {
      id: 1,
      title: '1. Cranium Sphere',
      instruction: 'Draw a circle representing the cranial ball, the primary mass of the skull.',
      tip: 'Keep your hand loose. The cranium is a true sphere containing the brain mass.',
      layers: step1Layers,
    },
    {
      id: 2,
      title: '2. Side Plane Cuts',
      instruction: 'Slice off the flat sides of the cranium at roughly 1/6th of its diameter.',
      tip: 'The sides of the human head are flattened planes where the temporalis muscles lie.',
      layers: step2Layers,
    },
    {
      id: 3,
      title: '3. Center Line & Brow Line',
      instruction: 'Draw the sagittal line of symmetry and the curved brow equator across the sphere.',
      tip: 'This cross establishes both the head tilt and pitch (nodding angle) in 3D perspective.',
      layers: step3Layers,
    },
    {
      id: 4,
      title: '4. The Rule of Thirds',
      instruction: 'Mark the proportional divisions: Hairline, Brow, Nose Base, and Chin.',
      tip: 'Hairline to Brow = Brow to Nose Base = Nose Base to Chin. Classical Loomis head harmony.',
      layers: step4Layers,
    },
    {
      id: 5,
      title: '5. Jaw & Cheekbones',
      instruction: 'Drop the jaw planes from the cheekbones down to the jaw corners and chin box.',
      tip: 'Connect the zygomatic arches to the gonial angles, then slope inward to complete the mask.',
      layers: step5Layers,
    },
  ];
}
