export type UserRole = "admin" | "reception";

export interface AppUser {
  id: string;
  username: string;
  display_name: string;
  role: UserRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type HairLength = "short" | "medium" | "long" | "very_long";

export type AppointmentStatus =
  | "scheduled"
  | "completed"
  | "cancelled"
  | "no_show";

export type CalendarViewType =
  | "timeGridDay"
  | "timeGridWeek"
  | "dayGridMonth";

export interface Staff {
  id: string;
  full_name: string;
  date_of_birth: string | null;
  date_of_joining: string | null;
  mobile_number: string | null;
  email: string | null;
  notes: string | null;
  calendar_color: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Client {
  id: string;
  full_name: string;
  mobile_number: string;
  normalized_mobile: string;
  email: string | null;
  date_of_birth: string | null;
  notes: string | null;
  admin_notes?: string | null;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface Service {
  id: string;
  name: string;
  description: string | null;
  default_price: number;
  duration_minutes: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface AppointmentService {
  id: string;
  appointment_id: string;
  service_id: string | null;
  service_name_snapshot: string;
  price_snapshot: number;
  duration_snapshot: number;
  created_at: string;
}

export interface Appointment {
  id: string;
  client_id: string;
  staff_id: string;
  appointment_date: string;
  start_time: string;
  end_time: string;
  total_price: number;
  discount: number;
  final_price: number;
  notes: string | null;
  future_plan: string | null;
  hair_length: HairLength | null;
  status: AppointmentStatus;
  created_at: string;
  updated_at: string;
}

export interface AppointmentWithRelations extends Appointment {
  client: Pick<
    Client,
    "id" | "full_name" | "mobile_number" | "email" | "date_of_birth" | "notes"
  > | null;
  staff: Pick<
    Staff,
    "id" | "full_name" | "calendar_color" | "is_active"
  > | null;
  services: AppointmentService[];
}

export interface StaffOffDay {
  id: string;
  staff_id: string;
  start_date: string;
  end_date: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
  staff?: Pick<Staff, "id" | "full_name" | "calendar_color" | "is_active"> | null;
}

export interface StaffScheduleDay {
  id: string;
  staff_id: string;
  day_of_week: number; // 0 (Sunday) .. 6 (Saturday)
  is_working: boolean;
  start_time: string;
  end_time: string;
  break_start_time: string | null;
  break_end_time: string | null;
  created_at: string;
  updated_at: string;
}

export interface StaffBreak {
  id: string;
  staff_id: string;
  break_date: string;
  start_time: string;
  end_time: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
  staff?: Pick<Staff, "id" | "full_name" | "calendar_color" | "is_active"> | null;
}

export interface SalonSettings {
  id: number;
  lounge_name: string;
  currency_code: string;
  currency_symbol: string;
  timezone: string;
  work_start_time: string;
  work_end_time: string;
  default_duration_minutes: number;
  default_calendar_view: CalendarViewType;
  slot_interval_minutes: 15 | 30 | 60;
  updated_at: string;
}
