"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ShieldAlert } from "lucide-react";

export default function DisasterBanner() {
  const [alert, setAlert] = useState(null);

  useEffect(() => {
    let alive = true;
    const poll = async () => {
      try {
        const res = await fetch("/api/disaster/active", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (!alive) return;
        setAlert(data.active && data.events?.[0] ? data.events[0] : null);
      } catch {
        // Ignore transient network errors; keep polling.
      }
    };
    poll();
    const timer = setInterval(poll, 15000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  if (!alert) return null;

  return (
    <div className="bg-red-600 text-white px-4 py-2 text-xs sm:text-sm font-semibold">
      <div className="container mx-auto flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>
            DISASTER MODE ACTIVE: {alert.title} ({alert.distance_km} km away · {alert.radius_km} km zone)
          </span>
        </div>
        <Link
          href="/disaster/respond"
          className="rounded-lg bg-white text-red-700 hover:bg-red-50 px-3 py-1 text-xs font-bold"
        >
          Open Emergency Console →
        </Link>
      </div>
    </div>
  );
}
