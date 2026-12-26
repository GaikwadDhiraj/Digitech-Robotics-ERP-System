"use client";

import { useEffect, useRef } from "react";

let layerSeq = 0;
const backStack = [];
let popListenerAttached = false;
let suppressNextPopCount = 0;
let suppressCleanupUntil = 0;

export function suppressBackHistoryCleanupForNavigation(ms = 600) {
  suppressCleanupUntil = Date.now() + ms;
}

function handleWindowPopState() {
  if (suppressNextPopCount > 0) {
    suppressNextPopCount--;
    return;
  }
  const top = backStack.pop();
  if (top && typeof top.close === "function") {
    top.close();
  }
}

function handleDocumentLinkClick(e) {
  try {
    const anchor = e.target?.closest?.("a[href]");
    if (!anchor) return;
    const href = anchor.getAttribute("href");
    if (!href || href.startsWith("#") || anchor.target === "_blank") return;
    const url = new URL(href, window.location.origin);
    if (
      url.origin === window.location.origin &&
      url.pathname + url.search !== window.location.pathname + window.location.search
    ) {
      suppressBackHistoryCleanupForNavigation();
    }
  } catch {
    // Ignore malformed hrefs
  }
}

function ensurePopListener() {
  if (typeof window === "undefined" || popListenerAttached) return;
  window.addEventListener("popstate", handleWindowPopState);
  document.addEventListener("click", handleDocumentLinkClick, true);
  popListenerAttached = true;
}

/**
 * Registers an open modal / drawer / panel with browser history so pressing
 * the mobile hardware Back button steps back one UI layer cleanly instead
 * of jumping out of the page or exiting the installed PWA.
 */
export function useBackHandler(isOpen, onClose) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      !isOpen ||
      typeof onCloseRef.current !== "function"
    ) {
      return;
    }

    ensurePopListener();
    const id = `erp-layer-${++layerSeq}`;
    const registeredPath = window.location.pathname;
    backStack.push({
      id,
      close: () => onCloseRef.current?.(),
    });

    try {
      const prevState =
        window.history.state && typeof window.history.state === "object"
          ? window.history.state
          : {};
      window.history.pushState({ ...prevState, __erpBackLayer: id }, "");
    } catch {
      // Ignore if environment restricts pushState
    }

    return () => {
      const idx = backStack.findIndex((item) => item.id === id);
      if (idx !== -1) {
        backStack.splice(idx, 1);
        const isNavigating =
          Date.now() < suppressCleanupUntil ||
          window.location.pathname !== registeredPath;
        if (!isNavigating && window.history.state?.__erpBackLayer === id) {
          suppressNextPopCount++;
          try {
            window.history.back();
          } catch {
            suppressNextPopCount = Math.max(0, suppressNextPopCount - 1);
          }
        }
      }
    };
  }, [isOpen]);
}
