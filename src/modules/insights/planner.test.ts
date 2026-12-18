import { expect, it } from "vitest";
import { forecastStore } from "./model";
import { planCoverage } from "./planner";
import { transferTimes } from "./transfers";

const zones = [
  {store:"A", available:8, waiting:1, expected:2},
  {store:"B", available:3, waiting:0, expected:5},
  {store:"C", available:1, waiting:2, expected:2},
];

it("reserves local riders and allocates each spare only once, closest first", () => {
  const plan = planCoverage(zones, [
    {from:"A",to:"B",minutes:5},
    {from:"A",to:"C",minutes:2},
  ], 100, "B");
  expect(plan.moves.map(move=>[move.to,move.riders])).toEqual([["C",3],["B",2]]);
  expect(plan.shortage).toBe(10);
  expect(plan.remaining).toBe(5);
  expect(zones[1].expected).toBe(5);
  expect(plan.rows[0].arrivals).toBe(2);
});

it("skips long moves and keeps queued orders during the learning period", () => {
  const plan = planCoverage(zones.map(zone=>({...zone,expected:null})), [
    {from:"A",to:"C",minutes:5.1},
  ], 50, "");
  expect(plan.moves).toEqual([]);
  expect(plan.remaining).toBe(1);
  expect(transferTimes(0)).toEqual([]);
  expect(transferTimes(30)).toHaveLength(6);
});

it("selects a forecast from past windows without using future counts", () => {
  const counts = Array.from({length:30},(_,i)=>i%3===0?3:0);
  const store = {store:"A",waiting:0,counts};
  expect(forecastStore({...store,counts:counts.slice(0,25)}).model).toBe("Exponential smoothing");
  const forecast = forecastStore(store);
  expect(forecast.tests).toBe(3);
  expect(forecast.model).toBe("Moving average");
  expect(forecast.expected).toBe(5);
});
