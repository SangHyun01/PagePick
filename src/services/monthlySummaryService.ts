import { supabase } from "@/lib/supabase";
import { Book } from "@/types/book";
import { enrichBook } from "@/services/yes24Service";

export async function fetchMonthlySummary(year: number, month: number) {
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) throw new Error("로그인이 필요합니다.");
  const start = new Date(year, month - 1, 1).toISOString();
  const end = new Date(year, month, 1).toISOString();
  const [bookResult, sentenceResult] = await Promise.all([
    supabase.from("books").select("*").eq("user_id", user.id).eq("status", "finished").gte("finished_at", start).lt("finished_at", end).order("finished_at"),
    supabase.from("sentences").select("id", { count: "exact", head: true }).eq("user_id", user.id).gte("create_at", start).lt("create_at", end),
  ]);
  if (bookResult.error) throw bookResult.error;
  if (sentenceResult.error) throw sentenceResult.error;
  let durationSeconds = 0;
  const batchSize = 1000;
  for (let offset = 0; ; offset += batchSize) {
    const result = await supabase.from("reading_sessions").select("duration_seconds").eq("user_id", user.id).gte("created_at", start).lt("created_at", end).order("id").range(offset, offset + batchSize - 1);
    if (result.error) throw result.error;
    durationSeconds += (result.data ?? []).reduce((sum, session) => sum + (session.duration_seconds || 0), 0);
    if (!result.data || result.data.length < batchSize) break;
  }
  return { books: await Promise.all(((bookResult.data ?? []) as Book[]).map(enrichBook)), sentences: sentenceResult.count ?? 0, durationSeconds };
}
