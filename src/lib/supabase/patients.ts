import type { Patient } from '@/lib/types';
import { createClient } from './client';
import { patientToRow, rowToPatient, type PatientRow } from './map';

function todayVN(): string {
  // YYYY-MM-DD theo giờ VN
  return new Date().toLocaleDateString('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
  });
}

/** Lấy hoặc tạo buổi hội chẩn hôm nay */
export async function ensureTodaySession(
  userId: string,
): Promise<{ id: string; title: string }> {
  const supabase = createClient();
  const date = todayVN();

  const { data: existing, error: selErr } = await supabase
    .from('sessions')
    .select('id, title')
    .eq('session_date', date)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (selErr) throw selErr;
  if (existing) return existing;

  const title = `Hội chẩn ${new Date().toLocaleDateString('vi-VN')}`;
  const { data: created, error: insErr } = await supabase
    .from('sessions')
    .insert({
      title,
      session_date: date,
      created_by: userId,
    })
    .select('id, title')
    .single();

  if (insErr) throw insErr;
  return created;
}

export async function fetchSessionPatients(
  sessionId: string,
  localPhotos: Record<string, string> = {},
): Promise<Patient[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from('patients')
    .select('*')
    .eq('session_id', sessionId)
    .order('created_at', { ascending: true });

  if (error) throw error;
  return (data as PatientRow[]).map((row) =>
    rowToPatient(row, localPhotos[row.id]),
  );
}

export async function upsertPatient(
  patient: Patient,
  sessionId: string,
  ownerId: string | null,
): Promise<void> {
  const supabase = createClient();
  const row = patientToRow(patient, sessionId, ownerId);
  const { error } = await supabase.from('patients').upsert(row, {
    onConflict: 'id',
  });
  if (error) throw error;
}

export async function upsertPatients(
  patients: Patient[],
  sessionId: string,
  ownerId: string | null,
): Promise<void> {
  if (!patients.length) return;
  const supabase = createClient();
  const rows = patients.map((p) => patientToRow(p, sessionId, ownerId));
  const { error } = await supabase.from('patients').upsert(rows, {
    onConflict: 'id',
  });
  if (error) throw error;
}

export async function deletePatientRemote(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.from('patients').delete().eq('id', id);
  if (error) throw error;
}

export async function deleteAllSessionPatients(
  sessionId: string,
): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from('patients')
    .delete()
    .eq('session_id', sessionId);
  if (error) throw error;
}

/** Reset kết quả buổi mới: giữ BN, xóa trạng thái trên cloud */
export async function resetSessionResults(
  patients: Patient[],
  sessionId: string,
  ownerId: string | null,
): Promise<void> {
  const reset = patients.map((p) => ({
    ...p,
    status: 'pending' as const,
    doneAt: null,
    bp: '',
    hr: '',
    spo2: '',
    clinical: '',
    paraclinical: '',
    emr: '',
    conclusion: '',
    plan: '',
    note: '',
    priority: false,
  }));
  await upsertPatients(reset, sessionId, ownerId);
}
