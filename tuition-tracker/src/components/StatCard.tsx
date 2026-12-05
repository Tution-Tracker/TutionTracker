// A small summary card: a label, a big value and a short note underneath.
// Used on the student profile page (Attendance, Classes, Fees, Exam average).
// Props: the things the parent page passes in to this card
type StatCardProps = {
  // Small heading at the top, e.g. "Attendance"
  label: string;
  // The big number or text, e.g. "92%"
  value: string;
  // Short note under the value, e.g. "Across all classes"
  sub: string;
  // Optional colour for the value (the default text colour is used if not given)
  color?: string;
};

export default function StatCard({ label, value, sub, color }: StatCardProps) {
  return (
    <div className="card">
      <div className="text-xs text-muted">{label}</div>
      {/* Value: only gets a custom colour if one was passed in */}
      <div className="mt-1 text-2xl font-bold" style={color ? { color } : undefined}>
        {value}
      </div>
      {/* Note under the value */}
      <div className="mt-0.5 text-xs text-muted">{sub}</div>
    </div>
  );
}