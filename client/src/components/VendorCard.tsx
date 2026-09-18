import type { Vendor } from "@contracts/models";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Download, Globe, Mail, MapPin, Pencil, Phone, Trash2 } from "lucide-react";
import { resolveAssetUrl } from "@/lib/assetUrls";

interface VendorCardProps {
  vendor: Vendor;
  onEdit?: (vendor: Vendor) => void;
  onDelete?: (vendor: Vendor) => void;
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

export function VendorCard({ vendor, onEdit, onDelete }: VendorCardProps) {
  const initials = vendor.businessName.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

  return (
    <Card className="flex min-w-0 grow basis-full flex-col overflow-hidden hover-elevate md:basis-[calc((100%_-_1rem)/2)] lg:basis-[calc((100%_-_2rem)/3)]" data-testid={`card-vendor-${vendor.id}`}>
      <div className="h-2 bg-primary" aria-hidden="true" />
      <CardHeader className="flex flex-row items-start gap-4">
        <Avatar className="size-14 rounded-xl border">
          {vendor.logoUrl && <AvatarImage src={resolveAssetUrl(vendor.logoUrl)} alt={`${vendor.businessName} logo`} className="object-cover" />}
          <AvatarFallback className="rounded-xl">{initials}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <CardTitle className="truncate" data-testid={`text-vendor-name-${vendor.id}`}>{vendor.businessName}</CardTitle>
          <CardDescription>{vendor.contactName || "Project vendor"}</CardDescription>
        </div>
        {(onEdit || onDelete) && (
          <div className="flex gap-1">
            {onEdit && <Button variant="ghost" size="icon" onClick={() => onEdit(vendor)} aria-label={`Edit ${vendor.businessName}`} data-testid={`button-edit-vendor-${vendor.id}`}><Pencil /></Button>}
            {onDelete && <Button variant="ghost" size="icon" onClick={() => onDelete(vendor)} aria-label={`Delete ${vendor.businessName}`} data-testid={`button-delete-vendor-${vendor.id}`}><Trash2 /></Button>}
          </div>
        )}
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-4">
        {vendor.description && <p className="text-sm text-muted-foreground">{vendor.description}</p>}
        <div className="flex flex-col gap-2 text-sm" data-testid={`text-vendor-contact-${vendor.id}`}>
          {vendor.phone && <a href={`tel:${vendor.phone}`} className="flex items-center gap-2 text-muted-foreground hover:text-foreground"><Phone /> <span>{vendor.phone}</span></a>}
          {vendor.email && <a href={`mailto:${vendor.email}`} className="flex items-center gap-2 text-muted-foreground hover:text-foreground"><Mail /> <span className="truncate">{vendor.email}</span></a>}
          {vendor.website && <a href={vendor.website} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-muted-foreground hover:text-foreground"><Globe /> <span className="truncate">{vendor.website.replace(/^https?:\/\//, "")}</span></a>}
        </div>
      </CardContent>
      <CardFooter className="justify-between border-t bg-muted/20 pt-4">
        <span className="flex items-center gap-2 text-xs text-muted-foreground"><MapPin /> Renovation partner</span>
        <Button variant="outline" size="sm" onClick={() => downloadVCard(vendor)} data-testid={`button-download-vcard-${vendor.id}`}>
          <Download data-icon="inline-start" />
          Save contact
        </Button>
      </CardFooter>
    </Card>
  );
}
