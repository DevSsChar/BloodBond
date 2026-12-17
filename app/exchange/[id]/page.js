"use client"
import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import ProtectedRoute from '@/components/ProtectedRoute';

const card = 'bg-[var(--card-background)] border border-[var(--border-color)] rounded-lg p-4 mb-4';
const button = 'px-4 py-2 bg-[#ef4444] text-white rounded-lg text-sm hover:bg-[#ef4444]/90 disabled:opacity-50';
const plain = 'px-4 py-2 border border-[var(--border-color)] rounded-lg text-sm text-[var(--text-primary)] disabled:opacity-50';
const input = 'w-full px-3 py-2 border border-[var(--border-color)] rounded bg-transparent text-[var(--text-primary)]';
const muted = 'text-sm text-[var(--text-secondary)]';
const strong = 'font-semibold text-[var(--text-primary)]';
const when = (d) => new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
const label = (s) => s.replaceAll('_', ' ');

const WAITING = {
  requested: 'Waiting for the sender to approve.',
  approved: 'Waiting for the sender to pack the units.',
  packed: 'Waiting for pickup.',
  in_transit: 'Waiting for the receiver to confirm arrival.'
};

function Party({ title, details }) {
  return (
    <div>
      <p className={muted}>{title}</p>
      <p className={strong}>{details?.name}</p>
      <p className={muted}>{details?.address}</p>
      <p className={muted}>{details?.contact_number}</p>
    </div>
  );
}

function Actions({ transfer, busy, act }) {
  const { status, side, resolution } = transfer;
  const [units, setUnits] = useState(transfer.units_approved ?? transfer.units_requested);
  const [bags, setBags] = useState('');
  const [interstate, setInterstate] = useState(false);
  const [reason, setReason] = useState('');
  const sender = side === 'sender';
  const cancel = ['requested', 'approved', 'packed'].includes(status) && (
    <button className={plain} disabled={busy}
      onClick={() => window.confirm('Cancel this transfer?') && act({ action: 'cancel' })}>Cancel transfer</button>
  );

  let main = null;
  if (status === 'requested' && sender) {
    main = (
      <form className="space-y-3" onSubmit={(e) => {
        e.preventDefault();
        act({ action: 'approve', units_approved: units, bag_numbers: bags.split(/[\n,]+/).map((v) => v.trim()).filter(Boolean), interstate });
      }}>
        <label className={`${muted} block`}>Units to send
          <input type="number" min="1" max={transfer.units_requested} required value={units} onChange={(e) => setUnits(e.target.value)} className={input} />
        </label>
        <label className={`${muted} block`}>Bag numbers, one per line
          <textarea required rows={3} value={bags} onChange={(e) => setBags(e.target.value)} className={input} />
        </label>
        <label className={`${muted} flex items-center gap-2`}>
          <input type="checkbox" checked={interstate} onChange={(e) => setInterstate(e.target.checked)} />
          The receiver is in another state
        </label>
        <div className="flex gap-2">
          <button className={button} disabled={busy}>Approve</button>
          <button type="button" className={plain} disabled={busy} onClick={() => act({ action: 'decline' })}>Decline</button>
        </div>
      </form>
    );
  } else if (status === 'approved' && sender) {
    main = <button className={button} disabled={busy} onClick={() => act({ action: 'pack' })}>Mark packed</button>;
  } else if (status === 'packed' && sender) {
    main = <button className={button} disabled={busy} onClick={() => act({ action: 'pickup' })}>Mark picked up</button>;
  } else if (side === 'receiver' && (status === 'in_transit' || (status === 'received' && !transfer.stocked))) {
    main = (
      <div className="space-y-3">
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); act({ action: 'receive', units_received: units }); }}>
          <label className={`${muted} block`}>Units received in good condition
            <input type="number" min="1" max={transfer.units_approved} required value={units} onChange={(e) => setUnits(e.target.value)} className={input} />
          </label>
          <button className={button} disabled={busy}>Mark received</button>
        </form>
        {status === 'in_transit' && (
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); act({ action: 'refuse', note: reason }); }}>
            <input required placeholder="Reason for refusing" value={reason} onChange={(e) => setReason(e.target.value)} className={input} />
            <button className={plain} disabled={busy}>Refuse</button>
          </form>
        )}
      </div>
    );
  } else if (status === 'refused' && sender && !resolution) {
    main = (
      <div className="flex gap-2">
        <button className={button} disabled={busy} onClick={() => act({ action: 'return_to_stock' })}>Return to stock</button>
        <button className={plain} disabled={busy}
          onClick={() => window.confirm('Discard these units?') && act({ action: 'discard' })}>Discard</button>
      </div>
    );
  }

  const waiting = !main && WAITING[status];
  if (!main && !cancel && !waiting) return null;
  return (
    <div className={card}>
      <h2 className={`${strong} mb-3`}>Next step</h2>
      {main}
      {waiting && <p className={muted}>{waiting}</p>}
      {cancel && <div className="mt-3">{cancel}</div>}
    </div>
  );
}

function Transfer() {
  const { id } = useParams();
  const [transfer, setTransfer] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/exchange/transfers/${id}`);
    const json = await res.json().catch(() => ({}));
    if (res.ok) setTransfer(json.transfer);
    else setError(json.error || 'Could not load the transfer');
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const act = async (body) => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(`/api/exchange/transfers/${id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
      });
      const json = await res.json();
      if (res.ok) setTransfer(json.transfer);
      else {
        setError(json.error);
        await load();
      }
    } catch {
      setError('Could not reach the server. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--background)] py-8">
      <div className="container mx-auto px-4 max-w-2xl">
        <Link href="/exchange" className={muted}>← Back to the exchange</Link>
        {error && <p role="alert" className="my-3 text-[#ef4444]">{error}</p>}
        {transfer && (
          <>
            <h1 className="text-2xl font-bold text-[var(--text-primary)] my-4">
              {transfer.blood_type} · {transfer.units_approved ?? transfer.units_requested} unit(s) · {label(transfer.status)}
            </h1>
            <div className={`${card} grid gap-4 sm:grid-cols-2`}>
              <Party title="From" details={transfer.from_details} />
              <Party title="To" details={transfer.to_details} />
              <p className={muted}>Expires {when(transfer.expiry_date)}</p>
              {transfer.units_received != null && <p className={muted}>Received: {transfer.units_received} of {transfer.units_approved}</p>}
              {transfer.bag_numbers.length > 0 && <p className={`${muted} sm:col-span-2`}>Bags: {transfer.bag_numbers.join(', ')}</p>}
              {transfer.resolution && <p className={muted}>Refused units were {transfer.resolution}.</p>}
            </div>
            <Actions key={transfer.status} transfer={transfer} busy={busy} act={act} />
            <div className={card}>
              <h2 className={`${strong} mb-2`}>History</h2>
              {transfer.history.map((h, i) => (
                <p key={i} className={muted}>{when(h.at)} · {label(h.status)}{h.note && ` · ${h.note}`}</p>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function TransferPage() {
  return (
    <ProtectedRoute allowedRoles={['bloodbank_admin', 'hospital']}>
      <Transfer />
    </ProtectedRoute>
  );
}
