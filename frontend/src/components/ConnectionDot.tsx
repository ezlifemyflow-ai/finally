import type { ConnectionStatus } from "@/context/PriceStreamContext";

const LABEL: Record<ConnectionStatus, string> = {
  connected: "Live",
  reconnecting: "Reconnecting",
  disconnected: "Offline",
};

const DOT_CLASS: Record<ConnectionStatus, string> = {
  connected: "bg-signal-up",
  reconnecting: "bg-accent-yellow animate-pulse-dot",
  disconnected: "bg-signal-down",
};

export function ConnectionDot({ status }: { status: ConnectionStatus }) {
  return (
    <div
      className="flex items-center gap-2"
      role="status"
      aria-label={`Market data connection: ${LABEL[status]}`}
    >
      <span className={`h-2 w-2 rounded-full ${DOT_CLASS[status]}`} aria-hidden />
      <span className="text-xs font-medium uppercase tracking-wider text-ink-dim">
        {LABEL[status]}
      </span>
    </div>
  );
}
