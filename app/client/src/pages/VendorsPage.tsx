import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { useAddress } from "@/contexts/AddressContext";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Plus, Phone, Mail, User, Trash2 } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { Project, Vendor } from "@shared/drizzle-schema";

export default function VendorsPage() {
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [vendorName, setVendorName] = useState("");
  const [vendorContactInfo, setVendorContactInfo] = useState("");
  const { user } = useAuth();
  const { currentAddressId } = useAddress();
  const { toast } = useToast();

  const projectsQueryKey = currentAddressId 
    ? [`/api/projects?addressId=${currentAddressId}`] 
    : ["/api/projects"];

  const { data: projects } = useQuery<Project[]>({
    queryKey: projectsQueryKey,
    enabled: !!user,
  });

  const currentProject = projects?.[0];

  const { data: vendors, isLoading: loadingVendors } = useQuery<Vendor[]>({
    queryKey: ["/api/projects", currentProject?.id, "vendors"],
    enabled: !!currentProject,
  });

  const createVendorMutation = useMutation({
    mutationFn: async (data: { name: string; contactInfo?: string; projectId: string }) => {
      const response = await apiRequest("POST", "/api/vendors", data);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", currentProject?.id, "vendors"] });
      setAddDialogOpen(false);
      setVendorName("");
      setVendorContactInfo("");
      toast({ title: "Vendor added successfully" });
    },
    onError: () => {
      toast({ title: "Failed to add vendor", variant: "destructive" });
    },
  });

  const deleteVendorMutation = useMutation({
    mutationFn: async (vendorId: string) => {
      const response = await apiRequest("DELETE", `/api/vendors/${vendorId}`);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", currentProject?.id, "vendors"] });
      toast({ title: "Vendor deleted successfully" });
    },
    onError: () => {
      toast({ title: "Failed to delete vendor", variant: "destructive" });
    },
  });

  const handleCreateVendor = () => {
    if (!currentProject || !vendorName) return;
    
    createVendorMutation.mutate({
      name: vendorName,
      contactInfo: vendorContactInfo,
      projectId: currentProject.id,
    });
  };

  if (loadingVendors) {
    return (
      <div className="p-6 space-y-4">
        <Skeleton className="h-8 w-32" />
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-48" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-3xl font-bold" data-testid="text-page-title">Vendors</h1>
        <Button onClick={() => setAddDialogOpen(true)} data-testid="button-add-vendor">
          <Plus className="h-4 w-4 mr-2" />
          Add Vendor
        </Button>
      </div>

      {vendors && vendors.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {vendors.map((vendor) => (
            <Card key={vendor.id} data-testid={`card-vendor-${vendor.id}`}>
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2">
                    <User className="h-5 w-5 text-muted-foreground" />
                    <CardTitle data-testid={`text-vendor-name-${vendor.id}`}>{vendor.businessName}</CardTitle>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => deleteVendorMutation.mutate(vendor.id)}
                    data-testid={`button-delete-vendor-${vendor.id}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </CardHeader>
              {(vendor.phone || vendor.email || vendor.website || vendor.contactName) && (
                <CardContent>
                  <div className="text-sm text-muted-foreground whitespace-pre-wrap" data-testid={`text-vendor-contact-${vendor.id}`}>
                    {vendor.contactName && (
                      <div>
                        <span className="font-semibold">Contact:</span> {vendor.contactName}
                      </div>
                    )}
                    {vendor.phone && (
                      <div>
                        <Phone className="inline h-4 w-4 mr-1" />
                        <span>{vendor.phone}</span>
                      </div>
                    )}
                    {vendor.email && (
                      <div>
                        <Mail className="inline h-4 w-4 mr-1" />
                        <span>{vendor.email}</span>
                      </div>
                    )}
                    {vendor.website && (
                      <div>
                        <a href={vendor.website} target="_blank" rel="noopener noreferrer" className="underline">
                          {vendor.website}
                        </a>
                      </div>
                    )}
                  </div>
                </CardContent>
              )}
            </Card>
          ))}
        </div>
      ) : (
        <div className="text-center py-12 text-muted-foreground">
          <p data-testid="text-empty-state">No vendors yet. Add your first vendor to get started.</p>
        </div>
      )}

      <Dialog open={addDialogOpen} onOpenChange={setAddDialogOpen}>
        <DialogContent data-testid="dialog-add-vendor">
          <DialogHeader>
            <DialogTitle>Add New Vendor</DialogTitle>
            <DialogDescription>Add a contractor or vendor to your project</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label htmlFor="vendor-name">Vendor Name</Label>
              <Input
                id="vendor-name"
                value={vendorName}
                onChange={(e) => setVendorName(e.target.value)}
                placeholder="Enter vendor name"
                data-testid="input-vendor-name"
              />
            </div>
            <div>
              <Label htmlFor="vendor-contact">Contact Information</Label>
              <Textarea
                id="vendor-contact"
                value={vendorContactInfo}
                onChange={(e) => setVendorContactInfo(e.target.value)}
                placeholder="Phone, email, address, etc."
                data-testid="input-vendor-contact"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddDialogOpen(false)} data-testid="button-cancel-vendor">
              Cancel
            </Button>
            <Button onClick={handleCreateVendor} disabled={!vendorName} data-testid="button-save-vendor">
              Add Vendor
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
