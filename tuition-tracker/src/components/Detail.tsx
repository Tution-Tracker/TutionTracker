type DetailProps = {
  label: string;
  value: string;
};

export default function Detail({ label, value }: DetailProps) {
  return (
    <div>
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-0.5 text-sm">{value || '—'}</div>
    </div>
  );
}