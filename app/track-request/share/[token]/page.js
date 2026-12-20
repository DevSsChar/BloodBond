"use client";
import React, { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { RefreshCw, XCircle } from "lucide-react";
import RequestProgressCard from "@/components/RequestProgressCard";

export default function SharedRequestPage() {
  const { token } = useParams();
  const [request, setRequest] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");

  const load = async () => {
    try {
      const res = await fetch(`/api/requests/share/${encodeURIComponent(token)}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Share link is invalid or expired");
      setRequest(data.request);
      setErrorMsg("");
    } catch (err) {
      setRequest(null);
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!token) return;
    load();
    const timer = setInterval(load, 60000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  return (
    <div className="min-h-screen bg-[var(--background)] py-10 px-4">
      <div className="max-w-xl mx-auto space-y-4">
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold text-[var(--text-primary)]">Shared Request Update</h1>
          <button
            type="button"
            onClick={load}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-color)] text-xs text-[var(--text-primary)] hover:bg-gray-50 dark:hover:bg-gray-800"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>

        {loading && (
          <div className="bg-[var(--card-background)] rounded-xl border border-[var(--border-color)] p-8 text-center text-sm text-[var(--text-secondary)]">
            Loading latest status...
          </div>
        )}

        {!loading && errorMsg && (
          <div className="bg-[var(--card-background)] rounded-xl border border-[var(--border-color)] p-8 text-center space-y-2">
            <XCircle className="w-10 h-10 text-gray-400 mx-auto" />
            <p className="font-semibold text-[var(--text-primary)]">Link unavailable</p>
            <p className="text-sm text-[var(--text-secondary)]">{errorMsg}</p>
          </div>
        )}

        {!loading && request && <RequestProgressCard request={request} allowShare={false} />}

        <p className="text-xs text-center text-[var(--text-secondary)]">
          Personal details are hidden on shared links. Updates refresh automatically every minute.
        </p>
      </div>
    </div>
  );
}
