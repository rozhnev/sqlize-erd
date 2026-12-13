// Orthogonal re-route for one edge after a table moves (ELK is not re-run on drag).
// Sides: parent east -> child west when the child is to the right, mirrored when it is to the
// left, and a loop on the east side when they overlap horizontally (also self references).

const GAP = 20;

/**
 * @param {{x: number, y: number, w: number}} parent box
 * @param {number} py absolute y of the parent column row centre
 * @param {{x: number, y: number, w: number}} child box
 * @param {number} cy absolute y of the child column row centre
 * @returns {{x: number, y: number}[]} points from the parent column to the child column
 */
export function routeEdge(parent, py, child, cy) {
  const pr = parent.x + parent.w, cr = child.x + child.w;
  if (parent !== child && child.x >= pr + GAP) {
    const mx = (pr + child.x) / 2;
    return [{ x: pr, y: py }, { x: mx, y: py }, { x: mx, y: cy }, { x: child.x, y: cy }];
  }
  if (parent !== child && cr + GAP <= parent.x) {
    const mx = (cr + parent.x) / 2;
    return [{ x: parent.x, y: py }, { x: mx, y: py }, { x: mx, y: cy }, { x: cr, y: cy }];
  }
  const ox = Math.max(pr, cr) + GAP;
  return [{ x: pr, y: py }, { x: ox, y: py }, { x: ox, y: cy }, { x: cr, y: cy }];
}

/** SVG path data for points. */
export function pathData(points) {
  return points.map((p, i) => `${i ? 'L' : 'M'}${Math.round(p.x * 10) / 10},${Math.round(p.y * 10) / 10}`).join('');
}
