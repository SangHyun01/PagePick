import { Book } from "@/types/book";
import { spineWidth } from "@/lib/bookPages";
import { decode } from "base64-arraybuffer";
import * as FileSystem from "expo-file-system/legacy";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import { decode as decodeJpeg } from "jpeg-js";
import { useEffect, useRef, useState } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";

const palette = ["#557566", "#8A665B", "#687789", "#A28465", "#796C83", "#687F78", "#A1726D"];
const cache = new Map<string, Promise<string>>();

function fallbackColor(id: number) {
  return palette[Math.abs(id) % palette.length];
}

function coverColor(uri: string, fallback: string): Promise<string> {
  const existing = cache.get(uri);
  if (existing) return existing;
  const job = (async () => {
    let temp: string | undefined;
    try {
      let local = uri;
      if (/^https?:\/\//i.test(uri)) {
        if (!FileSystem.cacheDirectory) throw new Error("Cache unavailable");
        temp = `${FileSystem.cacheDirectory}spine-${Date.now()}-${Math.random().toString(36).slice(2)}.img`;
        const download = await FileSystem.downloadAsync(uri, temp);
        if (download.status < 200 || download.status >= 300) throw new Error("Image download failed");
        local = download.uri;
      }
      const image = await manipulateAsync(local, [{ resize: { width: 32 } }], { format: SaveFormat.JPEG, compress: 0.7, base64: true });
      if (!image.base64) throw new Error("Image unavailable");
      const pixels = decodeJpeg(new Uint8Array(decode(image.base64)), { useTArray: true }).data;
      const buckets = new Map<string, { count: number; r: number; g: number; b: number }>();
      for (let i = 0; i < pixels.length; i += 4) {
        const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
        const max = Math.max(r, g, b), min = Math.min(r, g, b);
        if (max > 235 || max < 35 || max - min < 18) continue;
        const key = `${Math.floor(r / 32)}-${Math.floor(g / 32)}-${Math.floor(b / 32)}`;
        const bucket = buckets.get(key) ?? { count: 0, r: 0, g: 0, b: 0 };
        bucket.count++; bucket.r += r; bucket.g += g; bucket.b += b;
        buckets.set(key, bucket);
      }
      const winner = [...buckets.values()].sort((a, b) => b.count - a.count)[0];
      if (!winner) return fallback;
      const soften = (v: number) => Math.round(Math.max(65, Math.min(150, v / winner.count * 0.7 + 30)));
      return `rgb(${soften(winner.r)}, ${soften(winner.g)}, ${soften(winner.b)})`;
    } catch {
      cache.delete(uri);
      return fallback;
    } finally {
      if (temp) await FileSystem.deleteAsync(temp, { idempotent: true }).catch(() => {});
    }
  })();
  cache.set(uri, job);
  return job;
}

export function useSpineColor(book: Book) {
  const [color, setColor] = useState(fallbackColor(book.id));
  useEffect(() => {
    let active = true;
    setColor(fallbackColor(book.id));
    if (book.cover_url) void coverColor(book.cover_url, fallbackColor(book.id)).then((value) => { if (active) setColor(value); });
    return () => { active = false; };
  }, [book.id, book.cover_url]);
  return color;
}

export default function BookshelfSpine({ book, onStart, disabled, selected }: { book: Book; onStart: (layout: { x: number; y: number; width: number; height: number; color: string }) => void; disabled: boolean; selected: boolean }) {
  const color = useSpineColor(book);
  const progress = useRef(new Animated.Value(0)).current;
  const spineRef = useRef<View>(null);

  useEffect(() => { if (!disabled) progress.setValue(0); }, [disabled, progress]);
  const open = () => {
    if (disabled) return;
    spineRef.current?.measureInWindow((x, y, width, height) => {
      if (width && height) onStart({ x, y, width, height, color });
    });
  };
  const label = Array.from(book.title.replace(/\s+/g, "")).slice(0, 11).join("\n");
  return (
    <Animated.View ref={spineRef} collapsable={false} style={[styles.wrapper, { opacity: selected ? 0 : 1, width: spineWidth(book.total_pages), height: 172 + (Math.abs(book.id * 7) % 17) }]}>
      <Pressable onPress={open} disabled={disabled} accessibilityRole="button" accessibilityLabel={`${book.title}, ${book.author ?? ""}, 아카이브 열기`} style={[styles.spine, { backgroundColor: color }]}>
        <View style={styles.edge} />
        <View style={styles.topLine} />
        <Text style={styles.title} numberOfLines={11}>{label}</Text>
        <View style={styles.bottomLine} />
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: { width: 46, height: 180, marginHorizontal: 2, zIndex: 2 },
  spine: { flex: 1, borderRadius: 4, alignItems: "center", overflow: "hidden", borderWidth: 1, borderColor: "rgba(32,42,35,0.2)", elevation: 3 },
  edge: { position: "absolute", left: 0, top: 0, bottom: 0, width: 5, backgroundColor: "rgba(0,0,0,0.13)" },
  topLine: { width: "65%", height: 1, backgroundColor: "rgba(255,255,255,0.45)", marginTop: 12, marginBottom: 9 },
  title: { color: "#FFFEF8", fontSize: 12, fontWeight: "700", lineHeight: 13, textAlign: "center", textShadowColor: "rgba(0,0,0,0.35)", textShadowRadius: 2, flexShrink: 1 },
  bottomLine: { position: "absolute", bottom: 12, width: "65%", height: 1, backgroundColor: "rgba(255,255,255,0.4)" },
});
