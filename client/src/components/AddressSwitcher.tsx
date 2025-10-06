import { Button } from "@/components/ui/button";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAddress } from "@/contexts/AddressContext";

export function AddressSwitcher() {
  const { toast } = useToast();
  const { currentAddressId, setCurrentAddressId, addresses, isLoading } = useAddress();

  const handleAddressChange = async (addressId: string) => {
    setCurrentAddressId(addressId);
    try {
      await apiRequest("POST", `/api/addresses/${addressId}/set-default`);
      queryClient.invalidateQueries({ queryKey: ["/api/addresses"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
    } catch (error) {
      toast({ title: "Failed to switch address", variant: "destructive" });
    }
  };

  if (isLoading || !addresses || addresses.length === 0 || !currentAddressId) {
    return null;
  }

  return (
    <div className="flex gap-2 flex-wrap">
      {addresses.map((address) => {
        const isCurrent = address.id === currentAddressId;
        return (
          <Button
            key={address.id}
            variant={isCurrent ? "default" : "outline"}
            size="sm"
            onClick={() => !isCurrent && handleAddressChange(address.id)}
            disabled={isCurrent}
            data-testid={`button-address-switch-${address.id}`}
          >
            {isCurrent ? "Current" : "Switch"}
          </Button>
        );
      })}
    </div>
  );
}
