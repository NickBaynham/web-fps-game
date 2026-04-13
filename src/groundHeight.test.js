import { describe, it, expect } from 'vitest';
import { groundHeightAt } from './groundHeight.js';

describe('groundHeightAt', () => {
  it('is zero at the origin', () => {
    expect(groundHeightAt(0, 0)).toBe(0);
  });

  it('stays within expected amplitude', () => {
    expect(Math.abs(groundHeightAt(12.3, -4.5))).toBeLessThanOrEqual(0.35 + 1e-9);
  });
});
