import { z } from "zod";
import type { Address } from "@shared/drizzle-schema";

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
});
