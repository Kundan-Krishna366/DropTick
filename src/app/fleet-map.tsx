"use client";
import { SearchField } from "./dashboard-ui";
import { X, Layers, LocateFixed, Warehouse } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState, useMemo } from "react";
import {
  closestNode,
  links,
  mainRoads,
  metres,
  nodes,
  roadPath,
  type Coordinate,
} from "@/modules/simulation/roads";
import { localStores } from "@/modules/simulation/geography";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

const riderStates = ["AVAILABLE", "BUSY", "OFFLINE"];
const legend = [
  ["AVAILABLE", "Available"],
  ["BUSY", "Busy"],
  ["OFFLINE", "Offline"],
  ["WAREHOUSE", "Warehouse"],
  ["CUSTOMER", "Customer"],
];

const markerColors: Record<string, string> = {
  AVAILABLE: "bg-[#22a66e]",
  BUSY: "bg-[#f49a25]",
  OFFLINE: "bg-[#82909e]",
  WAREHOUSE: "bg-[#9161e8] rounded-sm",
  CUSTOMER: "bg-[#139fa1] rounded-sm rotate-45",
};
function markerClass(kind: string) {
  return `map-symbol block size-3.5 border-2 border-white shadow-md ${markerColors[kind]} ${riderStates.includes(kind) ? "rounded-full" : ""}`;
}
const badge = "rounded-full bg-ink/5 px-2 py-0.5 text-xs";
const rosterButton =
  "grid w-full justify-stretch gap-1 rounded-none border-0 border-b border-line bg-transparent py-3 text-left text-ink hover:bg-ink/5 aria-pressed:bg-ink/5 aria-pressed:shadow-[inset_3px_0_var(--color-brand)]";

export type Pin = {
  route?: number[];
  trace?: Coordinate[];
  id: string;
  lat: number;
  lng: number;
  name: string;
  status: string;
};
function frameStores(view: L.Map, preview: boolean) {
  const wide = preview && view.getSize().x >= 768;
  view.fitBounds(L.latLngBounds(localStores.map(({ lat, lng }) => L.latLng(lat, lng))), {
    paddingTopLeft: [wide ? 410 : 65, 100],
    paddingBottomRight: [75, 52],
    maxZoom: 16,
    animate: false,
  });
}

function showWarehouses(view: L.Map) {
  for (const store of localStores) {
    const point = L.latLng(store.lat, store.lng);
    const icon = L.divIcon({
      className:
        "rounded-full border-[3px] border-[#25180e] bg-brand shadow-[0_0_0_2px_#ffae79,0_0_0_12px_#ffae7928]",
      iconSize: [18, 18],
    });
    L.marker(point, { icon, title: store.name + " warehouse", alt: store.name + " warehouse" })
      .bindTooltip(store.name, {
        permanent: true,
        direction: "top",
        offset: [0, -15],
        opacity: 1,
        className: "store-label",
      })
      .on("click", () => {
        view.setView(point, 17, { animate: false });
        if (view.getSize().x >= 768) view.panBy([-180, 0], { animate: false });
      })
      .addTo(view);
  }
}

export default function FleetMap({
  pins,
  assignments,
  setup,
}: {
  setup?: ReactNode;
  pins: Pin[];
  assignments: { agentId: string; requestId: string; status: string }[];
}) {
  const preview = Boolean(setup);
  const [streets, setStreets] = useState(true);
  const [tracked, setTracked] = useState("");
  const [query, setQuery] = useState("");
  const [tripLimit, setTripLimit] = useState(40);
  const [limit, setLimit] = useState(50);
  const [viewport, setViewport] = useState(0);
  const couriers = useMemo(() => pins.filter((pin) => riderStates.includes(pin.status)), [pins]);
  const byId = useMemo(() => new Map(pins.map((pin) => [pin.id, pin])), [pins]);
  const visible = couriers.filter((pin) => pin.name.toLowerCase().includes(query.toLowerCase()));
  const selected = couriers.find((pin) => pin.id === tracked);
  const active = assignments.filter((item) => item.status === "ACTIVE");
  const job = active.find((item) => item.agentId === tracked);
  const warehouse = job && pins.find((pin) => pin.id === job.requestId);
  const home = job && pins.find((pin) => pin.id === job.requestId + "-home");
  const lastLeg = useRef("");
  const motions = useRef(
    new Map<string, { to: L.LatLng; start: number; duration: number; points: Coordinate[] }>(),
  );
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const framed = useRef(false);
  useEffect(() => {
    if (!container.current) return;
    const view = L.map(container.current, { zoomControl: false, zoomSnap: 0.5 });
    L.control.zoom({ position: "bottomright" }).addTo(view);
    frameStores(view, preview);
    if (preview) showWarehouses(view);
    const base = L.tileLayer(
      process.env.NEXT_PUBLIC_TILE_URL ?? "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      {
        maxZoom: 19,
        attribution:
          '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
      },
    ).addTo(view);
    base.setOpacity(0.78);
    const surface = L.canvas({ padding: 0.3 });
    const lanes: Coordinate[][] = [];
    const avenues: Coordinate[][] = [];
    links.forEach((neighbors, start) => {
      for (const end of neighbors) {
        if (start > end && links[end].includes(start)) continue;
        const roads = mainRoads.has(start) && mainRoads.has(end) ? avenues : lanes;
        roads.push([nodes[start], nodes[end]]);
      }
    });
    for (const [paths, weight, color] of [
      [lanes, 1, "#9cabbc"],
      [avenues, 2, "#d6c098"],
    ] as const) {
      L.polyline(paths, { renderer: surface, interactive: false, weight, color, opacity: 0.32 }).addTo(
        view,
      );
    }
    view.getPanes().overlayPane.querySelector("canvas")?.classList.add("road-layer");
    L.control.scale({ imperial: false, position: "bottomleft" }).addTo(view);
    map.current = view;
    view.on("moveend", () => setViewport((value) => value + 1));
    const observer = new ResizeObserver(() => {
      view.invalidateSize();
      if (preview) frameStores(view, true);
    });
    observer.observe(container.current);
    return () => {
      observer.disconnect();
      view.remove();
      map.current = null;
    };
  }, [preview]);
  useEffect(() => {
    if (!map.current || preview) return;
    const group = L.layerGroup().addTo(map.current);
    const view = map.current;
    const large = couriers.length > 150;
    const bounds = view.getBounds().pad(0.1);
    const cells = new Map<string, Pin[]>();
    const singles: Pin[] = [];
    const stops = new Set<string>();
    const size = view.getZoom() >= 18 ? 30 : 52;
    for (const pin of pins) {
      const rider = riderStates.includes(pin.status);
      if (pin.id === tracked || pin === warehouse || pin === home) {
        singles.push(pin);
        continue;
      }
      if (!bounds.contains([pin.lat, pin.lng])) continue;
      if (!rider) {
        if (pin.status === "CUSTOMER" && (large || tracked)) continue;
        const key = pin.lat + "," + pin.lng;
        if (!stops.has(key) && (!tracked || !large)) singles.push(pin);
        stops.add(key);
        continue;
      }
      const point = view.project([pin.lat, pin.lng]);
      const width = large ? size : 20;
      const key = Math.floor(point.x / width) + "," + Math.floor(point.y / width);
      const bucket = cells.get(key) ?? [];
      bucket.push(pin);
      cells.set(key, bucket);
    }
    for (const batch of cells.values()) {
      if (batch.length === 1) {
        singles.push(batch[0]);
        continue;
      }
      const center = L.latLngBounds(batch.map((p) => [p.lat, p.lng])).getCenter();
      const busy = batch.filter((p) => p.status === "BUSY").length;
      const title = batch.length + " couriers · " + busy + " busy";
      const cluster = L.marker(center, {
        icon: L.divIcon({
          className:
            "rider-cluster rounded-full border border-cyan-200 bg-[#123d49] text-center text-xs font-semibold leading-[28px] text-white shadow-md",
          html: String(batch.length),
          iconSize: [30, 30],
        }),
        title,
        alt: title,
      }).addTo(group);
      cluster.bindTooltip(title).on("click", () => {
        if (view.getZoom() === view.getMaxZoom()) setTracked(batch[0].id);
        else view.setView(center, Math.min(view.getMaxZoom(), view.getZoom() + 2));
      });
    }
    const visibleIds = new Set(singles.map((pin) => pin.id));
    const now = Number(document.timeline.currentTime);
    const animations: {
      marker: L.Marker;
      start: number;
      duration: number;
      length: number;
      points: Coordinate[];
    }[] = [];
    let selectedRoute: Coordinate[] = [];
    for (const assignment of assignments) {
      const agent = byId.get(assignment.agentId),
        pickup = byId.get(assignment.requestId);
      if (tracked ? assignment.agentId !== tracked : large || !visibleIds.has(assignment.agentId))
        continue;
      if (assignment.status === "ACTIVE" && agent && pickup) {
        const delivering = pickup.status === "IN_PROGRESS";
        const target = delivering ? byId.get(assignment.requestId + "-home") : pickup;
        if (!target) continue;
        const end = closestNode([target.lat, target.lng]);
        const start = closestNode([agent.lat, agent.lng]);
        if (start < 0 || end < 0) continue;
        const current = agent.route?.length && agent.route.at(-1) === end;
        const route = current ? agent.route! : roadPath(start, end);
        const points = route.map((index) => nodes[index]);
        if (current) points.unshift([agent.lat, agent.lng]);
        if (agent.id === tracked) selectedRoute = points;
        if (points.length < 2 || (tracked && agent.id !== tracked)) continue;
        L.polyline(points, { color: "#111827", weight: 8, opacity: 0.8, interactive: false }).addTo(
          group,
        );
        L.polyline(points, { color: delivering ? "#24ecd4" : "#ff982f", weight: 4, opacity: 1 })
          .bindTooltip(delivering ? "Delivering to customer" : "Collecting from warehouse")
          .addTo(group);
      }
    }
    const positions = motions.current;
    for (const id of positions.keys()) if (!visibleIds.has(id)) positions.delete(id);
    const destination = warehouse?.status === "IN_PROGRESS" ? home : warehouse;
    for (const pin of singles) {
      const label = document.createElement("span");
      label.textContent = pin.name + " · " + pin.status;
      const isRider = riderStates.includes(pin.status);
      const kind = isRider || pin.status === "CUSTOMER" ? pin.status : "WAREHOUSE";
      const marker = L.marker([pin.lat, pin.lng], {
        icon: L.divIcon({
          className: "fleet-pin",
          html: '<span class="' + markerClass(kind) + '"></span>',
          iconSize: [14, 14],
        }),
        title: label.textContent,
        zIndexOffset: pin.id === tracked ? 1000 : isRider ? 500 : 0,
        keyboard: isRider,
      }).addTo(group);
      if (isRider) marker.on("click", () => setTracked(pin.id));
      if (pin.id === destination?.id) {
        marker.bindTooltip(pin.status === "CUSTOMER" ? "Delivery" : "Warehouse", {
          permanent: true,
          direction: "top",
          offset: [0, -10],
        });
      } else marker.bindTooltip(label);
      if (pin.id === tracked) marker.getElement()?.classList.add("outline-4", "outline-brand/70");
      const previous = positions.get(pin.id);
      const trace = pin.trace;
      const to = L.latLng(pin.lat, pin.lng);
      if (!previous?.to.equals(to)) {
        const connected = trace && trace.length > 1 && previous?.to.equals(L.latLng(trace[0]));
        const phase = Array.from(pin.id).reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 0) % 1000;
        positions.set(pin.id, {
          to,
          start: now + phase,
          duration: 2400 + phase * 1.5,
          points: connected ? trace : [],
        });
      }
      const motion = positions.get(pin.id)!;
      if (motion.points.length && now < motion.start + motion.duration) {
        const length = motion.points
          .slice(1)
          .reduce((sum, point, i) => sum + metres(motion.points[i], point), 0);
        animations.push({ marker, ...motion, length });
      }
    }
    let frame = 0;
    function animate(now: number) {
      let running = false;
      for (const { marker, start, duration, length, points } of animations) {
        const progress = Math.max(0, Math.min(1, (now - start) / duration));
        if (progress < 1) running = true;
        let distance = progress * length;
        for (let i = 1; i < points.length; i++) {
          const from = points[i - 1],
            to = points[i];
          const segment = metres(from, to);
          if (distance > segment && i < points.length - 1) {
            distance -= segment;
            continue;
          }
          const fraction = segment ? Math.min(1, distance / segment) : 1;
          const position: Coordinate = [
            from[0] + (to[0] - from[0]) * fraction,
            from[1] + (to[1] - from[1]) * fraction,
          ];
          marker.setLatLng(position);

          break;
        }
      }
      if (running) frame = requestAnimationFrame(animate);
    }
    if (animations.length) animate(now);

    const moving = byId.get(tracked);
    const leg = tracked + ":" + destination?.id;
    if (moving && leg !== lastLeg.current) {
      if (destination) {
        map.current.fitBounds(
          [...selectedRoute, [moving.lat, moving.lng], [destination.lat, destination.lng]],
          {
            paddingTopLeft: [48, 85],
            paddingBottomRight: [48, 48],
            maxZoom: 17,
            animate: false,
          },
        );
      } else map.current.setView([moving.lat, moving.lng], 16, { animate: false });
    } else if (!moving && pins.length && !framed.current) {
      map.current.fitBounds(L.latLngBounds(pins.map((p) => [p.lat, p.lng])), {
        padding: [25, 25],
        maxZoom: 15,
      });
      framed.current = true;
    }
    lastLeg.current = leg;
    return () => {
      cancelAnimationFrame(frame);
      group.remove();
    };
  }, [preview, pins, assignments, tracked, warehouse, home, viewport, couriers, byId]);
  return (
    <figure
      className={
        preview
          ? "relative flex flex-1 flex-col bg-panel"
          : `grid overflow-hidden bg-panel md:grid-cols-[clamp(210px,18vw,280px)_minmax(0,1fr)] ${selected ? "min-[72rem]:grid-cols-[210px_minmax(0,1fr)_220px]" : ""}`
      }
    >
      {preview ? (
        <aside className="order-last bg-panel md:absolute md:top-6 md:left-6 md:z-[500] md:w-[352px] md:rounded-xl md:border md:shadow-2xl">
          {setup}
        </aside>
      ) : (
        <aside className="roster flex min-w-0 flex-col gap-3 border-t p-4 md:h-[clamp(350px,calc(100dvh-322px),1200px)] md:border-t-0 md:border-r">
          <h3>
            Couriers <small className={badge}>{couriers.length}</small>
          </h3>
          <SearchField
            label="Search couriers"
            value={query}
            onChange={(value) => {
              setQuery(value);
              setLimit(50);
            }}
          />
          <div className="roster-list min-h-40 flex-1 overflow-auto max-md:max-h-52">
            {visible.slice(0, limit).map((pin) => (
              <button
                className={rosterButton}
                key={pin.id}
                aria-pressed={tracked === pin.id}
                onClick={() => setTracked(pin.id)}
              >
                <b>{pin.name}</b>
                <span
                  className="text-xs font-normal text-muted capitalize before:mr-1.5 before:inline-block before:size-2 before:rounded-full before:bg-slate-400 data-[status=AVAILABLE]:before:bg-emerald-500 data-[status=BUSY]:before:bg-orange-400"
                  data-status={pin.status}
                >
                  {pin.status.toLowerCase()}
                </span>
              </button>
            ))}
            {visible.length > limit && (
              <button className={rosterButton} onClick={() => setLimit(limit + 50)}>
                Show more couriers
              </button>
            )}
            {!visible.length && <p>{query ? "No matching couriers." : "No courier positions yet."}</p>}
          </div>
        </aside>
      )}
      <div
        className={`tracking-canvas relative min-w-0 flex-1 max-md:row-start-1 ${streets ? "street-mode" : ""}`}
      >
        <div
          ref={container}
          className={
            preview
              ? "dispatch-map h-[clamp(310px,36dvh,420px)] md:h-[calc(100dvh-97px)] md:min-h-[540px] lg:h-[calc(100dvh-64px)]"
              : "dispatch-map h-[clamp(320px,44vh,780px)] md:h-[clamp(350px,calc(100dvh-322px),1200px)]"
          }
          aria-label="Live fleet map"
        />
        <div className="absolute top-3 right-2 z-[450] flex max-w-[calc(100%-66px)] flex-wrap justify-end gap-1 [&_button]:border-line [&_button]:bg-panel [&_button]:text-ink [&_button]:shadow-lg max-md:[&_button]:px-1.5 max-md:[&_button]:text-[11px] max-md:[&_svg]:hidden">
          <button aria-pressed={streets} onClick={() => setStreets(!streets)}>
            <Layers size={14} />
            {streets ? "Standard map" : "Street map"}
          </button>
          <button
            onClick={() => {
              setTracked("");
              if (map.current) frameStores(map.current, preview);
            }}
          >
            <Warehouse size={14} />
            {preview ? "All warehouses" : "Stores"}
          </button>
          {!preview && (
            <button
              disabled={!pins.length}
              onClick={() => {
                setTracked("");
                map.current?.fitBounds(L.latLngBounds(pins.map((p) => [p.lat, p.lng])), {
                  padding: [25, 25],
                  maxZoom: 14,
                });
              }}
            >
              <LocateFixed size={14} />
              Fit fleet
            </button>
          )}
        </div>
        {!preview && (
          <div
            className="map-key flex flex-wrap items-center gap-x-4 gap-y-2 border-t p-3 text-xs [&_span]:inline-flex [&_span]:items-center [&_span]:gap-2 [&_span]:whitespace-nowrap"
            aria-label="Map legend"
          >
            {couriers.length > 150 && <span>Select a rider for route and customer</span>}
            {legend.map(([kind, label]) => (
              <span key={kind}>
                <i aria-hidden="true" className={markerClass(kind)} />
                {label}
              </span>
            ))}
            <span>
              <i className="leg-line w-6 border-t-3 border-orange-400" aria-hidden="true" />
              To warehouse
            </span>
            <span>
              <i className="leg-line w-6 border-t-3 border-teal-400" aria-hidden="true" />
              To customer
            </span>
          </div>
        )}
      </div>
      {selected && (
        <aside className="courier-detail min-w-0 border-l p-4 wrap-anywhere max-[72rem]:col-span-full max-[72rem]:border-t max-md:row-start-2 [&_h3]:my-3">
          <button
            className="float-right min-h-6 bg-transparent p-1 text-ink"
            aria-label="Stop following courier"
            onClick={() => setTracked("")}
          >
            <X size={16} />
          </button>
          <small>Following courier</small>
          <h3>{selected.name}</h3>
          <dl className="my-4 grid grid-cols-[1fr_auto] gap-2 border-y py-4 text-[13px]">
            <dt>Status</dt>
            <dd>{selected.status.toLowerCase()}</dd>
            <dt>Latitude</dt>
            <dd>{selected.lat.toFixed(5)}°</dd>
            <dt>Longitude</dt>
            <dd>{selected.lng.toFixed(5)}°</dd>
          </dl>
          {warehouse ? (
            <ol className="trip-stops space-y-4 border-l-2 pl-3 [&_li]:grid [&_li]:gap-1">
              <li>
                <b>{warehouse.status === "IN_PROGRESS" ? "Collected" : "Heading to warehouse"}</b>
                <small>{warehouse.name}</small>
              </li>
              <li>
                <b>{warehouse.status === "IN_PROGRESS" ? "Delivering now" : "Next · Delivery"}</b>
                <small>{home?.name ?? "Customer location unavailable"}</small>
              </li>
            </ol>
          ) : (
            <span>No active pickup</span>
          )}
        </aside>
      )}
      {active.length > 0 && (
        <section className="col-span-full min-w-0 border-t p-4">
          <h3>
            Active trips <small className={badge}>{active.length}</small>
          </h3>
          <div className="mt-3 flex gap-2 overflow-x-auto">
            {active.slice(0, tripLimit).map((item) => {
              const courier = byId.get(item.agentId);
              const delivering = byId.get(item.requestId)?.status === "IN_PROGRESS";
              return (
                <button
                  className="grid min-w-[185px] shrink-0 rounded-lg justify-stretch gap-1 border-line border-l-3 border-l-orange-400 bg-transparent text-left text-ink hover:bg-ink/5 aria-pressed:bg-ink/5 data-[delivering=true]:border-l-teal-400"
                  data-delivering={delivering}
                  key={item.requestId}
                  disabled={!courier}
                  aria-pressed={tracked === item.agentId}
                  onClick={() => setTracked(item.agentId)}
                >
                  <small>
                    {delivering ? "Delivering" : "Collecting"} · {item.requestId.slice(-8)}
                  </small>
                  <b>{courier?.name ?? "Courier assigned"}</b>
                </button>
              );
            })}
            {active.length > tripLimit && (
              <button className="shrink-0" onClick={() => setTripLimit(tripLimit + 40)}>
                More trips
              </button>
            )}
          </div>
        </section>
      )}
    </figure>
  );
}
