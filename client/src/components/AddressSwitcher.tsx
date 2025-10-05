import { useQuery } from "@tanstack/react-query";
import type { Address } from "@shared/schema";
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
import { useState, useEffect } from "react";

export function AddressSwitcher() {
  const { toast } = useToast();
  const [selectedAddressId, setSelectedAddressId] = useState<string>("");

  const { data: addresses, isLoading } = useQuery<Address[]>({
    queryKey: ["/api/addresses"],
  });

  useEffect(() => {
    if (addresses && addresses.length > 0) {
      const defaultAddress = addresses.find(addr => addr.isDefault);
      if (defaultAddress) {
        setSelectedAddressId(defaultAddress.id);
      } else if (!selectedAddressId) {
        setSelectedAddressId(addresses[0].id);
      }
    }
  }, [addresses]);

  const handleAddressChange = async (addressId: string) => {
    setSelectedAddressId(addressId);
    try {
      await apiRequest("POST", `/api/addresses/${addressId}/set-default`);
      queryClient.invalidateQueries({ queryKey: ["/api/addresses"] });
    } catch (error) {
      toast({ title: "Failed to switch address", variant: "destructive" });
    }
  };

  if (isLoading || !addresses || addresses.length === 0) {
    return null;
  }

  const selectedAddress = addresses.find(addr => addr.id === selectedAddressId);

  return (
    <Select value={selectedAddressId} onValueChange={handleAddressChange}>
      <SelectTrigger className="w-[240px]" data-testid="select-address-switcher">
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4" />
          <SelectValue>
            {selectedAddress ? (
              <span className="truncate">{selectedAddress.name}</span>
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
