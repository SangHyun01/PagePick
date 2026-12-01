alter table public.books add column if not exists metadata_source text;
comment on column public.books.metadata_source is 'External metadata provider identifier; user data remains in books.';
