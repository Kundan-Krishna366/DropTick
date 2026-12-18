export type Zone = {
  store: string;
  waiting: number;
  expected: number | null;
  available: number;
};

export type Transfer = { from: string; to: string; minutes: number };

export function planCoverage<T extends Zone>(zones: T[], routes: Transfer[], surge: number, focus: string) {
  const rows = zones.map(zone => {
    const multiplier = !focus || focus === zone.store ? 100 + surge : 100;
    const arrivals = Math.round((zone.expected ?? 0) * multiplier / 100);
    const balance = zone.available - zone.waiting - arrivals;
    return { ...zone, arrivals, balance, after: balance };
  });
  const moves: (Transfer & { riders: number })[] = [];
  const byName = new Map(rows.map(row => [row.store, row]));
  for (const route of [...routes].sort((a, b) => a.minutes - b.minutes)) {
    const source = byName.get(route.from);
    const target = byName.get(route.to);
    if (!source || !target || route.minutes > 5) continue;
    const riders = Math.min(source.after, -target.after);
    if (riders <= 0) continue;
    source.after -= riders;
    target.after += riders;
    moves.push({ ...route, riders });
  }
  const shortage = rows.reduce((sum, row) => sum + Math.max(0, -row.balance), 0);
  const remaining = rows.reduce((sum, row) => sum + Math.max(0, -row.after), 0);
  return { rows, moves, shortage, remaining };
}
