export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
  next_cursor?: string | null;
}

export interface ApiError {
  status: number;
  message: string;
  errors?: Record<string, string[]>;
  code?: string;
}

export interface ListParams {
  page?: number;
  page_size?: number;
  limit?: number;
  cursor?: string | null;
  search?: string;
  ordering?: string;
  school_id?: string;
  status?: string;
  [key: string]: unknown;
}

export type PaginationParams = ListParams;

export type UserRole =
  | "SUPER_ADMIN"
  | "CEO"
  | "CTO"
  | "COO"
  | "INV"
  | "DESIGNER"
  | "SYSTEM_DEV"
  | "SCHOOL_ADMIN"
  | "SUB_ADMIN"
  | "TEACHER"
  | "STUDENT"
  | "PARENT"
  | "BURSAR"
  | "LIBRARIAN"
  | "PROPRIETOR";

export interface SchoolSettings {
  school: string;
  academic_year: string;
  term: string;
  max_students: number;
  max_teachers: number;
  allow_ai_features: boolean;
  ai_request_limit: number;
  honour_roll_threshold?: number | string;
  honourRollThreshold?: number | string;
  promotion_average?: number | string;
  promotionAverage?: number | string;
  licence_expiry?: string;
  sections?: string[];
  class_levels?: string[];
  departments?: string[];
  streams?: string[];
  assessment_config?: AssessmentConfig;
}

export interface School {
  id: string;
  name: string;
  short_name?: string;
  shortName?: string;
  principal: string;
  motto: string;
  logo?: string;
  banner?: string;
  description: string;
  location: string;
  region: string;
  division: string;
  sub_division?: string;
  subDivision?: string;
  city_village?: string;
  cityVillage?: string;
  address: string;
  postal_code?: string;
  postalCode?: string;
  phone: string;
  email: string;
  matricule?: string;
  education_category?: 'basic' | 'secondary' | 'higher';
  educationCategory?: 'basic' | 'secondary' | 'higher';
  status: "Active" | "Suspended" | "Pending" | string;
  student_count?: number;
  studentCount?: number;
  teacher_count?: number;
  teacherCount?: number;
  settings?: SchoolSettings;
  is_drafted?: boolean;
  isDrafted?: boolean;
  drafted_at?: string | null;
  draftedAt?: string | null;
  draft_delete_after?: string | null;
  draftDeleteAfter?: string | null;
  draft_reason?: string;
  draftReason?: string;
  draft_reminder_count?: number;
  draftReminderCount?: number;
}

export interface HierarchySubSchool {
  id: string;
  school: string;
  name: string;
  is_system_managed?: boolean;
  vice_principal?: string | null;
  vice_principal_user?: User | null;
  vice_principal_name?: string;
  vice_principal_avatar?: string;
  classes?: Array<{
    id: string;
    name: string;
    class_master?: string | null;
    class_master_name?: string;
    total_students?: number;
  }>;
  total_classes: number;
  total_staff: number;
  total_subjects: number;
}

export interface HierarchySubAdmin {
  id: string;
  staff: string;
  name: string;
  matricule: string;
  profile_image?: string;
  sub_school?: string | null;
  assigned_sub_school_name?: string | null;
}

export interface HierarchyClass {
  id: string;
  school: string;
  name: string;
  cycle?: "first" | "second" | "nursery" | "primary";
  sub_school?: string | null;
  sub_school_name?: string;
  class_master?: string | null;
  class_master_name?: string;
  /** Basic education: the class LEVEL ("Class 1") and its stream ("A"); `name` is the full "Class 1 A". */
  level?: string | null;
  level_name?: string;
  level_order?: number | null;
  stream?: string;
  total_subjects: number;
  total_teachers: number;
  total_students: number;
}

export interface ClassLevel {
  id: string;
  name: string;
  order: number;
  cycle: "nursery" | "primary";
  language: "" | "en" | "fr";
  is_final: boolean;
  classes?: number;
  pupils?: number;
  /** Ids of the sections whose ladder contains this level (English levels in the English section...). */
  sections?: string[];
}

export interface HierarchyClassSubject {
  id: string;
  school_class: string;
  class_name?: string;
  sub_school?: { id: string; name: string } | null;
  subject?: string | null;
  subject_name?: string;
  subject_code?: string;
  coefficient?: number | string;
  teacher?: string | null;
  teacher_name?: string;
  display_name?: string;
  type: "mandatory" | "optional";
}

export interface HierarchyClassExplore extends HierarchyClass {
  teachers: Array<{
    id: string;
    name: string;
    matricule: string;
    profile_image?: string;
    role: UserRole;
  }>;
  students: Array<{
    id: string;
    name: string;
    matricule: string;
    admission_number: string;
  }>;
  subjects: Array<{
    id: string;
    subject_id: string;
    subject_name: string;
    teacher_id?: string | null;
    teacher_name?: string | null;
    type: "mandatory" | "optional";
  }>;
}

export type TimetableStatus = "DRAFT" | "PUBLISHED";

export interface TimetableEntry {
  id: string;
  school: string;
  sub_school?: string | null;
  sub_school_name?: string;
  school_class: string;
  school_class_name?: string;
  class_subject?: string | null;
  subject: string;
  subject_name?: string;
  subject_code?: string;
  teacher?: string | null;
  teacher_name?: string;
  academic_year: string;
  term: "First" | "Second" | "Third" | string;
  day_of_week: number;
  day_label?: string;
  start_time: string;
  end_time: string;
  duration_minutes?: number;
  room?: string;
  notes?: string;
  status: TimetableStatus;
  published_at?: string | null;
  published_by?: string | null;
  created_by?: string | null;
  created_at?: string;
  updated_at?: string;
}

export type CreateTimetableEntryRequest = Pick<
  TimetableEntry,
  "school_class" | "subject" | "academic_year" | "term" | "day_of_week" | "start_time" | "end_time"
> & Partial<Pick<TimetableEntry, "class_subject" | "teacher" | "room" | "notes">> & {
  school_id?: string;
};

export interface User {
  id: string;
  /** True after a principal reset: the user must choose a new password. */
  mustChangePassword?: boolean;
  uid?: string;
  matricule?: string;
  name: string;
  email: string;
  phone?: string;
  whatsapp?: string;
  role: UserRole;
  school?: School;
  sub_school?: { id: string; name: string } | null;
  school_id?: string | null;
  schoolId?: string | null;
  avatar?: string;
  is_license_paid?: boolean;
  isLicensePaid?: boolean;
  ai_request_count?: number;
  aiRequestCount?: number;
  annual_avg?: number;
  annualAvg?: number;
  student_class?: string;
  class?: string;
  is_active?: boolean;
  is_drafted?: boolean;
  isDrafted?: boolean;
  drafted_at?: string | null;
  draftedAt?: string | null;
  draft_delete_after?: string | null;
  draftDeleteAfter?: string | null;
  draft_reason?: string;
  draftReason?: string;
  draft_reminder_count?: number;
  draftReminderCount?: number;
  date_joined?: string;
  is_platform_executive?: boolean;
  isPlatformExecutive?: boolean;
  is_school_admin?: boolean;
  isSchoolAdmin?: boolean;
}

export type FounderAccessLevel = "READ_ONLY" | "FULL";

export interface FounderShareAdjustment {
  id: string;
  percentage: string;
  /** Whole shares granted by this allocation, alongside the percentage */
  units: number;
  note?: string;
  /** ISO 8601 datetime when this share allocation expires and is auto-removed */
  expires_at: string | null;
  /** True if the expiry date has already passed */
  is_expired: boolean;
  /** True if the time frame has NOT yet passed — share is locked/uneditable */
  is_locked: boolean;
  /** Days remaining until expiry (0 means expired today, null means no expiry) */
  days_until_expiry: number | null;
  created_at: string;
  added_by_name?: string;
}

export interface FounderProfile {
  id: string;
  user_id: string;
  matricule: string;
  name: string;
  email: string;
  phone?: string;
  whatsapp?: string;
  role: UserRole;
  avatar?: string;
  founder_title: string;
  primary_share_percentage: string;
  additional_share_percentage: string;
  total_share_percentage: string;
  /** Share allocation as a whole number of shares, held alongside the percentage */
  primary_share_units: number;
  additional_share_units: number;
  total_share_units: number;
  is_primary_founder: boolean;
  can_be_removed: boolean;
  is_active: boolean;
  /** Whether this founder's board participation must be periodically renewed */
  has_renewable_shares: boolean;
  /** Number of days per renewal period */
  share_renewal_period_days: number;
  /** ISO 8601 datetime when the founder's renewable shares expire */
  shares_expire_at: string | null;
  /** True when renewable shares have passed their expiry date */
  is_share_expired: boolean;
  /** Days remaining until the founder's shares expire (null = not renewable) */
  days_until_share_expiry: number | null;
  /** READ_ONLY: can only view; FULL: can perform operations (default) */
  access_level: FounderAccessLevel;
  /** Executive activities assigned to this account (CEO/CTO have all regardless). */
  allowed_modules?: string[];
  /** Customer Care dashboard access (CEO/CTO always have it). Granted with its own checkbox. */
  customer_care_access?: boolean;
  share_adjustments: FounderShareAdjustment[];
  created_at: string;
  updated_at: string;
}

export interface CreateFounderRequest {
  name: string;
  email: string;
  phone: string;
  whatsapp?: string;
  role: Extract<UserRole, "SUPER_ADMIN" | "COO" | "INV" | "DESIGNER">;
  founder_title: string;
  primary_share_percentage: string;
  /** Whole shares granted alongside the percentage */
  primary_share_units?: number;
  /** CEO/CTO sets whether this founder's shares are renewable */
  has_renewable_shares?: boolean;
  /** Days in the renewal period (required when has_renewable_shares=true) */
  share_renewal_period_days?: number;
  /** Activity permission level granted by CEO/CTO */
  access_level?: FounderAccessLevel;
  /** Executive activities this account may carry out (keys from executive-modules). */
  allowed_modules?: string[];
  /** Grant/revoke Customer Care access (founders only). Omit to leave unchanged. */
  customer_care_access?: boolean;
}

export type UpdateFounderRequest = Partial<CreateFounderRequest> & {
  is_active?: boolean;
  access_level?: FounderAccessLevel;
};

export interface AddFounderSharesRequest {
  percentage: string;
  /** Whole shares granted by this allocation, alongside the percentage */
  units?: number;
  note?: string;
  /** Number of days until this share allocation expires and is auto-removed */
  duration_days: number;
}

export interface LoginRequest {
  matricule: string;
  password?: string;
}

export interface LogoutRequest {
  refreshToken?: string;
  refresh?: string;
}

export interface TokenRefreshResponse {
  access: string;
  access_token?: string;
}

export interface LoginResponse {
  access: string;
  refresh: string;
  user: User;
  access_token?: string;
  refresh_token?: string;
}

export interface ActivateAccountRequest {
  matricule: string;
  new_password?: string;
  confirm_password?: string;
  newPassword?: string;
  confirmPassword?: string;
}

export interface ChangePasswordRequest {
  old_password?: string;
  new_password?: string;
  confirm_password?: string;
  oldPassword?: string;
  newPassword?: string;
  confirmPassword?: string;
}

export interface UpdatePasswordRequest {
  old_password: string;
  new_password: string;
  confirm_password: string;
}

export interface PasswordResetRequest {
  email: string;
}

export interface PasswordResetConfirmRequest {
  token: string;
  new_password: string;
}

export interface PlatformFees {
  [key: string]: string;
}

export interface TutorialLinkTargets {
  web: string;
  mobile: string;
}

export interface PlatformSettings {
  name: string;
  logo?: string;
  payment_deadline?: string;
  paymentDeadline?: string;
  honour_roll_threshold?: number;
  honourRollThreshold?: number;
  fees: Record<string, string>;
  tutorial_links?: Record<string, TutorialLinkTargets>;
  tutorialLinks?: Record<string, TutorialLinkTargets>;
  maintenance_mode?: boolean;
  maintenance_scope?: "accounts" | "public" | "both";
  contact_email?: string;
  contact_phone?: string;
}

export type UpdatePlatformSettingsRequest = Partial<PlatformSettings>;

export interface PublicEvent {
  id: string;
  type: "video" | "image";
  title: string;
  description: string;
  url: string;
  is_active?: boolean;
  order?: number;
  like_count?: number;
  comment_count?: number;
  liked_by_me?: boolean;
  comments?: PublicEventComment[];
}

export type CreatePublicEventRequest = Omit<PublicEvent, "id">;

export interface PublicEventComment {
  id: string;
  author?: User;
  content: string;
  created_at: string;
}

export interface Student {
  id: string;
  user: User;
  school: string;
  school_class?: string | null;
  school_class_id?: string | null;
  school_class_name?: string;
  sub_school_name?: string;
  student_class: string;
  class_level: string;
  section: string;
  date_of_birth?: string;
  gender: "Male" | "Female" | string;
  guardian_name: string;
  guardian_phone: string;
  guardian_whatsapp?: string;
  guardian?: string;
  guardianPhone?: string;
  address?: string;
  admission_number: string;
  admission_date: string;
  qr_code?: string;
  annual_average?: number;
  is_on_honour_roll: boolean;
  parent_count?: number;
  parent_links?: ParentStudentLink[];
  guardians_count?: number;
  guardian_links?: StudentGuardian[];
}

export interface StudentClassHistorySubject {
  subject_id: string;
  subject_name: string;
  subject_code?: string;
  teacher_name?: string;
  coefficient?: number;
  average?: number;
  type?: "mandatory" | "optional" | string;
  scores?: Array<{
    sequence_id: string;
    sequence_name: string;
    term: number;
    score: number;
    comment?: string;
  }>;
}

export interface StudentClassHistoryPeriod {
  term?: number;
  label?: string;
  academic_year: string;
  average?: number | null;
  rank?: number | null;
  total_students?: number;
  published?: boolean;
  sequence_ids?: string[];
  scope?: "SEQUENCE" | "TERM";
  sequence_id?: string;
  sequence_name?: string;
  title?: string;
  api_path?: string;
}

export interface StudentClassHistoryRecord {
  id: string;
  academic_year: string;
  class_id?: string | null;
  class_name: string;
  sub_school_name?: string;
  promoted_to_class_name?: string;
  status: "PROMOTED" | "REPEATED" | "GRADUATED" | string;
  decision_reason?: string;
  decided_at?: string | null;
  annual_average?: number | null;
  promotion_average?: number | null;
  attendance: {
    total_sessions: number;
    present: number;
    late: number;
    absent: number;
    excused: number;
    attendance_percentage: number;
  };
  terms: StudentClassHistoryPeriod[];
  subjects: StudentClassHistorySubject[];
  report_cards: StudentClassHistoryPeriod[];
  transcript: {
    academic_year: string;
    subjects_count: number;
    terms_count: number;
    average?: number | null;
  };
}

export interface StudentClassHistoryResponse {
  student: {
    id: string;
    name: string;
    matricule?: string;
    admission_number?: string;
  };
  current_class: {
    id?: string | null;
    name: string;
    sub_school_name?: string;
    class_level?: string;
    section?: string;
    academic_year?: string;
    subjects: StudentClassHistorySubject[];
  };
  history: StudentClassHistoryRecord[];
}

export interface Guardian {
  id: string;
  user?: string | null;
  user_id?: string | null;
  name: string;
  phone: string;
  whatsapp?: string;
  email?: string;
  national_id?: string;
  occupation?: string;
  students_count?: number;
}

export interface StudentGuardian {
  id: string;
  student: string;
  student_name?: string;
  guardian: Guardian;
  guardian_id: string;
  relationship: string;
  is_primary: boolean;
  can_pickup: boolean;
  emergency_contact: boolean;
  created?: string;
  modified?: string;
}

export interface ParentStudentLink {
  id: string;
  parent: string;
  parent_name: string;
  student: string;
  student_name: string;
  relationship: string;
  is_primary: boolean;
  created_at: string;
}

export interface StudentRegistrySummary {
  active_enrollment: number;
  student_profiles: number;
  student_accounts: number;
  parent_accounts: number;
  students_linked: number;
  honour_roll_count: number;
}

export interface Subject {
  id: string;
  school: string;
  name: string;
  code: string;
  level: string;
  coefficient: number;
  teacher?: string;
  teacher_name?: string;
}

export interface StudentSubjectEnrollment {
  id: string;
  student: string;
  class_subject: string;
  school_class: string;
  class_name?: string;
  subject: string;
  subject_name: string;
  subject_code?: string;
  coefficient: number | string;
  teacher?: string | null;
  teacher_name?: string;
  type: "mandatory" | "optional";
  is_active: boolean;
  can_remove: boolean;
  created?: string;
  modified?: string;
}

export interface SubjectMaterial {
  id: string;
  school: string;
  subject: string;
  title: string;
  description?: string;
  material_type: "pdf" | "video" | "image" | "document" | "link";
  external_url?: string;
  file_name?: string;
  mime_type?: string;
  file_size_bytes?: number | null;
  file_data?: string;
  source_url: string;
  size_label?: string;
  subject_name?: string;
  subject_code?: string;
  uploaded_by?: string | null;
  uploaded_by_name?: string;
  created: string;
  modified: string;
}

export interface CreateSubjectMaterialRequest {
  subject: string;
  title: string;
  description?: string;
  material_type: "pdf" | "video" | "image" | "document" | "link";
  external_url?: string;
  upload?: File | null;
}

export interface Assignment {
  id: string;
  school: string;
  subject: string;
  subject_name?: string;
  subject_code?: string;
  teacher?: string;
  teacher_name?: string;
  school_class?: string | null;
  school_class_name?: string;
  title: string;
  instructions?: string;
  attachment_name?: string;
  attachment_mime_type?: string;
  attachment_data?: string;
  target_class: string;
  due_date: string;
  max_marks: number | string;
  submission_type: 'text' | 'file' | 'both';
  status: 'draft' | 'published' | 'cancelled';
  created?: string;
  modified?: string;
}

export interface AssignmentSubmission {
  id: string;
  assignment: string;
  assignment_title?: string;
  assignment_max_marks?: number | string;
  subject_name?: string;
  target_class?: string;
  student?: string;
  student_name?: string;
  student_admission?: string;
  content?: string;
  attachment_name?: string;
  attachment_data?: string;
  status: 'submitted' | 'graded';
  score?: number | string | null;
  feedback?: string;
  graded_by?: string | null;
  graded_by_name?: string;
  graded_at?: string | null;
  created?: string;
  modified?: string;
}

export interface CreateAssignmentRequest {
  subject: string;
  teacher?: string;
  school_class?: string | null;
  title: string;
  instructions?: string;
  attachment_name?: string;
  attachment_mime_type?: string;
  attachment_data?: string;
  target_class: string;
  due_date: string;
  max_marks: number;
  submission_type: 'text' | 'file' | 'both';
  status: 'draft' | 'published' | 'cancelled';
}

export interface CreateAssignmentSubmissionRequest {
  assignment: string;
  content?: string;
  attachment_name?: string;
  attachment_data?: string;
}

export interface GradeAssignmentSubmissionRequest {
  score: number;
  feedback?: string;
}

export type ExamMode = 'ONLINE' | 'ONSITE';
export type ExamStatus = 'DRAFT' | 'SCHEDULED' | 'CANCELLED' | 'COMPLETED';

export interface ExamQuestion {
  id?: string;
  order: number;
  text: string;
  image_url?: string;
  options: string[];
  correct_option?: number;
  marks: number;
  explanation?: string;
}

export interface Exam {
  id: string;
  school: string;
  subject?: string | null;
  subject_name?: string;
  sequence?: string | null;
  sequence_name?: string;
  teacher?: string | null;
  teacher_name?: string;
  school_class?: string | null;
  school_class_name?: string;
  title: string;
  exam_type: string;
  mode: ExamMode;
  target_class: string;
  instructions?: string;
  venue?: string;
  start_time: string;
  end_time?: string;
  duration_minutes: number;
  status: ExamStatus;
  pass_mark?: number | string;
  allow_review?: boolean;
  is_live_now?: boolean;
  total_questions?: number;
  questions?: ExamQuestion[];
  created?: string;
  modified?: string;
}

export interface CreateExamRequest {
  subject?: string | null;
  sequence?: string | null;
  teacher?: string | null;
  school_class?: string | null;
  title: string;
  exam_type: string;
  mode: ExamMode;
  target_class: string;
  instructions?: string;
  venue?: string;
  start_time: string;
  duration_minutes: number;
  status?: ExamStatus;
  pass_mark?: number;
  allow_review?: boolean;
  questions?: ExamQuestion[];
}

export interface ExamSubmission {
  id: string;
  exam: Exam;
  exam_title?: string;
  subject_name?: string;
  target_class?: string;
  student?: string;
  student_name?: string;
  student_admission?: string;
  answers?: Record<string, number>;
  score?: number | string | null;
  total_marks?: number | string | null;
  percentage?: number | string | null;
  status: 'IN_PROGRESS' | 'SUBMITTED' | 'GRADED' | 'ABSENT';
  started_at?: string;
  submitted_at?: string | null;
  graded_at?: string | null;
  created?: string;
  modified?: string;
}

export interface CreateExamSubmissionRequest {
  exam: string;
  answers: Record<string, number>;
}

export interface Sequence {
  id: string;
  school: string;
  name: string;
  academic_year: string;
  term: number;
  start_date: string;
  end_date: string;
  is_active: boolean;
  marks_deadline?: string | null;
}

export interface Grade {
  id: string;
  student: string;
  student_name?: string;
  student_admission?: string;
  subject: Subject;
  subject_name?: string;
  subject_code?: string;
  sequence: Sequence;
  school_class?: string | null;
  school_class_name?: string;
  class_name_snapshot?: string;
  score: number;
  grade_letter?: string;
  teacher: string;
  teacher_name?: string;
  comment: string;
  created?: string;
  modified?: string;
  created_at: string;
}

export interface ReportCard {
  student: Student;
  sequence: Sequence;
  grades: Grade[];
  average: number;
  rank: number;
  total_students: number;
}

export interface ClassResults {
  results: Array<Record<string, unknown>>;
}

export interface ClassStatistic {
  id: string;
  name: string;
  sub_school_id?: string | null;
  sub_school_name?: string;
  students: number;
  student_count: number;
  teachers: number;
  teacher_count: number;
  average_mark: number;
  averageMark: number;
  performance: number;
  pass_rate: number;
  passRate: number;
  completion_rate: number;
  completionRate: number;
  marks_entered: number;
  marksEntered: number;
  graded_students: number;
  subjects: number;
}

export interface ClassStatisticsResponse {
  sequence: Sequence | null;
  classes: ClassStatistic[];
  totals: {
    students: number;
    teachers: number;
    marks_entered: number;
    average_mark: number;
  };
  scale: {
    min: number;
    max: number;
    pass_mark: number;
    system: string;
  };
}

export interface PeriodStatisticStudent {
  student_id: string;
  student_name: string;
  matricule: string;
  admission_number: string;
  class_id?: string | null;
  class_name: string;
  sub_school_id?: string | null;
  sub_school_name: string;
  average: number;
  marks_entered: number;
  status: "PASSED" | "FAILED" | string;
  rank: number;
}

export interface PeriodStatisticGroup {
  name: string;
  students: number;
  ranked_students: number;
  average: number;
  pass_rate: number;
}

export interface PeriodStatisticsResponse {
  period: {
    scope: "SEQUENCE" | "TERM" | string;
    academic_year?: string | null;
    term?: number | null;
    sequence?: Partial<Sequence> | null;
    sequences: Array<Partial<Sequence>>;
  };
  summary: {
    total_students: number;
    ranked_students: number;
    school_average: number;
    pass_rate: number;
    pass_count: number;
    fail_count: number;
    scale: string;
  };
  top_students: PeriodStatisticStudent[];
  bottom_students: PeriodStatisticStudent[];
  classes: PeriodStatisticGroup[];
  sub_schools: PeriodStatisticGroup[];
}

export interface TermResults {
  results: Array<Record<string, unknown>>;
}

export interface AnnualResultItem {
  annual_average?: number;
  annual_avg?: number;
  is_on_honour_roll?: boolean;
}

export interface AnnualResults {
  results: AnnualResultItem[];
}

export interface AttendanceRecord {
  id: string;
  session: string;
  student: Student;
  status: "Present" | "Absent" | "Late" | "Excused" | string;
  excuse_note?: string;
  notified_parent?: boolean;
  session_date?: string;
  session_period?: string;
  session_student_class?: string;
  session_subject_name?: string;
  session_teacher_name?: string;
}

export interface AttendanceSummary {
  student: Student;
  total_days: number;
  present: number;
  absent: number;
  late: number;
  percentage: number;
}

export interface AttendanceSession {
  id: string;
  school: string;
  school_class?: string | null;
  school_class_name?: string;
  date: string;
  class_name?: string;
  student_class?: string;
  subject?: string;
  subject_name?: string;
  teacher?: string;
  teacher_name?: string;
  period?: string;
  notes?: string;
  total_present?: number;
  total_absent?: number;
  created?: string;
  modified?: string;
}

export interface AttendanceReport {
  results?: AttendanceRecord[];
  summary?: AttendanceSummary;
  [key: string]: unknown;
}

export interface BulkRecordAttendanceRequest {
  sessionId: string;
  records: Array<{
    student: string;
    status: "Present" | "Absent" | "Late" | "Excused";
    excuse_note?: string;
  }>;
}

export type CreateAttendanceSessionRequest = Partial<AttendanceSession>;

export interface RecordTeacherAttendanceRequest {
  date: string;
  status: "Present" | "Absent" | "Late";
  note?: string;
}

export interface FeeStructure {
  id: string;
  school: string;
  name: string;
  role: "STUDENT" | "PARENT" | "TEACHER" | "STAFF" | string;
  school_class?: string | null;
  school_class_name?: string | null;
  sub_school_name?: string | null;
  amount: string;
  currency: string;
  academic_year: string;
  due_date?: string;
  is_mandatory: boolean;
  description?: string;
}

export interface Payment {
  id: string;
  school: string;
  payer?: User;
  payer_name?: string;
  fee_structure?: FeeStructure;
  fee_structure_detail?: FeeStructure;
  fee_name?: string;
  bursar?: User;
  bursar_name?: string;
  amount: string;
  currency: string;
  payment_method: "Cash" | "Mobile Money" | "Bank Transfer" | "Cheque" | string;
  reference_number: string;
  status: "Pending" | "Confirmed" | "Rejected" | "Refunded" | string;
  payment_date: string;
  confirmed_at?: string;
  notes?: string;
  receipt_number?: string;
  created?: string;
  modified?: string;
}

export interface Invoice {
  id: string;
  school: string;
  student: string;
  amount: string;
  due_date: string;
  paid_date?: string;
  status: "Pending" | "Paid" | "Overdue" | string;
  created_at: string;
}

export interface RevenueReport {
  total_collected?: number | string;
  total_pending?: number | string;
  total_rejected?: number | string;
  period?: string;
  by_method?: Record<string, number | string>;
  by_fee_type?: Record<string, number | string>;
  payment_count?: number;
  monthly_trend?: Array<{
    month: string;
    amount: number | string;
  }>;
}

export type Receipt = Blob;

export type CreateFeeStructureRequest = Partial<FeeStructure>;

export interface SchoolFeeAssignment {
  id: string;
  school: string;
  school_class: string;
  school_class_name?: string;
  sub_school_id?: string | null;
  sub_school_name?: string;
  academic_year: string;
  amount: string;
  currency: string;
  notes?: string;
  is_active: boolean;
  student_count?: number;
  total_expected?: number | string;
  total_collected?: number | string;
  total_outstanding?: number | string;
  paid_students?: number;
  incomplete_students?: number;
  unpaid_students?: number;
  created?: string;
  modified?: string;
}

export interface StudentSchoolFeeRecord {
  id: string;
  school: string;
  fee_assignment: string;
  student: string;
  student_name?: string;
  student_email?: string;
  student_matricule?: string;
  admission_number?: string;
  class_id?: string;
  class_name?: string;
  sub_school_name?: string;
  total_amount: string;
  amount_paid: string;
  balance: string;
  status: "paid" | "incomplete" | "unpaid" | string;
  notes?: string;
  is_active: boolean;
  last_recorded_at?: string;
  updated_by?: string | null;
  updated_by_name?: string;
  parent_count?: number;
  created?: string;
  modified?: string;
}

export interface SchoolFeeSummaryTotals {
  class_count: number;
  student_count: number;
  total_expected: number | string;
  total_collected: number | string;
  total_outstanding: number | string;
  paid_students: number;
  incomplete_students: number;
  unpaid_students: number;
  collection_rate: number | string;
}

export interface SchoolFeeClassSummary {
  id: string;
  school_class: string;
  class_name: string;
  sub_school_name?: string;
  academic_year: string;
  fee_amount: number | string;
  currency: string;
  student_count: number;
  total_expected: number | string;
  total_collected: number | string;
  total_outstanding: number | string;
  paid_students: number;
  incomplete_students: number;
  unpaid_students: number;
}

export interface SchoolFeeSummary {
  school_totals: SchoolFeeSummaryTotals;
  filtered_totals: SchoolFeeSummaryTotals;
  classes: SchoolFeeClassSummary[];
  platform_fee_controls_locked?: boolean;
}

export interface CreateSchoolFeeAssignmentRequest {
  school_class: string;
  academic_year: string;
  amount: string;
  currency?: string;
  notes?: string;
  is_active?: boolean;
}

export interface UpdateStudentSchoolFeeRecordRequest {
  amount_paid: string;
  notes?: string;
}

export interface CreatePaymentRequest {
  payer?: string;
  fee_structure?: string;
  amount: string;
  currency?: string;
  payment_method: "Cash" | "Mobile Money" | "Bank Transfer" | "Cheque";
  payment_date?: string;
  notes?: string;
  license_beneficiary?: string;
  mark_license_paid?: boolean;
}

export interface ConfirmPaymentRequest {
  id: string;
}

export interface RejectPaymentRequest {
  id: string;
  reason?: string;
}

export interface BookCategory {
  id: string;
  name: string;
  color: string;
}

export interface Book {
  id: string;
  school: string;
  title: string;
  author: string;
  isbn?: string;
  category?: string | BookCategory | null;
  category_name?: string;
  publisher?: string;
  publication_year?: number | null;
  total_copies: number;
  available_copies: number;
  description?: string;
  cover_image?: string;
  digital_copy_url?: string;
  location?: string;
  is_active?: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface BookLoan {
  id: string;
  book: Book;
  borrower: User;
  issued_date: string;
  due_date: string;
  returned_date?: string;
  status: "Active" | "Returned" | "Overdue" | "Lost" | string;
  fine_amount: string;
}

export type Loan = BookLoan;

export interface LibraryStats {
  [key: string]: unknown;
  pending_requests?: number;
}

export interface CreateBookRequest {
  title: string;
  author: string;
  isbn?: string;
  category?: string;
  publisher?: string;
  publication_year?: number | null;
  total_copies: number;
  available_copies?: number;
  description?: string;
  cover_image?: string;
  cover_file?: File | null;
  remove_cover_image?: boolean;
  digital_copy_url?: string;
  location?: string;
  is_active?: boolean;
}

export type UpdateBookRequest = Partial<CreateBookRequest>;

export interface IssueBookRequest {
  bookId: string;
  borrowerId: string;
  dueDate: string;
}

export interface ReturnBookRequest {
  loanId: string;
  notes?: string;
}

export interface BookRequest {
  id: string;
  book: string | Book;
  book_title?: string;
  requester: string | User;
  requester_name?: string;
  requester_role?: UserRole | string;
  request_type: "loan" | "soft_copy";
  status: "pending" | "approved" | "fulfilled" | "rejected" | "cancelled" | string;
  note?: string;
  review_note?: string;
  reviewed_by?: string | User | null;
  reviewer_name?: string;
  approved_at?: string | null;
  fulfilled_at?: string | null;
  loan?: string | BookLoan | null;
  digital_copy_url?: string;
  created_at?: string;
  updated_at?: string;
}

export interface CreateBookRequestTicket {
  book: string;
  request_type: "loan" | "soft_copy";
  note?: string;
}

export interface ReviewBookRequestPayload {
  review_note?: string;
  due_date?: string;
}

export interface Announcement {
  id: string;
  school?: string;
  sender?: User;
  title: string;
  content: string;
  target: string;
  target_user?: string;
  targetUid?: string;
  senderName?: string;
  senderRole?: string;
  senderAvatar?: string;
  senderUid?: string;
  is_pinned?: boolean;
  expires_at?: string;
  view_count?: number;
  is_read?: boolean;
  created_at?: string;
  createdAt?: Date;
}

export interface CreateAnnouncementRequest {
  title: string;
  content: string;
  target: "all" | "students" | "teachers" | "parents" | "specific_user" | string;
  target_user?: string;
  expires_at?: string;
}

export interface Testimony {
  id: string;
  user?: User;
  userId?: string;
  name?: string;
  profileImage?: string;
  school_name?: string;
  schoolName?: string;
  role_display?: string;
  role?: string;
  message: string;
  content?: string;
  author?: User;
  status: "pending" | "approved" | "rejected";
  approved_at?: string | null;
  created_at?: string;
  createdAt?: Date;
}

export interface CommunityBlog {
  id: string;
  author?: User;
  title: string;
  senderName?: string;
  senderRole?: string;
  senderAvatar?: string;
  image?: string;
  video_url?: string;
  paragraphs: string[];
  is_published?: boolean;
  published_at?: string | null;
  slug?: string;
  view_count?: number;
  like_count?: number;
  comment_count?: number;
  liked_by_me?: boolean;
  comments?: BlogComment[];
  created_at?: string;
  createdAt?: Date;
}

export type Blog = CommunityBlog;

export interface BlogComment {
  id: string;
  blog?: string;
  blog_id?: string;
  author?: User;
  content: string;
  is_approved?: boolean;
  created_at: string;
}

export type CreateTestimonyRequest = Partial<Testimony>;

export interface ApproveTestimonyRequest {
  id: string;
}

export interface RejectTestimonyRequest {
  id: string;
  reason?: string;
}

export type CreateBlogRequest = Partial<CommunityBlog>;

export interface PublishBlogRequest {
  id: string;
  slug: string;
}

export interface CreateBlogCommentRequest {
  blog_id: string;
  content: string;
}

export interface Feedback {
  id: string;
  school?: string;
  sender?: User;
  subject: string;
  message: string;
  category?: string;
  status: "New" | "In_Progress" | "Resolved" | "Closed" | string;
  priority?: "Low" | "Medium" | "High" | "Critical" | string;
  created_at?: string;
}

export interface FeedbackStats {
  [key: string]: unknown;
}

export interface CreateFeedbackRequest {
  subject: string;
  message: string;
  category?: string;
  priority: "low" | "medium" | "high" | "Low" | "Medium" | "High" | "Critical";
}

export interface ResolveFeedbackRequest {
  id: string;
  note?: string;
}

export interface RespondToFeedbackRequest {
  id: string;
  message: string;
}

export interface Order {
  id: string;
  full_name?: string;
  fullName?: string;
  occupation: string;
  school_name?: string;
  schoolName?: string;
  whatsapp_number?: string;
  whatsappNumber?: string;
  email: string;
  region: string;
  division?: string;
  subDivision?: string;
  sub_division?: string;
  town?: string;
  address?: string;
  message?: string;
  principal_name?: string;
  education_category?: string;
  school_type?: string;
  subsystem?: string;
  internet_access?: string;
  institution_type?: string;
  sections?: string[];
  preferred_language?: string;
  document_name?: string;
  document_type?: string;
  /** Only on the detail endpoint: the uploaded document as a data URL. */
  document_data?: string;
  status: "pending" | "contacted" | "processed" | "rejected" | string;
  created_at?: string;
  createdAt?: Date;
  /** The school created from this request with "Create school account", if any. */
  school_id?: string | null;
  school_created_name?: string | null;
  school_matricule?: string | null;
}

export type OrderStats = PlatformStats;

/** A school created from a request, as the create-school endpoints describe it. */
export interface SchoolFromOrder {
  id: string;
  name: string;
  short_name: string;
  matricule: string;
  email: string;
  principal: string;
  status: string;
}

/** What "Create school account" would create; name to phone can be corrected first. */
export interface SchoolDraft {
  name: string;
  short_name: string;
  principal: string;
  email: string;
  phone: string;
  education_category: "basic" | "secondary" | "higher" | string;
  basic_section?: "nursery" | "primary";
  school_type: string;
  subsystem: string;
  region: string;
  division: string;
  sub_division: string;
  city_village: string;
  address: string;
  location: string;
  founded_year?: number | null;
  status: string;
}

/** Either the draft (not created yet) or the school already created from the request. */
export interface SchoolDraftResponse {
  already_created: boolean;
  draft?: SchoolDraft;
  editable?: string[];
  school?: SchoolFromOrder;
}

export type CreateSchoolFromOrderChanges = Partial<Pick<SchoolDraft, "name" | "short_name" | "principal" | "email" | "phone">>;

export interface CreateSchoolFromOrderResponse {
  detail: string;
  school: SchoolFromOrder;
  order: Order;
}

export interface CreateOrderRequest {
  full_name: string;
  occupation: string;
  school_name: string;
  whatsapp_number: string;
  email: string;
  region: string;
  division?: string;
  sub_division?: string;
  message?: string;
  principal_name?: string;
  education_category?: string;
  school_type?: string;
  subsystem?: string;
  ownership?: string;
  school_phone?: string;
  address?: string;
  website?: string;
  registration_number?: string;
  year_founded?: number | null;
  /** Official opening (authorisation) number, e.g. "No. 676/A/501/MINEDUC/CAB of 24th August 2004". */
  opening_number?: string;
  /** Ministry matriculation number of the school. */
  matriculation_number?: string;
  student_count?: number | null;
  teacher_count?: number | null;
  campuses?: number | null;
  classes_offered?: string;
  current_system?: string;
  fee_collection?: string;
  modules_interest?: string[];
  internet_access?: string;
  preferred_language?: string;
  preferred_start?: string;
  /** The code of whoever invited this school, when they came by a link. */
  referral_code?: string;
  town?: string;
  /** Secondary: general / technical / commercial. Basic: nursery / primary. */
  sections?: string[];
  /** Higher education only: institute or university. */
  institution_type?: string;
  /** An optional supporting document, as a base64 data URL (5 MB at most). */
  document?: string;
  document_name?: string;
}

export interface ProcessOrderRequest {
  id: string;
}

export interface SupportContribution {
  id: string;
  user?: User;
  uid?: string;
  school?: string;
  schoolName?: string;
  userName?: string;
  userRole?: string;
  userAvatar?: string;
  amount: string | number;
  payment_method?: string;
  method?: string;
  phone: string;
  message: string;
  status: "New" | "Verified" | "Rejected" | string;
  created_at?: string;
  createdAt?: Date;
}

export type SupportStats = PlatformStats;
export type CreateSupportRequest = Partial<SupportContribution>;

export interface VerifySupportRequest {
  id: string;
}

export interface RejectSupportRequest {
  id: string;
  reason?: string;
}

export interface Conversation {
  id: string;
  participants: User[];
  conversation_type: "direct" | "group" | "official" | "support" | string;
  name?: string;
  last_message?: string;
  last_message_at?: string;
  school_class?: string | null;
  school_class_name?: string;
  subject?: string | null;
  subject_name?: string;
  only_admins_can_send?: boolean;
  admin_participant_ids?: string[];
  is_current_user_admin?: boolean;
  unread_count?: number;
  participant_count?: number;
  recent_messages?: Message[];
}

export interface MessageReaction {
  emoji: string;
  count: number;
  user_ids: string[];
  reacted: boolean;
}

export interface Message {
  id: string;
  conversation: string;
  sender: User;
  text: string;
  message_type: string;
  is_official: boolean;
  is_read: boolean;
  reply_to?: string;
  created_at: string;
  is_deleted: boolean;
  reactions?: MessageReaction[];
}

export interface GetOrCreateDirectRequest {
  userId: string;
}

export interface RelatedChatUser extends User {
  relationship_labels?: string[];
  school_name?: string;
  sub_school_name?: string | null;
}

export interface TeacherGroupSubjectOption {
  id: string;
  name: string;
  type: "mandatory" | "optional";
}

export interface TeacherGroupClassOption {
  id: string;
  name: string;
  sub_school_name?: string | null;
  student_count: number;
  subjects: TeacherGroupSubjectOption[];
}

export interface CreateTeacherGroupRequest {
  name?: string;
  school_class: string;
  subject: string;
  only_admins_can_send?: boolean;
  participant_ids?: string[];
}

export interface SendMessageRequest {
  conversation_id?: string;
  conversationId?: string;
  text: string;
  reply_to?: string;
}

export interface MarkConversationReadRequest {
  id: string;
}

export interface StaffRemark {
  id: string;
  staff?: User;
  admin?: User;
  school?: string;
  text: string;
  remark_type?: "Commendation" | "Warning" | "Observation" | "Disciplinary" | string;
  is_confidential?: boolean;
  acknowledged?: boolean;
  created_at?: string;
  staffId?: string;
  adminName?: string;
  date?: string;
}

export type CreateRemarkRequest = Partial<StaffRemark>;

export interface AcknowledgeRemarkRequest {
  id: string;
}

export interface CreateUserRequest {
  matricule?: string;
  name: string;
  email?: string;
  password?: string;
  password_confirm?: string;
  phone?: string;
  whatsapp?: string;
  role: UserRole;
  school?: string;
  school_id?: string;
  sub_school?: string;
  class_master_for?: string;
  teaching_assignments?: string[];
}

export type UpdateUserRequest = Partial<User>;
export type UpdateProfileRequest = Partial<User>;

export interface UpdateRoleRequest {
  role: UserRole | string;
}

export interface ToggleLicenseRequest {
  paid?: boolean;
}

export interface CreateSchoolRequest {
  name: string;
  education_category?: 'basic' | 'secondary' | 'higher';
  /** Only for education_category 'basic': which kind of school this is. */
  basic_section?: 'nursery' | 'primary';
  short_name: string;
  principal: string;
  motto: string;
  description: string;
  location: string;
  region: string;
  division: string;
  sub_division: string;
  city_village: string;
  address: string;
  phone: string;
  email: string;
  logo?: string;
  banner?: string;
}

export type UpdateSchoolRequest = Partial<CreateSchoolRequest>;

export interface ToggleSchoolStatusRequest {
  status?: string;
}

export type UpdateSchoolSettingsRequest = Partial<SchoolSettings>;

export interface CreateStudentRequest {
  name: string;
  email?: string;
  phone?: string;
  whatsapp?: string;
  password?: string;
  school?: string;
  school_class?: string | null;
  student_class: string;
  class_level?: string;
  section?: string;
  date_of_birth?: string;
  gender: "male" | "female" | "other";
  guardian_name?: string;
  guardian_phone?: string;
  guardian_whatsapp?: string;
  admission_number?: string;
  admission_date?: string;
  parent_name?: string;
  parent_email?: string;
  parent_phone?: string;
  parent_whatsapp?: string;
  parent_relationship?: string;
  create_parent_account?: boolean;
}

export type UpdateStudentRequest = Partial<CreateStudentRequest>;

export interface BulkStudentUploadRequest {
  school_id?: string;
  sub_school?: string;
  school_class?: string;
  student_class: string;
  generation_count?: number;
  class_level?: string;
  section?: string;
  department?: string;
  stream?: string;
  batch_name?: string;
  admission_date?: string;
  guardian_name?: string;
  guardian_phone?: string;
  guardian_whatsapp?: string;
  file?: File;
}

export interface LinkParentRequest {
  parentId?: string;
  relationship: string;
  parent_name?: string;
  parent_email?: string;
  parent_phone?: string;
  parent_whatsapp?: string;
  is_primary?: boolean;
}

export interface CreateGradeRequest {
  student: string;
  subject: string;
  sequence: string;
  score: number;
  comment?: string;
}

export interface BulkCreateGradesRequest {
  sequence_id: string;
  class_subject_id?: string;
  grades: CreateGradeRequest[];
}

export interface AIRequest {
  id: string;
  request_type: string;
  prompt: string;
  response: string;
  status: "pending" | "processing" | "completed" | "failed";
  created_at: string;
}

export interface AIInsight {
  id: string;
  insight_type: string;
  title: string;
  description: string;
  data: Record<string, unknown>;
  target_role: string;
  expires_at?: string;
}

export type AIExamStatus = "DRAFT" | "REVIEWED" | "PUBLISHED" | "REJECTED" | "FAILED";
export type AIExamMode = "ONLINE" | "ONSITE";
export type AIQuestionType = "MCQ" | "STRUCTURAL" | "MIXED";
export type AIQuestionKind = "MCQ" | "THEORY" | "PROBLEM" | "ESSAY" | "PRACTICAL";

export interface AIExamQuestion {
  id: string;
  draft?: string;
  order: number;
  kind: AIQuestionKind;
  text: string;
  options: string[];
  correct_option: number;
  expected_answer: string;
  marking_guide: string;
  marks: number;
  explanation: string;
  is_edited: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface AIExamDraft {
  id: string;
  title: string;
  topics: string;
  difficulty: "easy" | "medium" | "hard" | "mixed";
  publish_target: "EXAM" | "ASSIGNMENT";
  exam_mode: AIExamMode;
  question_type: AIQuestionType;
  num_mcq: number;
  num_structural: number;
  start_time?: string | null;
  assignment_due_date?: string | null;
  duration_minutes: number;
  instructions: string;
  status: AIExamStatus;
  status_display?: string;
  generation_error?: string;
  question_count?: number;
  subject?: { id: string; name: string; code?: string } | null;
  school_class?: { id: string; name: string; sub_school_name?: string | null } | null;
  created_by?: { id: string; name: string; email?: string; role?: UserRole };
  reviewed_by?: { id: string; name: string; email?: string; role?: UserRole } | null;
  reviewed_at?: string | null;
  exam?: string | null;
  assignment?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface AIExamDraftDetail extends AIExamDraft {
  questions: AIExamQuestion[];
}

export interface CreateExamDraftPayload {
  title: string;
  subject_id?: string;
  school_class_id?: string;
  school_id?: string;
  topics?: string;
  difficulty: "easy" | "medium" | "hard" | "mixed";
  publish_target?: "EXAM" | "ASSIGNMENT";
  exam_mode: AIExamMode;
  question_type: AIQuestionType;
  num_mcq: number;
  num_structural: number;
  start_time?: string | null;
  assignment_due_date?: string | null;
  duration_minutes: number;
  instructions?: string;
}

export interface QuestionBankItem {
  id: string;
  subject_name: string;
  class_level: string;
  topic?: string;
  difficulty: "easy" | "medium" | "hard";
  kind: "MCQ" | "STRUCTURAL";
  text: string;
  options: string[];
  correct_option?: number | null;
  expected_answer?: string;
  marking_guide?: string;
  marks: number;
  use_count: number;
  created_at: string;
}

export interface CareerReportPayload {
  student?: string;
  desired_career: string;
  education_level: string;
  country?: string;
  favorite_subjects: string[];
  strengths?: string;
  career_goals?: string;
  preferred_university_country?: string;
  preferred_study_style?: "online" | "onsite" | "hybrid" | "";
  budget_level?: "low" | "medium" | "high" | "";
  response_language?: "English" | "French";
}

export interface CareerReportData {
  career_overview?: string;
  subjects_to_focus?: string[];
  secondary_preparation?: string;
  exam_requirements?: string[];
  recommended_universities?: Array<{
    name: string;
    country: string;
    program: string;
    duration_years: number | string;
    website: string;
    note?: string;
  }>;
  degree_duration?: string;
  career_opportunities?: string[];
  important_skills?: string[];
  step_by_step_roadmap?: Array<{ step: number; title: string; description: string; timeline: string }>;
  future_recommendations?: string;
  [key: string]: unknown;
}

export interface CareerOrientationReport {
  id: string;
  student?: string | null;
  student_name?: string;
  desired_career: string;
  education_level: string;
  report_data: CareerReportData;
  status: "pending" | "processing" | "completed" | "failed";
  error_message?: string;
  created_at: string;
}

export interface SkillGapReport {
  id: string;
  student: string;
  student_name?: string;
  sequence?: string | null;
  sequence_name?: string;
  analysis_data: {
    weak_subjects?: Array<Record<string, unknown>>;
    strong_subjects?: Array<Record<string, unknown>>;
    overall_assessment?: string;
    priority_action_plan?: string[];
    study_hours_recommendation?: Record<string, unknown>;
    [key: string]: unknown;
  };
  status: "pending" | "processing" | "completed" | "failed";
  error_message?: string;
  created_at: string;
}

export interface AcademicRoadmap {
  id: string;
  student: string;
  student_name?: string;
  academic_year: string;
  target_grade?: string | number | null;
  target_career?: string;
  roadmap_data: Record<string, unknown>;
  status: "pending" | "processing" | "completed" | "failed";
  error_message?: string;
  created_at: string;
}

export interface GuidanceReportPayload {
  student: string;
  audience: "student" | "parent" | "teacher";
  academic_year: string;
  term: string;
}

export interface StudentGuidanceReport {
  id: string;
  student: string;
  student_name?: string;
  audience: "student" | "parent" | "teacher";
  academic_year: string;
  term: string;
  report_data: Record<string, string | string[]>;
  status: "pending" | "processing" | "completed" | "failed";
  error_message?: string;
  created_at: string;
}

export type AIInsights = PaginatedResponse<AIInsight>;
export type StudyPlan = AIRequest;
export type GradeAnalysis = AIRequest;
export type AttendanceInsight = AIRequest;
export type ExamPrepPlan = AIRequest;
export type ParentReport = AIRequest;
export type PlatformInsight = AIRequest;

export interface GenerateInsightsRequest {
  force?: boolean;
}

export interface CreateAIRequestRequest {
  request_type: string;
  prompt: string;
}

export interface PlatformStats {
  total_schools: number;
  active_schools: number;
  total_users: number;
  users_by_role: Record<string, number>;
  total_students: number;
  total_teachers: number;
  total_staff?: number;
  total_parents?: number;
  new_orders: number;
  total_revenue: string;
  schools_by_status?: Array<{ status: string; count: number }>;
  schools_by_region?: Array<{ region: string; count: number }>;
  active_users?: number;
  license_paid_count?: number;
  license_unpaid_count?: number;
  founder_count?: number;
  executive_count?: number;
  total_orders?: number;
  total_student_enrollments?: number;
  total_teachers_employed?: number;
}

export type LiveClassStatus = "upcoming" | "live" | "ended" | "cancelled";
export type LiveClassPlatform = "jitsi" | "zoom" | "google_meet" | "teams";

export interface LiveClassParticipant {
  id: string;
  live_class: string;
  student: string;
  student_name: string;
  student_avatar?: string | null;
  joined_at?: string | null;
  left_at?: string | null;
  duration_attended?: number;
  created?: string;
}

export interface LiveClass {
  id: string;
  title: string;
  description?: string;
  subject?: string;
  subject_name?: string;
  subject_display: string;
  teacher: string;
  teacher_name: string;
  teacher_avatar?: string;
  school_class?: string | null;
  school_class_name?: string;
  target_class: string;
  meeting_url?: string;
  meeting_id?: string;
  meeting_password?: string;
  platform: LiveClassPlatform;
  start_time: string;
  end_time: string;
  duration_minutes: number;
  status: LiveClassStatus;
  is_live_now: boolean;
  max_participants: number;
  enrolled_count: number;
  is_recorded: boolean;
  recording_url?: string;
  participants?: LiveClassParticipant[];
  created: string;
  modified: string;
}

export interface CreateLiveClassRequest {
  title: string;
  description?: string;
  subject?: string;
  subject_name?: string;
  school_class?: string | null;
  target_class: string;
  meeting_url?: string;
  meeting_id?: string;
  meeting_password?: string;
  platform?: LiveClassPlatform;
  start_time: string;
  duration_minutes?: number;
  max_participants?: number;
}

export interface LiveClassStats {
  total: number;
  live_now: number;
  upcoming: number;
  ended_today: number;
  cancelled: number;
}

// backend/apps/surveys: the CEO, CTO or an authorised publisher publishes for
// an audience; only people in that audience can see or answer it.
export type SurveyAudience =
  | "ALL_EDUIGNITE_USERS"
  | "ALL_SCHOOL_USERS"
  | "EXECUTIVE"
  | "PRINCIPAL"
  | "SCHOOL_STAFF"
  | "TEACHER"
  | "STUDENT"
  | "PARENT";

export interface SurveyListItem {
  id: number;
  title: string;
  description: string;
  question_count: number;
  allow_multiple_responses?: boolean;
  has_responded?: boolean;
  is_own?: boolean;
}

export interface SurveyAccess {
  can_publish: boolean;
  can_manage_publishers: boolean;
}

export interface SurveyManaged {
  id: number;
  title: string;
  description: string;
  is_active: boolean;
  audience: SurveyAudience;
  audience_display: string;
  target_school: string | null;
  target_school_name: string | null;
  allow_multiple_responses: boolean;
  created_by: string;
  created_by_name: string;
  created_at: string;
  response_count: number;
  questions: SurveyQuestion[];
}

export interface SurveyResponsesReport {
  survey: SurveyManaged;
  response_count: number;
  respondent_count: number;
  summary: {
    question: number;
    question_text: string;
    question_type: "TEXT" | "SINGLE_CHOICE";
    options?: { option: string; count: number }[];
  }[];
  responses: {
    id: number;
    sequence: number;
    submitted_at: string;
    respondent_name: string;
    respondent_role: string;
    respondent_matricule: string;
    respondent_school: string | null;
    answers: { question: number; question_text: string; answer_text: string }[];
  }[];
}

export interface SurveyPublisher {
  id: number;
  user: string;
  user_name: string;
  user_role: string;
  user_matricule: string;
  granted_by: string | null;
  granted_by_name: string | null;
  created_at: string;
}

export interface SurveyQuestion {
  id: number;
  question_text: string;
  question_type: "TEXT" | "SINGLE_CHOICE";
  options: string[];
}

export interface SurveyDetail {
  id: number;
  title: string;
  description: string;
  allow_multiple_responses?: boolean;
  questions: SurveyQuestion[];
}

export interface SurveyAnswerInput {
  question_id: number;
  answer_text: string;
}

export interface SurveyResponseSummary {
  id: number;
  survey: number;
  submitted_at: string;
  answers: { question: number; answer_text: string }[];
}

/** Body for POST/PATCH /surveys/ — CEO/CTO only, enforced server-side. */
export interface SurveyQuestionInput {
  question_text: string;
  question_type: "TEXT" | "SINGLE_CHOICE";
  options?: string[];
  order?: number;
}

export interface SurveyPublishInput {
  title: string;
  description?: string;
  is_active?: boolean;
  audience?: SurveyAudience;
  target_school?: string | null;
  allow_multiple_responses?: boolean;
  questions: SurveyQuestionInput[];
}

/** An account's invitation link and what it has brought in. */
export interface MyReferral {
  code: string;
  link: string;
  total: number;
  pending: number;
  contacted: number;
  processed: number;
  /** What one school that is set up is worth, in the currency below. */
  reward_per_school: number;
  currency: string;
  /** Schools set up through this link; these are the ones that pay. */
  qualifying: number;
  earned: number;
  /** Requested but not yet set up, and what they would be worth. */
  in_progress: number;
  in_progress_value: number;
  year: number;
  paid_after: string;
}

/** One fee, and where this student stands on it. */
export interface StudentFeeStatusRow {
  fee_structure: string;
  name: string;
  amount: string;
  paid: string;
  outstanding: string;
  status: 'paid' | 'incomplete' | 'unpaid' | string;
  currency: string;
}

export interface StudentFeeStatusResponse {
  student: string;
  results: StudentFeeStatusRow[];
}

/** One learner against one fee, as the Fee Records tab shows it. */
export interface SchoolFeeLedgerRow {
  id: string;
  fee_id: string;
  fee_name: string;
  student_id: string;
  student_name: string;
  student_matricule: string;
  admission_number: string;
  class_id: string;
  class_name: string;
  sub_school_name: string;
  currency: string;
  total_amount: string;
  amount_paid: string;
  balance: string;
  status: 'paid' | 'incomplete' | 'unpaid' | string;
}

export interface SchoolFeeLedgerResponse {
  count: number;
  results: SchoolFeeLedgerRow[];
}

/** One thing someone did to this school's fees. */
export interface FeeActivityEntry {
  at: string | null;
  action: string;
  who: string;
  who_role: string;
  subject: string;
  detail: string;
  reference: string;
}

export interface FeeActivityResponse {
  count: number;
  results: FeeActivityEntry[];
}

// ---- Daily class register (basic education) ----
export type DailyAttendanceStatus = 'present' | 'absent' | 'late' | 'excused';

export interface DailyRosterLearner {
  student: string;
  name: string;
  admission_number?: string | null;
  /** null until a mark has been taken for this pupil on this date. */
  status: DailyAttendanceStatus | null;
  excuse_note: string;
}

export interface DailyRoster {
  /** Id of the existing daily session, or null when no register was taken yet. */
  session: string | null;
  school_class: string;
  date: string;
  learners: DailyRosterLearner[];
  /** True when the answer came from the offline cache rather than the server. */
  fromCache?: boolean;
}

export interface DailyRegisterRecordInput {
  student: string;
  status: DailyAttendanceStatus;
  excuse_note?: string;
}

export interface DailyRegisterSubmission {
  school_class: string;
  date: string;
  records: DailyRegisterRecordInput[];
  notes?: string;
  /** Set every pupil without a mark yet to present (marks already taken are kept). */
  mark_all_present?: boolean;
}

export interface DailyRegisterResult {
  /** Saved on this device and waiting to be sent: the device was offline. */
  queued: boolean;
  /** True when this submission created the register, false when it updated one. */
  created: boolean;
  client_ref: string;
  session?: unknown;
  records?: unknown[];
}

export interface MyTeachingClass {
  id: string;
  name: string;
  cycle?: string;
  is_class_master?: boolean;
}

// Class-centred teaching (Basic Education)
export interface ClassTeacherAssignment {
  id: string;
  school_class: string;
  class_name?: string;
  sub_school?: string | null;
  teacher: string;
  teacher_name?: string;
  teacher_matricule?: string;
  is_lead: boolean;
  academic_year?: string;
  created_at?: string;
}

export interface AssignClassTeacherRequest {
  school_class: string;
  teacher: string;
  is_lead?: boolean;
  academic_year?: string;
  /** Move a teacher who already teaches another class (admin confirmed). */
  reassign?: boolean;
}

export interface MyClassSubject {
  id: string;
  subject: string;
  subject_name: string;
}

export interface MyClass {
  id: string;
  name: string;
  cycle?: string;
  sub_school?: string | null;
  is_class_master: boolean;
  subjects: MyClassSubject[];
}

export interface MyClassesResponse {
  class_centred: boolean;
  classes: MyClass[];
}

// Assessment configuration and nursery developmental-area ratings (Basic Education)
export interface AssessmentGradeBand {
  letter: string;
  min_score: number;
  label_fr?: string;
}

export interface AssessmentLabelItem {
  label: string;
  label_fr?: string;
}

export interface AssessmentConfig {
  preset?: "" | "primary_numeric" | "nursery_descriptive";
  max_score: number;
  pass_mark: number;
  grade_bands: AssessmentGradeBand[];
  use_coefficients: boolean;
  show_rank: boolean;
  show_average: boolean;
  show_coefficients: boolean;
  show_subject_position: boolean;
  show_class_average: boolean;
  show_attendance: boolean;
  show_conduct: boolean;
  show_promotion: boolean;
  nursery_scale: AssessmentLabelItem[];
  evaluation_labels: AssessmentLabelItem[];
  evaluations_per_term: number;
  brand_color?: string;
  report_language?: "" | "en" | "fr";
  assessment_mode?: "sequence" | "term_based";
  grading_style?: "numeric" | "descriptive";
  sequences_per_term?: number;
}

export interface AssessmentArea {
  id: string;
  name: string;
  name_fr: string;
  order_index: number;
  active: boolean;
}

export type AssessmentAreaInput = Partial<Omit<AssessmentArea, "id">>;

export interface AssessmentRating {
  id: string;
  student: string;
  area: string;
  academic_year: string;
  term: number;
  level: number | null;
}

export interface AssessmentRatingBulkRequest {
  academic_year: string;
  term: number;
  ratings: Array<{ student: string; area: string; level: number | null }>;
}

export interface AssessmentRatingBulkResult {
  queued: boolean;
  ratings: AssessmentRating[];
}

// --- Basic Education report cards (payload returned for layout 'primary' | 'nursery') ---
export type BasicReportLayout = 'primary' | 'nursery' | 'secondary';

export interface BasicReportSubjectRow {
  subject_id?: string;
  subject_name?: string;
  teacher_name?: string;
  score?: number | null;
  average?: number | null;
  coefficient?: number | null;
  total?: number | null;
  position?: number | null;
  class_average?: number | null;
  grade_letter?: string;
  grade_label?: string;
  grade_label_fr?: string;
  remark?: string;
  sequence_scores?: Array<{
    sequence_id?: string;
    sequence_name?: string;
    score: number | null;
    evaluation_label?: string;
    evaluation_label_fr?: string;
  }>;
}

export interface BasicReportNurseryArea {
  id?: string;
  name: string;
  name_fr?: string;
  order?: number;
  level: number | null;
  label?: string;
  label_fr?: string;
}

export interface BasicReportCardPayload {
  layout?: BasicReportLayout;
  school?: Record<string, any>;
  student?: Record<string, any>;
  branding?: { accent_color?: string; primary_color?: string; color?: string; [key: string]: any };
  matricule?: string;
  sequence?: { name?: string; academic_year?: string; term?: number; sequences?: Array<Record<string, any>> };
  grades?: BasicReportSubjectRow[];
  average?: number | null;
  rank?: number | null;
  total_students?: number | null;
  enrollment?: number | string | null;
  class_average?: number | string | null;
  class_name?: string;
  section?: string;
  academic_year?: string;
  term_number?: number | null;
  total_marks?: number | null;
  total_coefficient?: number | null;
  average_label?: string;
  average_label_fr?: string;
  term_averages?: Record<string, number | null>;
  annual_average?: number | null;
  annual_label?: string;
  annual_label_fr?: string;
  promotion_decision?: 'promoted' | 'repeat' | 'pending' | null;
  attendance?: Record<string, any>;
  conduct?: string;
  teacher_comment?: string;
  headmaster_comment?: string;
  principal_remark?: string;
  signatures?: {
    class_teacher?: { name?: string; signature?: string };
    headmaster?: { name?: string; signature?: string };
    parent?: { name?: string; signature?: string };
  };
  max_score?: number;
  pass_mark?: number;
  use_coefficients?: boolean;
  show_rank?: boolean;
  show_average?: boolean;
  show_coefficients?: boolean;
  show_subject_position?: boolean;
  show_class_average?: boolean;
  show_attendance?: boolean;
  show_conduct?: boolean;
  show_promotion?: boolean;
  assessment?: Record<string, any>;
  areas?: BasicReportNurseryArea[];
  nursery_scale?: Array<{ level: number; label: string; label_fr?: string }>;
}

export interface TermComment {
  student: string;
  teacher_comment: string;
  conduct: string;
}

export interface TermCommentsRequest {
  academic_year: string;
  term: number;
  comments: Array<{ student: string; teacher_comment?: string; conduct?: string }>;
}
