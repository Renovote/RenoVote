import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MapPin } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAddress } from "@/contexts/AddressContext";

export function AddressSwitcher() {
  const { toast } = useToast();
  const { currentAddressId, setCurrentAddressId, currentAddress, addresses, isLoading } = useAddress();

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
    <Select value={currentAddressId} onValueChange={handleAddressChange}>
      <SelectTrigger className="w-[240px]" data-testid="select-address-switcher">
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4" />
          <SelectValue>
            {currentAddress ? (
              <span className="truncate">{currentAddress.name}</span>
            ) : (
              "Select address"
            )}
          </SelectValue>
        </div>
      </SelectTrigger>
      <SelectContent>
        {addresses.map((address) => (
          <SelectItem key={address.id} value={address.id} data-testid={`option-address-${address.id}`}>
            <div className="flex flex-col">
              <span className="font-medium">{address.name}</span>
              <span className="text-xs text-muted-foreground">
                {address.city}, {address.state}
              </span>
            </div>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
