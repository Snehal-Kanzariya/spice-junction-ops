"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type ToastKind = "success" | "error";
interface ToastMsg {
  id: number;
  kind: ToastKind;
  text: string;
}

export function useToast() {
  const [toast, setToast] = useState<ToastMsg | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback((text: string, kind: ToastKind = "success") => {
    if (timer.current) clearTimeout(timer.current);
    setToast({ id: Date.now(), kind, text });
    timer.current = setTimeout(() => setToast(null), kind === "error" ? 5000 : 2500);
  }, []);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const node = toast ? (
    <div className={`toast toast-${toast.kind}`} role="status" onClick={() => setToast(null)}>
      {toast.text}
    </div>
  ) : null;

  return { show, node };
}
