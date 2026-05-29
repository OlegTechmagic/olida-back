import { OperatingHoursConstraint } from './operating-hours.validator';

describe('OperatingHoursConstraint', () => {
  const c = new OperatingHoursConstraint();
  const sevenClosed = (): Array<{ open: string | null; close: string | null }> =>
    Array.from({ length: 7 }, () => ({ open: null, close: null }));

  it('accepts 7 closed days', () => {
    expect(c.validate(sevenClosed())).toBe(true);
  });

  it('accepts valid HH:mm with open < close', () => {
    const v = sevenClosed();
    v[0] = { open: '09:00', close: '18:00' };
    expect(c.validate(v)).toBe(true);
  });

  it('rejects when not exactly 7 entries', () => {
    expect(c.validate([{ open: null, close: null }])).toBe(false);
  });

  it('rejects open >= close', () => {
    const v = sevenClosed();
    v[0] = { open: '18:00', close: '09:00' };
    expect(c.validate(v)).toBe(false);
  });

  it('rejects malformed time strings', () => {
    const v = sevenClosed();
    v[0] = { open: '9am', close: '6pm' };
    expect(c.validate(v)).toBe(false);
  });

  it('rejects half-open entries (open set, close null)', () => {
    const v = sevenClosed();
    v[0] = { open: '09:00', close: null };
    expect(c.validate(v)).toBe(false);
  });
});
