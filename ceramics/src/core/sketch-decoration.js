const MAX_STROKES = 64;
const MAX_STROKE_POINTS = 96;
const MAX_DRAWING_POINTS = 4096;
const MAX_BRUSH_WIDTH = 0.08;
const TEXTURE_HEIGHT = 512;
const FULL_TURN = 2 * Math.PI;
const HEX_COLOR = /^#[0-9a-f]{6}$/i;

function isUnitCoordinate(value) {
  return Number.isFinite(value) && value >= 0 && value <= 1;
}

export function projectSketchStrokes(strokes, frontAngle = 0) {
  if (!Array.isArray(strokes) || strokes.length === 0 || strokes.length > MAX_STROKES) return null;

  const frontTurn = frontAngle / FULL_TURN;
  const frontU = frontTurn - Math.round(frontTurn);
  let pointCount = 0;
  const projected = [];
  for (const stroke of strokes) {
    if (!stroke || typeof stroke.color !== "string" || !HEX_COLOR.test(stroke.color) ||
        !Number.isFinite(stroke.width) || stroke.width <= 0 || stroke.width > MAX_BRUSH_WIDTH ||
        !Array.isArray(stroke.points) || stroke.points.length === 0 || stroke.points.length > MAX_STROKE_POINTS) return null;
    pointCount += stroke.points.length;
    if (pointCount > MAX_DRAWING_POINTS) return null;

    const pts = [];
    for (const point of stroke.points) {
      if (!Array.isArray(point) || point.length !== 2 ||
          !isUnitCoordinate(point[0]) || !isUnitCoordinate(point[1])) return null;
      const [x, y] = point;
      // A front-side cross-section has x = sin(angle) × radius. Keep U unwrapped at the seam.
      pts.push({ u: frontU + Math.asin(2 * x - 1) / FULL_TURN, v: y });
    }
    projected.push({ type: "brush", color: stroke.color, size: stroke.width * TEXTURE_HEIGHT, style: "solid", pts });
  }
  return { strokes: projected, strokeCount: projected.length, pointCount };
}
