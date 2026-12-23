import { Point2D, BoundingBox } from './types';
/**
 * Geometric utility functions for Loomis construction and AR tracking.
 * All operations handle normalized or pixel coordinate spaces consistently.
 */
export declare function distance(p1: Point2D, p2: Point2D): number;
export declare function midpoint(p1: Point2D, p2: Point2D): Point2D;
export declare function lerp(p1: Point2D, p2: Point2D, t: number): Point2D;
export declare function angle(p1: Point2D, p2: Point2D): number;
export declare function rotatePoint(p: Point2D, center: Point2D, angleRad: number): Point2D;
export declare function dot(v1: Point2D, v2: Point2D): number;
export declare function magnitude(v: Point2D): number;
export declare function normalize(v: Point2D): Point2D;
export declare function computeBounds(points: Point2D[]): BoundingBox;
export declare function lineIntersection(p1: Point2D, p2: Point2D, p3: Point2D, p4: Point2D): Point2D | null;
/**
 * Creates a perpendicular line segment of total length `length` centered at point `p`
 * along the direction perpendicular to `direction`
 */
export declare function perpendicularSegment(p: Point2D, direction: Point2D, length: number): [Point2D, Point2D];
/**
 * Generates an SVG path string for an elliptical arc
 */
export declare function createArcPath(center: Point2D, radiusX: number, radiusY: number, startAngle: number, endAngle: number, rotationDeg?: number): string;
/**
 * Generates SVG path data for a full rotated ellipse
 */
export declare function createEllipsePath(center: Point2D, rx: number, ry: number, rotationDeg?: number): string;
/**
 * Generates SVG path data for a polygon or polyline
 */
export declare function createPolylinePath(points: Point2D[], closed?: boolean): string;
/**
 * Fits a circle through approximate cranial contour points using Kåsa least squares
 */
export declare function fitCircle(points: Point2D[]): {
    center: Point2D;
    radius: number;
};
