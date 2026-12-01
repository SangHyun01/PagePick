import { SIZES } from "@/constants/theme";
import BookshelfSpine from "@/components/BookshelfSpine";
import { spineWidth } from "@/lib/bookPages";
import { Book, BookStatus } from "@/types/book";
import { useBookshelfViewModel } from "@/view-models/useBookshelfViewModel";
import { Ionicons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect, useRouter } from "expo-router";
import LinearGradient from "react-native-linear-gradient";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Easing,
  FlatList,
  Image,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";

const PADDING = SIZES.padding;

const STATUS_MAP: Record<BookStatus | "all", string> = {
  all: "전체",
  wish: "읽을 책",
  reading: "읽는 중",
  finished: "읽은 책",
};
const STATUS_OPTIONS = Object.keys(STATUS_MAP) as (BookStatus | "all")[];

type OpeningBook = { book: Book; x: number; y: number; width: number; height: number; color: string; imageUri?: string };

function OpeningAnimation({ item, onFinish }: { item: OpeningBook; onFinish: () => void }) {
  const progress = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const animation = Animated.timing(progress, { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    animation.start(({ finished }) => { if (finished) onFinish(); });
    return () => animation.stop();
  }, [onFinish, progress]);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Animated.View style={[styles.openingSpine, item.imageUri && styles.openingImageSpine, { position: "absolute", left: item.x, top: item.y, width: item.width, height: item.height, backgroundColor: item.imageUri ? "transparent" : item.color, transform: [
        { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [0, -24] }) },
        { scale: progress.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] }) },
      ] }]}>
          {item.imageUri ? <Image source={{ uri: item.imageUri }} style={StyleSheet.absoluteFill} resizeMode="contain" /> : <><View style={styles.openingTopLine} />
          <Text style={styles.openingSpineTitle}>{Array.from(item.book.title.replace(/\s+/g, "")).slice(0, 11).join("\n")}</Text>
          <View style={styles.openingBottomLine} /></>}
      </Animated.View>
    </View>
  );
}

export default function BookshelfScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const [opening, setOpening] = useState<OpeningBook | null>(null);
  const [infoBook, setInfoBook] = useState<Book | null>(null);
  const [showLongPressHint, setShowLongPressHint] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState(() => { const now = new Date(); return new Date(now.getFullYear(), now.getMonth(), 1); });
  const rootRef = useRef<View>(null);
  const openingRef = useRef(false);
  useFocusEffect(useCallback(() => { openingRef.current = false; setOpening(null); }, []));
  const finishOpening = useCallback(() => {
    if (!opening) return;
    const book = opening.book;
    router.push({ pathname: "/book-detail/[id]", params: { id: book.id, title: book.title, author: book.author, cover_url: book.cover_url } });
  }, [opening, router]);
  const [isAddBookModalVisible, setIsAddBookModalVisible] = useState(false);
  const {
    books,
    isLoading,
    filteredBooks,
    searchQuery,
    setSearchQuery,
    selectedStatus,
    handleStatusChange,
  } = useBookshelfViewModel();
  useEffect(() => {
    if (isLoading || books.length === 0) return;
    let active = true;
    void AsyncStorage.getItem("bookshelf_long_press_hint_seen").then((seen) => {
      if (active && !seen) {
        setShowLongPressHint(true);
        void AsyncStorage.setItem("bookshelf_long_press_hint_seen", "1").catch(() => {});
      }
    }).catch(() => {});
    return () => { active = false; };
  }, [isLoading, books.length]);
  const shelves = useMemo(() => {
    const rows: Book[][] = [];
    const available = Math.max(1, width - PADDING * 2 - 20);
    let row: Book[] = [];
    let used = 0;
    const visibleBooks = selectedStatus === "finished" ? filteredBooks.filter((book) => {
      if (!book.finished_at) return false;
      const date = new Date(book.finished_at);
      return date.getFullYear() === selectedMonth.getFullYear() && date.getMonth() === selectedMonth.getMonth();
    }) : filteredBooks;
    for (const book of visibleBooks) {
      const bookWidth = spineWidth() + 4;
      if (row.length && used + bookWidth > available) {
        rows.push(row);
        row = [];
        used = 0;
      }
      row.push(book);
      used += bookWidth;
    }
    if (row.length) rows.push(row);
    return rows;
  }, [filteredBooks, width, selectedStatus, selectedMonth]);

  const handleAddBook = () => {
    setIsAddBookModalVisible(true);
  };

  const handleBarcodeSearch = () => {
    setIsAddBookModalVisible(false);
    router.push("/scan-barcode");
  };

  const handleManualBookEntry = () => {
    setIsAddBookModalVisible(false);
    router.push("/add-book");
  };

  const bookCounts = useMemo(() => {
    return books.reduce(
      (acc, book) => {
        acc.all += 1;
        acc[book.status] += 1;
        return acc;
      },
      { all: 0, wish: 0, reading: 0, finished: 0 },
    );
  }, [books]);

  const renderEmptyComponent = () => (
    <View style={styles.emptyContainer}>
      <View style={styles.emptyIconCircle}>
        <Ionicons name="library-outline" size={SIZES.h1} color="#557A68" />
      </View>
      <Text style={styles.emptyText}>
        {searchQuery
          ? "검색 결과가 없습니다."
          : selectedStatus === "finished" ? "이 달에 완독한 책이 없어요."
          : "해당하는 책이 책장에 없어요."}
      </Text>
      {!searchQuery && selectedStatus !== "finished" && (
        <Text style={styles.emptySubText}>
          우측 하단 버튼을 눌러 새 책을 추가해보세요.
        </Text>
      )}
    </View>
  );

  const renderShelf = ({ item }: { item: Book[] }) => (
    <View style={styles.shelf}>
      <View pointerEvents="none" style={styles.shelfBackdrop} />
      <View style={styles.shelfBooks}>
        {item.map((book) => (
          <BookshelfSpine key={book.id} book={book} disabled={opening !== null} selected={opening?.book.id === book.id}
            onLongPress={() => { setShowLongPressHint(false); setInfoBook(book); }}
            onStart={(layout) => {
              if (openingRef.current) return;
              openingRef.current = true;
              rootRef.current?.measureInWindow((x, y) => setOpening({ book, ...layout, x: layout.x - x, y: layout.y - y }));
            }} />
        ))}
      </View>
      <View style={styles.shelfBoard} />
      <View style={styles.shelfEdge} />
      <LinearGradient pointerEvents="none" colors={["rgba(74, 57, 40, 0.20)", "rgba(74, 57, 40, 0)"]} style={styles.shelfShadow} />
    </View>
  );

  return (
    <View ref={rootRef} collapsable={false} style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerTitleRow}>
          <Text style={styles.headerTitle}>나의 책장</Text>
          <View style={styles.bookCountBadge}>
            <Text style={styles.bookCountText}>{books.length}권</Text>
          </View>
        </View>
      </View>

      <View style={styles.searchContainer}>
        <Ionicons
          name="search"
          size={20}
          color="#78857E"
          style={styles.searchIcon}
        />
        <TextInput
          style={styles.searchInput}
          placeholder="책 제목, 저자 검색"
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholderTextColor="#9AA69E"
        />
      </View>

      <View style={styles.statusFilterContainer}>
        {STATUS_OPTIONS.map((status) => (
          <TouchableOpacity
            key={status}
            style={[
              styles.statusButton,
              selectedStatus === status && styles.activeStatusButton,
            ]}
            onPress={() => handleStatusChange(status)}
          >
            <Text
              style={[
                styles.statusButtonText,
                selectedStatus === status && styles.activeStatusButtonText,
              ]}
            >
              {`${STATUS_MAP[status]} ${bookCounts[status]}`}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {selectedStatus === "finished" && <View style={styles.monthRow}>
        <TouchableOpacity accessibilityLabel="이전 달" onPress={() => setSelectedMonth(new Date(selectedMonth.getFullYear(), selectedMonth.getMonth() - 1, 1))}><Ionicons name="chevron-back" size={22} color="#557A68" /></TouchableOpacity>
        <Text style={styles.monthLabel}>{selectedMonth.getFullYear()}년 {selectedMonth.getMonth() + 1}월</Text>
        <TouchableOpacity accessibilityLabel="다음 달" onPress={() => setSelectedMonth(new Date(selectedMonth.getFullYear(), selectedMonth.getMonth() + 1, 1))}><Ionicons name="chevron-forward" size={22} color="#557A68" /></TouchableOpacity>
        <TouchableOpacity style={styles.shareMonthButton} onPress={() => router.push({ pathname: "/monthly-share", params: { year: String(selectedMonth.getFullYear()), month: String(selectedMonth.getMonth() + 1) } })}><Ionicons name="share-social-outline" size={16} color="#375A4E" /><Text style={styles.shareMonthText}>월간 책장 공유</Text></TouchableOpacity>
      </View>}
      {selectedStatus === "finished" && books.some((book) => book.status === "finished" && !book.finished_at) && <Text style={styles.missingDateHint}>완독일이 없는 책은 전체 탭에서 책 정보 수정 후 월별 책장에 표시돼요.</Text>}
      {showLongPressHint && <Pressable onPress={() => setShowLongPressHint(false)} accessibilityLabel="안내 닫기" style={styles.longPressHint}><Ionicons name="hand-left-outline" size={15} color="#557A68" /><Text style={styles.longPressHintText}>책등을 길게 누르면 책 정보를 볼 수 있어요</Text><Ionicons name="close" size={16} color="#87958C" /></Pressable>}
      {books.some((book) => book.yes24) && <Text style={styles.missingDateHint}>도서 정보 및 책등 이미지 제공: 예스24</Text>}

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#375A4E" />
        </View>
      ) : (
        <FlatList
          data={shelves}
          renderItem={renderShelf}
          keyExtractor={(item) => item.map((book) => book.id).join("-")}
          extraData={opening?.book.id}
          contentContainerStyle={styles.listContentContainer}
          ListEmptyComponent={renderEmptyComponent}
        />
      )}

      <TouchableOpacity
        style={styles.floatingButton}
        onPress={handleAddBook}
        activeOpacity={0.8}
      >
        <Ionicons name="add" size={32} color="white" />
      </TouchableOpacity>

      {opening && <OpeningAnimation item={opening} onFinish={finishOpening} />}

      <Modal visible={!!infoBook} transparent animationType="fade" onRequestClose={() => setInfoBook(null)}>
        <View style={styles.bookInfoOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setInfoBook(null)} accessibilityLabel="책 정보 닫기" />
          <View style={styles.bookInfoCard} accessibilityViewIsModal>
            <TouchableOpacity style={styles.bookInfoClose} onPress={() => setInfoBook(null)} accessibilityLabel="닫기"><Ionicons name="close" size={20} color="#78857E" /></TouchableOpacity>
            <Text style={styles.openingInfoTitle}>{infoBook?.title}</Text>
            {!!infoBook?.author && <Text style={styles.openingInfoAuthor}>{infoBook.author}</Text>}
            {!!infoBook?.yes24?.link && <Text style={styles.bookInfoSource} onPress={() => {
              const link = infoBook.yes24?.link;
              if (link && /^https:\/\/(?:www\.)?yes24\.com\//i.test(link)) void Linking.openURL(link);
            }}>도서 정보 제공: 예스24 · 상품 보기 ↗</Text>}
          </View>
        </View>
      </Modal>

      <Modal
        visible={isAddBookModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setIsAddBookModalVisible(false)}
      >
        <View style={styles.addBookModalOverlay}>
          <View style={styles.addBookModalCard}>
            <TouchableOpacity
              style={styles.addBookModalClose}
              onPress={() => setIsAddBookModalVisible(false)}
              accessibilityLabel="새 책 추가 모달 닫기"
            >
              <Ionicons name="close" size={22} color="#64736A" />
            </TouchableOpacity>
            <Text style={styles.addBookModalTitle}>새 책을 추가해볼까요?</Text>
            <Text style={styles.addBookModalDescription}>
              책을 찾는 방법을 선택해주세요.
            </Text>

            <TouchableOpacity
              style={styles.addBookOption}
              onPress={handleBarcodeSearch}
              activeOpacity={0.8}
            >
              <View style={styles.addBookOptionIcon}>
                <Ionicons name="barcode-outline" size={22} color="#557A68" />
              </View>
              <View style={styles.addBookOptionTextWrap}>
                <Text style={styles.addBookOptionTitle}>바코드로 찾기</Text>
                <Text style={styles.addBookOptionDescription}>
                  책 뒤표지의 바코드를 스캔해요
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color="#A2AEA5" />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.addBookOption}
              onPress={handleManualBookEntry}
              activeOpacity={0.8}
            >
              <View style={styles.addBookOptionIcon}>
                <Ionicons name="create-outline" size={21} color="#557A68" />
              </View>
              <View style={styles.addBookOptionTextWrap}>
                <Text style={styles.addBookOptionTitle}>직접 입력하기</Text>
                <Text style={styles.addBookOptionDescription}>
                  책 정보를 직접 기록해요
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color="#A2AEA5" />
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#F7F5F0",
  },
  center: { flex: 1, justifyContent: "center", alignItems: "center" },
  header: {
    paddingTop: SIZES.padding * 1.5,
    paddingBottom: SIZES.padding * 0.85,
    paddingHorizontal: SIZES.padding,
  },
  headerTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerTitle: {
    fontSize: SIZES.h1,
    fontWeight: "700",
    color: "#24332D",
  },
  bookCountBadge: {
    backgroundColor: "#E8EFEA",
    borderRadius: SIZES.radius * 2,
    paddingVertical: SIZES.base / 2,
    paddingHorizontal: SIZES.base * 1.25,
  },
  bookCountText: {
    color: "#557A68",
    fontSize: SIZES.body4 - 2,
    fontWeight: "700",
  },
  searchContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFDFC",
    borderWidth: 1,
    borderColor: "#E4E1D8",
    borderRadius: SIZES.radius * 1.25,
    marginHorizontal: PADDING,
    paddingHorizontal: SIZES.base * 1.5,
    marginBottom: SIZES.base * 1.5,
  },
  searchIcon: {
    marginRight: SIZES.base,
  },
  searchInput: {
    flex: 1,
    height: 48,
    fontSize: SIZES.body3,
    color: "#24332D",
  },
  statusFilterContainer: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: SIZES.base / 2,
    paddingHorizontal: PADDING,
    marginBottom: SIZES.base * 1.5,
  },
  statusButton: {
    paddingVertical: SIZES.base * 0.85,
    paddingHorizontal: SIZES.base,
    borderRadius: SIZES.radius * 2,
    borderWidth: 1,
    borderColor: "transparent",
  },
  activeStatusButton: {
    backgroundColor: "#E8EFEA",
    borderColor: "#D9E5DA",
  },
  statusButtonText: {
    fontSize: SIZES.body4 - 2,
    color: "#78857E",
    fontWeight: "600",
  },
  activeStatusButtonText: {
    color: "#375A4E",
  },
  listContentContainer: {
    paddingHorizontal: PADDING,
    paddingBottom: 100,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: SIZES.padding,
    marginTop: SIZES.height / 6,
  },
  emptyIconCircle: {
    width: SIZES.padding * 2.4,
    height: SIZES.padding * 2.4,
    borderRadius: SIZES.padding * 1.2,
    backgroundColor: "#E8EFEA",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: SIZES.padding,
  },
  emptyText: {
    fontSize: SIZES.h3,
    color: "#405148",
    fontWeight: "700",
    marginBottom: SIZES.base,
  },
  emptySubText: {
    fontSize: SIZES.body4,
    color: "#87958C",
    marginBottom: SIZES.padding,
  },
  shelf: { marginBottom: 18, paddingTop: 28 },
  shelfBackdrop: { position: "absolute", top: 14, left: 3, right: 3, bottom: 17, backgroundColor: "#E8E2D7", borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  monthRow: { flexDirection: "row", alignItems: "center", gap: 10, marginHorizontal: PADDING, marginBottom: 4 },
  monthLabel: { color: "#24332D", fontSize: 16, fontWeight: "700" },
  missingDateHint: { color: "#87958C", fontSize: 11, marginHorizontal: PADDING, marginTop: 5, lineHeight: 16 },
  longPressHint: { flexDirection: "row", alignItems: "center", gap: 6, marginHorizontal: PADDING, marginTop: 4, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 10, backgroundColor: "#E8EFEA" },
  longPressHintText: { flex: 1, color: "#557A68", fontSize: 12 },
  shareMonthButton: { marginLeft: "auto", flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "#E8EFEA", paddingHorizontal: 10, paddingVertical: 8, borderRadius: 12 },
  shareMonthText: { color: "#375A4E", fontSize: 12, fontWeight: "700" },
  shelfBooks: { flexDirection: "row", alignItems: "flex-end", paddingHorizontal: 10 },
  shelfBoard: { height: 9, borderRadius: 3, backgroundColor: "#C7B39A", borderTopWidth: 2, borderTopColor: "#E0D1BE" },
  shelfEdge: { height: 8, marginHorizontal: 3, backgroundColor: "#A79279", borderBottomLeftRadius: 3, borderBottomRightRadius: 3, opacity: 0.8 },
  shelfShadow: { position: "absolute", left: 4, right: 4, bottom: -12, height: 12, borderBottomLeftRadius: 6, borderBottomRightRadius: 6 },
  openingSpine: { borderRadius: 4, alignItems: "center", overflow: "hidden", borderWidth: 1, borderColor: "rgba(32,42,35,0.2)", elevation: 3 },
  openingImageSpine: { borderWidth: 0, elevation: 0 },
  openingTopLine: { width: "65%", height: 1, backgroundColor: "rgba(255,255,255,0.45)", marginTop: 12, marginBottom: 9 },
  openingBottomLine: { position: "absolute", bottom: 12, width: "65%", height: 1, backgroundColor: "rgba(255,255,255,0.4)" },
  openingSpineTitle: { color: "#FFFEF8", fontWeight: "700", fontSize: 12, lineHeight: 13, textAlign: "center" },
  bookInfoOverlay: { flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: "rgba(36,51,45,0.30)", paddingHorizontal: 28 },
  bookInfoCard: { width: "100%", maxWidth: 320, backgroundColor: "#FFFEFA", borderWidth: 1, borderColor: "#E1E7DF", borderRadius: 18, paddingHorizontal: 20, paddingTop: 25, paddingBottom: 22, shadowColor: "#24332D", shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 5 },
  bookInfoClose: { position: "absolute", right: 8, top: 8, padding: 6, zIndex: 1 },
  bookInfoSource: { color: "#557A68", fontSize: 11, marginTop: 10 },
  openingInfoTitle: { color: "#24332D", fontSize: 13, fontWeight: "700" },
  openingInfoAuthor: { color: "#78857E", fontSize: 11, marginTop: 3 },
  floatingButton: {
    position: "absolute",
    bottom: SIZES.padding,
    right: SIZES.padding,
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "#375A4E",
    justifyContent: "center",
    alignItems: "center",
    shadowColor: "#3A493F",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 4.65,
    elevation: 8,
  },
  addBookModalOverlay: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: SIZES.padding,
    backgroundColor: "rgba(36, 51, 45, 0.46)",
  },
  addBookModalCard: {
    width: "100%",
    maxWidth: 380,
    alignItems: "center",
    padding: SIZES.padding * 1.25,
    borderRadius: SIZES.radius * 2,
    borderWidth: 1,
    borderColor: "#E1E7DF",
    backgroundColor: "#FFFEFA",
    shadowColor: "#24332D",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.16,
    shadowRadius: 24,
    elevation: 8,
  },
  addBookModalClose: {
    position: "absolute",
    top: SIZES.base,
    right: SIZES.base,
    padding: SIZES.base,
  },
  addBookModalTitle: {
    color: "#24332D",
    fontSize: SIZES.h3,
    fontWeight: "700",
    marginTop: SIZES.padding,
  },
  addBookModalDescription: {
    color: "#78857E",
    fontSize: SIZES.body4 - 1,
    marginTop: SIZES.base,
    marginBottom: SIZES.padding,
  },
  addBookOption: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    padding: SIZES.padding * 0.85,
    marginTop: SIZES.base,
    borderWidth: 1,
    borderColor: "#E1E7DF",
    borderRadius: SIZES.radius * 1.15,
    backgroundColor: "#F2F6F1",
  },
  addBookOptionIcon: {
    width: SIZES.padding * 2.2,
    height: SIZES.padding * 2.2,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: SIZES.padding * 1.1,
    backgroundColor: "#FFFFFF",
  },
  addBookOptionTextWrap: {
    flex: 1,
    marginLeft: SIZES.base * 1.5,
  },
  addBookOptionTitle: {
    color: "#31443A",
    fontSize: SIZES.body3,
    fontWeight: "700",
  },
  addBookOptionDescription: {
    color: "#7B897F",
    fontSize: SIZES.body4 - 2,
    marginTop: 3,
  },
});
