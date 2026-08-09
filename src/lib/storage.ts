import { norm } from './patient';
import type { Patient } from './types';

export const KEY = 'hoichan_v2';
/** Tăng số này lên khi cần dọn sạch dữ liệu cũ trên mọi máy đã mở app. */
export const GEN = 3;

export type StoredData = {
  v: number;
  gen: number;
  savedAt: number;
  patients: Patient[];
  gone: string[];
};

export function checkStorage(): boolean {
  try {
    localStorage.setItem('__thu__', '1');
    if (localStorage.getItem('__thu__') !== '1') throw 0;
    localStorage.removeItem('__thu__');
    return true;
  } catch {
    return false;
  }
}

export function loadPatients(): { patients: Patient[]; gone: string[] } {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw) as Partial<StoredData>;
      if (d.gen !== GEN) {
        savePatients([], []);
        return { patients: [], gone: [] };
      }
      const gone = Array.isArray(d.gone) ? d.gone : [];
      if (Array.isArray(d.patients) && d.patients.length) {
        return { patients: d.patients.map((p) => norm(p)), gone };
      }
      return { patients: [], gone };
    }
  } catch {
    /* ignore */
  }
  return { patients: [], gone: [] };
}

function write(patients: Patient[], gone: string[]): void {
  localStorage.setItem(
    KEY,
    JSON.stringify({
      v: 2,
      gen: GEN,
      savedAt: Date.now(),
      patients,
      gone,
    } satisfies StoredData),
  );
}

/**
 * Lưu danh sách BN. Nếu đầy bộ nhớ (thường vì ảnh phiếu),
 * thử bỏ ảnh rồi lưu lại — giữ nguyên thông tin hội chẩn.
 */
export function savePatients(
  patients: Patient[],
  gone: string[] = [],
): { ok: boolean; strippedPhotos: boolean } {
  try {
    write(patients, gone);
    return { ok: true, strippedPhotos: false };
  } catch {
    try {
      const slim = patients.map((p) => ({ ...p, photo: '' }));
      write(slim, gone);
      return { ok: true, strippedPhotos: true };
    } catch {
      return { ok: false, strippedPhotos: false };
    }
  }
}
