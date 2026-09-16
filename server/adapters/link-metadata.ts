import { preview, presets, type LinkpeekError } from "linkpeek";

export interface LinkMetadata {
  sourceUrl: string;
  canonicalUrl: string;
  title: string | null;
  description: string | null;
  imageUrl: string | null;
  retailerName: string | null;
  price: string | null;
  currency: string;
}

function normalizeUrl(value: string): string {
  const url = new URL(value.trim());
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error("Only public http(s) URLs are supported");
  }
  return url.toString();
}

export async function fetchLinkMetadata(value: string): Promise<LinkMetadata> {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > 2048) {
    throw new Error("A valid URL is required");
  }
  const sourceUrl = normalizeUrl(value);
  const result = await preview(sourceUrl, { ...presets.quality, timeout: 8000, maxBytes: 200_000 });
  const title = result.title?.trim() || "";
  const description = result.description?.trim() || "";
  if (/^(access denied|forbidden|just a moment|attention required|robot check)$/i.test(title) || /access denied|request blocked|enable javascript/i.test(description)) {
    throw new Error("The retailer returned an access-denied page instead of product metadata.");
  }
  return {
    sourceUrl,
    canonicalUrl: result.canonicalUrl || result.url || sourceUrl,
    title: title || null,
    description: description || null,
    imageUrl: result.image || null,
    retailerName: result.siteName?.trim() || null,
    // linkpeek intentionally exposes preview metadata only; callers may treat
    // this as an observed value when a future provider supplies product pricing.
    price: null,
    currency: "USD",
  };
}

export function linkMetadataErrorMessage(error: unknown): string {
  const code = (error as Partial<LinkpeekError>)?.code;
  if (code === "PRIVATE_NETWORK_BLOCKED") return "That URL points to a private network and cannot be fetched.";
  if (code === "TIMEOUT") return "The product page took too long to respond.";
  if (code === "INVALID_URL" || code === "UNSUPPORTED_PROTOCOL") return "Enter a valid public http(s) URL.";
  return "We could not read metadata from that URL.";
}
