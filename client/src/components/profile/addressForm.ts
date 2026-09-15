import { z } from "zod";
import type { Address } from "@contracts/models";

export const addressFormSchema = z.object({
  name: z.string().trim().min(1, "Name is required"),
  street: z.string().trim().min(1, "Street is required"),
  city: z.string().trim().min(1, "City is required"),
  state: z
    .string()
    .optional()
    .transform((value) => value?.trim() ?? ""),
  zipCode: z
    .string()
    .optional()
    .transform((value) => value?.trim() ?? ""),
  country: z.string().trim().min(1, "Country is required"),
  isPublic: z.coerce.boolean(),
  showNamePublic: z.coerce.boolean(),
  showStreetPublic: z.coerce.boolean(),
  showCityPublic: z.coerce.boolean(),
  showStatePublic: z.coerce.boolean(),
  showZipCodePublic: z.coerce.boolean(),
  showCountryPublic: z.coerce.boolean(),
  isDefault: z.coerce.boolean(),
});

export type AddressFormValues = z.infer<typeof addressFormSchema>;

export const EMPTY_FORM_VALUES: AddressFormValues = {
  name: "",
  street: "",
  city: "",
  state: "",
  zipCode: "",
  country: "United States",
  isDefault: false,
  isPublic: false,
  showNamePublic: true,
  showStreetPublic: false,
  showCityPublic: true,
  showStatePublic: true,
  showZipCodePublic: false,
  showCountryPublic: false,
};

export const mapAddressToFormValues = (address: Address): AddressFormValues => ({
  name: address.name ?? "",
  street: address.street ?? "",
  city: address.city ?? "",
  state: address.state ?? "",
  zipCode: address.zipCode ?? "",
  country: address.country ?? "United States",
  isDefault: Boolean(address.isDefault),
  isPublic: Boolean(address.isPublic),
  showNamePublic: address.showNamePublic ?? true,
  showStreetPublic: address.showStreetPublic ?? false,
  showCityPublic: address.showCityPublic ?? true,
  showStatePublic: address.showStatePublic ?? true,
  showZipCodePublic: address.showZipCodePublic ?? false,
  showCountryPublic: address.showCountryPublic ?? false,
});
