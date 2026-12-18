import { useState } from "react";
import { Package } from "lucide-react";
import { DataTable, SearchField, sectionTools } from "./dashboard-ui";
import { stages, type DashboardData, type Operate } from "./dashboard";

export default function OrderQueue({
  data,
  operate,
  readOnly,
}: {
  data: DashboardData;
  operate: Operate;
  readOnly: boolean;
}) {
  const [orderQuery, setOrderQuery] = useState("");
  const [stage, setStage] = useState("");
  const query = orderQuery.trim().toLowerCase().replace(/^#/, "");
  const ordersShown = data.requests.filter(
    (r) =>
      (!stage || r.status === stage) &&
      [r.id, r.storeName, r.deliveryAddress].some((value) => value?.toLowerCase().includes(query)),
  );

  const agents = new Map(data.agents.map((agent) => [agent.id, agent.name]));
  const assignments = new Map(
    data.assignments.filter((item) => item.status === "ACTIVE").map((item) => [item.requestId, item]),
  );
  return (
    <section className="my-5 overflow-hidden rounded-xl border bg-panel">
      <div className={sectionTools}>
        <div className="mr-auto">
          <h3>
            <Package size={18} /> Order queue
          </h3>
          <small>
            {ordersShown.length} of {data.requests.length} recent orders
          </small>
        </div>
        <SearchField
          label="Search orders"
          placeholder="Order, store or address"
          value={orderQuery}
          onChange={setOrderQuery}
        />
        <select
          aria-label="Filter orders by stage"
          value={stage}
          onChange={(e) => setStage(e.target.value)}
        >
          <option value="">All stages</option>
          {Object.entries(stages).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <DataTable>
        <thead>
          <tr>
            {["Order", "Store", "Stage", "Rider", "Next action"].map((label) => (
              <th key={label}>{label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ordersShown.map((request) => {
            const assignment = assignments.get(request.id);
            const rider = assignment && agents.get(assignment.agentId);
            const update = (status: string) =>
              operate("requests/" + request.id + "/status", "PATCH", { status });
            const finish = (status: string) =>
              assignment && operate("assignments/" + assignment.id, "PATCH", { status });
            return (
              <tr key={request.id}>
                <td>#{request.id.slice(-8)}</td>
                <td data-label="Store">{request.storeName ?? "Manual pickup"}</td>
                <td data-label="Stage">
                  <span
                    className="rounded-full bg-ink/5 px-2 py-1 text-xs text-warning data-[status=COMPLETED]:text-accent data-[status=IN_PROGRESS]:text-accent data-[status=CANCELLED]:text-muted"
                    data-status={request.status}
                  >
                    {stages[request.status]}
                  </span>
                </td>
                <td data-label="Rider">{rider ?? (assignment ? "Assigned" : "—")}</td>
                <td>
                  {!readOnly && (
                    <div className="flex flex-wrap items-center gap-3 [&_summary]:text-muted [&_details_button]:border-line [&_details_button]:bg-canvas [&_details_button]:text-ink">
                      {request.status === "PACKING" && (
                        <button onClick={() => update("PENDING")}>Mark packed</button>
                      )}
                      {request.status === "PENDING" && (
                        <button onClick={() => operate("dispatch", "POST", { requestId: request.id })}>
                          Assign rider
                        </button>
                      )}
                      {request.status === "ASSIGNED" && request.storeName && (
                        <button onClick={() => update("IN_PROGRESS")}>Confirm pickup</button>
                      )}
                      {assignment && (!request.storeName || request.status === "IN_PROGRESS") && (
                        <button onClick={() => finish("COMPLETED")}>Mark delivered</button>
                      )}
                      {(assignment || request.status === "PACKING") && (
                        <details>
                          <summary aria-label="More order actions">More</summary>
                          {assignment && (
                            <button onClick={() => finish("FAILED")}>Report failure</button>
                          )}
                          <button
                            onClick={() => {
                              if (window.confirm("Cancel this order?")) {
                                if (assignment) void finish("CANCELLED");
                                else void update("CANCELLED");
                              }
                            }}
                          >
                            Cancel order
                          </button>
                        </details>
                      )}
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </DataTable>
      {!ordersShown.length && (
        <p className="p-8 text-center">
          {stage || query
            ? "No matching orders. Try another stage or search."
            : "Orders will appear here as they arrive."}
        </p>
      )}
    </section>
  );
}
