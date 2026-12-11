export type Area = { id: number; complex_id?: number; name: string; color: string; center_lat: number | null; center_lng: number | null; boundary: [number, number][] | null; sort_order: number; is_active: boolean; description?: string | null };
export type Building = { id: number; area_id: number | null; complex_id?: number | null; name: string; number: string | null; polygon: [number, number][] | null; center_lat: number | null; center_lng: number | null; floors: number | null; apartments: number | null; entrances?: string | null; apt_per_floor?: number | null; sort_order: number; is_active: boolean };
export type PlaceCategory = { slug: string; name: string; icon: string; color: string; sort_order: number };
export type Place = {
  id: number; area_id: number | null; building_id: number | null; category: string | null; name: string; description: string | null;
  phone: string | null; whatsapp: string | null; instagram: string | null; website: string | null; hours: string | null;
  image_url: string | null; photos: string[]; lat: number; lng: number; is_active: boolean; owner_id: string | null;
  is_partner: boolean; discount_text: string | null; featured_until: string | null;
  package_id?: number | null; package_until?: string | null; partner_since?: string | null; address?: string | null;
  flash_text?: string | null; flash_until?: string | null;
  discount_percent?: number; bonus_per_azn?: number; bonus_accept?: boolean; bonus_rate?: number; bonus_max_pct?: number;
  setup_done?: boolean; card_on?: boolean; pay_cash?: boolean; pay_card?: boolean; order_mode?: 'none' | 'sell' | 'service' | 'both';
  orders_on?: boolean; orders_admin_off?: boolean; delivery_fee?: number; free_from?: number | null; min_order?: number | null; prep_min?: number;
  services?: { name: string; price?: string | null; note?: string | null }[]; rating_avg?: number | null; rating_count?: number | null;
};
export type Package = {
  id: number; code: string; name: string; price: number; price_text?: string | null; tagline: string | null; color: string; features: string[];
  push_quota: number; photo_limit: number; featured: boolean; home_banner: boolean; targeted_push: boolean; sort_order: number; is_active: boolean; stats_full?: boolean; order_limit?: number | null;
};
export type Complex = { id: number; name: string; slug: string; city: string; center_lat: number | null; center_lng: number | null; is_active: boolean; sort_order: number; description?: string | null; color?: string };

export type Incident = {
  id: number; kind: string; scope: 'global' | 'area' | 'building'; area_id: number | null; building_id: number | null;
  title: string | null; note: string | null; photo_url: string | null; status: 'pending' | 'active' | 'resolved' | 'rejected';
  confirm_count: number; restored_count: number; comments_count: number; admin_message: string | null; eta: string | null;
  created_by: string | null; created_at: string; approved_at: string | null; resolved_at: string | null;
  level?: IncidentLevel; weak?: boolean; mine?: boolean; mine_up?: boolean; last_report_at?: string | null; mass_at?: string | null;
};
export type IncidentLevel = 'mass' | 'confirmed' | 'signal';
export type ClusterItem = { building_id: number; area_id?: number | null; n: number; incident_id: number; active: boolean; mine: boolean; last_report_at: string;
  up?: number; mine_up?: boolean; weak?: boolean; state?: 'red' | 'yellow' | 'green' };
export type IncidentCluster = { kind: string; weak?: boolean; area_id: number; buildings: number; reports: number; building_ids: number[]; last_report_at: string; items?: ClusterItem[]; area_ids?: number[]; green?: number; yellow?: number };
export type IncidentFeed = { items: Incident[]; clusters: IncidentCluster[]; cfg: { confirm: number; mass: number; cluster_min: number } };

export type Person = { id: string; full_name: string; avatar_url: string | null; phone: string | null; building_id: number | null; apartment: string | null; area_id: number | null; is_pro: boolean; points: number; role: string; verified?: boolean; verified_note?: string | null };

export type ServiceCategory = { id: number; name: string; icon: string; color: string; sort_order: number; is_active: boolean; grp?: string };
export type Pro = { user_id: string; bio: string | null; experience: string | null; work_hours: string | null; status: string; rating_avg: number; rating_count: number; jobs_done: number; boost_until: string | null; admin_note: string | null; created_at: string;
  avail?: 'active' | 'busy' | 'paused' | 'off' | 'booking'; pause_until?: string | null; auto_resume?: boolean;
  weekly?: Record<string, [string, string] | null>; slot_min?: number; travel_min?: number; title?: string | null;
  instagram?: string | null; portfolio?: string[] | null; phonebook_id?: number | null; auto_reply?: boolean; auto_reply_text?: string | null;
  work_lat?: number | null; work_lng?: number | null; work_note?: string | null };
export type ProCat = { user_id: string; category_id: number; is_active?: boolean; price_from?: string | null };
export type ServiceRequest = {
  id: number; customer_id: string; category_id: number; title: string; details: string | null; photo_url: string | null;
  when_text: string | null; budget: string | null; area_id: number | null; building_id: number | null;
  status: 'open' | 'assigned' | 'done' | 'cancelled'; chosen_offer: number | null; verified: boolean; offers_count: number; created_at: string; pro_stars?: number | null;
  target_pro?: string | null; slot_at?: string | null; duration_min?: number | null; address?: string | null; lat?: number | null; lng?: number | null;
  photos?: string[]; budget_azn?: number | null; phase?: 'confirmed' | 'on_way' | 'arrived' | 'started' | 'finished' | null; final_price?: number | null;
  finish_note?: string | null; finish_photos?: string[]; resched_at?: string | null; resched_by?: string | null; resched_note?: string | null; cancel_reason?: string | null;
};
export type Offer = { id: number; request_id: number; pro_id: string; price: number | null; note: string | null; status: string; created_at: string;
  slot_at?: string | null; duration_min?: number | null; proposed_by?: 'pro' | 'customer'; updated_at?: string };
export type ChatItem = { id: number; last_at: string; last_text: string | null; other: string; name: string; avatar: string | null; is_pro: boolean; unread: number; blocked: boolean; closed?: boolean; request?: boolean; pending?: boolean; kind?: 'personal' | 'order' | 'service' };
export type Msg = { id: number; conv_id: number; sender_id: string | null; kind: 'text' | 'photo' | 'location' | 'request' | 'system' | 'offer' | 'slot' | 'reserve' | 'voice' | 'meet' | 'place' | 'pro' | 'contact';
  meta?: { price?: number | string; at?: string; people?: number; place?: string; place_id?: number; status?: 'pending' | 'accepted' | 'declined'; answer_note?: string | null; auto?: boolean; url?: string; dur?: number; step?: 'onway' | 'arrived' | 'done' | 'cancel'; steps?: Record<string, string> } | null; body: string | null; photos: string[];
  lat: number | null; lng: number | null; reply_to: number | null; request_id: number | null; edited_at: string | null; deleted_at: string | null; created_at: string; reacts?: Record<string, string> };
export type Review = { id: number; request_id: number; pro_id: string; customer_id: string; stars: number; price_fair: string; comment: string | null; verified: boolean; status: string; created_at: string };

export type Post = {
  id: number; kind: 'fikir' | 'komek' | 'paylas' | 'itdi' | 'tapildi'; author_id: string; title: string; body: string | null;
  photo_url: string | null; area_id: number | null; building_id: number | null; status: string; helper_id: string | null;
  likes_count: number; comments_count: number; pinned: boolean; created_at: string;
};
export type Comment = { id: number; user_id: string; body: string; created_at: string };
export type Poll = { id: number; question: string; options: string[]; area_id: number | null; building_id: number | null; closes_at: string | null; is_active: boolean; created_at: string; created_by?: string | null; by_resident?: boolean };

export type Announcement = { id: number; kind: string; title: string; body: string | null; pinned: boolean; area_id: number | null; photo_url: string | null; expires_at: string | null; created_at: string };

export type ListingKind = 'estate' | 'auto' | 'part';
export type Listing = {
  id: number; title: string | null; deal: 'sale' | 'rent' | 'daily' | 'buy'; property_type: string; rooms: number | null; area: number | null;
  floor: number | null; floors_total: number | null; building: string | null; area_id: number | null; price: number | null; currency: string;
  is_repaired: boolean; has_document: boolean; from_owner: boolean; description: string | null; contact_name: string | null;
  contact_phone: string; photos: string[]; status: string; featured: boolean; featured_until: string | null; views: number; created_at: string;
  kind: ListingKind; lat: number | null; lng: number | null; want_area: string | null; expires_at: string | null; fav_count: number;
  price_old: number | null; price_dropped_at: string | null; brand: string | null; model: string | null; year: number | null;
  mileage: number | null; fuel: string | null; gearbox: string | null; reject_note: string | null; owner_id: string | null;
};

export type Ride = {
  id: number; user_id: string; kind: 'offer' | 'need'; from_text: string; to_text: string; depart_at: string; seats: number; taken: number;
  note: string | null; status: string; full_name: string | null; avatar_url: string | null; building_id: number | null; area_id: number | null;
  phone: string | null; my_status: string | null;
  joins: { user_id: string; status: string; note: string | null; full_name: string | null; phone: string | null }[] | null;
};

export type Notification = { id: number; title: string; body: string; data: Record<string, unknown>; read_at: string | null; created_at: string };
export type PhoneEntry = { id: number; category_id: number | null; name: string; phone: string; phone2: string | null; whatsapp: string | null; description: string | null; address: string | null; work_hours: string | null; sort_order: number; is_active: boolean;
  owner_id?: string | null; service_category_id?: number | null };
export type PhoneCategory = { id: number; name: string; icon: string; sort_order: number; is_active?: boolean };
