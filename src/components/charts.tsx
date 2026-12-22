import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { day, pct } from '../lib/util';

const axis = { tick: { fill: '#55637d', fontSize: 12 }, axisLine: { stroke: '#d3dcea' }, tickLine: false } as const;
const tip = { contentStyle: { border: '1px solid #d3dcea', borderRadius: 6, fontSize: 14, color: '#1b2a44' }, cursor: { fill: '#f2f5fa', stroke: '#d3dcea' } };

export function TrendChart({ data }: { data: { created_at: string; title: string; total_score: number; max_score: number }[] }) {
  const d = data.map((x, i) => ({ i: i + 1, tgl: day(x.created_at), judul: x.title, persen: x.max_score > 0 ? Math.max(0, Math.round((x.total_score / x.max_score) * 100)) : 0 }));
  return (
    <div className="h-64" role="img" aria-label={`Grafik perkembangan nilai dari ${d.length} pengerjaan terakhir`}>
      <ResponsiveContainer width="100%" height="100%"><LineChart data={d} margin={{ top: 8, right: 12, left: -4, bottom: 0 }}>
        <CartesianGrid stroke="#e7ecf4" vertical={false} /><XAxis dataKey="i" {...axis} tickFormatter={(i) => d[i - 1]?.tgl ?? ''} minTickGap={24} /><YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} {...axis} tickFormatter={(v) => `${v}%`} width={56} />
        <Tooltip {...tip} labelFormatter={(_, p) => { const x = p?.[0]?.payload; return x ? `${x.judul}, ${x.tgl}` : ''; }} formatter={(v) => [`${v}%`, 'Nilai']} />
        <Line dataKey="persen" stroke="#1c64d9" strokeWidth={2.5} dot={{ r: 4, fill: '#1c64d9', strokeWidth: 0 }} isAnimationActive={false} />
      </LineChart></ResponsiveContainer>
    </div>
  );
}
export function UsageChart({ data }: { data: { day: string; attempts: number }[] }) {
  return (
    <div className="h-56" role="img" aria-label="Grafik jumlah pengerjaan per hari selama 30 hari">
      <ResponsiveContainer width="100%" height="100%"><BarChart data={data} margin={{ top: 8, right: 4, left: -22, bottom: 0 }}>
        <CartesianGrid stroke="#e7ecf4" vertical={false} /><XAxis dataKey="day" {...axis} tickFormatter={day} minTickGap={28} /><YAxis allowDecimals={false} {...axis} width={56} />
        <Tooltip {...tip} labelFormatter={(l) => day(String(l))} formatter={(v) => [v as number, 'Pengerjaan']} /><Bar dataKey="attempts" fill="#1c64d9" radius={[3, 3, 0, 0]} maxBarSize={22} isAnimationActive={false} />
      </BarChart></ResponsiveContainer>
    </div>
  );
}
/** Batang perolehan nilai; penanda oranye menunjukkan ambang batas. */
export function RateBars({ items }: { items: { label: string; rate: number; note?: string; mark?: number | null }[] }) {
  return (
    <ul className="space-y-4">{items.map((x) => (
      <li key={x.label}>
        <div className="mb-1.5 flex justify-between gap-3 text-[15px]"><span className="font-semibold text-navy">{x.label}</span><span className="angka text-soft">{x.note ?? pct(x.rate)}</span></div>
        <div className="relative h-3 rounded-sm bg-kosong/70"><div className="h-full rounded-sm bg-biru" style={{ width: `${Math.min(100, Math.max(0, x.rate * 100))}%` }} />{x.mark != null && <span title="Ambang batas" className="absolute -top-1 h-5 w-[3px] bg-oranye" style={{ left: `${Math.min(100, x.mark * 100)}%` }} />}</div>
      </li>))}</ul>
  );
}
