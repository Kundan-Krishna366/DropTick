import streets from "./faridabad.json";

export type Coordinate = [number,number];
export const nodes = streets.points as Coordinate[];
export const links = streets.links;
export const mainRoads = new Set(streets.main);

export function metres(a:Coordinate,b:Coordinate) {
  return Math.hypot((a[0]-b[0])*111320,(a[1]-b[1])*97900);
}

const bins=new Map<number,number[]>();
function cell(x:number,y:number) { return x*100000+y; }
nodes.forEach(([lat,lng],index)=>{
  const key=cell(Math.floor(lat*500),Math.floor(lng*500));
  const bucket=bins.get(key)??[];
  bucket.push(index);
  bins.set(key,bucket);
});

export function closestNode(point:Coordinate) {
  const x=Math.floor(point[0]*500),y=Math.floor(point[1]*500);
  let best=-1, distance=450;
  for(let i=x-3;i<=x+3;i++){
    for(let j=y-3;j<=y+3;j++){
      for(const index of bins.get(cell(i,j))??[]){
        const d=metres(point,nodes[index]);
        if(d<distance){best=index;distance=d;}
      }
    }
  }
  return best;
}

export function roadPath(start:number,end:number):number[] {
  if(start<0 || end<0)return [];
  const open=new Set([start]);
  const cost=new Map([[start,0]]);
  const score=new Map([[start,metres(nodes[start],nodes[end])]]);
  const parent=new Map<number,number>();
  while(open.size){
    let current=-1, minimum=Infinity;
    for(const candidate of open){
      const value=score.get(candidate)!;
      if(value<minimum){minimum=value;current=candidate;}
    }
    if(current===end){
      const route=[end];
      while(current!==start){
        current=parent.get(current)!;
        route.push(current);
      }
      return route.reverse();
    }
    open.delete(current);
    for(const next of links[current]){
      const distance=cost.get(current)!+metres(nodes[current],nodes[next]);
      if(distance>=(cost.get(next)??Infinity))continue;
      parent.set(next,current);
      cost.set(next,distance);
      score.set(next,distance+metres(nodes[next],nodes[end]));
      open.add(next);
    }
  }
  return [];
}

export function walkRoad(start:Coordinate, route:number[], budget:number){
  const trace=[start];
  let position=start;
  let index=0;
  while(index<route.length){
    const next=nodes[route[index]];
    const distance=metres(position,next);
    if(distance>budget){
      const fraction=budget/distance;
      position=[position[0]+(next[0]-position[0])*fraction,position[1]+(next[1]-position[1])*fraction];
      trace.push(position);
      break;
    }
    if(distance>0)trace.push(next);
    position=next;
    budget-=distance;
    index++;
  }
  return {latitude:position[0],longitude:position[1],trace,route:route.slice(index)};
}
