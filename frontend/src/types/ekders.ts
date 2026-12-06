export interface ExamCommission {
  id: number;
  term_id: number;
  teacher_id: number;
  teacher_name: string;
  exam_date: string;
  exam_type: "Sorumluluk Sınavı" | "MTAL Beceri Sınavı";
  exam_name: string;
  hours: number;
}

export interface EkDersMonthly {
  id: number;
  term_id: number;
  year: number;
  month: number;
  teacher_id: number;
  teacher_name: string;
  teacher_branch: string;
  cadre_type: string;
  education_level: string;
  is_finalized: boolean;
  daily_hours: Record<string, number>;
  gunduz_101: number;
  gece_102: number;
  hazirlik_planlama: number;
  seflik: number;
  koordinatorluk: number;
  nobet: number;
  ikame: number;
  rehberlik_kulup: number;
  dyk: number;
  egzersiz: number;
  sinav_gorevi: number;
  btr_rehber_sabit: number;
  yl_dr_esas_saat: number;
  yl_dr_bonus_pct: number;
  sgk_days: number;
  total_hours: number;
  manual_overrides: Record<string, number>;
}
