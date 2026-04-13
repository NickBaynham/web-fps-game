/** Terrain height at (x, z) matching the procedural ground mesh. */
export function groundHeightAt(x, z) {
  return 0.35 * Math.sin(x * 0.08) * Math.cos(z * 0.08);
}
