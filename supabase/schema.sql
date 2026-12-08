-- =====================================================================
-- PrintManager 3D — esquema do banco (Supabase / Postgres)
-- Cole este arquivo inteiro em: Supabase > SQL Editor > New query > Run
-- Pode ser executado de novo sem perder dados (idempotente).
-- =====================================================================

-- ---------- Configurações (1 linha por usuário) ----------
create table if not exists settings (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  business_name text default 'Minha Impressão 3D',
  currency text default 'BRL',
  energy_price numeric default 0.95,       -- R$ por kWh
  labor_hour numeric default 25,           -- R$ por hora de trabalho
  margin_pct numeric default 50,
  fee_pct numeric default 0,
  tax_pct numeric default 0,
  failure_pct numeric default 5,
  low_stock_g numeric default 200,
  updated_at timestamptz default now()
);

-- ---------- Fabricantes ----------
create table if not exists vendors (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  website text,
  empty_spool_weight numeric,
  comment text,
  created_at timestamptz default now()
);

-- ---------- Filamentos (o "produto" do fabricante) ----------
create table if not exists filaments (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  vendor_id bigint references vendors on delete set null,
  name text not null,
  material text not null default 'PLA',
  color_hex text,
  multi_color_hexes text,                  -- "FF0000,00FF00" para multicor
  diameter numeric not null default 1.75,
  density numeric not null default 1.24,
  weight numeric default 1000,             -- peso líquido do filamento (g)
  spool_weight numeric,                    -- peso do carretel vazio (g)
  price numeric,                           -- preço do carretel cheio
  extruder_temp int,
  bed_temp int,
  article_number text,
  external_id text,                        -- id do SpoolmanDB
  comment text,
  created_at timestamptz default now()
);

-- ---------- Impressoras ----------
create table if not exists printers (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  model text,
  kind text not null default 'other',      -- bambu | flashforge | other
  power_w numeric default 150,
  purchase_price numeric default 0,
  life_hours numeric default 5000,
  maintenance_hour numeric default 0.5,
  hours_offset numeric default 0,
  notes text,
  connection jsonb default '{}'::jsonb,     -- {enabled, ip, serial, access_code, check_code}
  status jsonb,                             -- preenchido pela ponte (bridge)
  status_updated_at timestamptz,
  active_job_id bigint,
  created_at timestamptz default now()
);

-- ---------- Carretéis (estoque físico) ----------
create table if not exists spools (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  filament_id bigint not null references filaments on delete restrict,
  initial_weight numeric not null default 1000,
  used_weight numeric not null default 0,
  spool_weight numeric,
  price numeric,
  location text,
  lot_nr text,
  first_used timestamptz,
  last_used timestamptz,
  archived boolean not null default false,
  comment text,
  printer_id bigint references printers on delete set null,
  slot text,
  created_at timestamptz default now()
);

-- ---------- Produtos ----------
create table if not exists products (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  sku text,
  description text,
  image_url text,
  calc jsonb default '{}'::jsonb,           -- entradas da calculadora
  price numeric default 0,                  -- preço de venda
  unit_cost numeric default 0,              -- custo unitário calculado
  stock_qty int default 0,
  active boolean default true,
  created_at timestamptz default now()
);

-- ---------- Impressões (jobs) ----------
create table if not exists print_jobs (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text,
  printer_id bigint references printers on delete set null,
  product_id bigint references products on delete set null,
  quantity int default 1,
  status text not null default 'done',     -- printing | review | done | failed
  started_at timestamptz default now(),
  finished_at timestamptz,
  duration_min numeric default 0,
  usage jsonb default '[]'::jsonb,          -- [{spool_id, grams}]
  usage_applied boolean default false,
  cost numeric default 0,
  source text default 'manual',             -- manual | bridge
  meta jsonb default '{}'::jsonb,
  notes text,
  created_at timestamptz default now()
);

-- ---------- Vendas ----------
create table if not exists sales (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  date date not null default current_date,
  product_id bigint references products on delete set null,
  description text,
  qty int not null default 1,
  unit_price numeric not null default 0,
  unit_cost numeric default 0,
  fees numeric default 0,
  shipping numeric default 0,
  channel text,
  customer text,
  notes text,
  created_at timestamptz default now()
);

-- ---------- Despesas ----------
create table if not exists expenses (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  date date not null default current_date,
  description text not null,
  category text default 'Outros',
  amount numeric not null default 0,
  notes text,
  created_at timestamptz default now()
);

-- ---------- Pedidos / orçamentos ----------
create table if not exists orders (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  customer text not null,
  title text,
  channel text default 'Venda direta',
  status text not null default 'quote',     -- quote | approved | printing | finishing | shipped | delivered | cancelled
  due_date date,
  items jsonb default '[]'::jsonb,          -- itens do pedido (produto do catálogo ou peça sob medida)
  total numeric default 0,                  -- valor cobrado do cliente
  cost numeric default 0,                   -- custo de produção
  fees numeric default 0,                   -- taxas da plataforma
  shipping numeric default 0,               -- frete pago por você
  sale_id bigint references sales on delete set null,
  notes text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- ---------- Colunas novas (para quem já rodou uma versão antiga) ----------
alter table sales add column if not exists shipping numeric default 0;

-- ---------- Segurança: cada usuário só vê os próprios dados ----------
do $$
declare t text;
begin
  foreach t in array array['vendors','filaments','printers','spools','products','print_jobs','sales','expenses','settings','orders'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists own_rows on %I', t);
    execute format('create policy own_rows on %I for all using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

-- ---------- Funções ----------
-- Desconta (ou devolve, com valor negativo) filamento de um carretel
create or replace function use_spool(p_spool bigint, p_grams numeric)
returns spools language sql security invoker as $$
  update spools
     set used_weight = greatest(0, used_weight + p_grams),
         first_used  = case when p_grams > 0 then coalesce(first_used, now()) else first_used end,
         last_used   = case when p_grams > 0 then now() else last_used end
   where id = p_spool
  returning *;
$$;

-- Ajusta estoque de produto (positivo = entrada, negativo = saída)
create or replace function adjust_stock(p_product bigint, p_qty int)
returns products language sql security invoker as $$
  update products set stock_qty = coalesce(stock_qty,0) + p_qty where id = p_product returning *;
$$;

create index if not exists spools_filament_idx on spools(filament_id);
create index if not exists jobs_status_idx on print_jobs(status);
create index if not exists sales_date_idx on sales(date);
create index if not exists expenses_date_idx on expenses(date);
create index if not exists orders_status_idx on orders(status);

-- ---------- Permissões ----------
-- Projetos novos do Supabase não liberam as tabelas automaticamente para a API.
-- Sem isto aparece "permission denied for table ...". O RLS acima continua
-- garantindo que cada usuário só vê as próprias linhas.
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on function use_spool(bigint, numeric), adjust_stock(bigint, int) to authenticated, service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated, service_role;
alter default privileges in schema public grant usage, select on sequences to authenticated, service_role;
