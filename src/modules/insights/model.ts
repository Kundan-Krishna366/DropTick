export type Trip = {
  id: string;
  store: string;
  pickupKm: number;
  dropKm: number;
  ordered: Date;
  assigned: Date;
};

export type Example = Trip & { finished: Date };
export type StoreHistory = { store: string; counts: number[]; waiting: number };

const minute = 60000;
export const minimumExamples = 10;
export const targetMinutes = 10;

function similarityDistance(a: Trip, b: Trip) {
  return Math.hypot(a.pickupKm - b.pickupKm, a.dropKm - b.dropKm, a.store === b.store ? 0 : 0.5);
}

function duration(trip: Example) {
  return (trip.finished.getTime() - trip.assigned.getTime()) / minute;
}

function neighbors(trip: Trip, history: Example[]) {
  return history.map(example => ({ example, distance: similarityDistance(trip, example) }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 7)
    .map(row => duration(row.example));
}

function mean(values: number[]) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function evaluate(history: Example[]) {
  const errors: number[] = [];
  const baseline: number[] = [];
  for (const trip of history.slice(-50)) {
    const earlier = history.filter(row => row.finished < trip.assigned);
    if (earlier.length < minimumExamples) continue;
    errors.push(Math.abs(mean(neighbors(trip, earlier)) - duration(trip)));
    baseline.push(Math.abs(mean(earlier.map(duration)) - duration(trip)));
  }
  return errors.length ? { count: errors.length, error: mean(errors), baseline: mean(baseline) } : null;
}

export function forecastStore({store, counts, waiting}: StoreHistory) {
  const rate = counts.reduce((previous, count) => 0.35 * count + 0.65 * previous, counts[0]);
  return {store, waiting, expected: Math.round(rate * 5), recent: counts.slice(-5).reduce((a,b) => a+b, 0)};
}

export function insights(examples: Example[], active: Trip[], stores: StoreHistory[], now: Date) {
  const history = examples.filter(row => row.finished > row.assigned && row.finished <= now)
    .sort((a,b) => a.finished.getTime() - b.finished.getTime());
  const predictions = history.length < minimumExamples ? [] : active.map(trip => {
    const elapsed = (now.getTime() - trip.assigned.getTime()) / minute;
    const age = (now.getTime() - trip.ordered.getTime()) / minute;
    const comparable = neighbors(trip, history);
    const remaining = comparable.filter(minutes => minutes > elapsed);
    const eta = remaining.length ? mean(remaining) - elapsed : null;
    const classification = age >= targetMinutes ? "Over target"
      : eta === null ? "Check progress" : age + eta >= targetMinutes ? "At risk" : "On track";
    return {id: trip.id, store: trip.store, eta, age, classification, matches: remaining.length};
  });
  return {
    asOf: now.toISOString(),
    samples: history.length,
    validation: evaluate(history),
    predictions: predictions.sort((a,b) => b.age - a.age),
    demand: stores.map(forecastStore).sort((a,b) => b.expected - a.expected || b.waiting - a.waiting),
  };
}

export type Insights = ReturnType<typeof insights>;
