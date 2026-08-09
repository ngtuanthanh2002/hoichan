/** Buồng 3 số = Nhà cũ, ≥4 số = Nhà mới; tầng = chữ số đầu */
export function parseRoom(txt: string | null | undefined): {
  building: string;
  floor: number;
  num: string;
} {
  const digits = String(txt || '').match(/\d+/g);
  if (!digits) return { building: '', floor: 0, num: '' };
  const num = digits.reduce((a, b) => (b.length >= a.length ? b : a));
  return {
    building: num.length >= 4 ? 'Nhà mới' : 'Nhà cũ',
    floor: parseInt(num[0]) || 0,
    num,
  };
}
