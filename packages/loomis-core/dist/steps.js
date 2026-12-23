"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildLoomisSteps = buildLoomisSteps;
const geometry_1 = require("./geometry");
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
function buildLoomisSteps(landmarks, size = { width: 1, height: 1 }) {
    // Determine aspect ratio for isotropic Euclidean geometry calculations
    const ar = size.width > 0 && size.height > 0 ? size.height / size.width : 1;
    const toNorm = (p) => ({
        x: p.x > 1.05 && size.width > 0 ? p.x / size.width : p.x,
        y: p.y > 1.05 && size.height > 0 ? p.y / size.height : p.y,
    });
    const toIso = (p) => {
        const n = toNorm(p);
        return { x: n.x, y: n.y * ar };
    };
    const fromIso = (p) => ({ x: p.x, y: p.y / ar });
    // 1. Core anatomical landmarks converted to isotropic Euclidean space
    const chinIso = toIso(landmarks.chin);
    const browCenterIso = toIso(landmarks.browCenter);
    const noseBaseIso = toIso(landmarks.noseBase);
    const leftCheekIso = toIso(landmarks.leftCheek);
    const rightCheekIso = toIso(landmarks.rightCheek);
    const leftPupilIso = toIso(landmarks.leftPupil);
    const rightPupilIso = toIso(landmarks.rightPupil);
    // Normalized (0-1) coordinates for direct output rendering
    const chin = fromIso(chinIso);
    const browCenter = fromIso(browCenterIso);
    const noseBase = fromIso(noseBaseIso);
    const leftCheek = fromIso(leftCheekIso);
    const rightCheek = fromIso(rightCheekIso);
    // 2. Head orientation (roll tilt angle)
    const tiltAngle = Math.atan2(rightPupilIso.y - leftPupilIso.y, rightPupilIso.x - leftPupilIso.x);
    const tiltDeg = (tiltAngle * 180) / Math.PI;
    // Axial unit vectors in isotropic space
    const acrossVecIso = { x: Math.cos(tiltAngle), y: Math.sin(tiltAngle) };
    const downVecIso = { x: -Math.sin(tiltAngle), y: Math.cos(tiltAngle) };
    const upVecIso = { x: Math.sin(tiltAngle), y: -Math.cos(tiltAngle) };
    // 3. Proportions & Loomis Units
    const browProj = (0, geometry_1.dot)(browCenterIso, downVecIso);
    const noseProj = (0, geometry_1.dot)(noseBaseIso, downVecIso);
    const chinProj = (0, geometry_1.dot)(chinIso, downVecIso);
    const browToNoseDistIso = Math.max(0.04, noseProj - browProj);
    const noseToChinDistIso = Math.max(0.04, chinProj - noseProj);
    // Classical Loomis Third Unit
    const thirdUnitIso = (browToNoseDistIso + noseToChinDistIso) / 2 || 0.18;
    const cheekWidthIso = (0, geometry_1.distance)(leftCheekIso, rightCheekIso) || (thirdUnitIso * 2.0);
    // 4. Cranium Center & Radius
    // In Andrew Loomis's canonical construction:
    // - The cranial sphere bottom touches the base of the nose
    // - The brow line is the equator of the cranial ball
    // - The cranial apex touches the vertex of the skull
    const centerShiftIso = thirdUnitIso * 0.12;
    const craniumCenterIso = {
        x: browCenterIso.x + upVecIso.x * centerShiftIso,
        y: browCenterIso.y + upVecIso.y * centerShiftIso,
    };
    const rFromNose = browToNoseDistIso + centerShiftIso;
    const craniumRadiusIso = Math.min(Math.max(rFromNose, cheekWidthIso * 0.48), cheekWidthIso * 0.65);
    const craniumCenter = fromIso(craniumCenterIso);
    const craniumRadius = craniumRadiusIso; // SVG circle radius in width fraction
    // Hairline position: 1 thirdUnit above brow
    const hairlinePosIso = {
        x: browCenterIso.x + upVecIso.x * thirdUnitIso,
        y: browCenterIso.y + upVecIso.y * thirdUnitIso,
    };
    const hairlinePos = fromIso(hairlinePosIso);
    // Top of skull: craniumCenter + upVec * craniumRadius
    const skullTopPosIso = {
        x: craniumCenterIso.x + upVecIso.x * craniumRadiusIso,
        y: craniumCenterIso.y + upVecIso.y * craniumRadiusIso,
    };
    const skullTopPos = fromIso(skullTopPosIso);
    // Colors & styles
    const primaryStroke = '#D96B43'; // warm terracotta
    const secondaryStroke = '#4A4A4D'; // charcoal
    const accentLight = 'rgba(217, 107, 67, 0.12)';
    const fadedStroke = 'rgba(74, 74, 77, 0.35)';
    // ==========================================
    // STEP 1: Cranium Circle (Sphere)
    // ==========================================
    const step1Layers = [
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
    // The side circle/ellipse vertical radius extends between hairline and nose base.
    const cutOffsetIso = craniumRadiusIso * 0.68;
    const sideEllipseRyIso = thirdUnitIso;
    const sideEllipseRxIso = craniumRadiusIso * 0.28;
    const leftSideCenterIso = {
        x: craniumCenterIso.x - acrossVecIso.x * cutOffsetIso,
        y: craniumCenterIso.y - acrossVecIso.y * cutOffsetIso,
    };
    const rightSideCenterIso = {
        x: craniumCenterIso.x + acrossVecIso.x * cutOffsetIso,
        y: craniumCenterIso.y + acrossVecIso.y * cutOffsetIso,
    };
    const leftSideCenter = fromIso(leftSideCenterIso);
    const rightSideCenter = fromIso(rightSideCenterIso);
    const sideEllipseRx = sideEllipseRxIso;
    const sideEllipseRy = sideEllipseRyIso / ar;
    const step2Layers = [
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
            pathData: (0, geometry_1.createEllipsePath)(leftSideCenter, sideEllipseRx, sideEllipseRy, tiltDeg),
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
            pathData: (0, geometry_1.createEllipsePath)(rightSideCenter, sideEllipseRx, sideEllipseRy, tiltDeg),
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
                fromIso({
                    x: leftSideCenterIso.x + upVecIso.x * sideEllipseRyIso,
                    y: leftSideCenterIso.y + upVecIso.y * sideEllipseRyIso,
                }),
                fromIso({
                    x: leftSideCenterIso.x + downVecIso.x * sideEllipseRyIso,
                    y: leftSideCenterIso.y + downVecIso.y * sideEllipseRyIso,
                }),
            ],
            style: { stroke: fadedStroke, strokeWidth: 0.002, strokeDasharray: '0.005, 0.005' },
        },
        {
            id: 'step2-right-cross-v',
            type: 'line',
            points: [
                fromIso({
                    x: rightSideCenterIso.x + upVecIso.x * sideEllipseRyIso,
                    y: rightSideCenterIso.y + upVecIso.y * sideEllipseRyIso,
                }),
                fromIso({
                    x: rightSideCenterIso.x + downVecIso.x * sideEllipseRyIso,
                    y: rightSideCenterIso.y + downVecIso.y * sideEllipseRyIso,
                }),
            ],
            style: { stroke: fadedStroke, strokeWidth: 0.002, strokeDasharray: '0.005, 0.005' },
        },
    ];
    // ==========================================
    // STEP 3: Center Line + Brow Line
    // ==========================================
    // Sagittal center line runs through real anatomical landmarks:
    // skullTop -> hairline -> browCenter -> noseBridge -> noseBase -> mouth -> chin
    const centerLinePoints = [skullTopPos, hairlinePos];
    if (landmarks.foreheadEstimate) {
        const fh = fromIso(toIso(landmarks.foreheadEstimate));
        centerLinePoints.push(fh);
    }
    centerLinePoints.push(browCenter);
    if (landmarks.noseBridge && landmarks.noseBridge.length > 0) {
        for (const nb of landmarks.noseBridge) {
            centerLinePoints.push(toNorm(nb));
        }
    }
    else {
        centerLinePoints.push(fromIso({
            x: browCenterIso.x + downVecIso.x * (browToNoseDistIso * 0.5),
            y: browCenterIso.y + downVecIso.y * (browToNoseDistIso * 0.5),
        }));
    }
    centerLinePoints.push(noseBase);
    if (landmarks.outerMouth && landmarks.outerMouth.length >= 10) {
        const topLip = landmarks.outerMouth[3] || landmarks.outerMouth[2];
        const botLip = landmarks.outerMouth[9] || landmarks.outerMouth[8];
        const mouthCenter = (0, geometry_1.midpoint)(toNorm(topLip), toNorm(botLip));
        centerLinePoints.push(mouthCenter);
    }
    else {
        centerLinePoints.push(fromIso({
            x: noseBaseIso.x + downVecIso.x * (noseToChinDistIso * 0.35),
            y: noseBaseIso.y + downVecIso.y * (noseToChinDistIso * 0.35),
        }));
    }
    centerLinePoints.push(chin);
    // Brow line curve across the front of the cranium sphere between side cut centers
    const browLineLeftIso = {
        x: browCenterIso.x - acrossVecIso.x * cutOffsetIso,
        y: browCenterIso.y - acrossVecIso.y * cutOffsetIso,
    };
    const browLineRightIso = {
        x: browCenterIso.x + acrossVecIso.x * cutOffsetIso,
        y: browCenterIso.y + acrossVecIso.y * cutOffsetIso,
    };
    const browLineLeft = fromIso(browLineLeftIso);
    const browLineRight = fromIso(browLineRightIso);
    // Polyline passing cleanly through browCenter and eyebrows across temple cuts
    const browEquatorPoints = [browLineLeft];
    if (landmarks.leftEyebrow && landmarks.leftEyebrow.length >= 3) {
        const lb = landmarks.leftEyebrow[Math.floor(landmarks.leftEyebrow.length / 2)];
        browEquatorPoints.push(toNorm(lb));
    }
    browEquatorPoints.push(browCenter);
    if (landmarks.rightEyebrow && landmarks.rightEyebrow.length >= 3) {
        const rb = landmarks.rightEyebrow[Math.floor(landmarks.rightEyebrow.length / 2)];
        browEquatorPoints.push(toNorm(rb));
    }
    browEquatorPoints.push(browLineRight);
    const step3Layers = [
        ...step2Layers.map((l) => ({ ...l, style: { ...l.style, stroke: fadedStroke } })),
        // Brow line arc / equator
        {
            id: 'step3-brow-line',
            type: 'polyline',
            points: browEquatorPoints,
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
    const thirdsSpanIso = craniumRadiusIso * 0.72;
    const hairlineLine = [
        fromIso({
            x: hairlinePosIso.x - acrossVecIso.x * (thirdsSpanIso * 0.75),
            y: hairlinePosIso.y - acrossVecIso.y * (thirdsSpanIso * 0.75),
        }),
        fromIso({
            x: hairlinePosIso.x + acrossVecIso.x * (thirdsSpanIso * 0.75),
            y: hairlinePosIso.y + acrossVecIso.y * (thirdsSpanIso * 0.75),
        }),
    ];
    const noseBaseLine = [
        fromIso({
            x: noseBaseIso.x - acrossVecIso.x * (thirdsSpanIso * 0.85),
            y: noseBaseIso.y - acrossVecIso.y * (thirdsSpanIso * 0.85),
        }),
        fromIso({
            x: noseBaseIso.x + acrossVecIso.x * (thirdsSpanIso * 0.85),
            y: noseBaseIso.y + acrossVecIso.y * (thirdsSpanIso * 0.85),
        }),
    ];
    const chinLine = [
        fromIso({
            x: chinIso.x - acrossVecIso.x * (thirdsSpanIso * 0.45),
            y: chinIso.y - acrossVecIso.y * (thirdsSpanIso * 0.45),
        }),
        fromIso({
            x: chinIso.x + acrossVecIso.x * (thirdsSpanIso * 0.45),
            y: chinIso.y + acrossVecIso.y * (thirdsSpanIso * 0.45),
        }),
    ];
    const step4Layers = [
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
            type: 'polyline',
            points: browEquatorPoints,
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
    // Cheekbone / zygomatic arch -> jaw corner (gonion) -> chin box
    const cheekboneLine = [leftCheek, rightCheek];
    let leftGonionIso;
    let rightGonionIso;
    let chinLeftIso;
    let chinRightIso;
    if (landmarks.jawline && landmarks.jawline.length >= 17) {
        const rawLG = toIso({
            x: landmarks.jawline[4].x,
            y: landmarks.jawline[4].y,
        });
        const rawRG = toIso({
            x: landmarks.jawline[12].x,
            y: landmarks.jawline[12].y,
        });
        const rawCL = toIso({
            x: (landmarks.jawline[6] || landmarks.jawline[7]).x,
            y: (landmarks.jawline[6] || landmarks.jawline[7]).y,
        });
        const rawCR = toIso({
            x: (landmarks.jawline[10] || landmarks.jawline[9]).x,
            y: (landmarks.jawline[10] || landmarks.jawline[9]).y,
        });
        // Anatomical constraints: Gonion MUST remain above the chin line along downVec
        const maxGonionProj = noseProj + (chinProj - noseProj) * 0.68;
        const lgProj = (0, geometry_1.dot)(rawLG, downVecIso);
        if (lgProj > maxGonionProj) {
            const diff = lgProj - maxGonionProj;
            rawLG.x -= downVecIso.x * diff;
            rawLG.y -= downVecIso.y * diff;
        }
        const rgProj = (0, geometry_1.dot)(rawRG, downVecIso);
        if (rgProj > maxGonionProj) {
            const diff = rgProj - maxGonionProj;
            rawRG.x -= downVecIso.x * diff;
            rawRG.y -= downVecIso.y * diff;
        }
        // Chin tubercles must not drop below chin tip
        const clProj = (0, geometry_1.dot)(rawCL, downVecIso);
        if (clProj > chinProj) {
            const diff = clProj - chinProj;
            rawCL.x -= downVecIso.x * diff;
            rawCL.y -= downVecIso.y * diff;
        }
        const crProj = (0, geometry_1.dot)(rawCR, downVecIso);
        if (crProj > chinProj) {
            const diff = crProj - chinProj;
            rawCR.x -= downVecIso.x * diff;
            rawCR.y -= downVecIso.y * diff;
        }
        leftGonionIso = rawLG;
        rightGonionIso = rawRG;
        chinLeftIso = rawCL;
        chinRightIso = rawCR;
    }
    else {
        // Structured anatomical fallback if jawline contour points missing
        leftGonionIso = {
            x: leftSideCenterIso.x + downVecIso.x * (thirdUnitIso * 0.55) - acrossVecIso.x * (cheekWidthIso * 0.04),
            y: leftSideCenterIso.y + downVecIso.y * (thirdUnitIso * 0.55) - acrossVecIso.y * (cheekWidthIso * 0.04),
        };
        rightGonionIso = {
            x: rightSideCenterIso.x + downVecIso.x * (thirdUnitIso * 0.55) + acrossVecIso.x * (cheekWidthIso * 0.04),
            y: rightSideCenterIso.y + downVecIso.y * (thirdUnitIso * 0.55) + acrossVecIso.y * (cheekWidthIso * 0.04),
        };
        chinLeftIso = {
            x: chinIso.x - acrossVecIso.x * (thirdUnitIso * 0.28),
            y: chinIso.y - acrossVecIso.y * (thirdUnitIso * 0.28),
        };
        chinRightIso = {
            x: chinIso.x + acrossVecIso.x * (thirdUnitIso * 0.28),
            y: chinIso.y + acrossVecIso.y * (thirdUnitIso * 0.28),
        };
    }
    const leftGonion = fromIso(leftGonionIso);
    const rightGonion = fromIso(rightGonionIso);
    const chinLeft = fromIso(chinLeftIso);
    const chinRight = fromIso(chinRightIso);
    const jawPolygon = [
        leftCheek,
        leftGonion,
        chinLeft,
        chin,
        chinRight,
        rightGonion,
        rightCheek,
    ];
    const step5Layers = [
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
