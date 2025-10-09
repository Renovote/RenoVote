import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import type { Address } from "@shared/drizzle-schema";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { insertAddressSchema } from "@shared/drizzle-schema";
import type { InsertAddress } from "@shared/drizzle-schema";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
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
import { MapPin, Plus, Pencil, Trash2, Star, Globe, Lock } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { z } from "zod";
import { useAddress } from "@/contexts/AddressContext";

const userUpdateSchema = z.object({
  firstName: z.string().min(1, "First name is required"),
  lastName: z.string().min(1, "Last name is required"),
});

export default function ProfilePage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const { currentAddressId, setCurrentAddressId } = useAddress();
  const [editingUser, setEditingUser] = useState(false);
  const [addressDialogOpen, setAddressDialogOpen] = useState(false);
  const [editingAddress, setEditingAddress] = useState<Address | null>(null);
  const [deleteAddressId, setDeleteAddressId] = useState<string | null>(null);

  const { data: addresses, isLoading: loadingAddresses } = useQuery<Address[]>({
    queryKey: ["/api/addresses"],
    enabled: !!user,
  });

  const userForm = useForm<z.infer<typeof userUpdateSchema>>({
    resolver: zodResolver(userUpdateSchema),
    defaultValues: {
      firstName: user?.firstName || "",
      lastName: user?.lastName || "",
    },
  });

  const addressFormSchema = insertAddressSchema.extend({
    name: z.string().min(1, "Name is required"),
    street: z.string().min(1, "Street is required"),
    city: z.string().min(1, "City is required"),
    state: z.string().optional().transform(val => val || ""),
    zipCode: z.string().optional().transform(val => val || ""),
    country: z.string().min(1, "Country is required"),
  });

  const addressForm = useForm<z.infer<typeof addressFormSchema>>({
    resolver: zodResolver(addressFormSchema),
    defaultValues: {
      name: "",
      street: "",
      city: "",
      state: "",
      zipCode: "",
      country: "United States",
      isDefault: false,
      userId: user?.id || "",
    },
  });

  const updateUserMutation = useMutation({
    mutationFn: async (data: z.infer<typeof userUpdateSchema>) => {
      const response = await apiRequest("PATCH", "/api/auth/user", data);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/auth/user"] });
      toast({ title: "Profile updated successfully" });
      setEditingUser(false);
    },
    onError: () => {
      toast({ title: "Failed to update profile", variant: "destructive" });
    },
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
      addressForm.reset();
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
      addressForm.reset();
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

  const handleEditAddress = (address: Address) => {
    setEditingAddress(address);
    addressForm.reset({
      name: address.name,
      street: address.street,
      city: address.city,
      state: address.state ?? "",
      zipCode: address.zipCode ?? "",
      country: address.country,
      isDefault: address.isDefault,
      isPublic: address.isPublic,
      userId: address.userId,
    });
    setAddressDialogOpen(true);
  };

  const handleAddressSubmit = (data: InsertAddress) => {
    if (editingAddress) {
      updateAddressMutation.mutate({ id: editingAddress.id, data });
    } else {
      createAddressMutation.mutate(data);
    }
  };

  const handleAddNewAddress = () => {
    setEditingAddress(null);
    addressForm.reset({
      name: "",
      street: "",
      city: "",
      state: "",
      zipCode: "",
      country: "United States",
      isDefault: false,
      isPublic: false,
      userId: user?.id || "",
    });
    setAddressDialogOpen(true);
  };

  if (!user) {
    return (
      <div className="container mx-auto p-6">
        <Skeleton className="h-48 w-full" />
      </div>
    );
  }

  const userInitials = `${user.firstName?.[0] || ""}${user.lastName?.[0] || ""}`.toUpperCase();

  return (
    <div className="container mx-auto p-6 max-w-4xl">
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Profile Information</CardTitle>
            <CardDescription>Manage your personal information</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-start gap-6">
              <Avatar className="h-20 w-20">
                <AvatarImage src={user.profileImageUrl || undefined} alt={`${user.firstName} ${user.lastName}`} data-testid="img-profile" />
                <AvatarFallback data-testid="text-profile-initials">{userInitials}</AvatarFallback>
              </Avatar>
              <div className="flex-1">
                {editingUser ? (
                  <Form {...userForm}>
                    <form onSubmit={userForm.handleSubmit((data) => updateUserMutation.mutate(data))} className="space-y-4">
                      <FormField
                        control={userForm.control}
                        name="firstName"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>First Name</FormLabel>
                            <FormControl>
                              <Input {...field} data-testid="input-first-name" />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={userForm.control}
                        name="lastName"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Last Name</FormLabel>
                            <FormControl>
                              <Input {...field} data-testid="input-last-name" />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <div className="flex gap-2">
                        <Button type="submit" disabled={updateUserMutation.isPending} data-testid="button-save-profile">
                          {updateUserMutation.isPending ? "Saving..." : "Save"}
                        </Button>
                        <Button type="button" variant="outline" onClick={() => setEditingUser(false)} data-testid="button-cancel-edit">
                          Cancel
                        </Button>
                      </div>
                    </form>
                  </Form>
                ) : (
                  <div>
                    <h3 className="text-2xl font-semibold" data-testid="text-user-name">
                      {user.firstName} {user.lastName}
                    </h3>
                    <p className="text-muted-foreground" data-testid="text-user-email">{user.email}</p>
                    <Button variant="outline" className="mt-4" onClick={() => setEditingUser(true)} data-testid="button-edit-profile">
                      <Pencil className="h-4 w-4 mr-2" />
                      Edit Profile
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="flex-1">
                <CardTitle>Addresses</CardTitle>
                <CardDescription>Manage your saved addresses</CardDescription>
              </div>
              <Dialog open={addressDialogOpen} onOpenChange={setAddressDialogOpen}>
                <DialogTrigger asChild>
                  <Button onClick={handleAddNewAddress} data-testid="button-add-address">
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
                  <Form {...addressForm}>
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
                      <div className="grid grid-cols-2 gap-4">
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
                      <div className="grid grid-cols-2 gap-4">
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
                      <div className="flex gap-2">
                        <Button type="submit" disabled={createAddressMutation.isPending || updateAddressMutation.isPending} data-testid="button-save-address">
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
                      <div className="flex items-start justify-between">
                        <div className="flex items-start gap-3 flex-1">
                          <MapPin className="h-5 w-5 mt-0.5 text-muted-foreground" />
                          <div className="flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h4 className="font-semibold" data-testid={`text-address-name-${address.id}`}>{address.name}</h4>
                              {address.isDefault && (
                                <Badge variant="default" className="gap-1" data-testid={`badge-default-${address.id}`}>
                                  <Star className="h-3 w-3" />
                                  Default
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
                            <p className="text-sm text-muted-foreground" data-testid={`text-address-street-${address.id}`}>{address.street}</p>
                            <p className="text-sm text-muted-foreground" data-testid={`text-address-location-${address.id}`}>
                              {address.city}, {address.state} {address.zipCode}
                            </p>
                            <p className="text-sm text-muted-foreground" data-testid={`text-address-country-${address.id}`}>{address.country}</p>
                          </div>
                        </div>
                        <div className="flex gap-2">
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
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled
                              data-testid={`button-current-${address.id}`}
                            >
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
                            onClick={() => handleEditAddress(address)}
                            data-testid={`button-edit-address-${address.id}`}
                          >
                            <Pencil className="h-4 w-4" />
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
      </div>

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
    </div>
  );
}
