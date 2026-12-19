import EligibilityCheck from "@/components/EligibilityCheck";

export const metadata = { title: "Check Eligibility | BloodBond" };

// Public: no login. For visitors the checking runs in the browser and nothing is sent to the server.
export default function EligibilityPage() {
  return <EligibilityCheck />;
}
