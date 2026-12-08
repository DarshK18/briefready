/**
 * Client-side text extraction for uploaded client files (PDF, DOCX, TXT, MD).
 * Runs entirely in the browser before submitting the extracted plain text to /api/analyze.
 */

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_PDF_PAGES = 30;

export interface ExtractedDocument {
  name: string;
  text: string;
  truncated: boolean;
  pageCapped: boolean;
  totalPages: number | null;
}

function normalizeExtractedText(raw: string): string {
  return raw
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function extractPdfText(data: Uint8Array): Promise<{ text: string; totalPages: number }> {
  const { getDocumentProxy } = await import('unpdf');
  const pdf = await getDocumentProxy(data);
  const limit = Math.min(pdf.numPages, MAX_PDF_PAGES);
  const parts: string[] = [];
  for (let i = 1; i <= limit; i += 1) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    parts.push(content.items.map((item) => ('str' in item ? item.str : '')).join(' '));
  }
  return { text: normalizeExtractedText(parts.join('\n\n')), totalPages: pdf.numPages };
}

export async function extractDocxText(data: Uint8Array): Promise<string> {
  const { unzipSync, strFromU8 } = await import('fflate');
  const archive = unzipSync(data, { filter: (f) => f.name === 'word/document.xml' });
  const xml = archive['word/document.xml'];
  if (!xml) throw new Error('Not a valid .docx file.');
  const plain = strFromU8(xml)
    .replace(/<w:tab\/>/g, ' ')
    .replace(/<w:br\/>|<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
  return normalizeExtractedText(plain);
}

export async function extractDocumentFile(
  file: File,
  maxRoomChars: number
): Promise<ExtractedDocument> {
  if (file.size > MAX_FILE_BYTES) {
    throw new Error('Attached file is larger than 5 MB.');
  }
  const lower = file.name.toLowerCase();
  const data = new Uint8Array(await file.arrayBuffer());
  let text = '';
  let totalPages: number | null = null;
  if (lower.endsWith('.pdf')) {
    const res = await extractPdfText(data);
    text = res.text;
    totalPages = res.totalPages;
  } else if (lower.endsWith('.docx')) {
    text = await extractDocxText(data);
  } else if (lower.endsWith('.txt') || lower.endsWith('.md')) {
    text = normalizeExtractedText(new TextDecoder().decode(data));
  } else {
    throw new Error('Unsupported file type. Attach a PDF, DOCX, TXT, or MD file.');
  }
  if (!text) {
    throw new Error('No readable text found (scanned/image-only PDFs are not supported).');
  }
  const truncated = text.length > maxRoomChars;
  const pageCapped = totalPages !== null && totalPages > MAX_PDF_PAGES;
  return {
    name: file.name,
    text: truncated ? text.slice(0, maxRoomChars) : text,
    truncated,
    pageCapped,
    totalPages,
  };
}
