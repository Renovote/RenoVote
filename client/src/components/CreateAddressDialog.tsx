import { useState, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { useAddress } from "@/contexts/AddressContext";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { Address, InsertAddress } from "@contracts/models";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  addressFormSchema,
  EMPTY_FORM_VALUES,
  type AddressFormValues,
} from "@/components/profile/addressForm";
import { AddressDisclosureFields } from "@/components/profile/AddressDisclosureFields";

interface CreateAddressDialogProps {
  trigger?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function CreateAddressDialog({ trigger, open, onOpenChange }: CreateAddressDialogProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const { setCurrentAddressId } = useAddress();
  const [internalOpen, setInternalOpen] = useState(false);

  const dialogOpen = open ?? internalOpen;
  const setDialogOpen = (next: boolean) => {
    if (open === undefined) {
      setInternalOpen(next);
    }
    onOpenChange?.(next);
    if (!next) {
      form.reset(EMPTY_FORM_VALUES);
    }
  };

  const form = useForm<AddressFormValues>({
    resolver: zodResolver(addressFormSchema),
    defaultValues: EMPTY_FORM_VALUES,
  });

  const createAddressMutation = useMutation({
    mutationFn: async (data: InsertAddress) => {
      const response = await apiRequest("POST", "/api/addresses", data);
      return (await response.json()) as Address;
    },
    onSuccess: (address) => {
      queryClient.invalidateQueries({ queryKey: ["/api/addresses"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
      setCurrentAddressId(address.id);
      toast({ title: "Address added successfully" });
      setDialogOpen(false);
      form.reset(EMPTY_FORM_VALUES);
    },
    onError: () => {
      toast({ title: "Failed to add address", variant: "destructive" });
    },
  });

  const handleSubmit = (values: AddressFormValues) => {
    if (!user?.id) {
      toast({ title: "User session missing", variant: "destructive" });
      return;
    }

    const payload: InsertAddress = {
      ...values,
      userId: user.id,
    };

    createAddressMutation.mutate(payload);
  };

  return (
    <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add New Address</DialogTitle>
          <DialogDescription>
            Save an address so you can attach projects and floorplans to it.
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Name</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="Home, Office, etc."
                      {...field}
                      data-testid="input-dialog-address-name"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="street"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Street Address</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="123 Main St"
                      {...field}
                      data-testid="input-dialog-address-street"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="city"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>City</FormLabel>
                    <FormControl>
                      <Input placeholder="City" {...field} data-testid="input-dialog-address-city" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="state"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>State</FormLabel>
                    <FormControl>
                      <Input placeholder="State" {...field} data-testid="input-dialog-address-state" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="zipCode"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>ZIP Code</FormLabel>
                    <FormControl>
                      <Input placeholder="12345" {...field} data-testid="input-dialog-address-zip" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="country"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Country</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="Country"
                        {...field}
                        data-testid="input-dialog-address-country"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            <FormField
              control={form.control}
              name="isPublic"
              render={({ field }) => (
                <FormItem className="flex items-center justify-between rounded-lg border p-4">
                  <div className="space-y-0.5">
                    <FormLabel className="text-base">Public Address</FormLabel>
                    <p className="text-sm text-muted-foreground">
                      Make this address visible on your public projects.
                    </p>
                  </div>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={field.onChange}
                      data-testid="switch-dialog-address-public"
                    />
                  </FormControl>
                </FormItem>
              )}
            />
            <AddressDisclosureFields control={form.control} />
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
                data-testid="button-cancel-dialog-address"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={createAddressMutation.isPending}
                data-testid="button-save-dialog-address"
              >
                {createAddressMutation.isPending ? "Saving..." : "Save"}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
