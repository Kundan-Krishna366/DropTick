"use client";

import { useEffect, useState } from "react";
import { minimumExamples, targetMinutes, type Insights } from "@/modules/insights/model";

type Report = Insights & { minutes: number };

export default function FleetInsights({fleetId}:{fleetId:string}) {
  const [report,setReport] = useState<Report>();
  const [error,setError] = useState("");
  useEffect(()=>{
    if (!fleetId) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const response=await fetch("/api/v1/insights?fleetId="+encodeURIComponent(fleetId),{signal:controller.signal});
        const result=await response.json();
        if (!response.ok) throw new Error(result.error?.message ?? "Insights unavailable");
        setReport(result.data);
        setError("");
      } catch (issue) {
        if(!controller.signal.aborted)setError((issue as Error).message);
      } finally {
        if(!controller.signal.aborted)timer=setTimeout(load,15000);
      }
    }
    void load();
    return ()=>{controller.abort();clearTimeout(timer);};
  },[fleetId]);

  if(!fleetId)return <p>Select a fleet above to see its forecasts and delivery estimates.</p>;
  if(error)return <p role="alert">{error} · Retrying in 15 seconds</p>;
  if(!report)return <p role="status">Analyzing fleet history…</p>;
  const {demand, predictions, samples, validation, minutes}=report;
  const alerts=predictions.filter(row=>row.classification!=="On track");
  const ordered=[...alerts,...predictions.filter(row=>row.classification==="On track")];

  return <div className="insights">
    <p>Updated {new Date(report.asOf).toLocaleTimeString()} · {samples} completed trips used</p>
    <section className="order-board">
      <div className="order-tools"><h3>Delivery watch</h3><span>{targetMinutes} min target from order placement</span></div>
      {samples<minimumExamples ? <p>Learning from deliveries · {samples} of {minimumExamples} completed store trips needed.</p>
        : !ordered.length ? <p>No active store deliveries to estimate.</p>
        : <div className="order-scroll"><table>
          <thead><tr><th>Order</th><th>Warehouse</th><th>Order age</th><th>Estimated time left</th><th>Status</th></tr></thead>
          <tbody>{ordered.map(row=><tr key={row.id}>
            <td>#{row.id.slice(-8)}</td><td>{row.store}</td><td>{row.age.toFixed(1)} min</td>
            <td>{row.eta===null?"Estimate exceeded":row.eta<1?"Under 1 min":row.eta.toFixed(1)+" min"}</td>
            <td><span className="watch-status" data-alert={row.classification!=="On track"}>{row.classification}</span></td>
          </tr>)}</tbody>
        </table></div>}
    </section>
    <section className="order-board">
      <div className="order-tools"><h3>Warehouse demand</h3><span>Next 5 minutes</span></div>
      {minutes<5 ? <p>Collecting order history · {minutes} of 5 full minutes recorded.</p>
        : !demand.length ? <p>No store orders yet.</p>
        : <div className="order-scroll"><table>
          <thead><tr><th>Warehouse</th><th>Awaiting rider</th><th>Last 5 min</th><th>Forecast orders</th></tr></thead>
          <tbody>{demand.map(row=><tr key={row.store}><td>{row.store}</td><td>{row.waiting}</td><td>{row.recent}</td><td><b>{row.expected}</b></td></tr>)}</tbody>
        </table></div>}
    </section>
    <details className="breakdown"><summary>How the estimates perform</summary>
      <p>Delivery estimates use the seven closest completed trips by warehouse and pickup and delivery distances. Only trips longer than the time already spent with a rider contribute to remaining time.</p>
      {validation ? <p>Mean absolute error at assignment across {validation.count} past trips was {validation.error.toFixed(2)} min. Using the fleet average gave {validation.baseline.toFixed(2)} min. Each comparison uses only earlier completions.</p>
        : <p>Accuracy appears once a trip finishes with at least ten earlier completions available at assignment.</p>}
      <p>Demand uses exponential smoothing across {minutes} full minutes, with more weight on recent orders. Pauses and idle minutes count as zero arrivals.</p>
    </details>
  </div>;
}
