-- Product types (Fan, Microwave, Blender, ...) become a table, so users with the new
-- "Add product types" permission can add more. Before this they were a fixed enum.
-- Existing products keep their type: the three old values are inserted with the same keys.

create table product_types (
  key text primary key check (key ~ '^[a-z0-9]+(_[a-z0-9]+)*$'),
  label text not null check (length(trim(label)) between 1 and 40),
  created_at timestamptz not null default now()
);
create unique index product_types_label_idx on product_types (lower(label));

insert into product_types (key, label) values
  ('fan', 'Fan'), ('microwave', 'Microwave'), ('blender', 'Blender');

-- product_models.category: enum -> text that must be a known type.
alter table product_models alter column category type text using category::text;
alter table product_models
  add constraint product_models_category_fkey foreign key (category) references product_types (key);

-- New permission key.
alter table profiles drop constraint profiles_permissions_known;
alter table profiles add constraint profiles_permissions_known check (
  permissions <@ array[
    'stores.add', 'stores.delete', 'stores.assign_area_rep',
    'products.add', 'products.toggle', 'products.add_type'
  ]::text[]
);

-- Access: any signed-in user can read types; adding needs the permission (managers always can).
revoke all on product_types from anon;
grant select, insert on product_types to authenticated;
grant all on product_types to service_role;

alter table product_types enable row level security;
create policy "read product types" on product_types for select to authenticated using (true);
create policy "add product types" on product_types for insert to authenticated
  with check (has_perm('products.add_type'));
