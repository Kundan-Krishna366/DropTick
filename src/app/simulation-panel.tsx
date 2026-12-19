import { useState } from "react";
import { Play, Activity, MapPinned } from "lucide-react";
import { formGrid } from "./dashboard-ui";
import { form, type Operate, type SimulationRun } from "./dashboard";
export function SimulationForm({
  operate,
  initialName = "",
}: {
  operate: Operate;
  initialName?: string;
}) {
  const [submitting, setSubmitting] = useState(false);
  return (
    <form
      className={formGrid}
      onSubmit={async (e) => {
        const values = form(e);
        setSubmitting(true);
        await operate("simulations", "POST", {
          name: values.name,
          agents: Number(values.agents),
          requestsPerMinute: Number(values.rate),
        });
        setSubmitting(false);
      }}
    >
      <label className="col-span-full">
        Simulation fleet name
        <input required name="name" defaultValue={initialName} placeholder="e.g. Faridabad Express" />
      </label>
      <label>
        Riders <input required name="agents" type="number" min="1" max="10000" defaultValue="20" />
      </label>
      <label>
        Orders per minute{" "}
        <input required name="rate" type="number" min="0" max="6000" defaultValue="12" />
      </label>
      <button disabled={submitting} className="w-full">
        <Play size={16} />
        {submitting ? "Starting…" : "Start simulation"}
      </button>
    </form>
  );
}

export default function SimulationPanel({
  runs,
  operate,
  openMap,
}: {
  runs: SimulationRun[] | null;
  operate: Operate;
  openMap: (fleet: string) => void;
}) {
  return (
    <div className="grid items-start gap-5 min-[801px]:grid-cols-[2fr_3fr]">
      <article id="simulation">
        <h3>
          <Play />
          Start a simulation
        </h3>
        <p>Stores pack orders before nearby riders collect them for doorstep delivery.</p>
        <SimulationForm operate={operate} />
      </article>
      <article>
        <h3>
          <Activity />
          Simulation runs
        </h3>
        {runs === null ? (
          <p>Loading runs…</p>
        ) : !runs.length ? (
          <p>Your first run will appear here.</p>
        ) : (
          runs.map((run) => (
            <div
              className="flex flex-wrap items-center justify-between gap-3 border-t py-4 [&_p]:mt-1 [&_p]:text-[13px]"
              key={run.id}
            >
              <div>
                <b>{run.config.name}</b>{" "}
                <span
                  className="ml-2 rounded-md border px-2 py-1 text-xs capitalize data-[state=running]:text-accent data-[state=paused]:text-warning"
                  data-state={run.state}
                >
                  {run.state}
                </span>
                <p>
                  {run.config.agents.toLocaleString("en-IN")} riders · {run.config.requestsPerMinute}{" "}
                  orders/min
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 [&_button]:border-line [&_button]:bg-canvas [&_button]:text-ink [&_button]:capitalize">
                <button onClick={() => openMap(run.fleetId)}>
                  <MapPinned size={15} />
                  Open map
                </button>
                {(run.state === "running"
                  ? ["pause", "stop"]
                  : run.state === "paused"
                    ? ["resume", "stop"]
                    : ["reset"]
                ).map((action) => (
                  <button
                    key={action}
                    onClick={() => {
                      if (
                        action !== "reset" ||
                        window.confirm("Delete this simulation fleet and its orders?")
                      )
                        void operate("simulations", "PATCH", { id: run.id, action });
                    }}
                  >
                    {action}
                  </button>
                ))}
              </div>
            </div>
          ))
        )}
      </article>
    </div>
  );
}
