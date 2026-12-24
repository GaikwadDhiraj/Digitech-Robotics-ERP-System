"use client";

import React, { useEffect, useState } from "react";
import { X, Download, FileText, ExternalLink } from "lucide-react";
import { useBackHandler } from "@/lib/mobileBackHistory";

function dataUrlToBlobUrl(dataUrl) {
  if (!dataUrl || typeof dataUrl !== "string") return { url: null, mime: "" };
  if (!dataUrl.startsWith("data:")) {
    return { url: dataUrl, mime: "", isObjectUrl: false };
  }
  try {
    const commaIdx = dataUrl.indexOf(",");
    if (commaIdx === -1) return { url: dataUrl, mime: "", isObjectUrl: false };
    const meta = dataUrl.slice(5, commaIdx);
    const mime = meta.split(";")[0] || "application/octet-stream";
    const isBase64 = meta.includes(";base64");
    const raw = dataUrl.slice(commaIdx + 1);

    let byteString;
    if (isBase64) {
      byteString = atob(raw);
    } else {
      byteString = decodeURIComponent(raw);
    }

    const bytes = new Uint8Array(byteString.length);
    for (let i = 0; i < byteString.length; i++) {
      bytes[i] = byteString.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: mime });
    return { url: URL.createObjectURL(blob), mime, isObjectUrl: true };
  } catch {
    return { url: dataUrl, mime: "", isObjectUrl: false };
  }
}

export default function DocumentViewerModal({ doc, onClose }) {
  const [previewInfo, setPreviewInfo] = useState({ url: null, mime: "" });
  const rawDocUrl = doc?.url || doc?.data || "";

  useBackHandler(Boolean(doc), () => onClose?.());

  useEffect(() => {
    if (!rawDocUrl) {
      setPreviewInfo({ url: null, mime: "" });
      return;
    }
    const res = dataUrlToBlobUrl(rawDocUrl);
    setPreviewInfo(res);
    return () => {
      if (res.isObjectUrl && res.url) {
        URL.revokeObjectURL(res.url);
      }
    };
  }, [rawDocUrl]);

  if (!doc) return null;

  const lowerName = (doc.name || "").toLowerCase();
  const isImage =
    previewInfo.mime.startsWith("image/") ||
    /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(lowerName);
  const isPdf =
    previewInfo.mime === "application/pdf" || /\.pdf$/i.test(lowerName);

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs animate-in fade-in">
      <div className="bg-white rounded-3xl border border-slate-200 shadow-2xl max-w-4xl w-full h-[88vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between bg-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 bg-rose-50 text-rose-800 rounded-xl shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-sm text-slate-900 truncate">
                {doc.title || "Document Preview"}
              </h3>
              <p className="text-[11px] text-slate-500 truncate">{doc.name || "Uploaded File"}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {previewInfo.url && (isPdf || isImage) && (
              <a
                href={previewInfo.url}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl flex items-center gap-1.5 transition"
                title="Open preview in new tab"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Open Tab</span>
              </a>
            )}
            <a
              href={rawDocUrl}
              download={doc.name || "document"}
              className="px-3 py-1.5 text-xs font-bold text-white bg-rose-800 hover:bg-rose-900 rounded-xl flex items-center gap-1.5 transition shadow-2xs"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-xl transition cursor-pointer"
              title="Close preview"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 bg-slate-100 overflow-auto flex items-center justify-center p-4">
          {!previewInfo.url ? (
            <div className="text-xs text-slate-500">Loading document preview...</div>
          ) : isImage ? (
            <img
              src={previewInfo.url}
              alt={doc.name || doc.title || "Document preview"}
              className="max-w-full max-h-full object-contain rounded-xl shadow-md bg-white"
            />
          ) : isPdf ? (
            <iframe
              src={previewInfo.url}
              title={doc.name || "PDF Preview"}
              className="w-full h-full rounded-xl border border-slate-200 bg-white"
            />
          ) : (
            <div className="bg-white p-8 rounded-2xl border border-slate-200 text-center max-w-md space-y-3 shadow-xs">
              <FileText className="w-10 h-10 text-rose-700 mx-auto" />
              <div className="font-bold text-sm text-slate-900">
                Inline browser preview is not supported for this file format
              </div>
              <p className="text-xs text-slate-500">
                File: <span className="font-semibold text-slate-700">{doc.name}</span>. Please click Download to inspect it locally.
              </p>
              <a
                href={rawDocUrl}
                download={doc.name || "document"}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-rose-800 hover:bg-rose-900 text-white text-xs font-bold rounded-xl transition"
              >
                <Download className="w-3.5 h-3.5" />
                Download Document
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
