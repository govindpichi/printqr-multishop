-- PrintQR multi-tenant starter schema. Run in Supabase SQL Editor.
create extension if not exists pgcrypto;
create table if not exists public.shops (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id) on delete cascade,
 name text not null, slug text not null unique, bw_price numeric(8,2) not null default 3 check (bw_price>=0),
 color_price numeric(8,2) not null default 5 check (color_price>=0), active boolean not null default true,
 created_at timestamptz not null default now()
);
create table if not exists public.shop_members (
 shop_id uuid not null references public.shops(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 role text not null default 'owner' check (role in ('owner','staff')),
 primary key(shop_id,user_id)
);
create table if not exists public.orders (
 id uuid primary key default gen_random_uuid(), shop_id uuid not null references public.shops(id) on delete cascade,
 order_number text not null, customer_name text not null, customer_phone text,
 status text not null default 'new' check(status in ('new','processing','completed','cancelled')),
 total numeric(10,2) not null default 0 check(total>=0), created_at timestamptz not null default now(),
 unique(shop_id,order_number)
);
create table if not exists public.order_items (
 id uuid primary key default gen_random_uuid(), order_id uuid not null references public.orders(id) on delete cascade,
 file_name text not null, file_path text not null unique,
 print_type text not null check(print_type in ('bw','color')),
 pages integer not null default 1 check(pages between 1 and 1000), copies integer not null default 1 check(copies between 1 and 100),
 unit_price numeric(8,2) not null check(unit_price>=0), line_total numeric(10,2) not null check(line_total>=0),
 created_at timestamptz not null default now()
);
create index if not exists orders_shop_created_idx on public.orders(shop_id,created_at desc);
create index if not exists order_items_order_idx on public.order_items(order_id);

create or replace function public.create_shop_for_current_user(shop_name text, shop_slug text)
returns uuid language plpgsql security definer set search_path=public as $$
declare new_id uuid;
begin
 if auth.uid() is null then raise exception 'You must be signed in'; end if;
 if length(trim(shop_name))<2 or length(trim(shop_slug))<2 then raise exception 'Shop name and URL must contain at least 2 characters'; end if;
 insert into public.shops(owner_id,name,slug) values(auth.uid(),trim(shop_name),trim(shop_slug)) returning id into new_id;
 insert into public.shop_members(shop_id,user_id,role) values(new_id,auth.uid(),'owner');
 return new_id;
end; $$;
revoke all on function public.create_shop_for_current_user(text,text) from public;
grant execute on function public.create_shop_for_current_user(text,text) to authenticated;

create or replace function public.is_shop_member(target_shop uuid)
returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from public.shop_members where shop_id=target_shop and user_id=auth.uid());
$$;
create or replace function public.is_order_shop_member(target_order uuid)
returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from public.orders o join public.shop_members m on m.shop_id=o.shop_id where o.id=target_order and m.user_id=auth.uid());
$$;

alter table public.shops enable row level security;
alter table public.shop_members enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
create policy "public can read active shop directory" on public.shops for select using(active=true);
create policy "members can read own shops" on public.shops for select to authenticated using(public.is_shop_member(id));
create policy "members can read membership" on public.shop_members for select to authenticated using(user_id=auth.uid() or public.is_shop_member(shop_id));
create policy "customers create orders for active shops" on public.orders for insert to anon,authenticated with check(exists(select 1 from public.shops s where s.id=shop_id and s.active=true));
create policy "shop members read orders" on public.orders for select to authenticated using(public.is_shop_member(shop_id));
create policy "shop members update orders" on public.orders for update to authenticated using(public.is_shop_member(shop_id)) with check(public.is_shop_member(shop_id));
create policy "customers add items to active shop orders" on public.order_items for insert to anon,authenticated with check(exists(select 1 from public.orders o join public.shops s on s.id=o.shop_id where o.id=order_id and s.active=true));
create policy "shop members read order items" on public.order_items for select to authenticated using(public.is_order_shop_member(order_id));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('print-files','print-files',false,20971520,array['application/pdf','image/jpeg','image/png'])
on conflict(id) do update set public=false,file_size_limit=20971520,allowed_mime_types=array['application/pdf','image/jpeg','image/png'];
-- Storage object paths start with the shop UUID. Public customers may upload, but cannot list/read files.
create policy "customer upload into shop folder" on storage.objects for insert to anon,authenticated
with check(bucket_id='print-files' and (storage.foldername(name))[1] in (select id::text from public.shops where active=true));
create policy "shop members read their files" on storage.objects for select to authenticated
using(bucket_id='print-files' and (storage.foldername(name))[1] in (select shop_id::text from public.shop_members where user_id=auth.uid()));
create policy "shop members delete their files" on storage.objects for delete to authenticated
using(bucket_id='print-files' and (storage.foldername(name))[1] in (select shop_id::text from public.shop_members where user_id=auth.uid()));

-- Enable live order updates (Realtime). If the publication already contains orders, ignore the duplicate-table error.
alter publication supabase_realtime add table public.orders;
