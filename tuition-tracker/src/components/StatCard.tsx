type StatCardProps = {
  label: string;
  value: string;
  sub: string;
  color?: string;
};

export default function StatCard({ label, value, sub, color }: StatCardProps) {
  return (
    <div className="card">
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-1 text-2xl font-bold" style={color ? { color } : undefined}>
        {value}
      </div>
      <div className="mt-0.5 text-xs text-muted">{sub}</div>
    </div>
  );
}