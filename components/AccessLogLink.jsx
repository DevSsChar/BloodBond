"use client";
import Link from "next/link";
import { useConsentConfig } from "@/components/ConsentPanel";

/** Link to the organisation's own access log. Renders nothing while the consent feature is off. */
export default function AccessLogLink() {
  const config = useConsentConfig();
  if (!config.enabled) return null;
  return (
    <p className="mt-2 text-sm">
      <Link href="/access-log" className="text-[#ef4444] underline">Donor access log</Link>
    </p>
  );
}
