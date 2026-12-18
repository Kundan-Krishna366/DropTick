import { useEffect, useRef, useState } from "react";
import { ArrowRightLeft, X } from "lucide-react";
import type { RescuePlan } from "@/modules/dispatch/rescue";
import { secondaryButton } from "./dashboard-ui";

function duration(seconds: number) {
  return seconds < 60 ? seconds + " sec" : Math.floor(seconds / 60) + " min " + (seconds % 60) + " sec";
}

export default function PickupRescue({
  id,
  onClose,
  onSuccess,
}: {
  id: string;
  onClose: () => void;
  onSuccess: (message: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [plan, setPlan] = useState<RescuePlan>();
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const url = "/api/v1/assignments/" + encodeURIComponent(id) + "/rescue";

  useEffect(() => {
    dialog.current?.showModal();
    const controller = new AbortController();
    async function compare() {
      try {
        const response = await fetch(url, { signal: controller.signal });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error.message);
        setPlan(result.data);
      } catch (issue) {
        if (!controller.signal.aborted) setError((issue as Error).message);
      }
    }
    void compare();
    return () => controller.abort();
  }, [url]);

  async function switchRider() {
    if (!plan?.backup || saving) return;
    setSaving(true);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ backupId: plan.backup.id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error.message);
      onSuccess(
        "Pickup reassigned to " +
          result.data.rider +
          " · Estimated saving " +
          duration(result.data.saved),
      );
    } catch (issue) {
      setError((issue as Error).message);
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="rescue-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!saving) onClose();
      }}
      className="m-auto w-[min(92vw,460px)] rounded-2xl border bg-panel p-5 text-ink shadow-xl backdrop:bg-black/70"
    >
      <header className="mb-4 flex items-center justify-between">
        <h3 id="rescue-title">
          <ArrowRightLeft />
          Pickup rescue
        </h3>
        <button
          aria-label="Close comparison"
          className={secondaryButton}
          disabled={saving}
          onClick={onClose}
        >
          <X size={16} />
        </button>
      </header>
      {error ? (
        <p role="alert">{error}</p>
      ) : !plan ? (
        <p role="status">Comparing street routes…</p>
      ) : (
        <>
          <p>
            #{plan.requestId.slice(-8)} · {plan.store} warehouse
          </p>
          <dl className="my-4 divide-y divide-line rounded-xl bg-canvas px-4">
            {[plan.current, plan.backup].map(
              (rider, index) =>
                rider && (
                  <div key={rider.id} className="flex items-center justify-between gap-4 py-3">
                    <div>
                      <dt className="text-xs">{index ? "Fastest backup" : "Current rider"}</dt>
                      <dd className="font-medium">{rider.name}</dd>
                    </div>
                    <dd className="shrink-0 text-right">
                      {duration(rider.seconds)}
                      <small className="block">{rider.metres} m</small>
                    </dd>
                  </div>
                ),
            )}
          </dl>
          <strong className="text-accent">
            {plan.recommended
              ? "Estimated pickup saving · " + duration(plan.saved)
              : plan.backup
                ? "Keep the current rider. A switch would save less than a minute."
                : "No available backup with a mapped route nearby."}
          </strong>
          <p className="mt-2 text-xs leading-relaxed">
            Compared {plan.compared} backup routes using recorded positions and {plan.speed} km/h.
            Estimates exclude live traffic.
          </p>
          <footer className="mt-5 flex flex-wrap justify-end gap-2">
            <button disabled={saving} className={secondaryButton} onClick={onClose}>
              {plan.recommended ? "Keep rider" : "Close"}
            </button>
            {plan.recommended && (
              <button disabled={saving} onClick={switchRider}>
                {saving ? "Switching…" : "Confirm switch"}
              </button>
            )}
          </footer>
        </>
      )}
    </dialog>
  );
}
