import { supabase } from "@/lib/supabase";
import { Book } from "@/types/book";

export type Yes24Book = { isbn: string; title: string; author: string; cover: string; sideCover: string; link: string; pages: number | null };
const cache = new Map<string, { expires: number; book: Yes24Book | null }>();
const pending = new Map<string, Promise<Yes24Book | null>>();
let active = 0;
const waiting: (() => void)[] = [];

async function lookup(isbn: string): Promise<Yes24Book | null> {
  if (!/^97[89]\d{10}$/.test(isbn)) return null;
  const cached = cache.get(isbn);
  if (cached && cached.expires > Date.now()) return cached.book;
  const inflight = pending.get(isbn);
  if (inflight) return inflight;
  const task = (async () => {
    if (active >= 3) await new Promise<void>((resolve) => waiting.push(resolve));
    active++;
    try {
      const { data, error } = await supabase.functions.invoke<{ book: Yes24Book | null }>("yes24-book-lookup", { body: { isbn } });
      if (error) throw error;
      const book = data?.book ?? null;
      cache.set(isbn, { book, expires: Date.now() + (book ? 6 * 60 * 60 * 1000 : 15 * 60 * 1000) });
      return book;
    } finally {
      active--;
      waiting.shift()?.();
    }
  })();
  pending.set(isbn, task);
  try { return await task; } finally { pending.delete(isbn); }
}

export const lookupYes24Book = lookup;

export async function enrichBook(book: Book): Promise<Book> {
  if (!book.isbn) return book;
  try {
    const info = await lookup(book.isbn);
    if (!info) return book;
    const isYes = book.metadata_source === "yes24";
    return {
      ...book,
      title: isYes && book.title === `ISBN ${book.isbn}` ? (info.title || book.title) : book.title,
      author: isYes && !book.author ? info.author : book.author,
      cover_url: isYes && !book.cover_url ? info.cover : book.cover_url,
      total_pages: isYes && !book.total_pages ? info.pages : book.total_pages,
      yes24: info,
    };
  } catch (error) {
    console.warn("YES24 metadata unavailable", error);
    return book;
  }
}
