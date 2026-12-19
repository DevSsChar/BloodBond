"use client";
import Link from "next/link";
import { ClipboardList } from "lucide-react";
import { useConsentConfig } from "@/components/ConsentPanel";

/** Button to the organisation's own access log. Renders nothing while the consent feature is off. */
export default function AccessLogLink() {
  const config = useConsentConfig();
  if (!config.enabled) return null;
  return (
    <Link
      href="/access-log"
      className="mt-4 inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border-2 border-[#ef4444] text-[#ef4444] font-semibold hover:bg-[#ef4444] hover:text-white transition-colors"
    >
      <ClipboardList className="h-5 w-5" aria-hidden="true" />
      Donor access log
    </Link>
  );
}
