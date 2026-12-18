export const hubs = [
  {name:"Faridabad",lat:28.41,lng:77.32}, {name:"Mumbai",lat:19.08,lng:72.88},
  {name:"Bengaluru",lat:12.97,lng:77.59}, {name:"Kolkata",lat:22.57,lng:88.36},
  {name:"Hyderabad",lat:17.39,lng:78.49}, {name:"Chennai",lat:13.08,lng:80.27},
  {name:"Ahmedabad",lat:23.02,lng:72.57}, {name:"Jaipur",lat:26.91,lng:75.79},
  {name:"Lucknow",lat:26.85,lng:80.95}, {name:"Guwahati",lat:26.14,lng:91.74},
  {name:"Kochi",lat:9.97,lng:76.28}, {name:"Chandigarh",lat:30.73,lng:76.78},
];

export const localStores = [
  {name:"Sector 15", lat:28.3972251, lng:77.322019},
  {name:"Sector 16", lat:28.411021, lng:77.3212361},
  {name:"Sector 17", lat:28.410855, lng:77.3330329},
];

type Point = {latitude:number;longitude:number};

export function advanceToward(start:Point, target:Point, kilometres:number) {
  const north = (target.latitude-start.latitude)*111.32;
  const east = (target.longitude-start.longitude)*111.32*Math.cos((start.latitude+target.latitude)*Math.PI/360);
  const distance = Math.hypot(north,east);
  if(distance<=kilometres)return target;
  const fraction=kilometres/distance;
  return {latitude:start.latitude+(target.latitude-start.latitude)*fraction,
    longitude:start.longitude+(target.longitude-start.longitude)*fraction};
}
