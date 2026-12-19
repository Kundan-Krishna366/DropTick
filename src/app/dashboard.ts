import type { FormEvent } from "react";
export type Operate = (path: string, method: string, body: unknown) => Promise<void>;
export type SimulationRun = {
  id: string;
  fleetId: string;
  config: { name: string; agents: number; requestsPerMinute: number };
  state: string;
};
export type Account = { role: string; fleets: { id: string; name: string; simulated: boolean }[] };
export type Count = { status: string; _count: number };
export type DashboardData = {
  fleets: { id: string; name: string }[];
  agents: {
    id: string;
    name: string;
    status: string;
    currentLatitude: number | null;
    currentLongitude: number | null;
    timestamp?: string;
    route?: number[];
    trace?: [number, number][];
  }[];
  requests: {
    assignments: {id:string;agent:{name:string}}[];
    id: string;
    deliveryAddress: string | null;
    storeName: string | null;
    customerLatitude: number | null;
    customerLongitude: number | null;
    status: string;
    pickupLatitude: number | null;
    pickupLongitude: number | null;
  }[];
  activeTrips: {
    agentId: string;
    requestId: string;
    status: string;
    request: Omit<DashboardData["requests"][number], "assignments">;
  }[];
  counts: Count[];
  requestCounts: Count[];
  assignmentCounts: Count[];
  averageKm: number | null;
  performance: { meanWaitSeconds: number | null; requestsLastMinute: number };
};
export const stages: Record<string, string> = {
  PACKING: "Packing",
  PENDING: "Ready for pickup",
  ASSIGNING: "Finding rider",
  ASSIGNED: "Rider assigned",
  IN_PROGRESS: "Out for delivery",
  COMPLETED: "Delivered",
  CANCELLED: "Cancelled",
};
export function form(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
}
