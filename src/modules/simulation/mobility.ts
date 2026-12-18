import { localStores } from "./geography";
import { links, metres, nodes } from "./roads";

const neighborhoods = localStores.map(store =>
  nodes.flatMap((point, index) => metres(point, [store.lat, store.lng]) <= 1450 ? [index] : [])
);

export function spawnNode(index: number, random: number) {
  const choices = neighborhoods[index % neighborhoods.length];
  return choices[Math.floor(random * choices.length)];
}

export function travelMetres(speed: number, interval: number, pace: number, traffic: number, busy: boolean) {
  if (traffic < (busy ? 0.045 : 0.58)) return 0;
  const factor = (0.72 + pace * 0.28) * (0.75 + traffic * 0.25);
  return speed * interval / 3600 * factor * (busy ? 1 : 0.55);
}

export function idleRoute(start: number, random: number) {
  const path = [start];
  let current = start;
  for (let step = 0; step < 12; step++) {
    const options = links[current].filter(next => !path.includes(next));
    if (!options.length) break;
    current = options[Math.floor(random * options.length)];
    path.push(current);
    random = (random * 1664525 + 0.23606797) % 1;
  }
  return path;
}
