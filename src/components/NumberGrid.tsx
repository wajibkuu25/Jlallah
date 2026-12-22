import { cx } from '../lib/util';
export interface Cell { answered: boolean; flagged: boolean }
/** Biru: aktif. Kuning: ditandai. Hijau: sudah dijawab. Abu-abu: belum dijawab. */
export function NumberGrid({ items, active, onPick, offset = 0, small }: { items: Cell[]; active: number; onPick?: (i: number) => void; offset?: number; small?: boolean }) {
  return (
    <div className={cx('flex flex-wrap', small ? 'gap-1.5' : 'gap-2')}>{items.map((c, i) => {
      const n = i + offset, on = n === active;
      const cls = cx('angka relative grid place-items-center rounded font-bold', small ? 'size-9 text-sm' : 'size-10 text-[15px]', on ? 'bg-biru text-white' : c.flagged ? 'bg-kuning text-navy-3' : c.answered ? 'bg-hijau text-white' : 'bg-kosong text-ink');
      const label = `Soal ${n + 1}, ${c.answered ? 'sudah dijawab' : 'belum dijawab'}${c.flagged ? ', ditandai' : ''}`;
      // Titik kecil: soal bertanda yang sudah dijawab tetap bisa dibedakan.
      const dot = c.flagged && c.answered && !on && <span className="absolute right-1 top-1 size-1.5 rounded-full bg-hijau" />;
      return onPick ? <button key={n} type="button" aria-label={label} aria-current={on || undefined} onClick={() => onPick(n)} className={cls}>{n + 1}{dot}</button> : <span key={n} className={cls}>{n + 1}{dot}</span>;
    })}</div>
  );
}
export const Legend = () => (
  <ul className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm text-soft">{[['bg-kosong', 'Belum dijawab'], ['bg-hijau', 'Sudah dijawab'], ['bg-kuning', 'Ditandai'], ['bg-biru', 'Sedang dibuka']].map(([c, l]) => <li key={l} className="flex items-center gap-2"><span className={cx('size-4 shrink-0 rounded-sm', c)} />{l}</li>)}</ul>
);
