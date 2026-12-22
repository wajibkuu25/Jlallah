import { memo, useState } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { ZoomIn } from 'lucide-react';
import { mediaUrl } from '../lib/api';
import { cx } from '../lib/util';
import { Modal } from './ui';

/** Teks biasa dengan rumus LaTeX di antara $...$ atau $$...$$. HTML dari pengguna tidak pernah dirender. */
export const Rich = memo(function Rich({ text, className }: { text: string; className?: string }) {
  const parts = text.split(/(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g);
  return (
    <div className={cx('font-soal whitespace-pre-wrap break-words', className)}>
      {parts.map((p, i) => {
        if (i % 2 === 0) return p;
        const block = p.startsWith('$$');
        return <span key={i} dangerouslySetInnerHTML={{ __html: katex.renderToString(p.slice(block ? 2 : 1, block ? -2 : -1), { displayMode: block, throwOnError: false, trust: false, maxExpand: 200 }) }} />;
      })}
    </div>
  );
});

export function Gambar({ id, alt, small, pick }: { id: string; alt: string; small?: boolean; /** Ketuk gambar memilih jawaban; hanya ikon yang memperbesar. */ pick?: boolean }) {
  const [open, setOpen] = useState(false);
  const zoom = (e: React.MouseEvent) => { e.preventDefault(); e.stopPropagation(); setOpen(true); };
  return (
    <>
      {pick ? (
        <span className="relative inline-block max-w-full rounded border border-line bg-white p-1.5 pr-14 align-top">
          <img src={mediaUrl(id)} alt={alt} className="max-h-24 max-w-full object-contain" />
          <button type="button" onClick={zoom} aria-label={`Perbesar ${alt}`} className="absolute bottom-1 right-1 grid size-10 place-items-center rounded bg-navy/85 text-white"><ZoomIn className="size-5" /></button>
        </span>
      ) : (
        <button type="button" onClick={zoom} aria-label={`Perbesar ${alt}`} className="relative inline-block max-w-full rounded border border-line bg-white p-1.5 align-top hover:border-navy">
          <img src={mediaUrl(id)} alt={alt} className={cx('max-w-full object-contain', small ? 'max-h-24' : 'max-h-80')} />
          <span className="absolute bottom-1 right-1 rounded bg-navy/85 p-1 text-white"><ZoomIn className="size-3.5" /></span>
        </button>
      )}
      {open && <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}><Modal wide title={alt} onClose={() => setOpen(false)}><img src={mediaUrl(id)} alt={alt} className="mx-auto w-full max-w-3xl object-contain" /></Modal></span>}
    </>
  );
}
