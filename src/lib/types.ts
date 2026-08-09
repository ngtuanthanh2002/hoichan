/** Patient record — matches `norm()` fields in hoichan.html */
export interface Patient {
  id: string;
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
  status: 'pending' | 'doing' | 'done' | 'defer';
  priority: boolean;
  review: boolean;
  missing: string[];
  bp: string;
  hr: string;
  spo2: string;
  clinical: string;
  paraclinical: string;
  emr: string;
  conclusion: string;
  plan: string;
  note: string;
  doneAt: string | null;
  photo: string;
  /** Legacy field from older saves — read by `norm()` only */
  checked?: boolean;
}

export type UiState = {
  tab: string;
  hideDone: boolean;
  dirUp: boolean;
  prioOnly: boolean;
  reportAll: boolean;
  openId: string | null;
  walkIdx: number;
};

/** Return type of `parseSlipText` */
export type SlipFields = {
  name: string;
  age: number;
  gender: string;
  code: string;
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
};
