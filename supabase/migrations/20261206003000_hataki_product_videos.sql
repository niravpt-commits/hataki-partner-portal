create table public.hataki_product_videos (
  business_id uuid not null references public.hataki_businesses(id),
  id text not null check (id ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$'),
  title text not null check (length(title) between 1 and 240),
  description text not null check (length(description) between 1 and 2000),
  path text not null check (split_part(path, '/', 1) = business_id::text and split_part(path, '/', 2) = id),
  created_at timestamptz not null default now(),
  primary key (business_id, id)
);
alter table public.hataki_product_videos enable row level security;
revoke all on public.hataki_product_videos from anon, authenticated;
grant select, insert on public.hataki_product_videos to authenticated;

create policy "Hataki members read product videos" on public.hataki_product_videos
  for select to authenticated using (exists (
    select 1 from public.hataki_memberships m
    where m.business_id = hataki_product_videos.business_id and m.user_id = (select auth.uid())
  ));
create policy "Hataki members add product videos" on public.hataki_product_videos
  for insert to authenticated with check (exists (
    select 1 from public.hataki_memberships m
    where m.business_id = hataki_product_videos.business_id and m.user_id = (select auth.uid())
  ));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('hataki-videos', 'hataki-videos', false, 41943040, array['video/mp4']);

create policy "Hataki members read video files" on storage.objects
  for select to authenticated using (bucket_id = 'hataki-videos' and exists (
    select 1 from public.hataki_memberships m
    where m.business_id::text = (storage.foldername(name))[1] and m.user_id = (select auth.uid())
  ));
create policy "Hataki members upload video files" on storage.objects
  for insert to authenticated with check (bucket_id = 'hataki-videos' and exists (
    select 1 from public.hataki_memberships m
    where m.business_id::text = (storage.foldername(name))[1] and m.user_id = (select auth.uid())
  ));
