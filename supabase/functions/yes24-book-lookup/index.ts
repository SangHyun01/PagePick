import "@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "@supabase/server";

type YesBook = { isbn13?: string; title?: string; author?: string; cover?: string; sideCover?: string; link?: string; pages?: number | null };

export default {
  fetch: withSupabase({ auth: "user" }, async (request, ctx) => {
    if (request.method !== "POST") return Response.json({ error: "지원하지 않는 요청입니다." }, { status: 405 });
    const { data: { user }, error: authError } = await ctx.supabase.auth.getUser();
    if (authError || !user) return Response.json({ error: "로그인이 필요합니다." }, { status: 401 });

    let isbn: unknown;
    try { ({ isbn } = await request.json()); }
    catch { return Response.json({ error: "잘못된 요청입니다." }, { status: 400 }); }
    if (typeof isbn !== "string" || !/^97[89]\d{10}$/.test(isbn)) {
      return Response.json({ error: "올바른 ISBN 바코드를 스캔해 주세요." }, { status: 400 });
    }
    const key = Deno.env.get("YES24_API_KEY");
    if (!key) return Response.json({ error: "도서 검색 설정이 완료되지 않았습니다." }, { status: 503 });

    try {
      const url = new URL("https://apis.yes24.com/v1/goods/itemDetail");
      url.searchParams.set("searchType", "ISBN13");
      url.searchParams.set("query", isbn);
      url.searchParams.set("detail", "Y");
      const response = await fetch(url, { headers: { "X-Api-Key": key }, signal: AbortSignal.timeout(10000) });
      if (response.status === 404) {
        const missing = await response.json().catch(() => null);
        if (["GOODS_001", "GOODS_002", "SEARCH_002"].includes(missing?.errorCode)) return Response.json({ book: null });
      }
      if (!response.ok) {
        console.error("YES24 request failed", { status: response.status });
        return Response.json({ error: "도서 검색 서비스에 연결하지 못했습니다." }, { status: 502 });
      }
      const data = await response.json();
      if (data.success !== true || !Array.isArray(data.data?.items)) {
        console.error("YES24 returned an invalid response");
        return Response.json({ error: "도서 검색 결과를 확인하지 못했습니다." }, { status: 502 });
      }
      const book = (data.data.items as YesBook[]).find((item) => item.isbn13 === isbn);
      return Response.json({ book: book ? {
        isbn, title: book.title ?? "", author: book.author ?? "", cover: book.cover ?? "",
        sideCover: book.sideCover ?? "", link: book.link ?? "", pages: book.pages ?? null,
      } : null });
    } catch (error) {
      console.error("YES24 request failed", error instanceof Error ? error.name : "unknown");
      return Response.json({ error: "도서 검색 서비스에 연결하지 못했습니다." }, { status: 502 });
    }
  }),
};
