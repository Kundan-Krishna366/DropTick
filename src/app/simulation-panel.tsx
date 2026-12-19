import { useState } from "react";
import { Play, Activity, MapPinned, Minus, Plus } from "lucide-react";
import { form, type Operate, type SimulationRun } from "./dashboard";

function Quantity({ name, label, min, max, initial }: {
  name: string;
  label: string;
  min: number;
  max: number;
  initial: number;
}) {
  const [value, setValue] = useState(String(initial));

  function adjust(step: number) {
    const next = value === "" ? min : Math.trunc(Number(value)) + step;
    setValue(String(Math.max(min, Math.min(max, next))));
  }

  return (
    <div className="grid gap-1">
      <label htmlFor={name}>{label}</label>
      <div className="flex items-center rounded-md border bg-canvas focus-within:border-warning [&_button]:min-h-10 [&_button]:w-8 [&_button]:shrink-0 [&_button]:rounded [&_button]:bg-transparent [&_button]:p-0 [&_button]:text-warning [&_button]:enabled:hover:bg-ink/10">
        <button type="button" aria-label={`Decrease ${label}`} disabled={value !== "" && Number(value) <= min} onClick={() => adjust(-1)}>
          <Minus size={16} />
        </button>
        <input
          required
          type="number"
          inputMode="numeric"
          name={name}
          id={name}
          min={min}
          max={max}
          value={value}
          onChange={(event) => setValue(event.target.value)}
          className="h-11 border-0 px-0 py-0 text-center text-base font-medium focus-visible:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
        />
        <button type="button" aria-label={`Increase ${label}`} disabled={Number(value) >= max} onClick={() => adjust(1)}>
          <Plus size={16} />
        </button>
      </div>
    </div>
  );
}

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
      className="mt-5 grid grid-cols-2 gap-x-3 gap-y-4 border-t pt-4 [&_label]:gap-1 [&_label]:text-xs [&_label]:leading-5"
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
        Fleet name
        <input aria-label="Simulation fleet name" required name="name" maxLength={80} defaultValue={initialName} placeholder="e.g. Faridabad Express" className="h-11 rounded-md text-base text-ink" />
      </label>
      <Quantity name="agents" label="Riders" min={1} max={10000} initial={20} />
      <Quantity name="rate" label="Orders per minute" min={0} max={6000} initial={12} />
      <button disabled={submitting} className="mt-1 min-h-12 w-full rounded-md text-sm">
        <Play size={15} fill="currentColor" />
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
