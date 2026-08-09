import type { Patient } from '@/lib/types';

/** Hàng trong bảng public.patients */
export type PatientRow = {
  id: string;
  session_id: string | null;
  name: string;
  age: number;
  gender: string;
  department: string;
  room: string;
  room_number: string;
  building: string;
  floor: number;
  bed: string;
  diagnosis: string;
  reason: string;
  request_doctor: string;
  sender: string;
  code: string;
  handwriting: string;
  filename: string;
  status: Patient['status'];
  priority: boolean;
  review: boolean;
  missing: string[] | null;
  bp: string;
  hr: string;
  spo2: string;
  clinical: string;
  paraclinical: string;
  emr: string;
  conclusion: string;
  plan: string;
  note: string;
  done_at: string | null;
  photo_path: string;
  owner_id: string | null;
};

export function patientToRow(
  p: Patient,
  sessionId: string,
  ownerId: string | null,
): PatientRow {
  return {
    id: p.id,
    session_id: sessionId,
    name: p.name,
    age: p.age || 0,
    gender: p.gender || '',
    department: p.department || '',
    room: p.room || '',
    room_number: p.room_number || '',
    building: p.building || '',
    floor: p.floor || 0,
    bed: p.bed || '',
    diagnosis: p.diagnosis || '',
    reason: p.reason || '',
    request_doctor: p.request_doctor || '',
    sender: p.sender || '',
    code: p.code || '',
    handwriting: p.handwriting || '',
    filename: p.filename || '',
    status: p.status,
    priority: !!p.priority,
    review: !!p.review,
    missing: Array.isArray(p.missing) ? p.missing : [],
    bp: p.bp || '',
    hr: p.hr || '',
    spo2: p.spo2 || '',
    clinical: p.clinical || '',
    paraclinical: p.paraclinical || '',
    emr: p.emr || '',
    conclusion: p.conclusion || '',
    plan: p.plan || '',
    note: p.note || '',
    done_at: p.doneAt,
    // Ảnh base64 giữ local; cloud chỉ lưu path (trống nếu chưa dùng Storage)
    photo_path: p.photo?.startsWith('http') ? p.photo : '',
    owner_id: ownerId,
  };
}

export function rowToPatient(row: PatientRow, localPhoto?: string): Patient {
  return {
    id: row.id,
    name: row.name,
    age: row.age,
    gender: row.gender,
    department: row.department,
    room: row.room,
    room_number: row.room_number,
    building: row.building,
    floor: row.floor,
    bed: row.bed,
    diagnosis: row.diagnosis,
    reason: row.reason,
    request_doctor: row.request_doctor,
    sender: row.sender,
    code: row.code,
    handwriting: row.handwriting,
    filename: row.filename,
    status: row.status,
    priority: row.priority,
    review: row.review,
    missing: row.missing || [],
    bp: row.bp,
    hr: row.hr,
    spo2: row.spo2,
    clinical: row.clinical,
    paraclinical: row.paraclinical,
    emr: row.emr,
    conclusion: row.conclusion,
    plan: row.plan,
    note: row.note,
    doneAt: row.done_at,
    photo: localPhoto || row.photo_path || '',
  };
}
