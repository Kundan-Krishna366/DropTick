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
