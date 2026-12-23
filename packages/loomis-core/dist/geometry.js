"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.distance = distance;
exports.midpoint = midpoint;
exports.lerp = lerp;
exports.angle = angle;
exports.rotatePoint = rotatePoint;
exports.dot = dot;
exports.magnitude = magnitude;
exports.normalize = normalize;
exports.computeBounds = computeBounds;
exports.lineIntersection = lineIntersection;
exports.perpendicularSegment = perpendicularSegment;
exports.createArcPath = createArcPath;
exports.createEllipsePath = createEllipsePath;
exports.createPolylinePath = createPolylinePath;
exports.fitCircle = fitCircle;
/**
 * Geometric utility functions for Loomis construction and AR tracking.
 * All operations handle normalized or pixel coordinate spaces consistently.
 */
function distance(p1, p2) {
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    return Math.sqrt(dx * dx + dy * dy);
}
function midpoint(p1, p2) {
    return {
        x: (p1.x + p2.x) / 2,
        y: (p1.y + p2.y) / 2,
    };
}
function lerp(p1, p2, t) {
    return {
        x: p1.x + (p2.x - p1.x) * t,
        y: p1.y + (p2.y - p1.y) * t,
    };
}
function angle(p1, p2) {
    return Math.atan2(p2.y - p1.y, p2.x - p1.x);
}
function rotatePoint(p, center, angleRad) {
    const cos = Math.cos(angleRad);
    const sin = Math.sin(angleRad);
    const dx = p.x - center.x;
    const dy = p.y - center.y;
    return {
        x: center.x + dx * cos - dy * sin,
        y: center.y + dx * sin + dy * cos,
    };
}
function dot(v1, v2) {
    return v1.x * v2.x + v1.y * v2.y;
}
function magnitude(v) {
    return Math.sqrt(v.x * v.x + v.y * v.y);
}
function normalize(v) {
    const mag = magnitude(v);
    if (mag === 0)
        return { x: 0, y: 0 };
    return { x: v.x / mag, y: v.y / mag };
}
function computeBounds(points) {
    if (points.length === 0) {
        return { x: 0, y: 0, width: 0, height: 0 };
    }
    let minX = points[0].x;
    let maxX = points[0].x;
    let minY = points[0].y;
    let maxY = points[0].y;
    for (let i = 1; i < points.length; i++) {
        const p = points[i];
        if (p.x < minX)
            minX = p.x;
        if (p.x > maxX)
            maxX = p.x;
        if (p.y < minY)
            minY = p.y;
        if (p.y > maxY)
            maxY = p.y;
    }
    return {
        x: minX,
        y: minY,
        width: maxX - minX,
        height: maxY - minY,
    };
}
function lineIntersection(p1, p2, p3, p4) {
    const denom = (p1.x - p2.x) * (p3.y - p4.y) - (p1.y - p2.y) * (p3.x - p4.x);
    if (Math.abs(denom) < 1e-10)
        return null;
    const t = ((p1.x - p3.x) * (p3.y - p4.y) - (p1.y - p3.y) * (p3.x - p4.x)) / denom;
    return {
        x: p1.x + t * (p2.x - p1.x),
        y: p1.y + t * (p2.y - p1.y),
    };
}
/**
 * Creates a perpendicular line segment of total length `length` centered at point `p`
 * along the direction perpendicular to `direction`
 */
function perpendicularSegment(p, direction, length) {
    const dir = normalize(direction);
    // Perpendicular vector pointing to the right relative to direction (dy, -dx)
    const perp = { x: dir.y, y: -dir.x };
    const half = length / 2;
    return [
        { x: p.x - perp.x * half, y: p.y - perp.y * half },
        { x: p.x + perp.x * half, y: p.y + perp.y * half },
    ];
}
/**
 * Generates an SVG path string for an elliptical arc
 */
function createArcPath(center, radiusX, radiusY, startAngle, endAngle, rotationDeg = 0) {
    const rotRad = (rotationDeg * Math.PI) / 180;
    const startX = center.x + radiusX * Math.cos(startAngle);
    const startY = center.y + radiusY * Math.sin(startAngle);
    const endX = center.x + radiusX * Math.cos(endAngle);
    const endY = center.y + radiusY * Math.sin(endAngle);
    const startRot = rotatePoint({ x: startX, y: startY }, center, rotRad);
    const endRot = rotatePoint({ x: endX, y: endY }, center, rotRad);
    const diff = endAngle - startAngle;
    const largeArcFlag = Math.abs(diff) > Math.PI ? 1 : 0;
    const sweepFlag = diff > 0 ? 1 : 0;
    return `M ${startRot.x.toFixed(4)} ${startRot.y.toFixed(4)} A ${radiusX.toFixed(4)} ${radiusY.toFixed(4)} ${rotationDeg} ${largeArcFlag} ${sweepFlag} ${endRot.x.toFixed(4)} ${endRot.y.toFixed(4)}`;
}
/**
 * Generates SVG path data for a full rotated ellipse
 */
function createEllipsePath(center, rx, ry, rotationDeg = 0) {
    // Use two half-arcs for stable SVG rendering across all engines
    const rotRad = (rotationDeg * Math.PI) / 180;
    const p1 = rotatePoint({ x: center.x - rx, y: center.y }, center, rotRad);
    const p2 = rotatePoint({ x: center.x + rx, y: center.y }, center, rotRad);
    return `M ${p1.x.toFixed(4)} ${p1.y.toFixed(4)} A ${rx.toFixed(4)} ${ry.toFixed(4)} ${rotationDeg} 0 1 ${p2.x.toFixed(4)} ${p2.y.toFixed(4)} A ${rx.toFixed(4)} ${ry.toFixed(4)} ${rotationDeg} 0 1 ${p1.x.toFixed(4)} ${p1.y.toFixed(4)} Z`;
}
/**
 * Generates SVG path data for a polygon or polyline
 */
function createPolylinePath(points, closed = false) {
    if (points.length === 0)
        return '';
    const d = points
        .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(4)} ${p.y.toFixed(4)}`)
        .join(' ');
    return closed ? `${d} Z` : d;
}
/**
 * Fits a circle through approximate cranial contour points using Kåsa least squares
 */
function fitCircle(points) {
    if (points.length < 3) {
        if (points.length === 0)
            return { center: { x: 0.5, y: 0.5 }, radius: 0.25 };
        const b = computeBounds(points);
        return {
            center: { x: b.x + b.width / 2, y: b.y + b.height / 2 },
            radius: Math.max(b.width, b.height) / 2 || 0.25,
        };
    }
    const n = points.length;
    let sumX = 0;
    let sumY = 0;
    let sumX2 = 0;
    let sumY2 = 0;
    let sumXY = 0;
    let sumX3 = 0;
    let sumY3 = 0;
    let sumXY2 = 0;
    let sumX2Y = 0;
    for (const p of points) {
        const x2 = p.x * p.x;
        const y2 = p.y * p.y;
        sumX += p.x;
        sumY += p.y;
        sumX2 += x2;
        sumY2 += y2;
        sumXY += p.x * p.y;
        sumX3 += x2 * p.x;
        sumY3 += y2 * p.y;
        sumXY2 += p.x * y2;
        sumX2Y += x2 * p.y;
    }
    const C = n * sumX2 - sumX * sumX;
    const D = n * sumXY - sumX * sumY;
    const E = n * sumX3 + n * sumXY2 - (sumX2 + sumY2) * sumX;
    const G = n * sumY2 - sumY * sumY;
    const H = n * sumX2Y + n * sumY3 - (sumX2 + sumY2) * sumY;
    const denom = 2 * (C * G - D * D);
    if (Math.abs(denom) < 1e-10) {
        const b = computeBounds(points);
        return {
            center: { x: b.x + b.width / 2, y: b.y + b.height / 2 },
            radius: Math.max(b.width, b.height) / 2,
        };
    }
    const cx = (G * E - D * H) / denom;
    const cy = (C * H - D * E) / denom;
    // Radius is average distance from center
    let rSum = 0;
    for (const p of points) {
        rSum += Math.sqrt((p.x - cx) ** 2 + (p.y - cy) ** 2);
    }
    return {
        center: { x: cx, y: cy },
        radius: rSum / n,
    };
}
