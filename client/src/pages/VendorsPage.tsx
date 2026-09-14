import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { useProject } from "@/contexts/ProjectContext";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import { Loader2, Mail, Pencil, Phone, Plus, Trash2, User, Globe } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import type { InsertVendor, Vendor } from "@contracts/models";
import { CreateProjectDialog } from "@/components/CreateProjectDialog";
import { PageChecklist } from "@/components/PageChecklist";
import { PAGE_CHECKLISTS } from "@/pageChecklistData";

export default function VendorsPage() {
  const [vendorDialogOpen, setVendorDialogOpen] = useState(false);
  const [editingVendor, setEditingVendor] = useState<Vendor | null>(null);
  const { user } = useAuth();
  const { currentProject, isLoading: loadingProjects } = useProject();
  const { toast } = useToast();
  const checklist = PAGE_CHECKLISTS.VendorsPage;

  const { data: vendors, isLoading: loadingVendors } = useQuery<Vendor[]>({
    queryKey: ["/api/projects", currentProject?.id, "vendors"],
    enabled: !!currentProject,
  });

  const vendorFormSchema = z.object({
    businessName: z.string().trim().min(1, "Business name is required"),
    contactName: z.string().optional().transform((value) => value?.trim() ?? ""),
    email: z
      .string()
      .optional()
      .transform((value) => value?.trim() ?? "")
      .refine(
        (value) => !value || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
        { message: "Enter a valid email" },
      ),
    phone: z.string().optional().transform((value) => value?.trim() ?? ""),
    website: z.string().optional().transform((value) => value?.trim() ?? ""),
    description: z.string().optional().transform((value) => value?.trim() ?? ""),
  });

  type VendorFormValues = z.infer<typeof vendorFormSchema>;

  const DEFAULT_VENDOR_FORM_VALUES: VendorFormValues = {
    businessName: "",
    contactName: "",
    email: "",
    phone: "",
    website: "",
    description: "",
  };

  const vendorForm = useForm<VendorFormValues>({
    resolver: zodResolver(vendorFormSchema),
    defaultValues: DEFAULT_VENDOR_FORM_VALUES,
  });

  const mapVendorToFormValues = (vendor: Vendor): VendorFormValues => ({
    businessName: vendor.businessName ?? "",
    contactName: vendor.contactName ?? "",
    email: vendor.email ?? "",
    phone: vendor.phone ?? "",
    website: vendor.website ?? "",
    description: vendor.description ?? "",
  });

  const resetDialogState = () => {
    setEditingVendor(null);
    vendorForm.reset(DEFAULT_VENDOR_FORM_VALUES);
  };

  const handleDialogOpenChange = (open: boolean) => {
    setVendorDialogOpen(open);
    if (!open) {
      resetDialogState();
    }
  };

  const openCreateDialog = () => {
    if (!currentProject) return;
    resetDialogState();
    setVendorDialogOpen(true);
  };

  const openEditDialog = (vendor: Vendor) => {
    setEditingVendor(vendor);
    vendorForm.reset(mapVendorToFormValues(vendor));
    setVendorDialogOpen(true);
  };

  const buildVendorPayload = (values: VendorFormValues) => {
    const nullable = (value: string) => (value ? value : null);
    const normalizeWebsite = (value: string | null) => {
      if (!value) return value;
      return /^https?:\/\//i.test(value) ? value : `https://${value}`;
    };

    return {
      businessName: values.businessName,
      contactName: nullable(values.contactName),
      email: nullable(values.email),
      phone: nullable(values.phone),
      website: normalizeWebsite(nullable(values.website)),
      description: nullable(values.description),
    };
  };

  const createVendorMutation = useMutation({
    mutationFn: async (data: InsertVendor) => {
      const response = await apiRequest("POST", "/api/vendors", data);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", currentProject?.id, "vendors"] });
      setVendorDialogOpen(false);
      resetDialogState();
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

  const updateVendorMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<InsertVendor> }) => {
      const response = await apiRequest("PATCH", `/api/vendors/${id}`, data);
      return response.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/projects", currentProject?.id, "vendors"] });
      setVendorDialogOpen(false);
      resetDialogState();
      toast({ title: "Vendor updated successfully" });
    },
    onError: () => {
      toast({ title: "Failed to update vendor", variant: "destructive" });
    },
  });

  const handleVendorSubmit = (values: VendorFormValues) => {
    if (!user?.id) {
      toast({ title: "User session missing", variant: "destructive" });
      return;
    }

    if (!currentProject?.id) {
      toast({ title: "Select a project before managing vendors", variant: "destructive" });
      return;
    }

    const basePayload = buildVendorPayload(values);

    if (editingVendor) {
      updateVendorMutation.mutate({
        id: editingVendor.id,
        data: basePayload,
      });
      return;
    }

    createVendorMutation.mutate({
      ...basePayload,
      userId: user.id,
      projectId: currentProject.id,
    });
  };

  const isSaving = createVendorMutation.isPending || updateVendorMutation.isPending;

  if (loadingProjects || (currentProject && loadingVendors)) {
    return (
      <div className="flex flex-col gap-6 px-3 py-4 sm:px-6 sm:py-6">
        <PageChecklist
          intent={checklist.intent}
          items={checklist.todos}
          todoTitle={checklist.title}
          className={checklist.className}
        />
        <div className="space-y-4">
          <Skeleton className="h-8 w-32" />
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-48" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  const vendorList = vendors ?? [];
  const hasVendors = vendorList.length > 0;

  return (
    <div className="flex flex-col gap-6 bg-background px-3 py-4 sm:px-6 sm:py-6">
      <PageChecklist
        intent={checklist.intent}
        items={checklist.todos}
        todoTitle={checklist.title}
        className={checklist.className}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold" data-testid="text-page-title">Vendors</h1>
        {hasVendors && (
          <Button onClick={openCreateDialog} data-testid="button-add-vendor" disabled={!currentProject}>
            <Plus className="h-4 w-4 mr-2" />
            Add Vendor
          </Button>
        )}
      </div>

      {!currentProject ? (
        <div className="text-center py-12 text-muted-foreground">
          <h2 className="text-xl font-semibold mb-2">No Project Found</h2>
          <p className="mb-4">Create your first renovation project to add vendors.</p>
          <CreateProjectDialog
            trigger={
              <Button data-testid="button-create-first-project">
                <Plus className="h-4 w-4 mr-2" />
                Create Your First Project
              </Button>
            }
          />
        </div>
      ) : hasVendors ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {vendorList.map((vendor) => (
            <Card key={vendor.id} data-testid={`card-vendor-${vendor.id}`}>
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2">
                    <User className="h-5 w-5 text-muted-foreground" />
                    <CardTitle data-testid={`text-vendor-name-${vendor.id}`}>{vendor.businessName}</CardTitle>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => openEditDialog(vendor)}
                      data-testid={`button-edit-vendor-${vendor.id}`}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => deleteVendorMutation.mutate(vendor.id)}
                      data-testid={`button-delete-vendor-${vendor.id}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </CardHeader>
              {(vendor.description ||
                vendor.contactName ||
                vendor.phone ||
                vendor.email ||
                vendor.website) && (
                <CardContent className="space-y-3">
                  {vendor.description && (
                    <p className="text-sm text-muted-foreground whitespace-pre-wrap">
                      {vendor.description}
                    </p>
                  )}
                  <div className="space-y-2 text-sm text-muted-foreground" data-testid={`text-vendor-contact-${vendor.id}`}>
                    {vendor.contactName && (
                      <div>
                        <span className="font-semibold">Contact:</span> {vendor.contactName}
                      </div>
                    )}
                    {vendor.phone && (
                      <div className="flex items-center gap-2">
                        <Phone className="h-4 w-4" />
                        <span>{vendor.phone}</span>
                      </div>
                    )}
                    {vendor.email && (
                      <div className="flex items-center gap-2">
                        <Mail className="h-4 w-4" />
                        <span>{vendor.email}</span>
                      </div>
                    )}
                    {vendor.website && (
                      <div className="flex items-center gap-2">
                        <Globe className="h-4 w-4" />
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
        <div className="py-12 text-center space-y-4 text-muted-foreground">
          <h2 className="text-xl font-semibold text-foreground">No vendors yet</h2>
          <p data-testid="text-empty-state">Keep track of contractors by adding your first vendor.</p>
          <div className="flex justify-center">
            <Button onClick={openCreateDialog} data-testid="button-add-first-vendor" disabled={!currentProject}>
              <Plus className="h-4 w-4 mr-2" />
              Add Vendor
            </Button>
          </div>
        </div>
      )}

      <Dialog open={vendorDialogOpen} onOpenChange={handleDialogOpenChange}>
        <DialogContent data-testid="dialog-add-vendor">
          <DialogHeader>
            <DialogTitle>{editingVendor ? "Edit Vendor" : "Add New Vendor"}</DialogTitle>
            <DialogDescription>
              {editingVendor
                ? "Update the details for this contractor or vendor."
                : "Add a contractor or vendor to your project."}
            </DialogDescription>
          </DialogHeader>
          <Form {...vendorForm}>
            <form onSubmit={vendorForm.handleSubmit(handleVendorSubmit)} className="space-y-6" data-testid="form-vendor">
              <div className="space-y-6">
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Company</h3>
                  <div className="grid gap-4 md:grid-cols-2">
                    <FormField
                      control={vendorForm.control}
                      name="businessName"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Business Name</FormLabel>
                          <FormControl>
                            <Input {...field} placeholder="Acme Construction" data-testid="input-vendor-businessName" />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={vendorForm.control}
                      name="contactName"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Primary Contact</FormLabel>
                          <FormControl>
                            <Input {...field} placeholder="Jane Smith" data-testid="input-vendor-contactName" />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                </div>

                <Separator />

                <div className="space-y-3">
                  <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Contact Details</h3>
                  <div className="grid gap-4 md:grid-cols-2">
                    <FormField
                      control={vendorForm.control}
                      name="email"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Email</FormLabel>
                          <FormControl>
                            <Input {...field} type="email" placeholder="hello@acme.com" data-testid="input-vendor-email" />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={vendorForm.control}
                      name="phone"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Phone</FormLabel>
                          <FormControl>
                            <Input {...field} placeholder="(555) 123-4567" data-testid="input-vendor-phone" />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={vendorForm.control}
                      name="website"
                      render={({ field }) => (
                        <FormItem className="md:col-span-2">
                          <FormLabel>Website</FormLabel>
                          <FormControl>
                            <Input {...field} placeholder="https://acme.com" data-testid="input-vendor-website" />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                </div>

                <Separator />

                <div className="space-y-3">
                  <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Notes</h3>
                  <FormField
                    control={vendorForm.control}
                    name="description"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Overview</FormLabel>
                        <FormControl>
                          <Textarea
                            {...field}
                            placeholder="Services offered, preferred contact hours, rates, etc."
                            rows={4}
                            data-testid="input-vendor-description"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
              </div>

              <div className="flex flex-col-reverse gap-2 md:flex-row md:justify-end">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleDialogOpenChange(false)}
                  data-testid="button-cancel-vendor"
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={isSaving} data-testid="button-save-vendor">
                  {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {editingVendor ? "Save Changes" : "Add Vendor"}
                </Button>
              </div>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
