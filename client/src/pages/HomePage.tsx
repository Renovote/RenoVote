import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PublicAddressCard } from "@/components/PublicAddressCard";
import { PublicFooter } from "@/components/PublicFooter";
import type { PublicAddress } from "@contracts/public-addresses";
import LoginPage from "@/pages/LoginPage";
import { PublicHeader } from "@/components/PublicHeader";

export default function HomePage() {
  const [, navigate] = useLocation();
  const { user } = useAuth();
  const { data: addresses, isLoading, isError, refetch } = useQuery<PublicAddress[]>({ queryKey: ["/api/public-addresses"] });
  return (
    <div className="min-h-screen bg-background">
      <PublicHeader />
      <main id="public-projects" className="max-w-7xl mx-auto mt-16 px-4 py-8 sm:px-6 sm:py-12" aria-label="Public renovation addresses">
        {isLoading ? <Skeleton className="h-96 w-full rounded-xl" />
          : isError ? <div role="alert" className="flex flex-col items-center gap-4 py-12"><p>Unable to load public renovations.</p><Button variant="outline" onClick={() => refetch()}>Try again</Button></div>
          : addresses?.length ? <div className="public-address-grid">{addresses.map(address => <PublicAddressCard key={address.id} address={address} />)}</div>
          : user ? <div className="flex flex-col items-center gap-4 py-12"><p>No public projects available yet.</p><Button onClick={() => navigate("/dashboard")}>Go to dashboard</Button></div>
          : <LoginPage embedded />}
      </main>
      <PublicFooter />
    </div>
  );
}
