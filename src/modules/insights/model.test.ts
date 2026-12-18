import { expect, it } from "vitest";
import { forecastStore, insights } from "./model";

const at = (minutes:number)=>new Date(minutes*60000);
const trip = {id:"active",store:"Sector 16",pickupKm:0.4,dropKm:1,ordered:at(195),assigned:at(200)};
const examples = Array.from({length:14},(_,i)=>({
  ...trip,id:String(i),assigned:at(i*10),ordered:at(i*10),finished:at(i*10+(i<7?6:3)),dropKm:i<7?1:2
}));

it("requires history and ranks comparable trips by distance",()=>{
  expect(insights(examples.slice(0,9),[trip],[],at(202)).predictions).toEqual([]);
  const result=insights(examples,[trip],[],at(202));
  expect(result.predictions[0]).toMatchObject({eta:4,classification:"At risk"});
  expect(result.validation?.count).toBe(4);
});

it("avoids negative estimates and future training outcomes",()=>{
  const result=insights([...examples,{...trip,finished:at(300)}],[trip],[],at(210));
  expect(result.samples).toBe(14);
  expect(result.predictions[0]).toMatchObject({eta:null,classification:"Over target"});
});

it("weights recent arrivals and includes quiet minutes",()=>{
  const forecast=forecastStore({store:"Sector 15",counts:[2,2,2,2,0],waiting:1});
  expect(forecast).toMatchObject({expected:7,recent:8,waiting:1});
});
