-- PrintQR: secure public customer order submission
-- Run this once in Supabase SQL Editor. It does not make orders publicly readable.

create or replace function public.submit_customer_order(
  p_shop_id uuid,
  p_order_number text,
  p_customer_name text,
  p_customer_phone text,
  p_total numeric,
  p_items jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order_id uuid;
  v_item_count integer;
begin
  if p_shop_id is null
     or p_order_number is null
     or length(btrim(p_order_number)) < 3
     or p_customer_name is null
     or length(btrim(p_customer_name)) < 1
     or length(btrim(p_customer_name)) > 120
     or p_total is null
     or p_total < 0
     or p_items is null
     or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Invalid order information';
  end if;

  v_item_count := jsonb_array_length(p_items);
  if v_item_count < 1 or v_item_count > 30 then
    raise exception 'An order must contain between 1 and 30 files';
  end if;

  if not exists (
    select 1
    from public.shops s
    where s.id = p_shop_id
      and s.active = true
  ) then
    raise exception 'This shop is not currently accepting orders';
  end if;

  -- Every uploaded object must belong to this shop and already exist
  -- in the private print-files bucket.
  if exists (
    select 1
    from jsonb_to_recordset(p_items) as x(file_path text)
    left join storage.objects o
      on o.bucket_id = 'print-files'
     and o.name = x.file_path
    where x.file_path is null
       or split_part(x.file_path, '/', 1) <> p_shop_id::text
       or o.name is null
  ) then
    raise exception 'One or more uploaded files are missing or do not belong to this shop';
  end if;

  insert into public.orders (
    shop_id, order_number, customer_name, customer_phone, total, status
  )
  values (
    p_shop_id,
    btrim(p_order_number),
    btrim(p_customer_name),
    nullif(btrim(coalesce(p_customer_phone, '')), ''),
    p_total,
    'new'
  )
  returning id into v_order_id;

  insert into public.order_items (
    order_id, file_name, file_path, print_type, pages, copies, unit_price, line_total
  )
  select
    v_order_id,
    x.file_name,
    x.file_path,
    x.print_type,
    x.pages,
    x.copies,
    x.unit_price,
    x.line_total
  from jsonb_to_recordset(p_items) as x(
    file_name text,
    file_path text,
    print_type text,
    pages integer,
    copies integer,
    unit_price numeric,
    line_total numeric
  );

  return v_order_id;
end;
$function$;

revoke all on function public.submit_customer_order(uuid, text, text, text, numeric, jsonb) from public;
revoke all on function public.submit_customer_order(uuid, text, text, text, numeric, jsonb) from anon, authenticated;
grant execute on function public.submit_customer_order(uuid, text, text, text, numeric, jsonb) to anon, authenticated;
