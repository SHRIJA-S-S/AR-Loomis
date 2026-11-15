import {
  distance,
  midpoint,
  lerp,
  angle,
  rotatePoint,
  dot,
  magnitude,
  normalize,
  computeBounds,
  lineIntersection,
  perpendicularSegment,
  createArcPath,
  createEllipsePath,
  createPolylinePath,
  fitCircle,
} from '../geometry';

describe('geometry utilities', () => {
  test('distance computes Euclidean distance between points', () => {
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBeCloseTo(5);
    expect(distance({ x: 1, y: 1 }, { x: 1, y: 1 })).toBe(0);
  });

  test('midpoint computes arithmetic mean of coordinates', () => {
    const mid = midpoint({ x: 2, y: 4 }, { x: 6, y: 8 });
    expect(mid.x).toBe(4);
    expect(mid.y).toBe(6);
  });

  test('lerp interpolates between two points', () => {
    const p1 = { x: 10, y: 20 };
    const p2 = { x: 30, y: 60 };
    expect(lerp(p1, p2, 0)).toEqual(p1);
    expect(lerp(p1, p2, 1)).toEqual(p2);
    expect(lerp(p1, p2, 0.5)).toEqual({ x: 20, y: 40 });
  });

  test('angle calculates counterclockwise radians', () => {
    expect(angle({ x: 0, y: 0 }, { x: 1, y: 0 })).toBeCloseTo(0);
    expect(angle({ x: 0, y: 0 }, { x: 0, y: 1 })).toBeCloseTo(Math.PI / 2);
  });

  test('rotatePoint rotates a point around an origin', () => {
    const center = { x: 0, y: 0 };
    const p = { x: 1, y: 0 };
    const rotated90 = rotatePoint(p, center, Math.PI / 2);
    expect(rotated90.x).toBeCloseTo(0);
    expect(rotated90.y).toBeCloseTo(1);
  });

  test('dot and magnitude compute vector inner product and length', () => {
    const v1 = { x: 3, y: 4 };
    const v2 = { x: 1, y: 2 };
    expect(dot(v1, v2)).toBe(3 * 1 + 4 * 2);
    expect(magnitude(v1)).toBeCloseTo(5);
  });

  test('normalize converts vector to unit length', () => {
    const v = { x: 0, y: 10 };
    const unit = normalize(v);
    expect(unit.x).toBeCloseTo(0);
    expect(unit.y).toBeCloseTo(1);
    expect(normalize({ x: 0, y: 0 })).toEqual({ x: 0, y: 0 });
  });

  test('computeBounds returns bounding box for point sets', () => {
    expect(computeBounds([])).toEqual({ x: 0, y: 0, width: 0, height: 0 });
    const points = [
      { x: 2, y: 5 },
      { x: 8, y: 1 },
      { x: 4, y: 9 },
    ];
    const b = computeBounds(points);
    expect(b).toEqual({ x: 2, y: 1, width: 6, height: 8 });
  });

  test('lineIntersection finds intersection point or null if parallel', () => {
    // Perpendicular crossing at (0.5, 0.5)
    const p1 = { x: 0, y: 0.5 };
    const p2 = { x: 1, y: 0.5 };
    const p3 = { x: 0.5, y: 0 };
    const p4 = { x: 0.5, y: 1 };
    const inter = lineIntersection(p1, p2, p3, p4);
    expect(inter).not.toBeNull();
    expect(inter?.x).toBeCloseTo(0.5);
    expect(inter?.y).toBeCloseTo(0.5);

    // Parallel lines
    const p5 = { x: 0, y: 1 };
    const p6 = { x: 1, y: 1 };
    expect(lineIntersection(p1, p2, p5, p6)).toBeNull();
  });

  test('perpendicularSegment constructs a segment orthogonal to vector', () => {
    const origin = { x: 5, y: 5 };
    const dir = { x: 0, y: 1 }; // vertical direction
    const [left, right] = perpendicularSegment(origin, dir, 4);

    expect(left.y).toBeCloseTo(5);
    expect(right.y).toBeCloseTo(5);
    expect(left.x).toBeCloseTo(3); // 5 - 2
    expect(right.x).toBeCloseTo(7); // 5 + 2
  });

  test('createArcPath and createEllipsePath generate valid SVG path strings', () => {
    const arc = createArcPath({ x: 0.5, y: 0.5 }, 0.2, 0.2, 0, Math.PI);
    expect(arc).toContain('M ');
    expect(arc).toContain('A ');

    const ellipse = createEllipsePath({ x: 0.5, y: 0.5 }, 0.2, 0.3, 15);
    expect(ellipse).toContain('M ');
    expect(ellipse).toContain('A ');
    expect(ellipse).toContain('Z');
  });

  test('createPolylinePath generates M and L commands', () => {
    expect(createPolylinePath([])).toBe('');
    const path = createPolylinePath(
      [
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ],
      true
    );
    expect(path).toContain('M 0.0000 0.0000 L 1.0000 1.0000 Z');
  });

  test('fitCircle fits a circle through points or returns fallback on degenerate sets', () => {
    expect(fitCircle([])).toBeDefined();
    expect(fitCircle([{ x: 0.5, y: 0.5 }])).toBeDefined();

    // Collinear points (denom < 1e-10 fallback)
    const collinear = [
      { x: 0.1, y: 0.1 },
      { x: 0.2, y: 0.2 },
      { x: 0.3, y: 0.3 },
    ];
    const fallbackCircle = fitCircle(collinear);
    expect(fallbackCircle).toBeDefined();
    expect(fallbackCircle.radius).toBeGreaterThan(0);

    // 4 points on circle centered at (0.5, 0.5) with radius 0.2
    const pts = [
      { x: 0.7, y: 0.5 },
      { x: 0.3, y: 0.5 },
      { x: 0.5, y: 0.7 },
      { x: 0.5, y: 0.3 },
    ];
    const circle = fitCircle(pts);
    expect(circle.center.x).toBeCloseTo(0.5, 2);
    expect(circle.center.y).toBeCloseTo(0.5, 2);
    expect(circle.radius).toBeCloseTo(0.2, 2);
  });
});
