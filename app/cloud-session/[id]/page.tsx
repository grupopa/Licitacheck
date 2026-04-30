"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { useParams } from "next/navigation";

const VIEWPORT_W = 1280;
const VIEWPORT_H = 720;
const POLL_INTERVAL_MS = 400;

export default function CloudSessionViewerPage() {
  const { id } = useParams<{ id: string }>();
  const [screenshotUrl, setScreenshotUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const fetchScreenshot = useCallback(async () => {
    try {
      const res = await fetch(`/api/monitoring-v2/cloud-session/${id}/screenshot`, {
        cache: "no-store"
      });
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      setScreenshotUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
    } catch {
      // ignore transient errors
    }
  }, [id]);

  const checkStatus = useCallback(async () => {
    try {
      const res = await fetch(`/api/monitoring-v2/cloud-session/${id}/status`, {
        cache: "no-store"
      });
      if (!res.ok) return;
      const data = (await res.json()) as { status?: string };
      const status = data?.status;
      if (status === "CAPTURED") {
        setDone(true);
        if (intervalRef.current) clearInterval(intervalRef.current);
      } else if (status === "FAILED" || status === "EXPIRED" || status === "CANCELED") {
        setError("Sessão encerrada. Feche esta janela e tente novamente.");
        if (intervalRef.current) clearInterval(intervalRef.current);
      }
    } catch {
      // ignore
    }
  }, [id]);

  useEffect(() => {
    const initialPoll = window.setTimeout(() => {
      void fetchScreenshot();
      void checkStatus();
    }, 0);
    intervalRef.current = setInterval(() => {
      void fetchScreenshot();
      void checkStatus();
    }, POLL_INTERVAL_MS);
    return () => {
      window.clearTimeout(initialPoll);
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [fetchScreenshot, checkStatus]);

  const sendInput = useCallback(
    async (payload: object) => {
      await fetch(`/api/monitoring-v2/cloud-session/${id}/input`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      }).catch(() => null);
    },
    [id]
  );

  const handleClick = useCallback(
    (e: React.MouseEvent<HTMLImageElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const scaleX = VIEWPORT_W / rect.width;
      const scaleY = VIEWPORT_H / rect.height;
      const x = Math.round((e.clientX - rect.left) * scaleX);
      const y = Math.round((e.clientY - rect.top) * scaleY);
      void sendInput({ type: "click", x, y });
      inputRef.current?.focus();
    },
    [sendInput]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      e.preventDefault();
      void sendInput({ type: "key", key: e.key });
    },
    [sendInput]
  );

  const handleWheel = useCallback(
    (e: React.WheelEvent<HTMLImageElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const scaleX = VIEWPORT_W / rect.width;
      const scaleY = VIEWPORT_H / rect.height;
      const x = Math.round((e.clientX - rect.left) * scaleX);
      const y = Math.round((e.clientY - rect.top) * scaleY);
      void sendInput({ type: "scroll", x, y, deltaY: e.deltaY });
    },
    [sendInput]
  );

  if (done) {
    return (
      <div style={styles.center}>
        <div style={styles.doneBox}>
          <div style={{ fontSize: 48, marginBottom: 12 }}>✓</div>
          <div style={{ fontSize: 18, fontWeight: 600 }}>Login concluído!</div>
          <div style={{ marginTop: 8, color: "#666" }}>
            Pode fechar esta janela. O monitoramento está ativo.
          </div>
          <button style={styles.btn} onClick={() => window.close()}>
            Fechar janela
          </button>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div style={styles.center}>
        <div style={{ color: "#c00", textAlign: "center" }}>{error}</div>
      </div>
    );
  }

  return (
    <div style={styles.root}>
      <div style={styles.topBar}>
        <span style={styles.topBarText}>
          Login automático em andamento — NÃO CLIQUE na janela enquanto o sistema resolve o CAPTCHA. A janela fecha sozinha após o login.
        </span>
      </div>
      <div style={styles.viewerWrap}>
        {!screenshotUrl ? (
          <div style={styles.center}>
            <div style={styles.spinner} />
            <div style={{ marginTop: 16, color: "#666" }}>Iniciando navegador...</div>
          </div>
        ) : (
          <>
            {/* Hidden input to capture keyboard */}
            <input
              ref={inputRef}
              style={styles.hiddenInput}
              onKeyDown={handleKeyDown}
              readOnly
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              ref={imgRef}
              src={screenshotUrl}
              alt="Browser"
              style={styles.screenshot}
              onClick={handleClick}
              onWheel={handleWheel}
              draggable={false}
            />
          </>
        )}
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  root: {
    display: "flex",
    flexDirection: "column",
    height: "100vh",
    background: "#1a1a1a",
    overflow: "hidden"
  },
  topBar: {
    background: "#2d2d2d",
    padding: "8px 16px",
    borderBottom: "1px solid #444",
    flexShrink: 0
  },
  topBarText: {
    color: "#ccc",
    fontSize: 13
  },
  viewerWrap: {
    flex: 1,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    position: "relative"
  },
  screenshot: {
    maxWidth: "100%",
    maxHeight: "100%",
    objectFit: "contain",
    cursor: "default",
    display: "block",
    userSelect: "none"
  },
  hiddenInput: {
    position: "absolute",
    opacity: 0,
    width: 1,
    height: 1,
    pointerEvents: "none"
  },
  center: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    height: "100%",
    width: "100%"
  },
  doneBox: {
    background: "#fff",
    borderRadius: 12,
    padding: "40px 48px",
    textAlign: "center",
    boxShadow: "0 4px 24px rgba(0,0,0,0.15)"
  },
  btn: {
    marginTop: 20,
    padding: "10px 24px",
    background: "#1a7f4b",
    color: "#fff",
    border: "none",
    borderRadius: 8,
    fontSize: 15,
    cursor: "pointer"
  },
  spinner: {
    width: 40,
    height: 40,
    border: "4px solid #444",
    borderTopColor: "#fff",
    borderRadius: "50%",
    animation: "spin 0.8s linear infinite"
  }
};
