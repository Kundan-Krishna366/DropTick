import { localStores } from "@/modules/simulation/geography";
import { ApplicationError } from "@/lib/api/application-error";

export function storeOrder(latitude:number, longitude:number) {
  const distance=(store:typeof localStores[number])=>111.32*Math.hypot(store.lat-latitude,
    (store.lng-longitude)*Math.cos(latitude*Math.PI/180));
  const store=localStores.reduce((nearest,next)=>distance(next)<distance(nearest)?next:nearest);
  if(distance(store)>2)throw new ApplicationError("Choose a delivery location within 2 km of a Faridabad store","OUTSIDE_SERVICE_AREA",422);
  return {customerLatitude:latitude,customerLongitude:longitude,storeName:store.name,
    pickupLatitude:store.lat,pickupLongitude:store.lng,status:"PACKING" as const};
}
