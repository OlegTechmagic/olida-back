import {
  parseHHmm,
  isHalfHour,
  isValidDateString,
  weekdayIndex,
  intervalsOverlap,
  toDateString,
  daysBetween,
  minutesOfDay,
} from './booking-time';

describe('booking-time', () => {
  describe('parseHHmm', () => {
    it('parses valid times to minutes', () => {
      expect(parseHHmm('00:00')).toBe(0);
      expect(parseHHmm('09:30')).toBe(570);
      expect(parseHHmm('23:59')).toBe(1439);
    });
    it('returns null for invalid times', () => {
      expect(parseHHmm('24:00')).toBeNull();
      expect(parseHHmm('9:30')).toBeNull();
      expect(parseHHmm('aa:bb')).toBeNull();
    });
  });

  describe('isHalfHour', () => {
    it('is true on 30-minute boundaries', () => {
      expect(isHalfHour(0)).toBe(true);
      expect(isHalfHour(570)).toBe(true);
      expect(isHalfHour(545)).toBe(false);
    });
  });

  describe('isValidDateString', () => {
    it('accepts real YYYY-MM-DD dates', () => {
      expect(isValidDateString('2026-06-01')).toBe(true);
    });
    it('rejects malformed or impossible dates', () => {
      expect(isValidDateString('2026-6-1')).toBe(false);
      expect(isValidDateString('2026-02-30')).toBe(false);
      expect(isValidDateString('nope')).toBe(false);
    });
  });

  describe('weekdayIndex (Mon=0..Sun=6)', () => {
    it('maps known dates correctly', () => {
      expect(weekdayIndex('2026-06-01')).toBe(0); // Monday
      expect(weekdayIndex('2026-06-07')).toBe(6); // Sunday
    });
  });

  describe('intervalsOverlap', () => {
    it('detects overlap and treats adjacency as non-overlapping', () => {
      expect(intervalsOverlap(540, 600, 570, 630)).toBe(true);
      expect(intervalsOverlap(540, 600, 600, 660)).toBe(false); // adjacent
      expect(intervalsOverlap(540, 600, 700, 760)).toBe(false);
    });
  });

  describe('toDateString / minutesOfDay', () => {
    it('formats a local date and minutes', () => {
      const d = new Date(2026, 5, 1, 9, 30); // local 2026-06-01 09:30
      expect(toDateString(d)).toBe('2026-06-01');
      expect(minutesOfDay(d)).toBe(570);
    });
  });

  describe('daysBetween', () => {
    it('returns whole-day offsets', () => {
      expect(daysBetween('2026-06-01', '2026-06-01')).toBe(0);
      expect(daysBetween('2026-06-01', '2026-07-01')).toBe(30);
      expect(daysBetween('2026-06-02', '2026-06-01')).toBe(-1);
    });
  });
});
