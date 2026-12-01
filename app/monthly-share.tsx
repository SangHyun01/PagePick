import { useSpineColor, useSpineImage } from "@/components/BookshelfSpine";
import { showToast } from "@/lib/appFeedback";
import { fetchMonthlySummary } from "@/services/monthlySummaryService";
import { Book } from "@/types/book";
import { Ionicons } from "@expo/vector-icons";
import * as MediaLibrary from "expo-media-library";
import * as Sharing from "expo-sharing";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import ViewShot from "react-native-view-shot";

const themes = {
  wood: { label: "원목", bg: "#F1EBDD", text: "#374E40", muted: "#897F70", shelf: "#AA9073" },
  white: { label: "화이트", bg: "#FAFAF6", text: "#34483D", muted: "#89938C", shelf: "#D3D9D1" },
  dark: { label: "다크", bg: "#303C36", text: "#F7F3E9", muted: "#C5C9BC", shelf: "#776F5F" },
};
type Theme = keyof typeof themes;
type Summary = Awaited<ReturnType<typeof fetchMonthlySummary>>;

function MiniBook({ book, onReady }: { book: Book; onReady: (id: number) => void }) {
  const color = useSpineColor(book);
  const { imageUri, checking, onImageError } = useSpineImage(book);
  const [loadedUri, setLoadedUri] = useState<string | null>(null);
  useEffect(() => { if (!checking && (!imageUri || loadedUri === imageUri)) onReady(book.id); }, [checking, imageUri, loadedUri, book.id, onReady]);
  const characters = Array.from(book.title.replace(/\s+/g, ""));
  const title = (characters.length > 10 ? [...characters.slice(0, 9), "…"] : characters).join("\n");
  return <View style={[styles.miniBook, { backgroundColor: imageUri ? "transparent" : color, borderWidth: imageUri ? 0 : 1, height: 108 + Math.abs(book.id * 7) % 13 }]}>{imageUri ? <Image source={{ uri: imageUri }} style={StyleSheet.absoluteFill} resizeMode="contain" onLoad={() => setLoadedUri(imageUri)} onError={onImageError} /> : <><View style={styles.bookLine} /><Text style={styles.miniTitle} numberOfLines={10}>{title}</Text><View style={styles.bookLineBottom} /></>}</View>;
}

export default function MonthlyShareScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ year: string; month: string }>();
  const year = Number(params.year), month = Number(params.month);
  const validMonth = Number.isInteger(year) && year >= 1900 && year <= 9998 && Number.isInteger(month) && month >= 1 && month <= 12;
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [theme, setTheme] = useState<Theme>("wood");
  const [showPages, setShowPages] = useState(true);
  const [showSentences, setShowSentences] = useState(true);
  const [showTime, setShowTime] = useState(false);
  const [pageIndex, setPageIndex] = useState(0);
  const [readyBooks, setReadyBooks] = useState<Set<number>>(() => new Set());
  const markBookReady = useCallback((id: number) => setReadyBooks((previous) => previous.has(id) ? previous : new Set(previous).add(id)), []);
  const shot = useRef<ViewShot>(null);
  const colors = themes[theme];

  useEffect(() => {
    let alive = true;
    if (!validMonth) { setError(true); setLoading(false); return; }
    setLoading(true); setError(false); setPageIndex(0); setReadyBooks(new Set());
    fetchMonthlySummary(year, month).then((data) => { if (alive) setSummary(data); }).catch((err) => { console.error("Monthly summary failed:", err); if (alive) setError(true); }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [year, month, validMonth]);

  const pageCount = Math.max(1, Math.ceil((summary?.books.length ?? 0) / 10));
  const currentPage = Math.min(pageIndex, pageCount - 1);
  const rows = useMemo(() => {
    const output: Book[][] = [];
    const books = (summary?.books ?? []).slice(currentPage * 10, currentPage * 10 + 10);
    for (let i = 0; i < books.length; i += 5) output.push(books.slice(i, i + 5));
    return output;
  }, [summary, currentPage]);
  const pages = summary?.books.reduce((sum, book) => sum + (book.total_pages ?? 0), 0) ?? 0;
  const missingPages = summary?.books.filter((book) => !book.total_pages).length ?? 0;
  const seconds = summary?.durationSeconds ?? 0;
  const imagesReady = rows.every((row) => row.every((book) => readyBooks.has(book.id)));
  const capture = async (action: "save" | "share") => {
    if (busy || !summary || !imagesReady || !shot.current?.capture) return;
    setBusy(true);
    try {
      if (action === "save") {
        const permission = await MediaLibrary.requestPermissionsAsync(true);
        if (!permission.granted) { showToast("이미지를 저장하려면 사진 접근 권한이 필요해요.", "info"); return; }
      } else if (!(await Sharing.isAvailableAsync())) {
        showToast("이 기기에서는 공유 기능을 사용할 수 없어요.", "info"); return;
      }
      const uri = await shot.current.capture();
      if (action === "save") { await MediaLibrary.createAssetAsync(uri); showToast("월간 책장을 저장했어요.", "success"); }
      else await Sharing.shareAsync(uri, { mimeType: "image/png", dialogTitle: "월간 책장 공유하기", UTI: "public.png" });
    } catch (err) { console.error("Monthly image failed:", err); showToast("이미지를 처리하지 못했어요. 다시 시도해 주세요.", "error"); }
    finally { setBusy(false); }
  };

  return <View style={styles.container}>
    <Stack.Screen options={{ headerShown: false }} />
    <View style={styles.header}><TouchableOpacity onPress={() => router.back()} accessibilityLabel="뒤로"><Ionicons name="chevron-back" size={26} color="#375A4E" /></TouchableOpacity><Text style={styles.headerTitle}>월간 책장 만들기</Text><View style={{ width: 26 }} /></View>
    {loading ? <ActivityIndicator style={{ marginTop: 60 }} color="#375A4E" /> : error || !summary ? <Text style={styles.error}>월간 기록을 불러오지 못했어요. 다시 열어주세요.</Text> : <ScrollView contentContainerStyle={styles.content}>
      <ViewShot ref={shot} options={{ format: "png", quality: 1, result: "tmpfile" }} style={[styles.card, { backgroundColor: colors.bg }]}>
        <Text style={[styles.eyebrow, { color: colors.muted }]}>한 권씩 채워온 나의 시간</Text>
        <Text style={[styles.cardTitle, { color: colors.text }]}>{year}년 {month}월의 책장</Text>
        {summary.books.some((book) => book.yes24) && <Text style={[styles.note, { color: colors.muted }]}>도서 정보 제공: 예스24</Text>}
        {currentPage === 0 && <><View style={styles.stats}>
          <View style={styles.stat}><Text style={[styles.statValue, { color: colors.text }]}>{summary.books.length}권</Text><Text style={[styles.statLabel, { color: colors.muted }]}>완독한 책</Text></View>
          {showPages && <View style={styles.stat}><Text style={[styles.statValue, { color: colors.text }]}>{pages.toLocaleString()}p</Text><Text style={[styles.statLabel, { color: colors.muted }]}>완독 책 페이지</Text></View>}
          {showSentences && <View style={styles.stat}><Text style={[styles.statValue, { color: colors.text }]}>{summary.sentences}개</Text><Text style={[styles.statLabel, { color: colors.muted }]}>저장한 문장</Text></View>}
          {showTime && <View style={styles.stat}><Text style={[styles.statValue, { color: colors.text }]}>{Math.floor(seconds / 3600)}시간 {Math.floor(seconds % 3600 / 60)}분</Text><Text style={[styles.statLabel, { color: colors.muted }]}>독서 시간</Text></View>}
        </View>
        {showPages && missingPages > 0 && <Text style={[styles.note, { color: colors.muted }]}>페이지 미입력 {missingPages}권 제외</Text>}</>}
        {rows.length ? rows.map((row, index) => <View key={index} style={styles.cardShelf}><View style={styles.booksRow}>{row.map((book) => <MiniBook key={book.id} book={book} onReady={markBookReady} />)}</View><View style={[styles.board, { backgroundColor: colors.shelf }]} /></View>) : <Text style={[styles.emptyCard, { color: colors.muted }]}>이번 달 완독한 책이 아직 없어요</Text>}
        {pageCount > 1 && <Text style={[styles.pageNumber, { color: colors.muted }]}>{currentPage + 1} / {pageCount}</Text>}
        <Text style={[styles.brand, { color: colors.text }]}>PagePick</Text><Text style={[styles.tagline, { color: colors.muted }]}>책 속의 문장, 나만의 기록.</Text>
      </ViewShot>
      {pageCount > 1 && <View style={styles.pagination}>
        <TouchableOpacity disabled={busy || currentPage === 0} accessibilityLabel="이전 페이지" accessibilityRole="button" onPress={() => setPageIndex(currentPage - 1)} style={[styles.pageButton, currentPage === 0 && styles.pageButtonDisabled]}><Ionicons name="chevron-back" size={20} color="#375A4E" /><Text style={styles.pageButtonText}>이전</Text></TouchableOpacity>
        <Text style={styles.pageIndicator}>{currentPage + 1} / {pageCount}</Text>
        <TouchableOpacity disabled={busy || currentPage === pageCount - 1} accessibilityLabel="다음 페이지" accessibilityRole="button" onPress={() => setPageIndex(currentPage + 1)} style={[styles.pageButton, currentPage === pageCount - 1 && styles.pageButtonDisabled]}><Text style={styles.pageButtonText}>다음</Text><Ionicons name="chevron-forward" size={20} color="#375A4E" /></TouchableOpacity>
      </View>}
      {pageCount > 1 && <Text style={styles.pageHelper}>현재 보고 있는 페이지만 저장하거나 공유해요. 통계는 첫 페이지에 표시돼요.</Text>}
      <Text style={styles.sectionTitle}>책장 테마</Text><View style={styles.options}>{(Object.keys(themes) as Theme[]).map((key) => <TouchableOpacity key={key} style={[styles.option, theme === key && styles.optionSelected]} onPress={() => setTheme(key)}><Text style={[styles.optionText, theme === key && styles.optionTextSelected]}>{themes[key].label}</Text></TouchableOpacity>)}</View>
      <Text style={styles.sectionTitle}>공유할 통계</Text><Text style={styles.helper}>완독한 책은 항상 표시돼요</Text>
      {([["완독 책 페이지", showPages, setShowPages], ["저장한 문장", showSentences, setShowSentences], ["독서 시간", showTime, setShowTime]] as const).map(([label, checked, toggle]) => <TouchableOpacity key={label} style={styles.checkRow} onPress={() => toggle(!checked)} accessibilityRole="checkbox" accessibilityState={{ checked }}><Ionicons name={checked ? "checkbox" : "square-outline"} size={22} color={checked ? "#375A4E" : "#AAB4AC"} /><Text style={styles.checkText}>{label}</Text></TouchableOpacity>)}
      <Text style={styles.helper}>문장과 독서 시간은 선택한 달의 전체 기록이에요.</Text>
      {!imagesReady && <Text style={styles.helper}>책등 이미지를 불러오고 있어요.</Text>}
      <View style={styles.buttons}><TouchableOpacity disabled={busy || !imagesReady} style={[styles.button, styles.secondary, (busy || !imagesReady) && { opacity: 0.5 }]} onPress={() => void capture("save")}><Text style={styles.secondaryText}>이미지 저장</Text></TouchableOpacity><TouchableOpacity disabled={busy || !imagesReady} style={[styles.button, styles.primary, (busy || !imagesReady) && { opacity: 0.5 }]} onPress={() => void capture("share")}><Text style={styles.primaryText}>{busy ? "준비 중..." : "공유하기"}</Text></TouchableOpacity></View>
    </ScrollView>}
  </View>;
}

const styles = StyleSheet.create({
  pagination: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 20, marginTop: 14 },
  pageButton: { flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 7, paddingHorizontal: 12, borderRadius: 12, backgroundColor: "#E8EFEA" },
  pageButtonDisabled: { opacity: 0.35 },
  pageButtonText: { color: "#375A4E", fontWeight: "600" },
  pageIndicator: { color: "#405148", fontWeight: "700" },
  pageHelper: { color: "#87958C", fontSize: 12, textAlign: "center", marginTop: 10 },
  pageNumber: { textAlign: "center", fontSize: 11, marginTop: 18 },
  container: { flex: 1, backgroundColor: "#F7F5F0" }, header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 45, paddingHorizontal: 20, paddingBottom: 15 }, headerTitle: { color: "#24332D", fontSize: 19, fontWeight: "700" }, content: { padding: 18, paddingBottom: 55 }, error: { textAlign: "center", color: "#78857E", marginTop: 60 },
  card: { borderRadius: 18, paddingHorizontal: 18, paddingTop: 25, paddingBottom: 24, overflow: "hidden" }, eyebrow: { textAlign: "center", fontSize: 11 }, cardTitle: { textAlign: "center", fontSize: 21, fontWeight: "700", marginTop: 5 }, stats: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", marginTop: 18, gap: 12 }, stat: { alignItems: "center", minWidth: 54 }, statValue: { fontSize: 18, fontWeight: "700" }, statLabel: { fontSize: 10, marginTop: 3 }, note: { textAlign: "center", fontSize: 10, marginTop: 6 }, cardShelf: { marginTop: 25 }, booksRow: { flexDirection: "row", alignItems: "flex-end", justifyContent: "center", gap: 5, paddingHorizontal: 5 }, miniBook: { width: 40, borderRadius: 4, justifyContent: "flex-start", alignItems: "center", overflow: "hidden", borderWidth: 1, borderColor: "rgba(0,0,0,0.12)" }, bookLine: { height: 1, width: "65%", backgroundColor: "rgba(255,255,255,0.5)", marginTop: 7, marginBottom: 5 }, bookLineBottom: { position: "absolute", bottom: 7, height: 1, width: "65%", backgroundColor: "rgba(255,255,255,0.4)" }, miniTitle: { color: "#FFFEF8", fontSize: 9, fontWeight: "700", lineHeight: 9, textAlign: "center" }, board: { height: 8, borderRadius: 2 }, emptyCard: { textAlign: "center", marginVertical: 55, fontSize: 13 }, brand: { textAlign: "center", fontWeight: "700", fontSize: 17, marginTop: 35 }, tagline: { textAlign: "center", fontSize: 10, marginTop: 5 },
  sectionTitle: { fontSize: 15, fontWeight: "700", color: "#24332D", marginTop: 23, marginBottom: 10 }, options: { flexDirection: "row", gap: 8 }, option: { paddingVertical: 9, paddingHorizontal: 18, borderRadius: 20, backgroundColor: "#FFFDFC", borderWidth: 1, borderColor: "#DEE6DD" }, optionSelected: { backgroundColor: "#375A4E", borderColor: "#375A4E" }, optionText: { color: "#557A68", fontWeight: "600" }, optionTextSelected: { color: "white" }, helper: { color: "#87958C", fontSize: 12, marginBottom: 8 }, checkRow: { flexDirection: "row", alignItems: "center", gap: 9, paddingVertical: 8 }, checkText: { color: "#405148", fontSize: 14 }, buttons: { flexDirection: "row", gap: 10, marginTop: 20 }, button: { flex: 1, alignItems: "center", paddingVertical: 15, borderRadius: 14 }, secondary: { backgroundColor: "#FFFDFC", borderWidth: 1, borderColor: "#DCE5DB" }, primary: { backgroundColor: "#375A4E" }, secondaryText: { color: "#375A4E", fontWeight: "700" }, primaryText: { color: "white", fontWeight: "700" },
});
