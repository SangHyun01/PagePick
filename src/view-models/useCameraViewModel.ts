import TextRecognition, {
  TextRecognitionScript,
  type Frame,
  type CornerPoints,
} from "@react-native-ml-kit/text-recognition";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Clipboard from "expo-clipboard";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { LayoutChangeEvent } from "react-native";
import { showDialog, showToast } from "@/lib/appFeedback";

export const useCameraViewModel = () => {
  const router = useRouter();
  const [permission, requestPermission] = useCameraPermissions();
  const cameraRef = useRef<CameraView>(null);
  const preparingPhoto = useRef(false);

  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [isRecognizing, setIsRecognizing] = useState(false);
  const [ocrLines, setOcrLines] = useState<{ text: string; frame: Frame; cornerPoints?: CornerPoints }[]>([]);
  const [selectionStart, setSelectionStart] = useState<number | null>(null);
  const [selectionEnd, setSelectionEnd] = useState<number | null>(null);
  const selectedIndices = selectionStart === null ? [] : Array.from(
    { length: Math.abs((selectionEnd ?? selectionStart) - selectionStart) + 1 },
    (_, index) => Math.min(selectionStart, selectionEnd ?? selectionStart) + index,
  );
  const [imageSize, setImageSize] = useState({ width: 0, height: 0 });
  const [viewSize, setViewSize] = useState({ width: 0, height: 0 });

  const takePicture = async () => {
    if (!cameraRef.current) return;
    try {
      const photo = await cameraRef.current.takePictureAsync({
        shutterSound: false,
        quality: 1,
      });
      if (!photo) return;

      setCapturedImage(photo.uri);
      setImageSize({ width: photo.width, height: photo.height });

      setIsRecognizing(true);
      const result = await TextRecognition.recognize(
        photo.uri,
        TextRecognitionScript.KOREAN,
      );

      const words = result.blocks.flatMap((block) => block.lines.flatMap((line) => {
        const elements = (line.elements ?? []).filter(
          (element): element is typeof element & { frame: Frame } => !!element.frame && !!element.text.trim(),
        );
        if (elements.length > 0) return elements;
        return line.frame && line.text.trim() ? [{ text: line.text, frame: line.frame, cornerPoints: line.cornerPoints }] : [];
      }));
      setOcrLines(words);
      if (words.length === 0) showToast("글자를 찾지 못했어요. 밝은 곳에서 다시 찍어 주세요.", "info");
      setSelectionStart(null);
      setSelectionEnd(null);
    } catch (error) {
      console.error(error);
      showToast("사진 처리 중 문제가 발생했습니다.", "error");
    } finally {
      setIsRecognizing(false);
    }
  };

  const resetCamera = () => {
    setCapturedImage(null);
    setOcrLines([]);
    setImageSize({ width: 0, height: 0 });
    setSelectionStart(null);
    setSelectionEnd(null);
  };

  const handleLinePress = (index: number) => {
    if (selectionStart === null || selectionEnd !== null) {
      setSelectionStart(index);
      setSelectionEnd(null);
    } else {
      setSelectionEnd(index);
    }
  };

  const saveSentence = async () => {
    if (selectedIndices.length === 0) {
      showToast("저장할 문장을 터치해서 선택해주세요.", "info");
      return;
    }

    const selectedText = selectedIndices
      .sort((a, b) => a - b)
      .map((index) => ocrLines[index].text)
      .join(" ");

    await Clipboard.setStringAsync(selectedText);
    router.push({
      pathname: "/write",
      params: { text: selectedText },
    });
  };

  const handleComplete = () => {
    if (!capturedImage) return;
    showDialog({
      title: "어떻게 저장할까요?",
      description: "선택한 문장을 기록하거나 촬영한 사진을 책 사진첩에 저장할 수 있어요.",
      actions: [
        { label: "문장 저장", onPress: () => { void saveSentence(); } },
        { label: "사진 저장", onPress: async () => {
          if (preparingPhoto.current) return;
          if (!imageSize.width || !imageSize.height) {
            showToast("사진을 준비하고 있어요. 잠시 후 다시 시도해 주세요.", "info");
            return;
          }
          preparingPhoto.current = true;
          try {
            const ratio = 3 / 4;
            const width = Math.min(imageSize.width, Math.floor(imageSize.height * ratio));
            const height = Math.min(imageSize.height, Math.floor(imageSize.width / ratio));
            const photo = await manipulateAsync(capturedImage, [{ crop: {
              originX: Math.floor((imageSize.width - width) / 2),
              originY: Math.floor((imageSize.height - height) / 2),
              width,
              height,
            } }], { compress: 1, format: SaveFormat.JPEG });
            router.push({ pathname: "/select-book", params: { photoUri: photo.uri } });
          } catch (error) {
            console.error("사진 준비 실패:", error);
            showToast("사진을 준비하지 못했습니다. 다시 시도해 주세요.", "error");
          } finally {
            preparingPhoto.current = false;
          }
        } },
      ],
    });
  };

  const getAdjustedFrame = (frame: Frame) => {
    if (imageSize.width === 0 || viewSize.width === 0) return frame;

    const scaleX = viewSize.width / imageSize.width;
    const scaleY = viewSize.height / imageSize.height;
    const scale = Math.max(scaleX, scaleY);
    const displayedWidth = imageSize.width * scale;
    const displayedHeight = imageSize.height * scale;

    const offsetX = (viewSize.width - displayedWidth) / 2;
    const offsetY = (viewSize.height - displayedHeight) / 2;

    return {
      left: frame.left * scale + offsetX,
      top: frame.top * scale + offsetY,
      width: frame.width * scale,
      height: frame.height * scale,
    };
  };

  const onImageLayout = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setViewSize({ width, height });
  };

  return {
    permission,
    requestPermission,
    cameraRef,
    capturedImage,
    ocrLines,
    selectedIndices,
    isRecognizing,
    selectionStart,
    selectionEnd,
    takePicture,
    resetCamera,
    handleLinePress,
    handleComplete,
    getAdjustedFrame,
    onImageLayout,
  };
};
