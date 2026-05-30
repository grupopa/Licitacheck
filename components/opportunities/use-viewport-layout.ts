"use client";

import { useEffect, useState } from "react";

type LayoutMode =
  | "MOBILE"
  | "COMPACT_NOTEBOOK"
  | "STANDARD_DESKTOP"
  | "LARGE_DESKTOP"
  | "ULTRAWIDE";

type SidebarMode = "drawer" | "collapsed" | "expanded";

type ViewportLayout = {
  layoutMode: LayoutMode;
  isCompact: boolean;
  showRightPanel: boolean;
  sidebarMode: SidebarMode;
  columnWidth: number;
  width: number;
  height: number;
};

function resolveViewportLayout(width: number, height: number): ViewportLayout {
  if (width < 1024) {
    return {
      layoutMode: "MOBILE",
      isCompact: true,
      showRightPanel: false,
      sidebarMode: "drawer",
      columnWidth: 280,
      width,
      height
    };
  }

  if (width < 1366) {
    return {
      layoutMode: "COMPACT_NOTEBOOK",
      isCompact: true,
      showRightPanel: false,
      sidebarMode: "collapsed",
      columnWidth: 292,
      width,
      height
    };
  }

  if (width < 1920) {
    return {
      layoutMode: "STANDARD_DESKTOP",
      isCompact: false,
      showRightPanel: true,
      sidebarMode: "expanded",
      columnWidth: 380,
      width,
      height
    };
  }

  if (width < 2560) {
    return {
      layoutMode: "LARGE_DESKTOP",
      isCompact: false,
      showRightPanel: true,
      sidebarMode: "expanded",
      columnWidth: 420,
      width,
      height
    };
  }

  return {
    layoutMode: "ULTRAWIDE",
    isCompact: false,
    showRightPanel: true,
    sidebarMode: "expanded",
    columnWidth: 460,
    width,
    height
  };
}

export function useViewportLayout(): ViewportLayout {
  const [viewport, setViewport] = useState<ViewportLayout>(() =>
    resolveViewportLayout(1440, 900)
  );

  useEffect(() => {
    const syncViewport = () => {
      setViewport(resolveViewportLayout(window.innerWidth, window.innerHeight));
    };

    syncViewport();
    window.addEventListener("resize", syncViewport);
    window.addEventListener("orientationchange", syncViewport);

    return () => {
      window.removeEventListener("resize", syncViewport);
      window.removeEventListener("orientationchange", syncViewport);
    };
  }, []);

  return viewport;
}
