"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

function bankColor(bank) {
  if (!bank.summary?.length) return "#6b7280";
  if (bank.summary.some((s) => s.usable === 0)) return "#dc2626";
  if (bank.summary.some((s) => s.usable <= 2)) return "#d97706";
  return "#059669";
}

export default function DisasterMap({ event, banks = [], requests = [], allocations = [] }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const lat = event?.center?.lat ?? 9.9816;
    const lng = event?.center?.lng ?? 76.2999;

    const map = L.map(containerRef.current).setView([lat, lng], 10);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 18
    }).addTo(map);

    mapRef.current = map;
    layerRef.current = L.layerGroup().addTo(map);

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerRef.current;
    if (!map || !group || !event?.center) return;

    group.clearLayers();
    const { lat, lng } = event.center;
    const radiusMeters = (event.radius_km || 50) * 1000;

    // Event radius circle + center marker
    L.circle([lat, lng], {
      radius: radiusMeters,
      color: "#dc2626",
      weight: 2,
      dashArray: "6 6",
      fillColor: "#ef4444",
      fillOpacity: 0.08
    }).addTo(group);

    L.circleMarker([lat, lng], {
      radius: 8,
      color: "#991b1b",
      fillColor: "#dc2626",
      fillOpacity: 1
    })
      .bindPopup(`<strong>${event.title}</strong><br/>Radius: ${event.radius_km} km<br/>Injured est.: ${event.estimated_injured || 0}`)
      .addTo(group);

    const bankCoords = new Map();
    for (const b of banks) {
      if (!Number.isFinite(b.latitude) || !Number.isFinite(b.longitude)) continue;
      bankCoords.set(String(b._id), [b.latitude, b.longitude]);
      const stockLines = (b.summary || [])
        .map((s) => `${s.blood_type}: ${s.total} total (${s.usable} usable, floor ${s.floor})`)
        .join("<br/>") || "No unexpired stock";

      L.circleMarker([b.latitude, b.longitude], {
        radius: 9,
        color: "#111827",
        weight: 1.5,
        fillColor: bankColor(b),
        fillOpacity: 0.9
      })
        .bindPopup(`<strong>${b.name}</strong> (${b.distance_km} km)<br/>${stockLines}`)
        .addTo(group);
    }

    const reqCoords = new Map();
    for (const r of requests) {
      if (!Number.isFinite(r.location?.lat) || !Number.isFinite(r.location?.lng)) continue;
      reqCoords.set(String(r._id), [r.location.lat, r.location.lng]);
      const itemsText = (r.items || [])
        .map((i) => `${i.units_requested} ${i.blood_type} ${i.component.toUpperCase()}`)
        .join(", ");

      L.circleMarker([r.location.lat, r.location.lng], {
        radius: 8,
        color: "#1d4ed8",
        weight: 2,
        fillColor: "#60a5fa",
        fillOpacity: 0.9
      })
        .bindPopup(`<strong>${r.hospital_name}</strong><br/>Score: ${r.priority_score} · ${r.urgency}<br/>${itemsText}`)
        .addTo(group);
    }

    // Transit / approved allocation lines
    for (const a of allocations) {
      if (!["approved", "dispatched", "delivered"].includes(a.status)) continue;
      const from = bankCoords.get(String(a.from_bank_id));
      const to = reqCoords.get(String(a.request_id));
      if (!from || !to) continue;

      const color = a.status === "delivered" ? "#059669" : a.status === "dispatched" ? "#2563eb" : "#d97706";
      const bags = a.bag_numbers?.length ? `<br/>Bags: ${a.bag_numbers.join(", ")}` : "";
      L.polyline([from, to], {
        color,
        weight: a.status === "dispatched" ? 4 : 2.5,
        dashArray: a.status === "dispatched" ? "8 6" : null,
        opacity: 0.85
      })
        .bindPopup(`<strong>${a.from_bank_name} → ${a.to_hospital_name}</strong><br/>${a.units} ${a.blood_type} ${a.component.toUpperCase()} (${a.status})${bags}`)
        .addTo(group);
    }

    map.setView([lat, lng], 10);
  }, [event, banks, requests, allocations]);

  return (
    <div
      ref={containerRef}
      className="w-full h-[360px] rounded-xl border border-gray-200 dark:border-gray-800 z-0 overflow-hidden"
    />
  );
}
