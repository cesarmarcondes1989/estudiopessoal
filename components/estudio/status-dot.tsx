export function StatusDot({ status }: { status: string }) {
  const color =
    status === "done" ? "bg-emerald-500" : status === "failed" ? "bg-red-500" : status === "cancelled" ? "bg-slate-400" : "bg-sky-500 animate-pulse";
  return <span className={`mr-1 inline-block h-2 w-2 rounded-full ${color}`} />;
}
