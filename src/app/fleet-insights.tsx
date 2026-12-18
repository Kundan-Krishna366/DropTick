"use client";

import { DataTable, sectionTools } from "./dashboard-ui";
import { BrainCircuit, Timer } from "lucide-react";
import { useEffect, useState } from "react";
import { planCoverage, type Transfer, type Zone } from "@/modules/insights/planner";
import { minimumExamples, targetMinutes, type Insights } from "@/modules/insights/model";

type Report = Omit<Insights, "demand"> & {
  demand: (Insights["demand"][number] & Zone)[];
  routes: Transfer[];
  minutes: number;
  activeCount: number;
  speed: number;
  state: string | null;
};

export default function FleetInsights({ fleetId }: { fleetId: string }) {
  const [surge, setSurge] = useState(0);
  const [focus, setFocus] = useState("");
  const [page, setPage] = useState(0);
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState("");
  useEffect(() => {
    if (!fleetId) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const response = await fetch("/api/v1/insights?fleetId=" + encodeURIComponent(fleetId), {
          signal: controller.signal,
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error?.message ?? "Insights unavailable");
        setReport(result.data);
        setError("");
      } catch (issue) {
        if (!controller.signal.aborted) setError((issue as Error).message);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 5000);
      }
    }
    void load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [fleetId]);

  if (!fleetId) return <p>Select a fleet above to see its forecasts and delivery estimates.</p>;
  if (error) return <p role="alert">{error} · Retrying in 5 seconds</p>;
  if (!report) return <p role="status">Analyzing fleet history…</p>;
  const { demand, predictions, samples, validation, minutes, activeCount, speed, state } = report;
  const plan = planCoverage(demand, report.routes, surge, focus);
  const ready = demand.every((row) => row.expected !== null);
  const alerts = predictions.filter((row) => row.classification !== "On track");
  const ordered = [...alerts, ...predictions.filter((row) => row.classification === "On track")];

  const pageSize = 25;
  const pages = Math.ceil(ordered.length / pageSize);
  const current = Math.max(0, Math.min(page, pages - 1));
  return (
    <div className="[&_section>p]:px-4 [&_section>p]:pb-4">
      <p>
        Updated {new Date(report.asOf).toLocaleTimeString()} · {activeCount} active store trips ·{" "}
        {samples} completed trips used{state && " · Simulation " + state}
      </p>
      <section
        className="my-5 overflow-hidden rounded-xl border bg-panel"
        aria-label="Rider staffing planner"
      >
        <div className={sectionTools}>
          <div>
            <h3>
              <BrainCircuit />
              Rider staffing planner
            </h3>
            <span>Next 5 minutes · {surge ? "What-if scenario" : "Live forecast"}</span>
          </div>
          <div className="flex flex-wrap gap-2 max-md:[&_select]:max-w-40">
            <select
              aria-label="Surge warehouse"
              value={focus}
              onChange={(event) => setFocus(event.target.value)}
            >
              <option value="">All warehouses</option>
              {demand
                .map((row) => row.store)
                .sort()
                .map((store) => (
                  <option key={store}>{store}</option>
                ))}
            </select>
            <select
              aria-label="Demand surge"
              disabled={!ready}
              value={surge}
              onChange={(event) => setSurge(Number(event.target.value))}
            >
              <option value={0}>Normal demand</option>
              {[25, 50, 100].map((value) => (
                <option key={value} value={value}>
                  +{value}% orders
                </option>
              ))}
            </select>
          </div>
        </div>
        <div
          className="mx-4 mb-3 rounded-lg border-l-3 border-accent bg-accent/5 px-4 py-3 leading-relaxed data-[short=true]:border-warning data-[short=true]:bg-warning/5"
          data-short={plan.remaining > 0}
          aria-live="polite"
        >
          <strong>
            {plan.shortage
              ? "Rider shortfall · " + plan.shortage + " before moves, " + plan.remaining + " after"
              : "Local riders cover projected orders"}
          </strong>
          {plan.moves.map((move) => (
            <div key={move.from + move.to}>
              Move {move.riders} {move.riders === 1 ? "rider" : "riders"} from {move.from} to {move.to} ·{" "}
              {move.minutes} min by road
            </div>
          ))}
          {plan.remaining > 0 && (
            <div>
              Request extra coverage at{" "}
              {plan.rows
                .filter((row) => row.after < 0)
                .map((row) => row.store + " (" + -row.after + ")")
                .join(", ")}
              .
            </div>
          )}
        </div>
        <p>
          {!ready
            ? "Queue only during the first 30 seconds."
            : minutes < 5
              ? "Early forecast uses arrivals since launch."
              : "Forecast uses recent order history."}{" "}
          Suggestions never move live riders.
        </p>
        <DataTable>
          <thead>
            <tr>
              <th>Warehouse</th>
              <th>Available</th>
              <th>Awaiting rider</th>
              <th>{minutes < 5 ? "Since launch" : "Last 5 min"}</th>
              <th>Forecast orders</th>
              {surge > 0 && <th>Scenario orders</th>}
              <th>After moves</th>
            </tr>
          </thead>
          <tbody>
            {plan.rows.map((row) => (
              <tr key={row.store}>
                <td>{row.store}</td>
                <td data-label="Available">{row.available}</td>
                <td data-label="Awaiting rider">{row.waiting}</td>
                <td data-label={minutes < 5 ? "Since launch" : "Last 5 min"}>{row.recent}</td>
                <td data-label="Forecast orders">{row.expected ?? "Collecting"}</td>
                {surge > 0 && <td data-label="Scenario orders">{row.arrivals}</td>}
                <td data-label="After moves">
                  <span
                    className="text-accent data-[alert=true]:text-warning"
                    data-alert={row.after < 0}
                  >
                    {row.after < 0 ? -row.after + " short" : row.after + " spare"}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </DataTable>
        <details className="space-y-2 border-t p-4">
          <summary>Why these recommendations?</summary>
          <p>
            Each available rider counts once at the nearest warehouse within 2 km. Each queued or
            forecast order needs one rider. Spare riders can cover nearby shortages by the shortest
            travel time first. Road times use {speed} km/h between warehouses and exclude traffic, travel
            to the first warehouse and riders finishing trips.
          </p>
          <p>
            After three historical checks, each warehouse uses the forecast method with the smallest
            average absolute error. Each check predicts five minutes from the previous 15 minutes. Errors
            below describe the same checks used to select the method.
          </p>
          {demand.map((row) => (
            <p key={row.store}>
              <strong>{row.store}</strong> · {row.model} ·{" "}
              {row.error === null
                ? "Waiting for 20 minutes of history"
                : row.error.toFixed(1) + " orders average error across " + row.tests + " checks"}
            </p>
          ))}
        </details>
      </section>
      <section className="my-5 overflow-hidden rounded-xl border bg-panel">
        <div className={sectionTools}>
          <h3>
            <Timer />
            Delivery watch
          </h3>
          <span>{targetMinutes} min target from order placement</span>
        </div>
        {samples < minimumExamples ? (
          <p>
            Early estimates use straight-line distance at {speed} km/h · {samples} of {minimumExamples}{" "}
            completed store trips for learned estimates.
          </p>
        ) : (
          <p>Estimates use similar completed deliveries.</p>
        )}
        {activeCount > ordered.length && (
          <p>
            Showing the oldest {ordered.length} of {activeCount} active store trips.
          </p>
        )}
        {!ordered.length ? (
          <p>No active store deliveries to estimate.</p>
        ) : (
          <DataTable>
            <thead>
              <tr>
                <th>Order</th>
                <th>Warehouse</th>
                <th>Order age</th>
                <th>Estimated time left</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {ordered.slice(current * pageSize, (current + 1) * pageSize).map((row) => (
                <tr key={row.id}>
                  <td>#{row.id.slice(-8)}</td>
                  <td data-label="Warehouse">{row.store}</td>
                  <td data-label="Order age">{row.age.toFixed(1)} min</td>
                  <td data-label="Estimated time left">
                    {row.eta === null
                      ? speed === 0 && samples < minimumExamples
                        ? "No movement"
                        : "Estimate exceeded"
                      : row.eta < 1
                        ? "Under 1 min"
                        : row.eta.toFixed(1) + " min"}
                  </td>
                  <td data-label="Status">
                    <span
                      className="text-accent data-[alert=true]:text-warning"
                      data-alert={row.classification !== "On track"}
                    >
                      {row.classification}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </DataTable>
        )}
        {pages > 1 && (
          <div className={sectionTools}>
            <button disabled={!current} onClick={() => setPage(current - 1)}>
              Previous
            </button>
            <span>
              Page {current + 1} of {pages}
            </span>
            <button disabled={current + 1 >= pages} onClick={() => setPage(current + 1)}>
              Next
            </button>
          </div>
        )}
      </section>
      <details className="mt-4 border-b py-3.5 [&_p]:mt-3">
        <summary>How the estimates perform</summary>
        <p>
          After ten completions, delivery estimates use the seven closest completed trips by warehouse
          and pickup and delivery distances. Only trips longer than the time already spent with a rider
          contribute to remaining time.
        </p>
        {validation ? (
          <p>
            Mean absolute error at assignment across {validation.count} past trips was{" "}
            {validation.error.toFixed(2)} min. Using the fleet average gave{" "}
            {validation.baseline.toFixed(2)} min. Each comparison uses only earlier completions.
          </p>
        ) : (
          <p>
            Accuracy appears once a trip finishes with at least ten earlier completions available at
            assignment.
          </p>
        )}
        <p>
          Demand forecasts compare exponential smoothing, a 15-minute moving average and the previous
          five minutes. Pauses and idle minutes count as zero arrivals.
        </p>
      </details>
    </div>
  );
}
