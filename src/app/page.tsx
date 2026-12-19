"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState, useRef, useMemo } from "react";
import { io } from "socket.io-client";
import FleetInsights from "./fleet-insights";
import { MapPin, Trash2, X } from "lucide-react";
import { stages, type Account, type Count, type DashboardData, type SimulationRun } from "./dashboard";
import FleetSetup from "./fleet-setup";
import OperatorLogin from "./operator-login";
import OrderQueue from "./order-queue";
import SimulationPanel, { SimulationForm } from "./simulation-panel";
import Brand from "./brand";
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
          <Brand />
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
    "Live map",
    "Deliveries",
    "AI insights",
    ...(account?.role !== "observer" ? ["Fleet setup"] : []),
    ...(account?.role === "admin" ? ["Simulation"] : []),
  ];
  const stats = [
    ["Available couriers", count(data.counts, "AVAILABLE")],
    ["Pending pickups", count(data.requestCounts, "PENDING")],
    ["Active deliveries", activeOrders],
    ["Completed deliveries", completed],
  ] as const;
  const live = view === "Live map";
  const firstRun = account?.role === "admin" && !account.fleets.length && !fleet;
  return (
    <main className="flex min-h-dvh flex-col">
      <header className="flex flex-wrap items-center gap-x-2 border-b bg-panel px-3 sm:px-6 lg:h-16 lg:flex-nowrap [&_h1]:mr-auto [&_h1]:h-14 lg:[&_h1]:mr-8 [&_img]:size-8">
        <Brand />
        <nav
          className="order-last flex w-full justify-between lg:order-none lg:mr-auto lg:h-full lg:w-auto lg:gap-6"
          aria-label="Workspace sections"
        >
          {navigation.map((label) => (
            <button
              className="rounded-none border-0 border-b-2 bg-transparent px-0 text-[11px] font-medium text-muted hover:text-ink aria-pressed:border-warning aria-pressed:text-ink sm:text-sm"
              key={label}
              aria-pressed={view === label}
              onClick={() => {
                setMessage("");
                setView(label);
              }}
            >
              {label}
            </button>
          ))}
        </nav>
        {!firstRun && (
          <>
            <span className="mr-3 hidden items-center gap-2 text-xs text-muted xl:flex">
              <i className={online ? "size-2 rounded-full bg-accent" : "size-2 rounded-full bg-muted"} />
              {online ? "Live stream" : "Auto-refresh"}
            </span>
            <select
              className="max-w-[27vw] px-1 text-xs sm:w-44 sm:px-3 sm:text-sm"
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
          </>
        )}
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
                  setAccount({ ...account, fleets: account.fleets.filter((item) => item.id !== fleet) });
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
        <ThemeToggle />
      </header>
      <div className={live ? "flex flex-1 flex-col" : "mx-auto w-full max-w-[1440px] p-4 sm:p-8"}>
        {!live && <h2 className="mb-6">{view}</h2>}
        {message && (
          <div className="flex items-center justify-between border-b bg-panel px-4" role="status">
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
        {!firstRun && (live || view === "Deliveries") && (
          <section
            className="flex flex-wrap items-center gap-3 border-b px-4 py-3 sm:gap-6 sm:px-6"
            aria-label="Current operations"
          >
            {live && <h2 className="sm:text-lg">Fleet operations</h2>}
            <dl className="grid w-full grid-cols-2 gap-x-6 gap-y-2 sm:flex sm:w-auto">
              {stats.map(([label, value]) => (
                <div className="flex items-center justify-between gap-2 text-xs" key={label}>
                  <dt>{label}</dt>
                  <dd className="text-base font-semibold">{value.toLocaleString("en-IN")}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        {live && (
          <>
            <FleetMap
              key={fleet}
              pins={pins}
              assignments={data.assignments}
              setup={
                firstRun && (
                  <div className="p-5 sm:p-7">
                    <div className="mb-4 flex items-center gap-2 font-mono text-xs uppercase tracking-widest text-warning">
                      <MapPin size={14} /> Faridabad, India
                    </div>
                    <h2 className="mb-2 text-[28px]">Fleet operations</h2>
                    <p className="leading-relaxed">
                      Start a simulation to follow riders from warehouse pickup to doorstep delivery.
                    </p>
                    <SimulationForm operate={operate} initialName="Faridabad Express" />
                    <button
                      className="mt-2 w-full bg-transparent text-muted hover:text-ink hover:underline"
                      onClick={() => setView("Fleet setup")}
                    >
                      Create a fleet manually
                    </button>
                  </div>
                )
              }
            />
            {!firstRun && (
              <details className="border-y px-5 py-3.5 [&_p]:mt-3">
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
            )}
          </>
        )}

        {view === "AI insights" && <FleetInsights key={fleet} fleetId={fleet} />}
        {view === "Deliveries" && (
          <OrderQueue
            key={fleet}
            data={data}
            operate={operate}
            readOnly={account?.role === "observer"}
            onRescue={(message) => {
              setMessage(message);
              void refresh();
            }}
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
