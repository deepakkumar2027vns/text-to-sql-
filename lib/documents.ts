import mammoth from "mammoth";
import { PDFParse } from "pdf-parse";
import { AppError } from "@/lib/errors";

const allowedTypes: Record<string, string> = {
  ".pdf": "application/pdf",
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

export function getDocumentMimeType(fileName: string) {
  const extension = fileName.toLowerCase().slice(fileName.lastIndexOf("."));
  const mimeType = allowedTypes[extension];
  if (!mimeType) {
    throw new AppError("Use a PDF, DOCX, TXT, or Markdown file.", 415, "UNSUPPORTED_DOCUMENT_TYPE");
  }
  return mimeType;
}

export async function extractDocumentText(buffer: Buffer, fileName: string) {
  const extension = fileName.toLowerCase().slice(fileName.lastIndexOf("."));
  let text = "";

  if (extension === ".pdf") {
    const parser = new PDFParse({ data: buffer });
    try {
      const parsed = await parser.getText();
      text = parsed.text;
    } finally {
      await parser.destroy();
    }
  } else if (extension === ".docx") {
    const parsed = await mammoth.extractRawText({ buffer });
    text = parsed.value;
  } else {
    text = new TextDecoder("utf-8", { fatal: false }).decode(buffer);
  }

  const normalized = text.replace(/\u0000/g, " ").replace(/[\t ]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (normalized.length < 30) {
    throw new AppError("We could not find enough selectable text in that document.", 422, "NO_DOCUMENT_TEXT");
  }
  return normalized;
}

export function splitIntoChunks(text: string, chunkSize = 1600, overlap = 220) {
  const chunks: string[] = [];
  const paragraphs = text.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
  let current = "";

  for (const paragraph of paragraphs) {
    if (paragraph.length > chunkSize) {
      if (current) {
        chunks.push(current);
        current = "";
      }
      for (let start = 0; start < paragraph.length; start += chunkSize - overlap) {
        const segment = paragraph.slice(start, start + chunkSize).trim();
        if (segment.length > 40) chunks.push(segment);
      }
      continue;
    }

    if (current && current.length + paragraph.length + 2 > chunkSize) {
      chunks.push(current);
      current = current.slice(-overlap);
    }
    current = current ? `${current}\n\n${paragraph}` : paragraph;
  }

  if (current.trim()) chunks.push(current.trim());
  return chunks;
}
