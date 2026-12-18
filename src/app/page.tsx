"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState, useRef, useMemo } from "react";
import { io } from "socket.io-client";
import FleetInsights from "./fleet-insights";
import {
  BrainCircuit,
  Truck,
  Activity,
  MapPinned,
  Package,
  Warehouse,
  Play,
  Trash2,
  Users,
  PackageCheck,
  Bike,
  Clock3,
  MapPin,
  X,
  Layers,
  Route,
} from "lucide-react";
import { secondaryButton } from "./dashboard-ui";
import { stages, type Account, type Count, type DashboardData, type SimulationRun } from "./dashboard";
import FleetSetup from "./fleet-setup";
import OperatorLogin from "./operator-login";
import OrderQueue from "./order-queue";
import SimulationPanel from "./simulation-panel";
import ThemeToggle from "./theme-toggle";
const FleetMap = dynamic(() => import("./fleet-map"), { ssr: false });
async function api(path: string, method = "GET", body?: unknown) {
  const response = await fetch("/api/v1/" + path, {
    method,
    headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error?.message ?? "Operation failed");
  return result.data;
}
export default function Home() {
  const [view, setView] = useState("Live map");
  const [data, setData] = useState<DashboardData | null>(null),
    [fleet, setFleet] = useState(""),
    [message, setMessage] = useState(""),
    [online, setOnline] = useState(false);
  const [runs, setRuns] = useState<SimulationRun[] | null>(null);
  useEffect(() => {
    if (view !== "Simulation") return;
    let current = true;
    const load = async () => {
      try {
        const rows = await api("simulations");
        if (current) setRuns(rows);
      } catch (error) {
        if (current) setMessage((error as Error).message);
      }
    };
    void load();
    const timer = setInterval(load, 5000);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [view]);
  const [account, setAccount] = useState<Account | null>(null);
  const revision = useRef(0);
  useEffect(() => {
    if (message !== "Saved" && message !== "Fleet deleted") return;
    const timer = setTimeout(() => setMessage(""), 3000);
    return () => clearTimeout(timer);
  }, [message]);
  const refresh = useCallback(async () => {
    const request = ++revision.current;
    try {
      const profile: Account = await api("auth/me");
      if (request !== revision.current) return;
      setAccount(profile);
      if (!fleet && profile.role !== "admin") {
        if (profile.fleets.length) setFleet(profile.fleets[0].id);
        return;
      }
      const snapshot = await api("overview" + (fleet ? "?fleetId=" + encodeURIComponent(fleet) : ""));
      if (request === revision.current) setData(snapshot);
    } catch (error) {
      setMessage((error as Error).message);
    }
  }, [fleet]);
  useEffect(() => {
    const first = setTimeout(refresh, 0);
    const timer = setInterval(refresh, 5000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [refresh]);
  useEffect(() => {
    if (!fleet) return;
    const socket = io(process.env.NEXT_PUBLIC_GATEWAY_URL ?? "http://localhost:3001", {
      withCredentials: true,
    });
    socket.on("connect", () => {
      setOnline(true);
      socket.emit("subscribe", fleet);
    });
    socket.on("disconnect", () => setOnline(false));
    let scheduled: ReturnType<typeof setTimeout> | undefined;
    socket.on("operation", () => {
      scheduled ??= setTimeout(() => {
        scheduled = undefined;
        void refresh();
      }, 2500);
    });
    socket.on(
      "locations",
      (
        points: {
          agentId: string;
          latitude: number;
          longitude: number;
          timestamp?: string;
          route?: number[];
          trace?: [number, number][];
        }[],
      ) => {
        const latest = new Map(points.map((point) => [point.agentId, point]));
        setData(
          (current) =>
            current && {
              ...current,
              agents: current.agents.map((agent) => {
                const point = latest.get(agent.id);
                return point &&
                  (!agent.timestamp || !point.timestamp || point.timestamp > agent.timestamp)
                  ? {
                      ...agent,
                      timestamp: point.timestamp,
                      trace: point.trace,
                      route: point.route,
                      currentLatitude: point.latitude,
                      currentLongitude: point.longitude,
                    }
                  : agent;
              }),
            },
        );
      },
    );
    return () => {
      clearTimeout(scheduled);
      socket.disconnect();
    };
  }, [fleet, refresh]);
  async function operate(path: string, method: string, body: unknown) {
    try {
      const result = await api(path, method, body);
      if (path === "simulations" && method === "POST") {
        setFleet(result.fleetId);
        setView("Live map");
      } else await refresh();
      setMessage(path === "auth/login" ? "" : "Saved");
      if (path === "simulations") setRuns(await api("simulations"));
    } catch (error) {
      setMessage((error as Error).message);
    }
  }
  const pins = useMemo(
    () =>
      !data || view !== "Live map"
        ? []
        : [
            ...data.agents.flatMap((a) =>
              a.currentLatitude === null || a.currentLongitude === null
                ? []
                : [
                    {
                      id: a.id,
                      name: a.name,
                      status: a.status,
                      route: a.route,
                      trace: a.trace,
                      lat: a.currentLatitude,
                      lng: a.currentLongitude,
                    },
                  ],
            ),
            ...data.requests.flatMap((r) => {
              if (
                r.pickupLatitude === null ||
                r.pickupLongitude === null ||
                ["COMPLETED", "CANCELLED"].includes(r.status)
              )
                return [];
              const stops = [
                {
                  id: r.id,
                  name: (r.storeName ?? "Local") + " warehouse",
                  status: r.status,
                  lat: r.pickupLatitude,
                  lng: r.pickupLongitude,
                },
              ];
              if (
                ["ASSIGNED", "IN_PROGRESS"].includes(r.status) &&
                r.customerLatitude !== null &&
                r.customerLongitude !== null
              )
                stops.push({
                  id: r.id + "-home",
                  name: r.deliveryAddress ?? "Customer location",
                  status: "CUSTOMER",
                  lat: r.customerLatitude,
                  lng: r.customerLongitude,
                });
              return stops;
            }),
          ],
    [data, view],
  );
  if (account && !account.fleets.length && account.role !== "admin")
    return (
      <main className="p-6">
        <header className="mb-12 flex flex-wrap items-center justify-between gap-2">
          <h1>OpsFleet</h1>
          <ThemeToggle />
        </header>
        <p>Your account has no assigned fleets.</p>
      </main>
    );
  if (!data) return <OperatorLogin message={message} operate={operate} />;
  const total = (rows: Count[]) => rows.reduce((n, row) => n + row._count, 0);
  const count = (rows: Count[], status: string) =>
    rows.find((row) => row.status === status)?._count ?? 0;
  const orders = total(data.requestCounts);
  const completed = count(data.requestCounts, "COMPLETED");
  const activeOrders = count(data.requestCounts, "ASSIGNED") + count(data.requestCounts, "IN_PROGRESS");
  const completionRate = orders ? ((100 * completed) / orders).toFixed(1) + "%" : "—";
  const groups = [
    {
      title: "Couriers",
      rows: [
        ["Total couriers", total(data.counts)],
        ["Available", count(data.counts, "AVAILABLE")],
        ["Busy", count(data.counts, "BUSY")],
        ["Offline", count(data.counts, "OFFLINE")],
      ],
    },
    {
      title: "Orders",
      rows: [
        ["Total orders", orders],
        ...Object.entries(stages).map(([status, label]) => [label, count(data.requestCounts, status)]),
      ],
    },
    {
      title: "Performance",
      rows: [
        ["Delivered · " + completed + " of " + orders + " orders", completionRate],
        ["Failed rider attempts", count(data.assignmentCounts, "FAILED")],
        ["Orders placed in the last minute", data.performance.requestsLastMinute],
        [
          "Average time to first assignment",
          data.performance.meanWaitSeconds === null
            ? "—"
            : data.performance.meanWaitSeconds.toFixed(1) + " s",
        ],
        [
          "Average straight-line pickup distance per assignment",
          data.averageKm === null ? "—" : data.averageKm.toFixed(2) + " km",
        ],
      ],
    },
  ];
  const navigation = [
    { label: "Live map", icon: MapPinned },
    { label: "Deliveries", icon: Package },
    { label: "AI insights", icon: BrainCircuit },
    ...(account?.role !== "observer" ? [{ label: "Fleet setup", icon: Warehouse }] : []),
    ...(account?.role === "admin" ? [{ label: "Simulation", icon: Play }] : []),
  ];
  const stats = [
    {
      label: "Available couriers",
      value: count(data.counts, "AVAILABLE"),
      icon: Users,
      color: "text-accent",
    },
    {
      label: "Pending pickups",
      value: count(data.requestCounts, "PENDING"),
      icon: Clock3,
      color: "text-warning",
    },
    { label: "Active deliveries", value: activeOrders, icon: Bike, color: "text-sky-400" },
    { label: "Completed deliveries", value: completed, icon: PackageCheck, color: "text-violet-400" },
  ];
  return (
    <main className="grid min-h-dvh content-start items-start min-[901px]:grid-cols-[180px_minmax(0,1fr)] xl:grid-cols-[200px_minmax(0,1fr)]">
      <aside className="flex flex-wrap items-center gap-3 border-b bg-panel p-3 [&_h1]:mr-auto min-[901px]:sticky min-[901px]:top-0 min-[901px]:h-dvh min-[901px]:flex-col min-[901px]:items-stretch min-[901px]:gap-6 min-[901px]:border-r min-[901px]:py-6">
        <h1>
          <Truck /> OpsFleet
        </h1>
        <nav
          className="grid gap-1 max-[900px]:order-3 max-[900px]:w-full max-[900px]:auto-cols-fr max-[900px]:grid-flow-col"
          aria-label="Workspace sections"
        >
          {navigation.map(({ label, icon: Icon }) => (
            <button
              className="flex-col gap-1 bg-transparent px-0 text-[10px] text-muted hover:bg-ink/5 aria-pressed:bg-brand aria-pressed:text-stone-950 sm:text-xs md:flex-row md:gap-3 md:p-3 md:text-sm min-[901px]:justify-start [&_svg]:size-[18px]"
              key={label}
              aria-pressed={view === label}
              onClick={() => {
                setMessage("");
                setView(label);
              }}
            >
              <Icon />
              {label}
            </button>
          ))}
        </nav>
        <div className="flex items-center gap-4 text-xs text-muted max-sm:[&_span]:hidden min-[901px]:mt-auto min-[901px]:grid min-[901px]:border-t min-[901px]:pt-4">
          <span
            className="flex items-center gap-2 data-[connected=true]:[&_svg]:text-accent"
            data-connected={online}
          >
            <Activity size={16} /> {online ? "Live stream" : "Auto-refresh"}
          </span>
          <ThemeToggle />
        </div>
      </aside>
      <div className="min-w-0 px-3 pt-4 pb-9 md:px-[2vw] md:pt-6">
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <h2>{view === "Live map" ? "Fleet operations" : view}</h2>
          <div className="relative flex items-center [&_svg]:pointer-events-none [&_svg]:absolute [&_svg]:left-3 [&_svg]:text-muted">
            <Layers size={16} />
            <select
              className="max-w-[120px] pl-9 text-xs sm:min-w-[150px] sm:max-w-[260px] sm:text-sm"
              aria-label="Fleet"
              value={fleet}
              onChange={(e) => {
                setFleet(e.target.value);
              }}
            >
              {account?.role === "admin" && <option value="">All fleets</option>}
              {[false, true].map((simulated) => {
                const choices = account?.fleets.filter((f) => f.simulated === simulated);
                return choices?.length ? (
                  <optgroup
                    key={String(simulated)}
                    label={simulated ? "Simulation fleets" : "Manual fleets"}
                  >
                    {choices.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </optgroup>
                ) : null;
              })}
            </select>
          </div>
          {account?.role === "admin" && fleet && (
            <button
              className="border-line bg-transparent p-2.5 text-muted hover:border-rose-700 hover:bg-rose-950 hover:text-rose-300"
              aria-label="Delete fleet"
              title="Delete the selected fleet"
              onClick={async () => {
                const name = account.fleets.find((item) => item.id === fleet)?.name;
                if (
                  !window.confirm(
                    `Delete ${name}? This permanently removes its agents, requests, assignments and simulation.`,
                  )
                )
                  return;
                try {
                  await api("fleets/" + fleet, "DELETE");
                  setFleet("");
                  setMessage("Fleet deleted");
                } catch (error) {
                  setMessage((error as Error).message);
                }
              }}
            >
              <Trash2 size={16} />
            </button>
          )}
        </div>

        {message && (
          <div className="mb-4 flex items-center justify-between rounded-lg bg-ink/5 px-3" role="status">
            {message}
            <button
              className="bg-transparent text-ink"
              aria-label="Dismiss message"
              onClick={() => setMessage("")}
            >
              <X size={16} />
            </button>
          </div>
        )}
        {(view === "Live map" || view === "Deliveries") && (
          <section
            className="mb-5 grid grid-cols-2 gap-2 md:grid-cols-4 xl:gap-4"
            aria-label="Current operations"
          >
            {stats.map(({ label, value, icon: Icon, color }) => (
              <div
                className="grid grid-cols-[auto_1fr] items-center gap-x-2 rounded-xl border bg-panel p-2.5 xl:gap-x-4 xl:p-4"
                key={label}
              >
                <i
                  className={`row-span-2 grid size-7 place-items-center rounded-lg bg-current/10 xl:size-10 ${color}`}
                >
                  <Icon size={18} />
                </i>
                <small className="text-[11px] xl:text-[13px]">{label}</small>
                <strong className="text-2xl tracking-tight">{value.toLocaleString("en-IN")}</strong>
              </div>
            ))}
          </section>
        )}
        {view === "Live map" && (
          <>
            {!account?.fleets.length && account?.role === "admin" && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-panel p-5 [&_div]:mr-auto">
                <div>
                  <h3>Start with a fleet</h3>
                  <p>Simulate local deliveries or register your own couriers.</p>
                </div>
                <button onClick={() => setView("Simulation")}>
                  <Play size={16} />
                  Set up simulation
                </button>
                <button className={secondaryButton} onClick={() => setView("Fleet setup")}>
                  Create manually
                </button>
              </div>
            )}
            <div
              className="mb-3 flex items-center justify-between gap-2 [&_span]:flex [&_span]:items-center [&_span]:gap-1 [&_span]:text-xs [&_span]:text-muted"
              id="live-map"
            >
              <h3>
                <Route size={18} />
                Live fleet map
              </h3>
              <span>
                <MapPin size={14} />
                Faridabad · Street routes
              </span>
            </div>
            <FleetMap key={fleet} pins={pins} assignments={data.assignments} />
            <details className="mt-4 border-b py-3.5 [&_p]:mt-3">
              <summary>Operational metrics</summary>
              <div className="metric-details grid gap-6 py-5 sm:grid-cols-2 lg:grid-cols-3 [&_dd]:font-semibold">
                {groups.map((group) => (
                  <section key={group.title}>
                    <h3>{group.title}</h3>
                    <dl>
                      {group.rows.map(([label, value]) => (
                        <div
                          className="flex justify-between gap-4 border-t py-2.5 first:text-accent"
                          key={label}
                        >
                          <dt>{label}</dt>
                          <dd>{value}</dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                ))}
              </div>
            </details>
          </>
        )}

        {view === "AI insights" && <FleetInsights key={fleet} fleetId={fleet} />}
        {view === "Deliveries" && (
          <OrderQueue
            key={fleet}
            data={data}
            operate={operate}
            readOnly={account?.role === "observer"}
            onRescue={message=>{setMessage(message);void refresh();}}
          />
        )}
        {view === "Fleet setup" && account?.role !== "observer" && (
          <FleetSetup fleet={fleet} admin={account?.role === "admin"} operate={operate} />
        )}
        {view === "Simulation" && account?.role === "admin" && (
          <SimulationPanel
            runs={runs}
            operate={operate}
            openMap={(id) => {
              setFleet(id);
              setView("Live map");
            }}
          />
        )}
      </div>
    </main>
  );
}
