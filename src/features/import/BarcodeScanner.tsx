"use client";

import { BrowserCodeReader, BrowserMultiFormatOneDReader } from "@zxing/browser";
import { BarcodeFormat, DecodeHintType } from "@zxing/library";
import type { IScannerControls } from "@zxing/browser";
import { Camera, Flashlight, FlipHorizontal2, ImageUp } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button, IconButton } from "@/components/ui/Button";
import { Notice, Spinner } from "@/components/ui/Feedback";
import { AppError, toAppError } from "@/lib/errors";
import { isbnFromBarcode } from "./isbn";

export interface BarcodeScannerProps {
  onDetected: (isbn13: string) => void;
  onEnterIsbnInstead: () => void;
}

const NOT_ISBN_MESSAGE = "That's a product barcode, not a book's ISBN. Look for the barcode that starts with 978 or 979.";
const NOT_ISBN_REPEAT_MS = 3000;

function createReader(): BrowserMultiFormatOneDReader {
  const hints = new Map<DecodeHintType, unknown>([
    [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E]],
    [DecodeHintType.TRY_HARDER, true],
  ]);
  return new BrowserMultiFormatOneDReader(hints as Map<DecodeHintType, never>);
}

function cameraError(error: unknown): AppError {
  const insecure = typeof window !== "undefined" && (!window.isSecureContext || !navigator.mediaDevices);
  if (insecure) return new AppError("camera-insecure", "The camera only works on a secure (https) page. Open this page over https, or scan from a photo instead.");
  return toAppError(error);
}

const ERROR_COPY: Partial<Record<AppError["code"], { title: string; body: string }>> = {
  "camera-denied": {
    title: "Camera access is blocked",
    body: "To allow it again, tap the camera or lock icon in the address bar and choose Allow, or open your browser's site settings. Then press Try again.",
  },
  "camera-unavailable": { title: "No camera found", body: "This device has no usable camera. You can scan from a photo or type the ISBN." },
  "camera-in-use": { title: "The camera is busy", body: "Another app or tab is using the camera. Close it, then press Try again." },
  "camera-insecure": { title: "The camera needs a secure page", body: "Camera scanning only works on https pages. You can scan from a photo or type the ISBN." },
};

export function BarcodeScanner({ onDetected, onEnterIsbnInstead }: BarcodeScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const lastNotIsbnAt = useRef(0);
  const doneRef = useRef(false);
  const runRef = useRef(0);
  const onDetectedRef = useRef(onDetected);
  const [error, setError] = useState<AppError | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [starting, setStarting] = useState(true);
  const [torchOn, setTorchOn] = useState(false);
  const [canSwitchCamera, setCanSwitchCamera] = useState(false);
  const [hasTorch, setHasTorch] = useState(false);
  const [deviceIds, setDeviceIds] = useState<string[]>([]);
  const [deviceIndex, setDeviceIndex] = useState(-1);
  const [status, setStatus] = useState("Starting the camera");

  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  const stop = useCallback((): void => {
    runRef.current += 1;
    controlsRef.current?.stop();
    controlsRef.current = null;
    setTorchOn(false);
  }, []);

  const accept = useCallback(
    (raw: string): void => {
      if (doneRef.current) return;
      const result = isbnFromBarcode(raw);
      if (result.ok) {
        doneRef.current = true;
        navigator.vibrate?.(40);
        stop();
        setStatus("Book barcode found");
        onDetectedRef.current(result.isbn13);
        return;
      }
      const now = Date.now();
      if (result.reason === "not-isbn" && now - lastNotIsbnAt.current > NOT_ISBN_REPEAT_MS) {
        lastNotIsbnAt.current = now;
        setMessage(NOT_ISBN_MESSAGE);
        setStatus(NOT_ISBN_MESSAGE);
      }
    },
    [stop],
  );

  const start = useCallback(
    async (deviceId?: string): Promise<void> => {
      stop();
      const run = runRef.current;
      setError(null);
      setStarting(true);
      setStatus("Starting the camera");
      const video = videoRef.current;
      if (!video) return;
      try {
        if (!window.isSecureContext || !navigator.mediaDevices) throw new DOMException("insecure", "SecurityError");
        const video$ = deviceId
          ? { deviceId: { exact: deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } }
          : { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } };
        const controls = await createReader().decodeFromConstraints({ video: video$, audio: false }, video, (result) => {
          if (result) accept(result.getText());
        });
        if (run !== runRef.current) {
          controls.stop(); // superseded or unmounted while the permission prompt was open
          return;
        }
        controlsRef.current = controls;
        setHasTorch(typeof controls.switchTorch === "function");
        const inputs = await BrowserCodeReader.listVideoInputDevices().catch(() => []);
        setDeviceIds(inputs.map((d) => d.deviceId));
        setCanSwitchCamera(inputs.length > 1);
        setStatus("Camera ready. Point it at the barcode on the back cover");
      } catch (e) {
        if (run === runRef.current) setError(cameraError(e));
      } finally {
        if (run === runRef.current) setStarting(false);
      }
    },
    [accept, stop],
  );

  useEffect(() => {
    doneRef.current = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- on mount start()'s resets equal the initial state, so nothing re-renders
    void start();
    const onVisibility = (): void => {
      if (document.hidden) stop();
      else if (!doneRef.current) void start(deviceIds[deviceIndex]);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      stop();
    };
    // Restarting on device changes is done explicitly by switchCamera.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleTorch = async (): Promise<void> => {
    const next = !torchOn;
    try {
      await controlsRef.current?.switchTorch?.(next);
      setTorchOn(next);
    } catch {
      setHasTorch(false);
      setMessage("The flashlight isn't available on this camera.");
    }
  };

  const switchCamera = (): void => {
    if (deviceIds.length < 2) return;
    const next = (deviceIndex + 1) % deviceIds.length;
    setDeviceIndex(next);
    void start(deviceIds[next]);
  };

  const scanPhoto = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    try {
      setStatus("Reading the photo");
      const result = await createReader().decodeFromImageUrl(url);
      const parsed = isbnFromBarcode(result.getText());
      if (parsed.ok) accept(result.getText());
      else
        setMessage(
          parsed.reason === "not-isbn"
            ? NOT_ISBN_MESSAGE
            : "That doesn't look like a valid book barcode. Try a sharper, closer photo of the barcode.",
        );
    } catch {
      setMessage("No barcode was found in that photo. Make sure the barcode is sharp, well lit and fills most of the picture.");
    } finally {
      URL.revokeObjectURL(url);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const copy = error ? ERROR_COPY[error.code] : undefined;
  const fallbackPhoto = (
    <Button variant="outline" onClick={() => fileRef.current?.click()}>
      <ImageUp aria-hidden className="size-5" /> Scan from a photo
    </Button>
  );

  return (
    <div className="space-y-3">
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        aria-label="Take or choose a photo of the barcode"
        onChange={(e) => void scanPhoto(e.target.files?.[0])}
      />
      <div className={`relative overflow-hidden rounded-2xl bg-black ${error ? "hidden" : ""}`}>
        <video ref={videoRef} muted playsInline className="max-h-[60vh] w-full object-cover" aria-label="Camera preview" />
        {starting ? (
          <div className="absolute inset-0 grid place-items-center text-white">
            <Spinner className="size-8" label="Starting the camera" />
          </div>
        ) : (
          <div aria-hidden className="pointer-events-none absolute inset-0 grid place-items-center">
            <div className="h-28 w-4/5 max-w-sm rounded-xl border-2 border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
          </div>
        )}
      </div>

      {error ? (
        <Notice
          tone="error"
          title={copy?.title ?? "The camera can't be used"}
          actions={
            <div className="flex flex-wrap gap-2">
              {error.code !== "camera-unavailable" && error.code !== "camera-insecure" ? (
                <Button onClick={() => void start()}>
                  <Camera aria-hidden className="size-5" /> Try again
                </Button>
              ) : null}
              {error.code !== "camera-in-use" ? fallbackPhoto : null}
              {error.code !== "camera-in-use" ? <Button variant="ghost" onClick={onEnterIsbnInstead}>Enter ISBN instead</Button> : null}
            </div>
          }
        >
          {copy?.body ?? error.message}
        </Notice>
      ) : (
        <>
          <p className="text-center text-sm text-muted">Point the camera at the barcode on the back cover</p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {hasTorch ? (
              <IconButton label={torchOn ? "Turn the flashlight off" : "Turn the flashlight on"} variant="secondary" onClick={() => void toggleTorch()} aria-pressed={torchOn}>
                <Flashlight aria-hidden className="size-5" />
              </IconButton>
            ) : null}
            {canSwitchCamera ? (
              <IconButton label="Switch camera" variant="secondary" onClick={switchCamera}>
                <FlipHorizontal2 aria-hidden className="size-5" />
              </IconButton>
            ) : null}
            {fallbackPhoto}
            <Button variant="ghost" onClick={onEnterIsbnInstead}>Enter ISBN instead</Button>
          </div>
        </>
      )}

      {message ? <Notice tone="warning" title={message} /> : null}
      <p role="status" aria-live="polite" className="sr-only">
        {status}
      </p>
    </div>
  );
}
