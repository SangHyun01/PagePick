import { supabase } from "../lib/supabase";
import { trackEvent } from "../lib/analytics";
import { Book } from "../types/book";
import { enrichBook, lookupYes24Book } from "./yes24Service";

// ISBN으로 책 검색
export const searchBookByIsbn = async (isbn: string) => {
  if (!/^97[89]\d{10}$/.test(isbn)) {
    throw new Error(`ISBN 바코드가 아닌 것 같습니다.\n(스캔된 번호: ${isbn})`);
  }

  try {
    const book = await lookupYes24Book(isbn);
    return book ? { ...book, image: book.cover } : null;
  } catch (error) {
    console.error("Book search failed:", error);
    throw new Error("도서 검색에 실패했습니다. 잠시 후 다시 시도해 주세요.");
  }
};

// 이미지 업로드
const uploadImage = async (uri: string): Promise<string> => {
  try {
    const response = await fetch(uri);
    const blob = await response.blob();
    const arrayBuffer = await new Response(blob).arrayBuffer();

    const fileName = `${Date.now()}_${Math.random().toString(36).substring(7)}.jpg`;

    const { error } = await supabase.storage
      .from("covers")
      .upload(fileName, arrayBuffer, {
        contentType: "image/jpeg",
      });

    if (error) throw error;

    const { data } = supabase.storage.from("covers").getPublicUrl(fileName);
    return data.publicUrl;
  } catch (e) {
    console.error("Image upload failed", e);
    throw new Error("이미지 업로드에 실패했습니다.");
  }
};

// 책 불러오기
export const fetchBooks = async (): Promise<Book[]> => {
  const { data, error } = await supabase
    .from("books")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) throw error;
  return Promise.all((data || []).map(enrichBook));
};

// 책 추가
export const addBook = async (book: Partial<Book>) => {
  if (book.isbn && book.isbn.length > 0) {
    const { data: isbnCheck } = await supabase
      .from("books")
      .select("id")
      .eq("isbn", book.isbn)
      .maybeSingle();
    if (isbnCheck) throw new Error("이미 등록된 책입니다. (ISBN)");
  } else if (book.title && book.author) {
    const { data: titleCheck } = await supabase
      .from("books")
      .select("id")
      .eq("title", book.title)
      .eq("author", book.author)
      .maybeSingle();
    if (titleCheck) throw new Error("이미 등록된 책입니다. (제목/저자)");
  }

  let finalCoverUrl = book.cover_url;
  if (book.cover_url && !book.cover_url.startsWith("http")) {
    finalCoverUrl = await uploadImage(book.cover_url);
  }

  const { data: sessionData, error: sessionError } =
    await supabase.auth.getSession();
  if (sessionError || !sessionData.session) {
    throw new Error("User not authenticated.");
  }
  const user_id = sessionData.session.user.id;

  const bookToInsert = {
    ...book,
    cover_url: finalCoverUrl,
    user_id: user_id,
  };

  const { error } = await supabase.from("books").insert([bookToInsert]);

  if (error) throw error;

  trackEvent("book_added", {
    has_cover: Boolean(finalCoverUrl),
    source: book.isbn ? "isbn_or_search" : "manual",
    status: book.status ?? "unknown",
  });
};

// 책 상세 정보 업데이트 (제목, 저자, 상태, 리뷰 등)
export const updateBookDetails = async (
  id: number,
  updates: Partial<Book>,
) => {
  const { error } = await supabase.from("books").update(updates).eq("id", id);
  if (error) throw error;
};

// 책 삭제
export const deleteBook = async (id: number) => {
  const { error: sentenceError } = await supabase
    .from("sentences")
    .delete()
    .eq("book_id", id);
  if (sentenceError) throw sentenceError;

  const { error: bookError } = await supabase
    .from("books")
    .delete()
    .eq("id", id);
  if (bookError) throw bookError;
};

// 책 상태 업데이트
export const updateBookStatus = async (id: number, status: string) => {
  const { error } = await supabase
    .from("books")
    .update({ status })
    .eq("id", id);
  if (error) throw error;
};

// 책 ID로 책 정보 가져오기
export const getBookById = async (id: number): Promise<Book | null> => {
  const { data, error } = await supabase
    .from("books")
    .select("*")
    .eq("id", id)
    .single();

  if (error) {
    console.error("Error fetching book by id:", error);
    throw error;
  }
  return data ? enrichBook(data) : null;
};
