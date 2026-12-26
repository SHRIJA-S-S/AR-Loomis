"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_18_STEP_TEMPLATES = void 0;
exports.buildLoomisSteps = buildLoomisSteps;
exports.getActiveSteps = getActiveSteps;
exports.getPreviousFadedLayers = getPreviousFadedLayers;
exports.buildDefaultFullPipelineSteps = buildDefaultFullPipelineSteps;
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
/**
 * Default 18-step full drawing pipeline starting with Loomis head construction.
 */
exports.DEFAULT_18_STEP_TEMPLATES = [
    { id: 1, title: '1. Loomis sphere and jaw', hint: 'Draw the cranial ball, temple side cuts, and basic jaw wedge.', category: 'loomis' },
    { id: 2, title: '2. Center, brow, nose and lip guide lines', hint: 'Mark the midline cross and proportional hairline, brow, nose, lip, and chin levels.', category: 'loomis' },
    { id: 3, title: '3. Feature blocking (eye, nose, mouth boxes)', hint: 'Block in simple geometric sockets for eye openings, nose prism, and mouth barrel.', category: 'features' },
    { id: 4, title: '4. Eyes', hint: 'Place eyelids, iris circles, and brow arches inside the eye sockets.', category: 'features' },
    { id: 5, title: '5. Nose', hint: 'Define nose bridge planes, tip ball, and nostril wings.', category: 'features' },
    { id: 6, title: '6. Lips', hint: 'Shape the Cupid’s bow, lip parting line, and lower lip fullness.', category: 'features' },
    { id: 7, title: '7. Ears, jawline, chin', hint: 'Place ears between brow and nose base; refine jaw angle and chin plane.', category: 'features' },
    { id: 8, title: '8. Neck', hint: 'Anchor the neck cylinder and sternocleidomastoid lines from behind the ears.', category: 'body' },
    { id: 9, title: '9. Hair mass', hint: 'Block in the outer hair volume slightly above the cranial sphere.', category: 'hair' },
    { id: 10, title: '10. Hair strands', hint: 'Add directional hair flow clumps and parting accents.', category: 'hair' },
    { id: 11, title: '11. Shoulders and torso (body proportions)', hint: 'Establish collarbone slope, shoulder width, and upper torso mass.', category: 'body' },
    { id: 12, title: '12. Arms and hands', hint: 'Block upper arm cylinders, elbow joints, forearms, and hand mitts.', category: 'body' },
    { id: 13, title: '13. Clothing folds', hint: 'Trace tension folds radiating from shoulders, collar, and bends.', category: 'body' },
    { id: 14, title: '14. Background: scene shapes, horizon/perspective lines, background objects', hint: 'Lightly place horizon/perspective guides and major background forms.', category: 'background' },
    { id: 15, title: '15. Background shading and cast shadows', hint: 'Separate subject from backdrop using soft background tone and cast shadows.', category: 'background' },
    { id: 16, title: '16. Outline cleanup', hint: 'Reinforce clean outer contours and lighten early construction lines.', category: 'finish' },
    { id: 17, title: '17. Shading blocks on the subject', hint: 'Group core shadow shapes across brow, nose underside, jaw, and planes.', category: 'finish' },
    { id: 18, title: '18. Final detailing', hint: 'Add sharp dark accents, catchlights, lashes, and crisp final texture.', category: 'finish' },
];
/**
 * Returns only active (enabled) steps from a dynamic step array.
 */
function getActiveSteps(steps) {
    return steps.filter((s) => s.enabled !== false);
}
/**
 * Collects layers from all active steps before currentIdx (for faded previous-step rendering).
 */
function getPreviousFadedLayers(steps, currentIdx) {
    const out = [];
    const limit = Math.max(0, Math.min(steps.length, currentIdx));
    for (let i = 0; i < limit; i++) {
        for (const layer of steps[i].layers) {
            if (!layer.style.stroke.startsWith('rgba')) {
                out.push({
                    ...layer,
                    id: `prev-${steps[i].id}-${layer.id}`,
                    style: {
                        ...layer.style,
                        opacity: 0.28,
                    },
                });
            }
        }
    }
    return out;
}
/**
 * Builds the default 18-step dynamic pipeline directly from FacialLandmarks
 * (used for presets and as the landmark foundation before pixel-based segmentation runs).
 */
function buildDefaultFullPipelineSteps(landmarks, size = { width: 1, height: 1 }, applicability) {
    const ar = size.width > 0 && size.height > 0 ? size.height / size.width : 1;
    const toNorm = (p) => ({
        x: Math.max(0.01, Math.min(0.99, p.x > 1.05 && size.width > 0 ? p.x / size.width : p.x)),
        y: Math.max(0.01, Math.min(0.99, p.y > 1.05 && size.height > 0 ? p.y / size.height : p.y)),
    });
    const toIso = (p) => {
        const n = toNorm(p);
        return { x: n.x, y: n.y * ar };
    };
    const fromIso = (p) => ({ x: p.x, y: p.y / ar });
    const base5 = buildLoomisSteps(landmarks, size);
    const chin = toNorm(landmarks.chin);
    const browCenter = toNorm(landmarks.browCenter);
    const noseBase = toNorm(landmarks.noseBase);
    const leftCheek = toNorm(landmarks.leftCheek);
    const rightCheek = toNorm(landmarks.rightCheek);
    const leftPupil = toNorm(landmarks.leftPupil);
    const rightPupil = toNorm(landmarks.rightPupil);
    const chinIso = toIso(chin);
    const browIso = toIso(browCenter);
    const noseIso = toIso(noseBase);
    const leftCheekIso = toIso(leftCheek);
    const rightCheekIso = toIso(rightCheek);
    const leftPupilIso = toIso(leftPupil);
    const rightPupilIso = toIso(rightPupil);
    const tiltAngle = Math.atan2(rightPupilIso.y - leftPupilIso.y, rightPupilIso.x - leftPupilIso.x);
    const across = { x: Math.cos(tiltAngle), y: Math.sin(tiltAngle) };
    const down = { x: -Math.sin(tiltAngle), y: Math.cos(tiltAngle) };
    const thirdUnit = Math.max(0.05, ((0, geometry_1.dot)(noseIso, down) - (0, geometry_1.dot)(browIso, down) + ((0, geometry_1.dot)(chinIso, down) - (0, geometry_1.dot)(noseIso, down))) * 0.5);
    const cheekW = Math.max(0.12, (0, geometry_1.distance)(leftCheekIso, rightCheekIso));
    const primary = '#D96B43';
    const secondary = '#4A4A4D';
    const sphereLayer = base5[0].layers.find((l) => l.id === 'step1-cranial-sphere');
    const jawLayer = base5[4].layers.find((l) => l.id === 'step5-jaw-structure');
    const step1Layers = [
        ...base5[0].layers,
        ...base5[1].layers.filter((l) => l.id !== 'step2-cranium-faded'),
        ...(jawLayer ? [{ ...jawLayer, id: 'p1-jaw-wedge' }] : []),
    ];
    // Step 2: Center, brow, nose, lip, and chin guide lines
    const lipYIso = (0, geometry_1.dot)(noseIso, down) + ((0, geometry_1.dot)(chinIso, down) - (0, geometry_1.dot)(noseIso, down)) * 0.36;
    const lipCenterIso = {
        x: noseIso.x + down.x * (lipYIso - (0, geometry_1.dot)(noseIso, down)),
        y: noseIso.y + down.y * (lipYIso - (0, geometry_1.dot)(noseIso, down)),
    };
    const lipSpan = cheekW * 0.34;
    const lipGuide = {
        id: 'p2-lip-guide',
        type: 'line',
        points: [
            fromIso({ x: lipCenterIso.x - across.x * lipSpan, y: lipCenterIso.y - across.y * lipSpan }),
            fromIso({ x: lipCenterIso.x + across.x * lipSpan, y: lipCenterIso.y + across.y * lipSpan }),
        ],
        style: { stroke: primary, strokeWidth: 0.004 },
        label: 'Lip Line',
    };
    const step2Layers = [
        ...base5[2].layers.filter((l) => !l.style.stroke.startsWith('rgba')),
        ...base5[3].layers.filter((l) => !l.style.stroke.startsWith('rgba')),
        lipGuide,
    ];
    // Step 3: Feature blocking boxes (eyes, nose, mouth)
    const eyeBoxW = cheekW * 0.22;
    const eyeBoxH = thirdUnit * 0.28;
    const makeBox = (id, cIso, hw, hh) => ({
        id,
        type: 'polyline',
        points: [
            fromIso({ x: cIso.x - across.x * hw - down.x * hh, y: cIso.y - across.y * hw - down.y * hh }),
            fromIso({ x: cIso.x + across.x * hw - down.x * hh, y: cIso.y + across.y * hw - down.y * hh }),
            fromIso({ x: cIso.x + across.x * hw + down.x * hh, y: cIso.y + across.y * hw + down.y * hh }),
            fromIso({ x: cIso.x - across.x * hw + down.x * hh, y: cIso.y - across.y * hw + down.y * hh }),
            fromIso({ x: cIso.x - across.x * hw - down.x * hh, y: cIso.y - across.y * hw - down.y * hh }),
        ],
        style: { stroke: primary, strokeWidth: 0.004 },
    });
    const noseBoxCenterIso = (0, geometry_1.midpoint)(browIso, noseIso);
    const step3Layers = [
        makeBox('p3-left-eye-box', leftPupilIso, eyeBoxW * 0.55, eyeBoxH * 0.55),
        makeBox('p3-right-eye-box', rightPupilIso, eyeBoxW * 0.55, eyeBoxH * 0.55),
        makeBox('p3-nose-box', noseBoxCenterIso, cheekW * 0.14, thirdUnit * 0.45),
        makeBox('p3-mouth-box', lipCenterIso, cheekW * 0.24, thirdUnit * 0.2),
    ];
    // Step 4: Eyes + Brows
    const step4Layers = [];
    if (landmarks.leftEye?.length >= 4) {
        const pts = landmarks.leftEye.map(toNorm);
        step4Layers.push({ id: 'p4-left-eye', type: 'polyline', points: [...pts, pts[0]], style: { stroke: primary, strokeWidth: 0.0045 } });
    }
    if (landmarks.rightEye?.length >= 4) {
        const pts = landmarks.rightEye.map(toNorm);
        step4Layers.push({ id: 'p4-right-eye', type: 'polyline', points: [...pts, pts[0]], style: { stroke: primary, strokeWidth: 0.0045 } });
    }
    step4Layers.push({ id: 'p4-left-pupil', type: 'circle', cx: leftPupil.x, cy: leftPupil.y, r: Math.max(0.006, cheekW * 0.03), style: { stroke: primary, strokeWidth: 0.004 } }, { id: 'p4-right-pupil', type: 'circle', cx: rightPupil.x, cy: rightPupil.y, r: Math.max(0.006, cheekW * 0.03), style: { stroke: primary, strokeWidth: 0.004 } });
    if (landmarks.leftEyebrow?.length >= 2) {
        step4Layers.push({ id: 'p4-left-brow', type: 'polyline', points: landmarks.leftEyebrow.map(toNorm), style: { stroke: primary, strokeWidth: 0.0045 } });
    }
    if (landmarks.rightEyebrow?.length >= 2) {
        step4Layers.push({ id: 'p4-right-brow', type: 'polyline', points: landmarks.rightEyebrow.map(toNorm), style: { stroke: primary, strokeWidth: 0.0045 } });
    }
    // Step 5: Nose
    const step5Layers = [];
    if (landmarks.noseBridge?.length >= 2) {
        step5Layers.push({ id: 'p5-nose-bridge', type: 'polyline', points: landmarks.noseBridge.map(toNorm), style: { stroke: primary, strokeWidth: 0.0045 } });
    }
    if (landmarks.noseTip?.length >= 2) {
        step5Layers.push({ id: 'p5-nose-tip', type: 'polyline', points: landmarks.noseTip.map(toNorm), style: { stroke: primary, strokeWidth: 0.0045 } });
    }
    // Step 6: Lips
    const step6Layers = [];
    if (landmarks.outerMouth?.length >= 4) {
        const pts = landmarks.outerMouth.map(toNorm);
        step6Layers.push({ id: 'p6-outer-mouth', type: 'polyline', points: [...pts, pts[0]], style: { stroke: primary, strokeWidth: 0.0045 } });
    }
    if (landmarks.innerMouth?.length >= 2) {
        const pts = landmarks.innerMouth.map(toNorm);
        step6Layers.push({ id: 'p6-inner-mouth', type: 'polyline', points: pts, style: { stroke: secondary, strokeWidth: 0.0035 } });
    }
    // Step 7: Ears, jawline, chin
    const step7Layers = [];
    if (landmarks.jawline?.length >= 4) {
        step7Layers.push({ id: 'p7-jawline', type: 'polyline', points: landmarks.jawline.map(toNorm), style: { stroke: primary, strokeWidth: 0.005 } });
    }
    else if (jawLayer) {
        step7Layers.push({ ...jawLayer, id: 'p7-jawline' });
    }
    const earW = cheekW * 0.08;
    const earH = thirdUnit * 0.5;
    step7Layers.push(makeBox('p7-left-ear', { x: leftCheekIso.x - across.x * (cheekW * 0.07), y: leftCheekIso.y - across.y * (cheekW * 0.07) }, earW, earH), makeBox('p7-right-ear', { x: rightCheekIso.x + across.x * (cheekW * 0.07), y: rightCheekIso.y + across.y * (cheekW * 0.07) }, earW, earH));
    // Step 8: Neck
    const neckTopL = fromIso({ x: chinIso.x - across.x * (cheekW * 0.28), y: chinIso.y - across.y * (cheekW * 0.28) });
    const neckTopR = fromIso({ x: chinIso.x + across.x * (cheekW * 0.28), y: chinIso.y + across.y * (cheekW * 0.28) });
    const neckBotY = Math.min(0.96, chin.y + thirdUnit * 0.75 / ar);
    const neckBotL = { x: Math.max(0.05, neckTopL.x - 0.02), y: neckBotY };
    const neckBotR = { x: Math.min(0.95, neckTopR.x + 0.02), y: neckBotY };
    const step8Layers = [
        { id: 'p8-neck-left', type: 'line', points: [neckTopL, neckBotL], style: { stroke: primary, strokeWidth: 0.0045 } },
        { id: 'p8-neck-right', type: 'line', points: [neckTopR, neckBotR], style: { stroke: primary, strokeWidth: 0.0045 } },
        { id: 'p8-clavicle', type: 'polyline', points: [neckBotL, { x: chin.x, y: Math.min(0.98, neckBotY + 0.02) }, neckBotR], style: { stroke: secondary, strokeWidth: 0.0035, strokeDasharray: '0.008, 0.008' } },
    ];
    // Step 9: Hair mass envelope above cranium
    const crR = sphereLayer?.r ?? cheekW * 0.55;
    const crCx = sphereLayer?.cx ?? browCenter.x;
    const crCy = sphereLayer?.cy ?? browCenter.y;
    const hairR = crR * 1.12;
    const step9Layers = [
        {
            id: 'p9-hair-mass',
            type: 'polyline',
            points: [
                { x: Math.max(0.04, leftCheek.x - 0.02), y: browCenter.y },
                { x: Math.max(0.04, crCx - hairR * 0.85), y: Math.max(0.04, crCy - hairR * 0.65 / ar) },
                { x: crCx, y: Math.max(0.03, crCy - hairR * 1.05 / ar) },
                { x: Math.min(0.96, crCx + hairR * 0.85), y: Math.max(0.04, crCy - hairR * 0.65 / ar) },
                { x: Math.min(0.96, rightCheek.x + 0.02), y: browCenter.y },
            ],
            style: { stroke: primary, strokeWidth: 0.005 },
        },
    ];
    // Step 10: Hair strands directional guides
    const step10Layers = [
        {
            id: 'p10-hair-strand-l',
            type: 'polyline',
            points: [
                { x: crCx - hairR * 0.15, y: Math.max(0.04, crCy - hairR * 0.95 / ar) },
                { x: crCx - hairR * 0.65, y: Math.max(0.06, crCy - hairR * 0.45 / ar) },
                { x: Math.max(0.04, leftCheek.x - 0.03), y: noseBase.y },
            ],
            style: { stroke: primary, strokeWidth: 0.0038 },
        },
        {
            id: 'p10-hair-strand-r',
            type: 'polyline',
            points: [
                { x: crCx + hairR * 0.15, y: Math.max(0.04, crCy - hairR * 0.95 / ar) },
                { x: crCx + hairR * 0.65, y: Math.max(0.06, crCy - hairR * 0.45 / ar) },
                { x: Math.min(0.96, rightCheek.x + 0.03), y: noseBase.y },
            ],
            style: { stroke: primary, strokeWidth: 0.0038 },
        },
    ];
    // Step 11-15: Body / Arms / Clothing / Background (auto-skipped for face-only portraits)
    const shoulderY = Math.min(0.97, neckBotY + 0.03);
    const hasRoomForBody = chin.y < 0.76;
    const hasBody = applicability?.hasBody ?? hasRoomForBody;
    const hasArms = applicability?.hasArms ?? false;
    const hasBg = applicability?.hasBackground ?? false;
    const hasHair = applicability?.hasHair ?? true;
    const step11Layers = [
        {
            id: 'p11-shoulders',
            type: 'polyline',
            points: [
                { x: Math.max(0.05, neckBotL.x - cheekW * 0.65), y: Math.min(0.98, shoulderY + 0.06) },
                neckBotL,
                neckBotR,
                { x: Math.min(0.95, neckBotR.x + cheekW * 0.65), y: Math.min(0.98, shoulderY + 0.06) },
            ],
            style: { stroke: primary, strokeWidth: 0.0045 },
        },
    ];
    const step12Layers = [
        {
            id: 'p12-arms-guide',
            type: 'line',
            points: [
                { x: Math.max(0.05, neckBotL.x - cheekW * 0.65), y: Math.min(0.96, shoulderY + 0.06) },
                { x: Math.max(0.04, neckBotL.x - cheekW * 0.72), y: 0.96 },
            ],
            style: { stroke: primary, strokeWidth: 0.004 },
        },
        {
            id: 'p12-arms-guide-r',
            type: 'line',
            points: [
                { x: Math.min(0.95, neckBotR.x + cheekW * 0.65), y: Math.min(0.96, shoulderY + 0.06) },
                { x: Math.min(0.96, neckBotR.x + cheekW * 0.72), y: 0.96 },
            ],
            style: { stroke: primary, strokeWidth: 0.004 },
        },
    ];
    const step13Layers = [
        {
            id: 'p13-collar-fold',
            type: 'polyline',
            points: [
                { x: Math.max(0.1, neckBotL.x - 0.04), y: shoulderY },
                { x: chin.x, y: Math.min(0.98, shoulderY + 0.07) },
                { x: Math.min(0.9, neckBotR.x + 0.04), y: shoulderY },
            ],
            style: { stroke: primary, strokeWidth: 0.004 },
        },
    ];
    const step14Layers = [
        {
            id: 'p14-horizon',
            type: 'line',
            points: [{ x: 0.04, y: noseBase.y }, { x: 0.96, y: noseBase.y }],
            style: { stroke: secondary, strokeWidth: 0.003, strokeDasharray: '0.012, 0.008' },
        },
    ];
    const step15Layers = [
        {
            id: 'p15-cast-shadow',
            type: 'polyline',
            points: [
                neckBotR,
                { x: Math.min(0.95, neckBotR.x + 0.14), y: Math.min(0.96, neckBotY + 0.04) },
                { x: Math.min(0.95, neckBotR.x + 0.12), y: Math.min(0.98, neckBotY + 0.1) },
            ],
            style: { stroke: secondary, strokeWidth: 0.0035 },
        },
    ];
    const step16Layers = [
        ...step7Layers.map((l) => ({ ...l, id: `p16-${l.id}` })),
        ...step9Layers.map((l) => ({ ...l, id: `p16-${l.id}` })),
    ];
    const step17Layers = [
        {
            id: 'p17-eye-socket-shadow',
            type: 'line',
            points: [
                fromIso({ x: leftPupilIso.x - eyeBoxW * 0.4, y: leftPupilIso.y - eyeBoxH * 0.3 }),
                fromIso({ x: rightPupilIso.x + eyeBoxW * 0.4, y: rightPupilIso.y - eyeBoxH * 0.3 }),
            ],
            style: { stroke: secondary, strokeWidth: 0.0035 },
        },
        {
            id: 'p17-jaw-core-shadow',
            type: 'line',
            points: [leftCheek, chin, rightCheek],
            style: { stroke: primary, strokeWidth: 0.004 },
        },
    ];
    const step18Layers = [
        ...step4Layers.map((l) => ({ ...l, id: `p18-${l.id}` })),
        ...step5Layers.map((l) => ({ ...l, id: `p18-${l.id}` })),
        ...step6Layers.map((l) => ({ ...l, id: `p18-${l.id}` })),
    ];
    const layerSets = [
        step1Layers, step2Layers, step3Layers, step4Layers, step5Layers, step6Layers,
        step7Layers, step8Layers, step9Layers, step10Layers, step11Layers, step12Layers,
        step13Layers, step14Layers, step15Layers, step16Layers, step17Layers, step18Layers,
    ];
    const applicableFlags = [
        true, true, true, true, true, true,
        true, true, hasHair, hasHair, hasBody, hasArms,
        hasBody, hasBg, hasBg, true, true, true,
    ];
    return exports.DEFAULT_18_STEP_TEMPLATES.map((tpl, idx) => ({
        id: tpl.id,
        title: tpl.title,
        instruction: tpl.hint,
        hint: tpl.hint,
        tip: tpl.hint,
        category: tpl.category,
        applicable: applicableFlags[idx],
        enabled: applicableFlags[idx],
        layers: layerSets[idx],
    }));
}
