import type { ContractSource } from './contractAnalyzer';

const KEY = 'spinal.uploadedContracts';
const objectUrls = new Map<string, string>();

export function registerPdfFile(fileName: string, file: Blob): string {
  const previous = objectUrls.get(fileName);
  if (previous) URL.revokeObjectURL(previous);
  const url = URL.createObjectURL(file);
  objectUrls.set(fileName, url);
  return url;
}

export function loadUploads(): ContractSource[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]') as ContractSource[];
    return list.map((s) => ({ fileName: s.fileName, pages: s.pages, pdfUrl: objectUrls.get(s.fileName) }));
  } catch {
    return [];
  }
}

export function saveUploads(list: ContractSource[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.map(({ fileName, pages }) => ({ fileName, pages }))));
  } catch {
    // Sem armazenamento: os contratos enviados valem até recarregar a página.
  }
}
