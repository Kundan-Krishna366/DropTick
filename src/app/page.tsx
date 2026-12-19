"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useState, useRef, useMemo } from "react";
import { io } from "socket.io-client";
import FleetInsights from "./fleet-insights";
import {
  Bike,
  ChevronDown,
  Package,
  Timer,
  LogOut,
  MapPin,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react";
import {
  stages,
  type Account,
  type Count,
  type DashboardData,
  type SimulationRun,
} from "./dashboard";
import OperatorLogin from "./operator-login";
import OrderQueue from "./order-queue";
import SimulationPanel, { SimulationForm } from "./simulation-panel";
import Brand from "./brand";
import ThemeToggle from "./theme-toggle";
const FleetMap = dynamic(() => import("./fleet-map"), { ssr: false });
class SessionExpired extends Error {
  constructor() {
    super("Sign in to continue");
  }
}

async function api(path: string, method = "GET", body?: unknown) {
  const response = await fetch("/api/v1/" + path, {
    method,
    headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok && path !== "auth/login" && result.error?.code === "UNAUTHENTICATED")
    throw new SessionExpired();
  if (!response.ok) throw new Error(result.error?.message ?? "Operation failed");
  return result.data;
}
export default function Home() {
  const [view, setView] = useState("Live map");
  const [data, setData] = useState<DashboardData | null>(null),
    [fleet, setFleet] = useState(""),
    [message, setMessage] = useState("");
  const [runs, setRuns] = useState<SimulationRun[] | null>(null);
  useEffect(() => {
    if (view !== "Manage runs") return;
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
      const snapshot = await api(
        "overview" + (fleet ? "?fleetId=" + encodeURIComponent(fleet) : ""),
      );
      if (request === revision.current) setData(snapshot);
    } catch (error) {
      if (request !== revision.current) return;
      if (error instanceof SessionExpired) {
        setFleet("");
        setAccount(null);
        setData(null);
        setRuns(null);
        setView("Live map");
      }
      setMessage((error as Error).message);
    }
  }, [fleet]);
  useEffect(() => {
    const first = setTimeout(refresh, 0);
    return () => clearTimeout(first);
  }, [refresh]);
  const signedIn = account !== null;
  useEffect(() => {
    if (!signedIn) return;
    const timer = setInterval(refresh, 5000);
    return () => clearInterval(timer);
  }, [refresh, signedIn]);
  useEffect(() => {
    if (!fleet) return;
    const socket = io(process.env.NEXT_PUBLIC_GATEWAY_URL ?? "http://localhost:3001", {
      withCredentials: true,
    });
    socket.on("connect", () => {
      socket.emit("subscribe", fleet);
    });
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
      if (path === "auth/login") revision.current++;
      const result = await api(path, method, body);
      if (path === "simulations" && method === "POST") {
        setFleet(result.fleetId);
        setView("Live map");
      } else if (path === "simulations" && result.state === "reset") {
        setFleet("");
        setView("Live map");
        if (!fleet) await refresh();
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
            ...data.requests.flatMap((request) =>
              ["PACKING", "PENDING", "ASSIGNING"].includes(request.status) &&
              request.pickupLatitude !== null &&
              request.pickupLongitude !== null
                ? [
                    {
                      id: request.id,
                      name: (request.storeName ?? "Local") + " warehouse",
                      status: request.status,
                      lat: request.pickupLatitude,
                      lng: request.pickupLongitude,
                    },
                  ]
                : [],
            ),
            ...data.activeTrips.flatMap(({ request: r }) => {
              if (r.pickupLatitude === null || r.pickupLongitude === null) return [];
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
  const logout = (
    <button
      className="border-line bg-transparent p-2.5 text-ink hover:bg-ink/10"
      aria-label="Log out"
      title="Log out"
      onClick={async () => {
        try {
          await api("auth/logout", "POST");
          window.location.replace("/");
        } catch (error) {
          setMessage((error as Error).message);
        }
      }}
    >
      <LogOut size={16} />
      <span className="hidden lg:inline">Log out</span>
    </button>
  );
  if (account && !account.fleets.length && account.role !== "admin")
    return (
      <main className="p-6">
        <header className="mb-12 flex flex-wrap items-center justify-between gap-2">
          <Brand />
          <ThemeToggle />
          {logout}
        </header>
        {message && <p role="alert">{message}</p>}
        <p>Your account has no assigned fleets.</p>
      </main>
    );
  if (!data) return <OperatorLogin message={message} operate={operate} />;
  const total = (rows: Count[]) => rows.reduce((n, row) => n + row._count, 0);
  const count = (rows: Count[], status: string) =>
    rows.find((row) => row.status === status)?._count ?? 0;
  const orders = total(data.requestCounts);
  const completed = count(data.requestCounts, "COMPLETED");
  const activeOrders =
    count(data.requestCounts, "ASSIGNED") + count(data.requestCounts, "IN_PROGRESS");
  const completionRate = orders ? ((100 * completed) / orders).toFixed(1) + "%" : "—";
  const groups = [
    {
      title: "Couriers",
      Icon: Bike,
      rows: [
        ["Total couriers", total(data.counts)],
        ["Available", count(data.counts, "AVAILABLE")],
        ["Busy", count(data.counts, "BUSY")],
        ["Offline", count(data.counts, "OFFLINE")],
      ],
    },
    {
      title: "Orders",
      Icon: Package,
      rows: [
        ["Total orders", orders],
        ...Object.entries(stages).map(([status, label]) => [
          label,
          count(data.requestCounts, status),
        ]),
      ],
    },
    {
      title: "Performance",
      Icon: Timer,
      rows: [
        [orders ? `Delivered · ${completed} of ${orders} orders` : "Delivery rate", completionRate],
        ["Failed rider attempts", count(data.assignmentCounts, "FAILED")],
        ["Orders in last minute", data.performance.requestsLastMinute],
        [
          "Avg. wait for first rider",
          data.performance.meanWaitSeconds === null
            ? "—"
            : data.performance.meanWaitSeconds.toFixed(1) + " s",
        ],
        [
          "Avg. pickup distance (direct)",
          data.averageKm === null ? "—" : data.averageKm.toFixed(2) + " km",
        ],
      ],
    },
  ];
  const navigation = ["Live map", "Deliveries", "AI insights"];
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
      <header className="flex flex-wrap items-center gap-x-2 border-b bg-canvas px-2 sm:px-6 lg:h-16 max-sm:gap-x-1 max-sm:[&_h1]:text-lg max-sm:[&_h1]:gap-1 max-[380px]:[&_h1]:text-[0px] max-sm:[&_button]:min-h-8 max-sm:[&_button]:p-2 lg:flex-nowrap [&_h1]:mr-auto [&_h1]:h-14 lg:[&_h1]:mr-4 [&_img]:size-8">
        <Brand />
        <nav
          className="order-last flex w-full justify-between lg:order-none lg:mr-auto lg:w-auto lg:gap-1 lg:rounded-full lg:border lg:bg-panel lg:p-1"
          aria-label="Workspace sections"
        >
          {navigation.map((label) => (
            <button
              className="min-h-8 border-0 bg-transparent px-1 text-[11px] font-medium text-muted hover:text-ink aria-pressed:bg-ink aria-pressed:text-canvas sm:px-3 sm:text-[13px]"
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
            {account?.role === "admin" && (
              <button
                aria-label="Manage runs"
                title="Manage simulation runs"
                className="border-line bg-panel p-2.5 text-ink aria-pressed:border-warning"
                aria-pressed={view === "Manage runs"}
                onClick={() => setView("Manage runs")}
              >
                <SlidersHorizontal size={16} />
                <span className="hidden xl:inline">Manage runs</span>
              </button>
            )}
            <select
              className="max-w-[24vw] rounded-full px-1 text-xs sm:w-44 sm:px-3 sm:text-sm"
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
                setAccount({
                  ...account,
                  fleets: account.fleets.filter((item) => item.id !== fleet),
                });
                setFleet("");
                setView("Live map");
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
        {logout}
      </header>
      <div
        className={
          live ? "flex flex-1 flex-col" : "mx-auto w-full max-w-[1240px] p-4 sm:p-8"
        }
      >
        {!live && (
          <h2 className="mb-5 flex items-center gap-5 text-3xl sm:text-4xl">
            <span>
              {view}
              <span aria-hidden="true" className="text-warning">
                .
              </span>
            </span>
            <span
              aria-hidden="true"
              className="h-12 flex-1 bg-[radial-gradient(var(--color-line)_1px,transparent_1px)] bg-size-[6px_6px] mask-r-from-10%"
            />
          </h2>
        )}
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
            className={
              live
                ? "flex flex-wrap items-center gap-3 border-b px-4 py-3 sm:gap-6 sm:px-6"
                : "overflow-hidden rounded-xl border bg-line"
            }
            aria-label="Current operations"
          >
            {live && <h2 className="sm:text-lg">Fleet operations</h2>}
            <dl
              className={
                live
                  ? "grid w-full grid-cols-2 gap-x-6 gap-y-2 sm:flex sm:w-auto"
                  : "grid grid-cols-2 gap-px md:grid-cols-4"
              }
            >
              {stats.map(([label, value]) => (
                <div
                  className={
                    live
                      ? "flex items-center justify-between gap-2 text-xs"
                      : "bg-panel px-4 py-3 sm:px-6"
                  }
                  key={label}
                >
                  <dt>{label}</dt>
                  <dd className={live ? "text-base font-semibold" : "mt-1 text-2xl font-semibold"}>
                    {value.toLocaleString("en-IN")}
                  </dd>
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
              assignments={data.activeTrips}
              setup={
                firstRun && (
                  <div className="p-5 sm:p-6">
                    <div className="flex items-center gap-2 text-xs leading-none tracking-wider text-muted uppercase">
                      <MapPin size={16} className="text-warning" /> Faridabad, India
                      <span
                        aria-hidden="true"
                        className="ml-2 h-4 flex-1 bg-[radial-gradient(var(--color-muted)_1px,transparent_1px)] bg-size-[5px_5px] mask-l-from-0% opacity-50"
                      />
                    </div>
                    <h2 className="mt-3 text-2xl sm:text-2xl">
                      Fleet <span className="text-warning">operations</span>
                    </h2>
                    <SimulationForm operate={operate} initialName="Faridabad Express" />
                  </div>
                )
              }
            />
            {!firstRun && (
              <details className="group border-y px-4 sm:px-6">
                <summary className="flex list-none items-center gap-2 py-3 text-base">
                  <ChevronDown size={18} className="text-warning group-open:rotate-180" />
                  Operational metrics
                </summary>
                <div className="metric-details mx-auto grid max-w-[1380px] gap-4 pb-5 lg:grid-cols-[1fr_1.7fr_1.4fr]">
                  {groups.map(({ title, Icon, rows }) => (
                    <section key={title} className="rounded-xl border bg-panel px-4">
                      <h3 className="py-3">
                        <Icon />
                        {title}
                      </h3>
                      <dl className={title === "Orders" ? "grid gap-x-6 sm:grid-cols-2" : ""}>
                        {rows.map(([label, value]) => (
                          <div
                            className="flex items-center justify-between gap-3 border-t py-2 first:text-accent"
                            key={label}
                          >
                            <dt>{label}</dt>
                            <dd className="whitespace-nowrap text-base font-semibold">{value}</dd>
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
        {view === "Manage runs" && account?.role === "admin" && (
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
