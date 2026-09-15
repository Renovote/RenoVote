import type { Control } from "react-hook-form";
import { FormControl, FormField, FormItem, FormLabel } from "@/components/ui/form";
import { Switch } from "@/components/ui/switch";
import type { AddressFormValues } from "./addressForm";

const fields = [
  ["showNamePublic", "Property name"],
  ["showStreetPublic", "Street address"],
  ["showCityPublic", "City"],
  ["showStatePublic", "State or region"],
  ["showZipCodePublic", "ZIP or postal code"],
  ["showCountryPublic", "Country"],
] as const;

export function AddressDisclosureFields({ control }: { control: Control<AddressFormValues> }) {
  return (
    <fieldset className="flex flex-col gap-3 rounded-lg border p-4">
      <legend className="px-1 text-sm font-medium">Public location details</legend>
      <p className="text-sm text-muted-foreground">Choose which parts appear publicly when this property is shared.</p>
      {fields.map(([name, label]) => (
        <FormField key={name} control={control} name={name} render={({ field }) => (
          <FormItem className="flex items-center justify-between gap-4">
            <FormLabel>{label}</FormLabel>
            <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} aria-label={`Show ${label.toLowerCase()} publicly`} /></FormControl>
          </FormItem>
        )} />
      ))}
    </fieldset>
  );
}
