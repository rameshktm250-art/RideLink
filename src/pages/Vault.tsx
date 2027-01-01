import { useEffect, useMemo, useRef, useState } from 'react';
import { useCollection } from '../state/data';
import type { Bike, DocKind, VaultDoc } from '../lib/data/types';
import { DOC_KINDS, expiryState, needsAttention } from '../lib/data/vault';
import { savePhoto, saveRaw, photoUrl, deletePhoto } from '../lib/data/photos';
import { uid } from '../lib/format';
import { Page, PageHeader } from '../components/Header';
import { DragSheet } from '../components/DragSheet';

function FileView({ id }: { id: string }) {
  const [u, setU] = useState<{ url: string; pdf: boolean } | null>(null);
  useEffect(() => { let dead = false; void (async () => {
    const url = await photoUrl(id); if (!url || dead) return;
    const b = await fetch(url).then((r) => r.blob()).catch(() => null);
    if (!dead) setU({ url, pdf: b?.type === 'application/pdf' });
  })(); return () => { dead = true; }; }, [id]);
  if (!u) return <div className="grid h-40 place-items-center text-xs text-muted">Loading…</div>;
  return u.pdf ? <iframe title="PDF" src={u.url} className="h-[60dvh] w-full rounded-xl bg-white" /> : <img src={u.url} alt="Document" className="w-full rounded-xl" />;
}

const chip = (d: VaultDoc) => {
  const s = expiryState(d.expires);
  if (s.status === 'none') return null;
  const txt = s.status === 'expired' ? `Expired ${Math.abs(s.days!)} d ago` : s.status === 'soon' ? `Expires in ${s.days} d` : `Valid · ${new Date(`${d.expires}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}`;
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${s.status === 'expired' ? 'bg-red-500/20 text-red-400' : s.status === 'soon' ? 'bg-amber-500/20 text-amber-400' : 'bg-panel2 text-muted'}`}>{txt}</span>;
};

export default function Vault() {
  const docs = useCollection<VaultDoc>('docs');
  const bikes = useCollection<Bike>('bikes');
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<VaultDoc | null>(null);
  const [kind, setKind] = useState<DocKind>('registration');
  const [expires, setExpires] = useState('');
  const [bikeId, setBikeId] = useState('');
  const [files, setFiles] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const cam = useRef<HTMLInputElement>(null), pick = useRef<HTMLInputElement>(null);
  const list = useMemo(() => [...docs.items].sort((a, b) => (a.expires ?? '9999').localeCompare(b.expires ?? '9999')), [docs.items]);
  const attention = needsAttention(docs.items);
  const label = (k: DocKind) => DOC_KINDS.find((x) => x.k === k)!.label;

  const reset = () => { setAdding(false); setKind('registration'); setExpires(''); setBikeId(''); setFiles([]); };
  const addFiles = async (fl: FileList | null) => {
    if (!fl) return; setBusy(true);
    const ids: string[] = [];
    for (const f of Array.from(fl).slice(0, 6 - files.length)) ids.push(f.type === 'application/pdf' ? await saveRaw(f) : await savePhoto(f, 2400));
    setFiles((p) => [...p, ...ids]); setBusy(false);
  };
  const save = () => { docs.upsert({ id: uid(), kind, title: label(kind), fileIds: files, expires: expires || undefined, bikeId: bikeId || undefined, createdAt: Date.now() }); reset(); };
  const del = (d: VaultDoc) => { if (!confirm(`Delete “${d.title}” from this phone?`)) return; d.fileIds.forEach((f) => void deletePhoto(f)); docs.remove(d.id); setOpen(null); };

  return (
    <>
      <PageHeader title="Document vault" sub="Kept on this phone, works offline" />
      <Page>
        {attention.length > 0 && <div className="card !border-amber-500 p-3 text-sm"><b>{attention.length} document{attention.length > 1 ? 's' : ''} need attention</b><div className="text-xs text-muted">{attention.map((d) => d.title).join(', ')}</div></div>}
        {list.length === 0 && <div className="card p-4 text-sm text-muted">Keep photos or PDFs of your CR, licence, insurance and revenue licence here, ready for a roadside check, with no signal needed. Add the expiry date and the card turns amber 30 days before.</div>}
        {list.map((d) => (
          <button key={d.id} className="card press flex w-full items-center justify-between gap-2 p-3 text-left" onClick={() => setOpen(d)}>
            <span className="min-w-0"><b className="block truncate">{d.title}</b><span className="block truncate text-xs text-muted">{bikes.items.find((b) => b.id === d.bikeId)?.nickname ?? 'All bikes'} · {d.fileIds.length} file{d.fileIds.length === 1 ? '' : 's'}</span></span>
            {chip(d)}
          </button>
        ))}
        <button className="btn btn-primary w-full" onClick={() => setAdding(true)}>+ Add a document</button>
        <p className="px-1 text-xs text-muted">Files stay on this phone only (not uploaded). They are not encrypted and there is no Face ID lock yet, so lock your phone. Expiry alerts show here; the app does not send notifications for them.</p>
      </Page>

      {adding && (
        <DragSheet onClose={reset} label="Add a document">
          <div className="tsheet-title">Add a <b>document</b></div>
          <div className="space-y-3 pb-4">
            <div className="flex flex-wrap gap-2">{DOC_KINDS.map((x) => <button key={x.k} className={`chip ${kind === x.k ? '!border-accent text-accent' : ''}`} onClick={() => setKind(x.k)}>{x.label}</button>)}</div>
            <div className="flex gap-2">
              <button className="btn flex-1" disabled={busy || files.length >= 6} onClick={() => cam.current?.click()}>Take photo</button>
              <button className="btn flex-1" disabled={busy || files.length >= 6} onClick={() => pick.current?.click()}>Photo or PDF</button>
            </div>
            <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void addFiles(e.target.files); e.target.value = ''; }} />
            <input ref={pick} type="file" accept="image/*,application/pdf" multiple hidden onChange={(e) => { void addFiles(e.target.files); e.target.value = ''; }} />
            <div className="text-xs text-muted">{busy ? 'Saving…' : files.length ? `${files.length} file${files.length > 1 ? 's' : ''} added (front and back are fine)` : 'Lay the paper flat in good light, and keep the whole page in the picture.'}</div>
            <label className="block text-xs text-muted">Expiry date (optional)<input className="input mt-1" type="date" value={expires} onChange={(e) => setExpires(e.target.value)} /></label>
            {bikes.items.length > 0 && <label className="block text-xs text-muted">Bike<select className="input mt-1" value={bikeId} onChange={(e) => setBikeId(e.target.value)}><option value="">All bikes</option>{bikes.items.map((b) => <option key={b.id} value={b.id}>{b.nickname}</option>)}</select></label>}
            <button className="btn btn-primary w-full" disabled={!files.length || busy} onClick={save}>Save</button>
          </div>
        </DragSheet>
      )}

      {open && (
        <DragSheet onClose={() => setOpen(null)} label={open.title}>
          <div className="tsheet-title">{open.title} {chip(open)}</div>
          <div className="space-y-3 pb-4">
            {open.fileIds.map((f) => <FileView key={f} id={f} />)}
            <label className="block text-xs text-muted">Expiry date<input className="input mt-1" type="date" value={open.expires ?? ''} onChange={(e) => { const n = { ...open, expires: e.target.value || undefined }; docs.upsert(n); setOpen(n); }} /></label>
            <button className="btn w-full !text-red-400" onClick={() => del(open)}>Delete from this phone</button>
          </div>
        </DragSheet>
      )}
    </>
  );
}
