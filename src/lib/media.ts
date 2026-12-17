import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface PreparedMediaPayload {
  kind: 'image' | 'pdf';
  fileName: string;
  imageBase64?: string;
  imageMimeType?: string;
  previewDataUrl?: string;
  extractedText?: string;
  pageCount?: number;
  selectedPage?: number;
}

/**
 * Resizes and compresses an uploaded photo/screenshot into a clean JPEG base64 payload
 * while keeping math formulas, handwriting, and textbook index text crisp.
 */
export async function prepareImageFile(
  file: File,
  maxWidth = 1200,
  quality = 0.8
): Promise<PreparedMediaPayload> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode uploaded image.'));
    el.src = dataUrl;
  });

  const naturalWidth = img.naturalWidth || img.width || 1;
  const naturalHeight = img.naturalHeight || img.height || 1;
  const scale = naturalWidth > maxWidth ? maxWidth / naturalWidth : 1;
  const width = Math.max(1, Math.round(naturalWidth * scale));
  const height = Math.max(1, Math.round(naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas is not available in this browser.');
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);

  const compressedUrl = canvas.toDataURL('image/jpeg', quality);
  const base64 = compressedUrl.split(',')[1] || '';

  return {
    kind: 'image',
    fileName: file.name,
    imageBase64: base64,
    imageMimeType: 'image/jpeg',
    previewDataUrl: compressedUrl,
  };
}

/**
 * Parses a PDF locally in the browser: extracts selectable text across pages (up to maxPages)
 * AND renders the selected page to a crisp JPEG image so scanned PDFs or math diagrams also work.
 */
export async function preparePdfFile(
  file: File,
  pageNumber = 1,
  maxTextPages = 6
): Promise<PreparedMediaPayload> {
  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
  const totalPages = pdf.numPages;
  const targetPage = Math.max(1, Math.min(totalPages, pageNumber));

  // Extract selectable text from target page + up to maxTextPages (useful for textbook Table of Contents)
  const startPage = Math.max(1, targetPage);
  const endPage = Math.min(totalPages, startPage + maxTextPages - 1);
  let extractedText = '';
  for (let p = startPage; p <= endPage; p++) {
    const pg = await pdf.getPage(p);
    const content = await pg.getTextContent();
    const line = content.items
      .map((item) => ('str' in item ? item.str : ''))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (line) {
      extractedText += `[Page ${p}] ${line}\n`;
    }
    if (extractedText.length > 14000) break;
  }

  // Render targetPage to JPEG so diagrams, equations, or scanned index pages are visible to Gemini
  const page = await pdf.getPage(targetPage);
  const baseViewport = page.getViewport({ scale: 1 });
  const scale = Math.min(2.0, 1500 / Math.max(baseViewport.width || 1, baseViewport.height || 1));
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas is not available in this browser.');
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport, canvas }).promise;

  const previewDataUrl = canvas.toDataURL('image/jpeg', 0.85);
  const imageBase64 = previewDataUrl.split(',')[1] || '';

  return {
    kind: 'pdf',
    fileName: file.name,
    imageBase64,
    imageMimeType: 'image/jpeg',
    previewDataUrl,
    extractedText: extractedText.trim(),
    pageCount: totalPages,
    selectedPage: targetPage,
  };
}
