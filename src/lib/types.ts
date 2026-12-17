export type Settings = {
  user_id?: string;
  business_name: string;
  currency: string;
  energy_price: number;
  labor_hour: number;
  margin_pct: number;
  fee_pct: number;
  tax_pct: number;
  failure_pct: number;
  low_stock_g: number;
};

export type Vendor = {
  id: number;
  name: string;
  website: string | null;
  empty_spool_weight: number | null;
  comment: string | null;
  created_at?: string;
};

export type Filament = {
  id: number;
  vendor_id: number | null;
  name: string;
  material: string;
  color_hex: string | null;
  multi_color_hexes: string | null;
  diameter: number;
  density: number;
  weight: number | null;
  spool_weight: number | null;
  price: number | null;
  extruder_temp: number | null;
  bed_temp: number | null;
  article_number: string | null;
  external_id: string | null;
  comment: string | null;
  created_at?: string;
  vendor?: Vendor | null;
};

export type Spool = {
  id: number;
  filament_id: number;
  initial_weight: number;
  used_weight: number;
  spool_weight: number | null;
  price: number | null;
  location: string | null;
  lot_nr: string | null;
  first_used: string | null;
  last_used: string | null;
  archived: boolean;
  comment: string | null;
  printer_id: number | null;
  slot: string | null;
  created_at?: string;
  filament?: Filament | null;
};

export type PrinterSlot = {
  id: string;
  type?: string | null;
  color?: string | null;
  remain?: number | null;
  active?: boolean;
  empty?: boolean;
};

export type PrinterStatus = {
  state: 'idle' | 'printing' | 'paused' | 'finished' | 'failed' | 'offline' | 'unknown';
  raw_state?: string;
  progress?: number;
  file?: string;
  remaining_min?: number;
  elapsed_min?: number;
  nozzle?: number;
  nozzle_target?: number;
  bed?: number;
  bed_target?: number;
  chamber?: number;
  layer?: number;
  total_layers?: number;
  slots?: PrinterSlot[];
  active_slot?: string | null;
  error?: string | null;
};

export type PrinterConnection = {
  enabled?: boolean;
  ip?: string;
  serial?: string;
  access_code?: string;
  check_code?: string;
};

export type Printer = {
  id: number;
  name: string;
  model: string | null;
  kind: 'bambu' | 'flashforge' | 'other';
  power_w: number;
  purchase_price: number;
  life_hours: number;
  maintenance_hour: number;
  hours_offset: number;
  notes: string | null;
  connection: PrinterConnection | null;
  status: PrinterStatus | null;
  status_updated_at: string | null;
  active_job_id: number | null;
  created_at?: string;
};

export type Usage = { spool_id: number; grams: number };

export type PrintJob = {
  id: number;
  name: string | null;
  printer_id: number | null;
  product_id: number | null;
  quantity: number;
  status: 'printing' | 'review' | 'done' | 'failed';
  started_at: string | null;
  finished_at: string | null;
  duration_min: number;
  usage: Usage[];
  usage_applied: boolean;
  cost: number;
  source: string;
  meta: {
    result?: string;
    slots_used?: string[];
    estimated_grams?: number;
    file?: string;
  } | null;
  notes: string | null;
  created_at?: string;
};

export type CalcFilament = {
  filament_id: number | null;
  label?: string;
  grams: number;
  price_kg: number;
};

export type CalcExtra = { name: string; value: number };

export type CalcInput = {
  filaments: CalcFilament[];
  print_h: number;
  print_m: number;
  units: number;
  printer_id: number | null;
  power_w: number;
  energy_price: number;
  machine_price: number;
  machine_life_h: number;
  maintenance_h: number;
  prep_min: number;
  post_min: number;
  labor_hour: number;
  failure_pct: number;
  extras: CalcExtra[];
  packaging: number;
  margin_pct: number;
  fee_pct: number;
  fixed_fee: number;
  tax_pct: number;
  channel?: string;
  /** frete pago por você em cada canal (R$ por peça) */
  shipping?: Record<string, number>;
  price_override: number | null;
};

export type Product = {
  id: number;
  name: string;
  sku: string | null;
  description: string | null;
  image_url: string | null;
  calc: Partial<CalcInput> | null;
  price: number;
  unit_cost: number;
  stock_qty: number;
  active: boolean;
  created_at?: string;
};

export type Sale = {
  id: number;
  date: string;
  product_id: number | null;
  description: string | null;
  qty: number;
  unit_price: number;
  unit_cost: number;
  fees: number;
  shipping: number;
  channel: string | null;
  customer: string | null;
  notes: string | null;
};

export type OrderStatus = 'quote' | 'approved' | 'printing' | 'finishing' | 'shipped' | 'delivered' | 'cancelled';

export type OrderItem = {
  kind: 'product' | 'custom';
  product_id: number | null;
  name: string;
  qty: number;
  unit_price: number;
  unit_cost: number;
  // peça sob medida (valores do fatiador, por peça)
  grams?: number;
  print_min?: number;
  filament_id?: number | null;
  printer_id?: number | null;
  post_min?: number;
  extras?: number;
  auto_price?: boolean; // preço segue o sugerido até você editar
};

export type Order = {
  id: number;
  customer: string;
  title: string | null;
  channel: string | null;
  status: OrderStatus;
  due_date: string | null;
  items: OrderItem[];
  total: number;
  cost: number;
  fees: number;
  shipping: number;
  sale_id: number | null;
  notes: string | null;
  created_at?: string;
  updated_at?: string;
};

export type Expense = {
  id: number;
  date: string;
  description: string;
  category: string | null;
  amount: number;
  notes: string | null;
};
