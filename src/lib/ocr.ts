import type { Worker } from 'tesseract.js';

type ProgressCb = (info: { pct: number; status: string }) => void;

let workerPromise: Promise<Worker> | null = null;
let lastProgress: ProgressCb | undefined;

/** Resize trước OCR — ảnh Zalo thường rất lớn, thu nhỏ để nhanh trên điện thoại */
async function prepareForOcr(file: File | Blob): Promise<Blob> {
  const dataUrl = await new Promise<string>((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(fr.result as string);
    fr.onerror = rej;
    fr.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = dataUrl;
  });

  const max = 1600;
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  const ctx = c.getContext('2d')!;
  // tăng tương phản nhẹ giúp phiếu scan rõ hơn
  ctx.filter = 'contrast(1.08) brightness(1.02)';
  ctx.drawImage(img, 0, 0, c.width, c.height);
  ctx.filter = 'none';

  return new Promise((res, rej) => {
    c.toBlob(
      (b) => (b ? res(b) : rej(new Error('Không xử lý được ảnh'))),
      'image/jpeg',
      0.88,
    );
  });
}

function statusLabel(status: string): string {
  if (status.includes('loading language') || status.includes('loaded language'))
    return 'Đang tải bộ đọc tiếng Việt…';
  if (status.includes('initializing')) return 'Đang khởi động bộ đọc…';
  if (status.includes('loading tesseract')) return 'Đang tải engine OCR…';
  if (status === 'recognizing text') return 'Đang đọc chữ…';
  return 'Đang xử lý…';
}

async function getWorker(onProgress?: ProgressCb): Promise<Worker> {
  lastProgress = onProgress;
  if (!workerPromise) {
    workerPromise = (async () => {
      const { createWorker } = await import('tesseract.js');
      // Chỉ 'vie' — phiếu hội chẩn tiếng Việt; số/mã vẫn đọc được.
      // Giữ worker sống để đọc ~20 phiếu liên tiếp không phải tải lại.
      const worker = await createWorker('vie', 1, {
        logger: (m: { status?: string; progress?: number }) => {
          const status = m.status || '';
          const pct =
            typeof m.progress === 'number'
              ? Math.round(m.progress * 100)
              : 0;
          lastProgress?.({ pct, status: statusLabel(status) });
        },
      });
      return worker;
    })();
  }
  try {
    return await workerPromise;
  } catch (e) {
    workerPromise = null;
    throw e;
  }
}

/** Warm-up sớm khi vào tab Thêm BN — lần chọn ảnh đầu sẽ nhanh hơn */
export async function warmOcr(onProgress?: ProgressCb): Promise<void> {
  await getWorker(onProgress);
}

/**
 * OCR ảnh phiếu ngay trên trình duyệt (Tesseract.js).
 * Không gửi ảnh lên server.
 */
export async function ocrImage(
  file: File | Blob,
  onProgress?: ProgressCb,
): Promise<string> {
  onProgress?.({ pct: 0, status: 'Đang chuẩn bị ảnh…' });
  const prepared = await prepareForOcr(file);
  const worker = await getWorker(onProgress);
  try {
    const {
      data: { text },
    } = await worker.recognize(prepared);
    return String(text || '')
      .replace(/\r/g, '')
      .trim();
  } catch (e) {
    // Worker hỏng → reset để lần sau tạo mới
    workerPromise = null;
    try {
      await worker.terminate();
    } catch {
      /* ignore */
    }
    throw e;
  }
}
