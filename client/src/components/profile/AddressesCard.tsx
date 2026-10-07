import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { Address, InsertAddress, User } from "@contracts/models";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { MapPin, Plus, Pencil, Trash2, Star, Globe, Lock, Archive, ArchiveRestore } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Skeleton } from "@/components/ui/skeleton";
import { useAddress } from "@/contexts/AddressContext";
import type { SubmitHandler } from "react-hook-form";
import {
  addressFormSchema,
  EMPTY_FORM_VALUES,
  mapAddressToFormValues,
  type AddressFormValues,
} from "@/components/profile/addressForm";
import { AddressDisclosureFields } from "@/components/profile/AddressDisclosureFields";

interface AddressesCardProps {
  user: User;
}

export function AddressesCard({ user }: AddressesCardProps) {
  const { toast } = useToast();
  const { currentAddressId, setCurrentAddressId } = useAddress();

  const [addressDialogOpen, setAddressDialogOpen] = useState(false);
  const [editingAddress, setEditingAddress] = useState<Address | null>(null);
  const [deleteAddressId, setDeleteAddressId] = useState<string | null>(null);

  const { data: addresses, isLoading: loadingAddresses } = useQuery<Address[]>({
    queryKey: ["/api/addresses"],
    enabled: Boolean(user),
  });

  const addressForm = useForm<AddressFormValues>({
    resolver: zodResolver(addressFormSchema),
    defaultValues: EMPTY_FORM_VALUES,
  });

  const createAddressMutation = useMutation({
    mutationFn: async (data: InsertAddress) => {
      const response = await apiRequest("POST", "/api/addresses", data);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/addresses"] });
      toast({ title: "Address added successfully" });
      setAddressDialogOpen(false);
      addressForm.reset(EMPTY_FORM_VALUES);
    },
    onError: () => {
      toast({ title: "Failed to add address", variant: "destructive" });
    },
  });

  const updateAddressMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<InsertAddress> }) => {
      const response = await apiRequest("PATCH", `/api/addresses/${id}`, data);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/addresses"] });
      toast({ title: "Address updated successfully" });
      setAddressDialogOpen(false);
      setEditingAddress(null);
      addressForm.reset(EMPTY_FORM_VALUES);
    },
    onError: () => {
      toast({ title: "Failed to update address", variant: "destructive" });
    },
  });

  const deleteAddressMutation = useMutation({
    mutationFn: async (id: string) => {
      const response = await apiRequest("DELETE", `/api/addresses/${id}`);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/addresses"] });
      toast({ title: "Address deleted successfully" });
      setDeleteAddressId(null);
    },
    onError: () => {
      toast({ title: "Failed to delete address", variant: "destructive" });
    },
  });

  const setDefaultAddressMutation = useMutation({
    mutationFn: async (id: string) => {
      const response = await apiRequest("POST", `/api/addresses/${id}/set-default`);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/addresses"] });
      toast({ title: "Default address updated" });
    },
    onError: () => {
      toast({ title: "Failed to set default address", variant: "destructive" });
    },
  });

  const archiveAddressMutation = useMutation({
    mutationFn: async ({ id, archived }: { id: string; archived: boolean }) => {
      const response = await apiRequest("POST", `/api/addresses/${id}/${archived ? "archive" : "unarchive"}`);
      return response.json();
    },
    onSuccess: (_data, { archived }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/addresses"] });
      queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
      toast({ title: archived ? "Address archived" : "Address restored" });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to update address", description: error.message, variant: "destructive" });
    },
  });

  const openCreateDialog = () => {
    setEditingAddress(null);
    addressForm.reset(EMPTY_FORM_VALUES);
    setAddressDialogOpen(true);
  };

  const openEditDialog = (address: Address) => {
    setEditingAddress(address);
    addressForm.reset(mapAddressToFormValues(address));
    setAddressDialogOpen(true);
  };

  const handleAddressSubmit: SubmitHandler<AddressFormValues> = (values) => {
    if (!user?.id) {
      toast({ title: "User session missing", variant: "destructive" });
      return;
    }

    if (editingAddress) {
      console.log("Address form submit payload", {
        intent: "update",
        id: editingAddress.id,
        data: values,
      });
      updateAddressMutation.mutate({ id: editingAddress.id, data: values });
      return;
    }

    const createPayload: InsertAddress = {
      ...values,
      userId: user.id,
    };

    console.log("Address form submit payload", {
      intent: "create",
      data: createPayload,
    });

    createAddressMutation.mutate(createPayload);
  };

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div className="flex-1">
              <CardTitle>Addresses</CardTitle>
              <CardDescription>Manage your saved addresses</CardDescription>
            </div>
            <Dialog open={addressDialogOpen} onOpenChange={setAddressDialogOpen} key={editingAddress?.id || "new"}>
              <DialogTrigger asChild>
                <Button onClick={openCreateDialog} data-testid="button-add-address">
                  <Plus className="h-4 w-4 mr-2" />
                  Add Address
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>{editingAddress ? "Edit Address" : "Add New Address"}</DialogTitle>
                  <DialogDescription>
                    {editingAddress ? "Update your address information" : "Add a new address to your profile"}
                  </DialogDescription>
                </DialogHeader>
                <Form {...addressForm} key={editingAddress?.id || "new"}>
                  <form onSubmit={addressForm.handleSubmit(handleAddressSubmit)} className="space-y-4">
                    <FormField
                      control={addressForm.control}
                      name="name"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Name</FormLabel>
                          <FormControl>
                            <Input placeholder="Home, Office, etc." {...field} data-testid="input-address-name" />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={addressForm.control}
                      name="street"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Street Address</FormLabel>
                          <FormControl>
                            <Input placeholder="123 Main St" {...field} data-testid="input-address-street" />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <FormField
                        control={addressForm.control}
                        name="city"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>City</FormLabel>
                            <FormControl>
                              <Input placeholder="City" {...field} data-testid="input-address-city" />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={addressForm.control}
                        name="state"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>State</FormLabel>
                            <FormControl>
                              <Input placeholder="State" {...field} data-testid="input-address-state" />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <FormField
                        control={addressForm.control}
                        name="zipCode"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>ZIP Code</FormLabel>
                            <FormControl>
                              <Input placeholder="12345" {...field} data-testid="input-address-zip" />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={addressForm.control}
                        name="country"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Country</FormLabel>
                            <FormControl>
                              <Input placeholder="Country" {...field} data-testid="input-address-country" />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                    <FormField
                      control={addressForm.control}
                      name="isPublic"
                      render={({ field }) => (
                        <FormItem className="flex items-center justify-between rounded-lg border p-4">
                          <div className="space-y-0.5">
                            <FormLabel className="text-base">Public Address</FormLabel>
                            <p className="text-sm text-muted-foreground">
                              Make this address visible on your public projects
                            </p>
                          </div>
                          <FormControl>
                            <Switch
                              checked={field.value}
                              onCheckedChange={field.onChange}
                              data-testid="switch-address-public"
                            />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    <AddressDisclosureFields control={addressForm.control} />
                    <div className="flex gap-2">
                      <Button
                        type="submit"
                        disabled={createAddressMutation.isPending || updateAddressMutation.isPending}
                        data-testid="button-save-address"
                      >
                        {(createAddressMutation.isPending || updateAddressMutation.isPending) ? "Saving..." : "Save"}
                      </Button>
                    </div>
                  </form>
                </Form>
              </DialogContent>
            </Dialog>
          </div>
        </CardHeader>
        <CardContent>
          {loadingAddresses ? (
            <div className="space-y-3">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : !addresses || addresses.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <MapPin className="h-12 w-12 mx-auto mb-2 opacity-50" />
              <p data-testid="text-no-addresses">No addresses saved yet</p>
            </div>
          ) : (
            <div className="space-y-3">
              {addresses.map((address) => (
                <Card key={address.id} className="relative" data-testid={`card-address-${address.id}`}>
                  <CardContent className="p-4">
                    <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <MapPin className="h-5 w-5 mt-0.5 text-muted-foreground" />
                        <div className="flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="font-semibold" data-testid={`text-address-name-${address.id}`}>
                              {address.name}
                            </h4>
                            {!!address.isDefault && (
                              <Badge variant="default" className="gap-1" data-testid={`badge-default-${address.id}`}>
                                <Star className="h-3 w-3" />
                                Default
                              </Badge>
                            )}
                            {!!address.isArchived && (
                              <Badge variant="outline" data-testid={`badge-archived-${address.id}`}>
                                Archived
                              </Badge>
                            )}
                            <Badge
                              variant={address.isPublic ? "default" : "secondary"}
                              className="gap-1"
                              data-testid={`badge-visibility-${address.id}`}
                            >
                              {address.isPublic ? (
                                <>
                                  <Globe className="h-3 w-3" />
                                  Public
                                </>
                              ) : (
                                <>
                                  <Lock className="h-3 w-3" />
                                  Private
                                </>
                              )}
                            </Badge>
                          </div>
                          <p className="text-sm text-muted-foreground" data-testid={`text-address-street-${address.id}`}>
                            {address.street}
                          </p>
                          <p
                            className="text-sm text-muted-foreground"
                            data-testid={`text-address-location-${address.id}`}
                          >
                            {address.city}, {address.state} {address.zipCode}
                          </p>
                          <p
                            className="text-sm text-muted-foreground"
                            data-testid={`text-address-country-${address.id}`}
                          >
                            {address.country}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {!address.isDefault && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setDefaultAddressMutation.mutate(address.id)}
                            data-testid={`button-set-default-${address.id}`}
                          >
                            Set Default
                          </Button>
                        )}
                        {currentAddressId === address.id ? (
                          <Button variant="secondary" size="sm" disabled data-testid={`button-current-${address.id}`}>
                            Current
                          </Button>
                        ) : (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setCurrentAddressId(address.id);
                              queryClient.invalidateQueries({ queryKey: ["/api/projects"] });
                            }}
                            data-testid={`button-switch-${address.id}`}
                          >
                            Switch
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          size="icon"
                          onClick={() => openEditDialog(address)}
                          disabled={address.isArchived}
                          data-testid={`button-edit-address-${address.id}`}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="outline"
                          size="icon"
                          aria-label={address.isArchived ? `Unarchive ${address.name}` : `Archive ${address.name}`}
                          disabled={archiveAddressMutation.isPending}
                          onClick={() => archiveAddressMutation.mutate({ id: address.id, archived: !address.isArchived })}
                          data-testid={`button-archive-address-${address.id}`}
                        >
                          {address.isArchived ? <ArchiveRestore className="h-4 w-4" /> : <Archive className="h-4 w-4" />}
                        </Button>
                        <Button
                          variant="outline"
                          size="icon"
                          onClick={() => setDeleteAddressId(address.id)}
                          data-testid={`button-delete-address-${address.id}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={deleteAddressId !== null} onOpenChange={(open) => !open && setDeleteAddressId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Address</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete this address? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-delete">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteAddressId && deleteAddressMutation.mutate(deleteAddressId)}
              data-testid="button-confirm-delete"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
