import { useEffect, useRef, useState } from "react";

/** In-call camera for the plate photo. Shrinks it in the browser; nothing is stored anywhere. */
export function CameraCapture({ onCapture, onCancel }: { onCapture: (dataUrl: string) => void; onCancel: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 } }, audio: false })
      .then((s) => {
        if (cancelled) {
          for (const t of s.getTracks()) t.stop();
          return;
        }
        stream.current = s;
        if (video.current) {
          video.current.srcObject = s;
          void video.current.play().catch(() => undefined);
        }
      })
      .catch(() => setError("The camera isn't allowed. Allow it in your browser settings to send a photo."));
    return () => {
      cancelled = true;
      for (const t of stream.current?.getTracks() ?? []) t.stop();
    };
  }, []);

  const capture = () => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const scale = Math.min(1, 768 / Math.max(v.videoWidth, v.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(v.videoWidth * scale);
    canvas.height = Math.round(v.videoHeight * scale);
    canvas.getContext("2d")?.drawImage(v, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL("image/jpeg", 0.72);
    for (const t of stream.current?.getTracks() ?? []) t.stop();
    onCapture(data);
  };

  return (
    <div role="dialog" aria-label="Take a photo of your plate" className="absolute inset-0 z-10 flex flex-col bg-black p-4">
      {error ? (
        <p className="mt-10 text-center text-[#f2f3f5]">{error}</p>
      ) : (
        <video ref={video} playsInline muted className="min-h-0 flex-1 bg-black object-contain" aria-label="Camera preview" />
      )}
      <p className="mt-2 text-center text-sm text-[#a8adb5]">Only Mummy's AI looks at it. The photo isn't saved.</p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <button type="button" className="btn border-[#3d4148] text-white" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="btn btn-haldi" onClick={capture} disabled={Boolean(error)}>
          Send photo
        </button>
      </div>
    </div>
  );
}
