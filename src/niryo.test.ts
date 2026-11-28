import { describe, expect, it } from 'vitest';
import { niryoTip, pickAndPlace } from './niryo';

describe('Niryo One kinematics', () => {
  it('puts the fingertips 0.24 m out at 30 mm (down) and 130 mm (up), as in the URDF', () => {
    const down = niryoTip(pickAndPlace(0.17, 0, 0).q);
    expect(down.x).toBeCloseTo(0.24, 2);
    expect(down.y).toBeCloseTo(0.03, 2);
    expect(Math.abs(down.z)).toBeLessThan(0.005);
    const up = niryoTip(pickAndPlace(0, 0, 0).q);
    expect(up.y).toBeCloseTo(0.13, 2);
  });

  it('ends where the way back starts, so two chain into a loop without a jump', () => {
    expect(pickAndPlace(1, 0.6, -0.6).q).toEqual(pickAndPlace(0, -0.6, 0.6).q);
    expect(pickAndPlace(0.7, 0.6, -0.6).q[0]).toBeCloseTo(-0.6, 5);
  });
});
