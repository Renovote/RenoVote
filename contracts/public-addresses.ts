export interface PublicAddressProject {
  id: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  highlights: Array<{
    key: string;
    label: string;
    value: string;
  }>;
}

// Address identity groups public projects; no private location or owner fields.
export interface PublicAddress {
  id: string;
  name: string | null;
  street: string | null;
  city: string | null;
  state: string | null;
  zipCode: string | null;
  country: string | null;
  projects: PublicAddressProject[];
}
