"use client";

import { useEffect, useRef } from "react";

let layerSeq = 0;
const backStack = [];
let popListenerAttached = false;
let suppressNextPopCount = 0;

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

function ensurePopListener() {
  if (typeof window === "undefined" || popListenerAttached) return;
  window.addEventListener("popstate", handleWindowPopState);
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
        if (window.history.state?.__erpBackLayer === id) {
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
