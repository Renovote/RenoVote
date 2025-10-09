import { createContext, useContext, useState, useEffect, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Address } from "@shared/drizzle-schema";

interface AddressContextType {
  currentAddressId: string | null;
  setCurrentAddressId: (id: string) => void;
  currentAddress: Address | undefined;
  addresses: Address[] | undefined;
  isLoading: boolean;
}

const AddressContext = createContext<AddressContextType | undefined>(undefined);

export function AddressProvider({ children }: { children: ReactNode }) {
  const [currentAddressId, setCurrentAddressId] = useState<string | null>(null);

  const { data: addresses, isLoading } = useQuery<Address[]>({
    queryKey: ["/api/addresses"],
  });

  useEffect(() => {
    if (addresses && addresses.length > 0 && !currentAddressId) {
      const defaultAddress = addresses.find(addr => addr.isDefault);
      if (defaultAddress) {
        setCurrentAddressId(defaultAddress.id);
      } else {
        setCurrentAddressId(addresses[0].id);
      }
    }
  }, [addresses, currentAddressId]);

  const currentAddress = addresses?.find(addr => addr.id === currentAddressId);

  return (
    <AddressContext.Provider
      value={{
        currentAddressId,
        setCurrentAddressId,
        currentAddress,
        addresses,
        isLoading,
      }}
    >
      {children}
    </AddressContext.Provider>
  );
}

export function useAddress() {
  const context = useContext(AddressContext);
  if (!context) {
    throw new Error("useAddress must be used within AddressProvider");
  }
  return context;
}
