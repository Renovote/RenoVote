import { prepareImageForUpload } from "@/lib/imageCompression";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { InsertVendor, Vendor } from "@contracts/models";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Download, Globe, Layers, Mail, Pencil, Phone, Trash2 } from "lucide-react";
import { resolveAssetUrl } from "@/lib/assetUrls";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { formatCurrency } from "@/lib/currency";
import { InlineProjectField } from "@/components/InlineProjectField";
import { AddTaskCostDialog } from "@/components/AddTaskCostDialog";

type VendorCostSummary = { total: number; phases: { phaseId: string; phaseName: string; total: number }[] };

interface VendorCardProps {
  vendor: Vendor;
  onDelete?: (vendor: Vendor) => void;
  /** Public-showcase only: a pre-computed, privacy-safe cost summary (the admin card fetches its own instead). */
  costSummary?: VendorCostSummary | null;
}

function vCardEscape(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}

function safeFilename(value: string): string {
  return value.trim().replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "vendor";
}

function buildVCard(vendor: Vendor): string {
  const displayName = vendor.contactName || vendor.businessName;
  const lines = [
    "BEGIN:VCARD",
    "VERSION:4.0",
    `FN:${vCardEscape(displayName)}`,
    `ORG:${vCardEscape(vendor.businessName)}`,
    "KIND:organization",
  ];
  if (vendor.contactName) lines.push(`N:${vCardEscape(vendor.contactName)};;;;`);
  if (vendor.phone) lines.push(`TEL;TYPE=work,voice:${vCardEscape(vendor.phone)}`);
  if (vendor.email) lines.push(`EMAIL;TYPE=work:${vCardEscape(vendor.email)}`);
  if (vendor.website) lines.push(`URL:${vCardEscape(vendor.website)}`);
  if (vendor.description) lines.push(`NOTE:${vCardEscape(vendor.description)}`);
  if (vendor.logoUrl) {
    const photoUrl = new URL(resolveAssetUrl(vendor.logoUrl), window.location.origin).toString();
    lines.push(`PHOTO;VALUE=uri:${vCardEscape(photoUrl)}`);
  }
  lines.push("END:VCARD");
  return `${lines.join("\r\n")}\r\n`;
}

function downloadVCard(vendor: Vendor) {
  const blob = new Blob([buildVCard(vendor)], { type: "text/vcard;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${safeFilename(vendor.businessName)}.vcf`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

function normalizeWebsite(value: string): string {
  if (!value) return value;
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}

export function VendorCard({ vendor, onDelete, costSummary }: VendorCardProps) {
  const { toast } = useToast();
  const { user } = useAuth();
  const currency = user?.preferredCurrency || "USD";
  const isAdmin = Boolean(onDelete);
  const initials = vendor.businessName.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

  const update = useMutation({
    mutationFn: (data: Partial<InsertVendor>) => apiRequest("PATCH", `/api/vendors/${vendor.id}`, data),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/projects", vendor.projectId, "vendors"] }),
    onError: () => toast({ title: "Could not save vendor", variant: "destructive" }),
  });

  const { data: adminCostSummary } = useQuery<VendorCostSummary>({
    queryKey: ["/api/vendors", vendor.id, "costs"],
    enabled: isAdmin,
  });

  const summary = isAdmin ? adminCostSummary : (vendor.showPricePublic ? costSummary : undefined);

  const uploadLogo = useMutation({
    mutationFn: async (file: File) => {
      const body = new FormData();
      body.append("logo", await prepareImageForUpload(file));
      const response = await fetch(`/api/vendors/${vendor.id}/logo`, { method: "POST", credentials: "include", body });
      if (!response.ok) throw new Error("Could not upload logo");
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["/api/projects", vendor.projectId, "vendors"] }),
    onError: () => toast({ title: "Could not update logo", variant: "destructive" }),
  });

  return (
    <Card className="flex min-w-0 grow basis-full flex-col overflow-hidden hover-elevate md:basis-[calc((100%_-_1rem)/2)] lg:basis-[calc((100%_-_2rem)/3)]" data-note-anchor={`vendor:${vendor.id}`} data-testid={`card-vendor-${vendor.id}`}>
      <div className="h-2 bg-primary" aria-hidden="true" />
      <CardHeader className="flex flex-row items-start gap-4">
        <label className="group relative block size-14 shrink-0 cursor-pointer rounded-xl" aria-label={`Change logo for ${vendor.businessName}`}>
          <Avatar className="size-14 rounded-xl border">
            {vendor.logoUrl && <AvatarImage src={resolveAssetUrl(vendor.logoUrl)} alt={`${vendor.businessName} logo`} className="object-cover" />}
            <AvatarFallback className="rounded-xl">{initials}</AvatarFallback>
          </Avatar>
          <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/50 opacity-0 transition-opacity group-hover:opacity-100">
            <Pencil className="size-4 text-white" aria-hidden="true" />
          </div>
          <input type="file" accept="image/*" className="sr-only" disabled={uploadLogo.isPending} onChange={event => {
            const file = event.target.files?.[0];
            if (file) uploadLogo.mutate(file);
            event.target.value = "";
          }} />
        </label>
        <div className="min-w-0 flex-1">
          <CardTitle data-testid={`text-vendor-name-${vendor.id}`}><InlineProjectField label="Business name" value={vendor.businessName} required onSave={businessName => update.mutateAsync({ businessName: businessName.trim() })}>{vendor.businessName}</InlineProjectField></CardTitle>
          <CardDescription><InlineProjectField label="Primary contact" value={vendor.contactName ?? ""} onSave={contactName => update.mutateAsync({ contactName: contactName.trim() || null })}>{vendor.contactName || "Add contact name"}</InlineProjectField></CardDescription>
        </div>
        {onDelete && <Button variant="ghost" size="icon" onClick={() => onDelete(vendor)} aria-label={`Delete ${vendor.businessName}`} data-testid={`button-delete-vendor-${vendor.id}`}><Trash2 /></Button>}
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-4">
        <p className="text-sm text-muted-foreground"><InlineProjectField label="Vendor description" value={vendor.description ?? ""} multiline onSave={description => update.mutateAsync({ description: description.trim() || null })}>{vendor.description || "Add a description"}</InlineProjectField></p>
        <div className="flex flex-col gap-2 text-sm" data-testid={`text-vendor-contact-${vendor.id}`}>
          <div className="flex items-center gap-2 text-muted-foreground">
            <Phone className="size-4 shrink-0" />
            <InlineProjectField label="Vendor phone" className="min-w-0 flex-1" value={vendor.phone ?? ""} onSave={phone => update.mutateAsync({ phone: phone.trim() || null })}>{vendor.phone || "Add phone"}</InlineProjectField>
          </div>
          <div className="flex items-center gap-2 text-muted-foreground">
            <Mail className="size-4 shrink-0" />
            <InlineProjectField label="Vendor email" className="min-w-0 flex-1 truncate" value={vendor.email ?? ""} onSave={email => update.mutateAsync({ email: email.trim() || null })}>{vendor.email || "Add email"}</InlineProjectField>
          </div>
          <div className="flex items-center gap-2 text-muted-foreground">
            <Globe className="size-4 shrink-0" />
            <InlineProjectField label="Vendor website" className="min-w-0 flex-1 truncate" value={vendor.website ?? ""} onSave={website => update.mutateAsync({ website: website.trim() ? normalizeWebsite(website.trim()) : null })}>{vendor.website ? vendor.website.replace(/^https?:\/\//, "") : "Add website"}</InlineProjectField>
          </div>
        </div>
      </CardContent>
      <CardFooter className="flex flex-wrap items-center justify-between gap-3 border-t bg-muted/20 pt-4">
        <div className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground" data-testid={`text-vendor-cost-summary-${vendor.id}`}>
          {summary && summary.phases.length > 0 ? (
            <>
              <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                <Layers className="size-3.5 shrink-0" />
                {summary.phases.map((phase) => phase.phaseName).join(", ")}
              </span>
              <span className="font-medium text-foreground">Paid {formatCurrency(summary.total, currency)}</span>
            </>
          ) : isAdmin ? (
            <span>No costs linked yet</span>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <>
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Switch
                  checked={vendor.showPricePublic}
                  onCheckedChange={(showPricePublic) => update.mutate({ showPricePublic })}
                  className="scale-90"
                  aria-label={vendor.showPricePublic ? "Hide price on public showcase" : "Show price on public showcase"}
                />
                Show price
              </label>
              <AddTaskCostDialog
                trigger={<Button variant="outline" size="sm" data-testid={`button-add-cost-vendor-${vendor.id}`}>Add cost</Button>}
                projectId={vendor.projectId}
                defaultVendorId={vendor.id}
              />
            </>
          )}
          <Button variant="outline" size="sm" onClick={() => downloadVCard(vendor)} data-testid={`button-download-vcard-${vendor.id}`}>
            <Download data-icon="inline-start" />
            Save contact
          </Button>
        </div>
      </CardFooter>
    </Card>
  );
}
