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
  // Laptop 13" comum (1366x768) ou tablet em landscape
  if (width < 1024) {
    return {
      layoutMode: "MOBILE",
      isCompact: true,
      showRightPanel: false,
      sidebarMode: "drawer",
      columnWidth: Math.min(280, width - 48), // 48px de padding
      width,
      height
    };
  }

  // Laptop 13"-14" (1366-1440)
  if (width < 1280) {
    return {
      layoutMode: "COMPACT_NOTEBOOK",
      isCompact: true,
      showRightPanel: false,
      sidebarMode: "collapsed",
      columnWidth: 280, // Cards menores para caber mais colunas
      width,
      height
    };
  }

  // Laptop 15" ou resolução intermediária
  if (width < 1440) {
    return {
      layoutMode: "COMPACT_NOTEBOOK",
      isCompact: true,
      showRightPanel: false,
      sidebarMode: "collapsed",
      columnWidth: 300,
      width,
      height
    };
  }

  // Desktop padrão (1440-1920)
  if (width < 1920) {
    return {
      layoutMode: "STANDARD_DESKTOP",
      isCompact: false,
      showRightPanel: true,
      sidebarMode: "expanded",
      columnWidth: 360,
      width,
      height
    };
  }

  // Monitores grandes (1920-2560)
  if (width < 2560) {
    return {
      layoutMode: "LARGE_DESKTOP",
      isCompact: false,
      showRightPanel: true,
      sidebarMode: "expanded",
      columnWidth: 400,
      width,
      height
    };
  }

  // Ultrawide (2560+)
  return {
    layoutMode: "ULTRAWIDE",
    isCompact: false,
    showRightPanel: true,
    sidebarMode: "expanded",
    columnWidth: 440,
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
