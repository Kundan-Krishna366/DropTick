import {expect,it} from "vitest";
import {advanceToward} from "./geography";

it("advances at the configured speed and stops at the pickup",()=>{
  const start={latitude:20,longitude:77},pickup={latitude:20.01,longitude:77};
  const next=advanceToward(start,pickup,0.11132);
  expect(next.latitude).toBeCloseTo(20.001,6);
  expect(next.longitude).toBe(77);
  expect(advanceToward(start,pickup,0)).toEqual(start);
  expect(advanceToward(next,pickup,2)).toEqual(pickup);
});

import {closestNode,links,metres,nodes,roadPath,walkRoad} from "./roads";
import {localStores} from "./geography";

it("uses connected directed streets and keeps turns between GPS samples",()=>{
  const stops=localStores.map(store=>closestNode([store.lat,store.lng]));
  for(const start of stops){
    for(const end of stops){
      if(start===end)continue;
      const route=roadPath(start,end);
      expect(route[0]).toBe(start);
      expect(route.at(-1)).toBe(end);
      for(let i=1;i<route.length;i++)expect(links[route[i-1]]).toContain(route[i]);
      const first=walkRoad(nodes[start],route,350);
      const length=first.trace.slice(1).reduce((sum,p,i)=>sum+metres(first.trace[i],p),0);
      expect(length).toBeCloseTo(350);
      expect(first.trace.length).toBeGreaterThan(2);
      const last=walkRoad([first.latitude,first.longitude],first.route,10000);
      expect(last.route).toEqual([]);
      expect([last.latitude,last.longitude]).toEqual(nodes[end]);
    }
  }
});

import { idleRoute, spawnNode, travelMetres } from "./mobility";

it("spreads riders across roads and varies speed and stops",()=>{
  const starts=Array.from({length:10000},(_,i)=>spawnNode(i,(i*0.61803398875)%1));
  expect(new Set(starts).size).toBeGreaterThan(4000);
  const route=idleRoute(starts[0],0.3);
  for(let i=1;i<route.length;i++)expect(links[route[i-1]]).toContain(route[i]);
  expect(travelMetres(30,5000,0.5,0.2,false)).toBe(0);
  expect(travelMetres(30,5000,0.1,0.8,true)).toBeLessThan(travelMetres(30,5000,0.9,0.8,true));
});
