"use client"
import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeftRight } from 'lucide-react';
import ProtectedRoute from '@/components/ProtectedRoute';

const card = 'bg-[var(--card-background)] border border-[var(--border-color)] rounded-lg p-4';
const button = 'px-3 py-2 bg-[#ef4444] text-white rounded-lg text-sm hover:bg-[#ef4444]/90 disabled:opacity-50';
const input = 'w-20 px-2 py-1 border border-[var(--border-color)] rounded bg-transparent text-[var(--text-primary)]';
const muted = 'text-sm text-[var(--text-secondary)]';
const when = (d) => new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
const label = (s) => s.replaceAll('_', ' ');

function UnitsAction({ max, text, busy, onSubmit, defaultMax = false }) {
  const [units, setUnits] = useState(defaultMax ? max : 1);
  return (
    <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); onSubmit(units); }}>
      <input type="number" min="1" max={max} required value={units} aria-label="Units"
        onChange={(e) => setUnits(e.target.value)} className={input} />
      <button className={button} disabled={busy}>{text}</button>
    </form>
  );
}

function Section({ title, empty, items, children }) {
  return (
    <section className="mb-8">
      <h2 className="text-xl font-semibold text-[var(--text-primary)] mb-3">{title}</h2>
      {items.length ? <div className="grid gap-3 md:grid-cols-2">{items.map(children)}</div> : <p className={muted}>{empty}</p>}
    </section>
  );
}

function Exchange() {
  const [data, setData] = useState(null);
  const [transfers, setTransfers] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [a, b] = await Promise.all([fetch('/api/exchange/listings'), fetch('/api/exchange/transfers')]);
      const listings = await a.json();
      if (!a.ok) throw new Error(a.status === 404 ? 'The exchange is not switched on.' : listings.error);
      setData(listings);
      setTransfers((await b.json()).transfers || []);
    } catch (err) {
      setError(err.message || 'Could not load the exchange');
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const send = async (url, method, body, done) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setNotice(done);
      await load();
    } catch (err) {
      setError(err.message || 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  const isBank = data?.role === 'bloodbank_admin';
  const incoming = transfers.filter((t) => t.side === 'receiver');
  const outgoing = transfers.filter((t) => t.side === 'sender');

  const transferCard = (t) => (
    <Link key={t._id} href={`/exchange/${t._id}`} className={`${card} block hover:border-[#ef4444]`}>
      <p className="font-semibold text-[var(--text-primary)]">
        {t.blood_type} · {t.units_approved ?? t.units_requested} unit(s) · {label(t.status)}
      </p>
      <p className={muted}>{t.side === 'sender' ? `To ${t.to_details?.name}` : `From ${t.from_details?.name}`}</p>
      <p className={muted}>Expires {when(t.expiry_date)}</p>
    </Link>
  );

  return (
    <div className="min-h-screen bg-[var(--background)] py-8">
      <div className="container mx-auto px-4 max-w-5xl">
        <div className="flex items-center gap-2 mb-1">
          <ArrowLeftRight className="h-7 w-7 text-[#ef4444]" />
          <h1 className="text-3xl font-bold text-[var(--text-primary)]">Near-expiry exchange</h1>
        </div>
        <p className={`${muted} mb-6`}>Pass on units before they expire.</p>
        {error && <p role="alert" className="mb-4 text-[#ef4444]">{error}</p>}
        {notice && <p role="status" className="mb-4 text-green-600">{notice}</p>}
        {!data && !error && <p className={muted}>Loading…</p>}

        {data && (
          <>
            {isBank && (
              <Section title="Your units expiring within 7 days" items={data.lots} empty="Nothing to list.">
                {(lot) => (
                  <div key={lot._id} className={card}>
                    <p className="font-semibold text-[var(--text-primary)]">{lot.blood_type} · {lot.units_available} unit(s)</p>
                    <p className={`${muted} mb-2`}>Expires {when(lot.expiry_date)}</p>
                    <UnitsAction max={lot.units_available} defaultMax text="List" busy={busy}
                      onSubmit={(units) => send('/api/exchange/listings', 'POST', { lot_id: lot._id, units }, 'Units listed.')} />
                  </div>
                )}
              </Section>
            )}
            {isBank && (
              <Section title="Your listings" items={data.mine} empty="You have no open listings.">
                {(l) => (
                  <div key={l._id} className={card}>
                    <p className="font-semibold text-[var(--text-primary)]">{l.blood_type} · {l.units} unit(s)</p>
                    <p className={`${muted} mb-2`}>Expires {when(l.expiry_date)}</p>
                    <button className={button} disabled={busy}
                      onClick={() => send('/api/exchange/listings', 'PATCH', { listing_id: l._id }, 'Listing withdrawn.')}>
                      Withdraw
                    </button>
                  </div>
                )}
              </Section>
            )}

            <Section title="Available from other blood banks" items={data.available} empty="Nothing is listed right now.">
              {(l) => (
                <div key={l._id} className={card}>
                  <p className="font-semibold text-[var(--text-primary)]">{l.blood_type} · {l.units} unit(s)</p>
                  <p className={muted}>{l.bank.name}{l.distance_km != null && ` · ${l.distance_km} km`}</p>
                  <p className={`${muted} mb-2`}>Expires {when(l.expiry_date)}</p>
                  <UnitsAction max={l.units} text="Request" busy={busy}
                    onSubmit={(units) => send('/api/exchange/transfers', 'POST', { listing_id: l._id, units }, 'Request sent.')} />
                </div>
              )}
            </Section>

            {isBank && (
              <Section title="Outgoing transfers" items={outgoing} empty="No outgoing transfers.">{transferCard}</Section>
            )}
            <Section title="Incoming transfers" items={incoming} empty="No incoming transfers.">{transferCard}</Section>
          </>
        )}
      </div>
    </div>
  );
}

export default function ExchangePage() {
  return (
    <ProtectedRoute allowedRoles={['bloodbank_admin', 'hospital']}>
      <Exchange />
    </ProtectedRoute>
  );
}
