import { buildHome, homePeriod, monthStart } from './home.service';

describe('Home summary (40.5c)', () => {
  const today = new Date(Date.UTC(2026, 11, 5)); // 5 Dec 2026

  it('uses year to date with books and this month without', () => {
    expect(homePeriod(today, true)).toEqual({ label: '2026 so far', start: '2026-01-01', end: '2026-12-05' });
    expect(homePeriod(today, false)).toEqual({ label: 'This month', start: '2026-12-01', end: '2026-12-05' });
  });

  it('builds a 6-month chart with missing months as zero', () => {
    const h = buildHome([{ month: '2026-09', money_in: '100.10', money_out: 40 }], today, true, 3);
    expect(h.months.map((m) => m.month)).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
    expect(h.months[2]).toEqual({ month: '2026-09', label: 'Sep', money_in: 100.1, money_out: 40 });
    expect(h.months[0].money_in).toBe(0);
    expect(h.to_review).toBe(3);
  });

  it('totals only the period months', () => {
    const rows = [
      { month: '2025-12', money_in: 999, money_out: 999 },
      { month: '2026-02', money_in: 500, money_out: 200 },
      { month: '2026-12', money_in: 50.5, money_out: 20.25 },
    ];
    const books = buildHome(rows, today, true, 0);
    expect(books.money_in).toBe(550.5);
    expect(books.money_out).toBe(220.25);
    expect(books.net).toBe(330.25);
    const personal = buildHome(rows, today, false, 0);
    expect(personal.money_in).toBe(50.5);
    expect(personal.net).toBe(30.25);
  });

  it('handles month starts across a year boundary', () => {
    expect(monthStart(new Date(Date.UTC(2026, 1, 15)), 5).toISOString().slice(0, 10)).toBe('2025-09-01');
  });
});
