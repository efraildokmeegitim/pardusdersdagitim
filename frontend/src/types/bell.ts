export interface BellSlotItem {
  period: number;
  label: string;
  start: string;
  end: string;
  student_bell: boolean;
  teacher_bell: boolean;
  exit_bell: boolean;
  is_lunch_after: boolean;
}

export interface BellProfile {
  id: number;
  term_id: number;
  name: string;
  profile_type: string;
  weekdays: number[];
  is_active: boolean;
  student_bell_offset_min: number;
  slots: BellSlotItem[];
  created_at: string;
}

export interface BellSettings {
  id: number;
  term_id: number;
  is_enabled: boolean;
  active_override_profile_id: number | null;
  override_date: string | null;
  mute_until: string | null;
  skip_holidays: boolean;
  skip_weekends: boolean;
  master_volume: number;
  student_sound: string;
  teacher_sound: string;
  exit_sound: string;
  lunch_sound: string;
  anthem_sound: string;
  emergency_sound: string;
  break_music_enabled: boolean;
  break_music_volume: number;
  break_music_sound: string | null;
  audio_output_mode: "browser" | "server" | "both" | string;
}

export interface BellAnnouncement {
  id: number;
  term_id: number;
  title: string;
  time_hhmm: string;
  weekdays: number[];
  specific_date: string | null;
  sound_key: string | null;
  tts_text: string;
  is_active: boolean;
}

export interface BellLog {
  id: number;
  term_id: number;
  triggered_at: string;
  event_type: string;
  label: string;
  sound_key: string;
  profile_name: string;
  source: string;
}

export interface BellSoundItem {
  key: string;
  name: string;
  category: string;
  description: string;
  is_custom: boolean;
  filename: string | null;
  size_bytes: number | null;
}

export interface BellDailyEvent {
  time: string;
  event_type: string;
  period: number | null;
  label: string;
  sound_key: string;
  tts_text?: string;
  seconds_remaining?: number;
}

export interface BellLiveStatus {
  phase:
    | "holiday"
    | "muted"
    | "before_school"
    | "in_lesson"
    | "in_break"
    | "in_lunch"
    | "after_school";
  current_label: string;
  current_period: number | null;
  progress_pct: number;
  next_event: BellDailyEvent | null;
  prev_event: BellDailyEvent | null;
}

export interface BellDaySchedule {
  id: number;
  term_id: number;
  weekday: number;
  label: string;
  is_enabled: boolean;
  student_bell_offset_min: number;
  slots: BellSlotItem[];
}

export interface BellOverview {
  term_id: number;
  target_date: string;
  weekday: number;
  settings: BellSettings;
  profiles: BellProfile[];
  day_schedules: BellDaySchedule[];
  active_profile: BellProfile | null;
  active_day_name: string | null;
  active_schedule_name: string | null;
  is_override: boolean;
  is_silent_day: boolean;
  silent_reason: string | null;
  is_muted: boolean;
  live_status: BellLiveStatus;
  today_schedule: BellDailyEvent[];
  announcements: BellAnnouncement[];
  sounds: BellSoundItem[];
  recent_logs: BellLog[];
}
