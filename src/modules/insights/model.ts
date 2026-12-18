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

const demandModels = [
  {
    name: "Exponential smoothing",
    predict: (window: number[]) => window.reduce((rate, count) => 0.35 * count + 0.65 * rate, window[0]) * 5,
  },
  { name: "Moving average", predict: (window: number[]) => mean(window) * 5 },
  { name: "Last five minutes", predict: (window: number[]) => mean(window.slice(-5)) * 5 },
];

export function forecastStore({store, counts, waiting}: StoreHistory, observedMinutes = counts.length) {
  const recent = counts.slice(-5).reduce((sum, count) => sum + count, 0);
  if (observedMinutes < 5) {
    const expected = observedMinutes >= 0.5 ? Math.round(recent * 5 / observedMinutes) : null;
    return {store, waiting, expected, recent, model: "Early rate", tests: 0, error: null};
  }
  const tests = Math.max(0, Math.floor((counts.length - 15) / 5));
  const scores = demandModels.map(model => {
    let error = 0;
    for (let i = 1; i <= tests; i++) {
      const end = counts.length - i * 5;
      const estimate = model.predict(counts.slice(end - 15, end));
      const actual = counts.slice(end, end + 5).reduce((sum, n) => sum + n, 0);
      error += Math.abs(Math.round(estimate) - actual);
    }
    return { model, error };
  });
  const best = tests >= 3 ? scores.sort((a, b) => a.error - b.error)[0] : scores[0];
  const expected = Math.round(best.model.predict(counts.slice(-15)));
  return {store, waiting, expected, recent, model: best.model.name, tests, error: tests ? best.error / tests : null};
}

export function insights(examples: Example[], active: Trip[], stores: StoreHistory[], now: Date, observedMinutes = 15, speedKmh = 20) {
  const history = examples.filter(row => row.finished > row.assigned && row.finished <= now)
    .sort((a,b) => a.finished.getTime() - b.finished.getTime());
  const learning = history.length < minimumExamples;
  const predictions = active.map(trip => {
    const elapsed = (now.getTime() - trip.assigned.getTime()) / minute;
    const age = (now.getTime() - trip.ordered.getTime()) / minute;
    const travel = speedKmh > 0 ? (trip.pickupKm + trip.dropKm) * 60 / speedKmh : 0;
    const comparable = learning ? [travel] : neighbors(trip, history);
    const remaining = comparable.filter(minutes => minutes > elapsed);
    const eta = remaining.length ? mean(remaining) - elapsed : null;
    const classification = age >= targetMinutes ? "Over target"
      : eta === null ? "Check progress" : age + eta >= targetMinutes ? "At risk" : "On track";
    return {id: trip.id, store: trip.store, eta, age, classification, matches: learning ? 0 : remaining.length};
  });
  return {
    asOf: now.toISOString(),
    samples: history.length,
    validation: evaluate(history),
    predictions: predictions.sort((a,b) => b.age - a.age),
    demand: stores.map(store => forecastStore(store, observedMinutes)).sort((a,b) => (b.expected ?? 0) - (a.expected ?? 0) || b.waiting - a.waiting),
  };
}

export type Insights = ReturnType<typeof insights>;
