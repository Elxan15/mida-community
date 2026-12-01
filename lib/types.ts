export type Incident = {
  id: number;
  kind: string;
  scope: 'global' | 'building';
  building: string | null;
  status: string;
  confirm_count: number;
  restored_count: number;
  admin_message: string | null;
  eta: string | null;
  note: string | null;
  created_at: string;
  approved_at: string | null;
};

export type Listing = {
  id: number;
  deal: 'sale' | 'rent' | 'daily';
  property_type: string;
  rooms: number | null;
  area: number | null;
  floor: number | null;
  floors_total: number | null;
  building: string | null;
  price: number;
  currency: string;
  is_repaired: boolean;
  has_document: boolean;
  from_owner: boolean;
  description: string | null;
  contact_name: string | null;
  contact_phone: string;
  photos: string[];
  status: string;
  featured: boolean;
  owner_id: string | null;
  created_at: string;
};
