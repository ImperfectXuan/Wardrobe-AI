export function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <section className="rounded-xl border bg-card px-5 py-4">
      <h2 className="text-sm text-muted-foreground">{label}</h2>
      <p className="mt-2 text-3xl font-semibold tabular-nums">{value}</p>
    </section>
  );
}
