import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { CreateAddressDialog } from "@/components/CreateAddressDialog";
import { MapPin, Plus } from "lucide-react";
import { queryClient } from "@/lib/queryClient";
import { useAddress } from "@/contexts/AddressContext";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  SelectSeparator,
} from "@/components/ui/select";

const ADD_ADDRESS_VALUE = "__add_address__";

export function AddressSwitcher() {
  const { currentAddressId, setCurrentAddressId, currentAddress, addresses, isLoading } = useAddress();
  const [createDialogOpen, setCreateDialogOpen] = useState(false);

  const handleAddressChange = (addressId: string) => {
    if (addressId === ADD_ADDRESS_VALUE) {
      setCreateDialogOpen(true);
      return;
    }
    setCurrentAddressId(addressId);
    queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
  };

  const openCreateDialog = () => setCreateDialogOpen(true);

  if (isLoading) {
    return (
      <>
        <div className="flex items-center gap-2 shrink-0">
          <Skeleton className="h-9 w-[min(42vw,240px)]" />
          <Button variant="outline" size="sm" onClick={openCreateDialog} data-testid="button-open-add-address">
            <Plus className="mr-2 h-4 w-4" />
            Add
          </Button>
        </div>
        <CreateAddressDialog open={createDialogOpen} onOpenChange={setCreateDialogOpen} />
      </>
    );
  }

  if (!addresses || addresses.length === 0 || !currentAddressId) {
    return (
      <>
        <Button variant="outline" size="sm" onClick={openCreateDialog} data-testid="button-open-add-address">
          <Plus className="mr-2 h-4 w-4" />
          Add Address
        </Button>
        <CreateAddressDialog open={createDialogOpen} onOpenChange={setCreateDialogOpen} />
      </>
    );
  }

  return (
    <>
      <div className="flex items-center gap-2 shrink-0 max-w-full">
        <Select value={currentAddressId} onValueChange={handleAddressChange}>
          <SelectTrigger
            className="w-[min(42vw,240px)] min-w-0 max-w-sm"
            aria-label="Address"
            data-testid="select-address-switcher"
          >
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
            <SelectSeparator />
            <SelectItem value={ADD_ADDRESS_VALUE} data-testid="option-address-add-new">
              <div className="flex items-center gap-2 text-primary">
                <Plus className="h-3 w-3" />
                <span>Add Address</span>
              </div>
            </SelectItem>
          </SelectContent>
        </Select>
      </div>
      <CreateAddressDialog open={createDialogOpen} onOpenChange={setCreateDialogOpen} />
    </>
  );
}
