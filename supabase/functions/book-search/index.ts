import "@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "@supabase/server";

export default {
  fetch: withSupabase({ auth: "user" }, async (req, ctx) => {
    if (req.method !== "POST") return Response.json({ error: "지원하지 않는 요청입니다." }, { status: 405 });
    const { data: { user }, error: authError } = await ctx.supabase.auth.getUser();
    if (authError || !user) return Response.json({ error: "로그인이 필요합니다." }, { status: 401 });

    let isbn: unknown;
    try {
      ({ isbn } = await req.json());
    } catch {
      return Response.json({ error: "잘못된 요청입니다." }, { status: 400 });
    }
    if (typeof isbn !== "string" || !/^97[89]\d{10}$/.test(isbn)) {
      return Response.json({ error: "올바른 ISBN 바코드를 스캔해 주세요." }, { status: 400 });
    }

    const apiKey = Deno.env.get("KAKAO_REST_API_KEY");
    if (!apiKey) {
      console.error("KAKAO_REST_API_KEY is not configured");
      return Response.json({ error: "도서 검색 설정이 완료되지 않았습니다." }, { status: 503 });
    }

    try {
      const url = new URL("https://dapi.kakao.com/v3/search/book");
      url.searchParams.set("query", isbn);
      url.searchParams.set("target", "isbn");
      url.searchParams.set("size", "10");
      const response = await fetch(url, { headers: { Authorization: `KakaoAK ${apiKey}` } });
      if (!response.ok) {
        console.error("Kakao book search failed", { status: response.status });
        return Response.json({ error: "도서 검색 서비스에 연결하지 못했습니다." }, { status: 502 });
      }
      const data = await response.json();
      const books = Array.isArray(data.documents) ? data.documents : [];
      const book = books.find((item: { isbn?: string }) => item.isbn?.split(/\s+/).includes(isbn));
      return Response.json({ book: book ? {
        title: book.title,
        author: Array.isArray(book.authors) ? book.authors.join(", ") : "",
        image: book.thumbnail ?? "",
      } : null });
    } catch (error) {
      console.error("Kakao book search request failed", error);
      return Response.json({ error: "도서 검색 서비스에 연결하지 못했습니다." }, { status: 502 });
    }
  }),
};
