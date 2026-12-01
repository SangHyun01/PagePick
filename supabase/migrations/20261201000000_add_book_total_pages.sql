alter table public.books add column if not exists total_pages integer;
alter table public.books add constraint books_total_pages_valid check (total_pages is null or total_pages between 1 and 99999);
