"use client";
import React, { useState } from "react";
import Modal from "antd/es/modal";

const isImage = (u: string) => /\.(jpe?g|png|gif|bmp|webp|svg)(\?|#|$)/i.test(u) || /ik\.imagekit\.io/i.test(u) && !/\.pdf(\?|#|$)/i.test(u);
const isPdf = (u: string) => /\.pdf(\?|#|$)/i.test(u);

export default function AttachmentViewer({ urls, onClose }: { urls: string[]; onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const url = urls[index];
  return (
    <Modal open onCancel={onClose} footer={null} width={900} centered title={`Attachment ${index + 1} of ${urls.length}`}>
      <div className="flex flex-col gap-3" data-testid="attachment-viewer">
        <div className="bg-gray-100 rounded-md flex items-center justify-center h-[60vh] overflow-hidden">
          {isPdf(url) ? (
            <iframe src={url} title="Attachment" className="w-full h-full" />
          ) : isImage(url) ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={url} alt={`Attachment ${index + 1}`} className="max-h-full max-w-full object-contain" />
          ) : (
            <a href={url} target="_blank" rel="noreferrer" className="text-purple-600 underline">Open file</a>
          )}
        </div>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex gap-2 flex-wrap">
            {urls.map((u, i) => (
              <button
                key={u + i}
                type="button"
                onClick={() => setIndex(i)}
                className={`w-8 h-8 rounded-md text-xs font-semibold border ${i === index ? "bg-purple-600 text-white border-purple-600" : "bg-white text-gray-700 border-gray-300"}`}
              >
                {i + 1}
              </button>
            ))}
          </div>
          <a href={url} target="_blank" rel="noreferrer" className="text-sm text-purple-600 font-medium hover:underline">
            Open in new tab
          </a>
        </div>
      </div>
    </Modal>
  );
}
