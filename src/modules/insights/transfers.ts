import { localStores } from "@/modules/simulation/geography";
import { closestNode, metres, nodes, roadPath } from "@/modules/simulation/roads";

const stops = localStores.map(store => ({
  name: store.name,
  node: closestNode([store.lat, store.lng]),
}));

const roads = stops.flatMap(from => stops.flatMap(to => {
  if (from === to) return [];
  const route = roadPath(from.node, to.node);
  if (!route.length) return [];
  const distance = route.slice(1).reduce((sum, node, i) => sum + metres(nodes[route[i]], nodes[node]), 0);
  return [{ from: from.name, to: to.name, distance }];
}));

export function transferTimes(speedKmh: number) {
  if (speedKmh <= 0) return [];
  return roads.map(({ from, to, distance }) => ({
    from, to, minutes: Math.ceil(distance * 0.6 / speedKmh) / 10,
  }));
}
