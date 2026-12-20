import type {
  AdminCertificateRowDto,
  AdminEnquiryDto,
  AdminResultRowDto,
  AdminStampOrderDto,
  AdminStatsDto,
  AdminStudentDetailDto,
  AdminStudentRowDto,
  AdminUserDto,
  MeDto,
  Paginated,
} from "@vc/shared";

export const ADMIN_ME: MeDto = { id: "u-admin", email: "owner@example.com", role: "ADMIN" };
export const STAFF_ME: MeDto = { id: "u-staff", email: "staff@example.com", role: "STAFF" };

export const pageOf = <T>(items: T[], total = items.length, page = 1, limit = 20): Paginated<T> => ({ items, page, limit, total });

export const STATS: AdminStatsDto = {
  admissions: { pending: 3, approved: 10, completed: 2, rejected: 1 },
  students: { total: 42, newThisMonth: 5 },
  exams: { inProgress: 1, finishedThisMonth: 7, passedThisMonth: 6 },
  certificates: { pending: 2, available: 8, revoked: 1 },
  enquiries: { new: 4 },
  stampOrders: { open: 2 },
  content: { activeCourses: 9, examsWithoutQuestions: 1 },
};

export const STUDENT_ROW: AdminStudentRowDto = {
  id: "s1",
  regNo: "VCS26-000123",
  fullName: "Sita Devi",
  email: "sita@example.com",
  mobile: "9876543210",
  district: "Basti",
  createdAt: "2026-12-01T05:00:00.000Z",
  admissions: 1,
  locked: true,
};

export const STUDENT_DETAIL: AdminStudentDetailDto = {
  ...STUDENT_ROW,
  fatherName: "Ram Prasad",
  dob: "2003-01-15",
  gender: "FEMALE",
  address: "Main Road",
  state: "Uttar Pradesh",
  pincode: "272001",
  aadhaarMasked: "XXXX XXXX 1234",
  photoUrl: "https://res.cloudinary.com/demo/sita.jpg",
  emailVerifiedAt: "2026-12-01T05:10:00.000Z",
  admissionsList: [
    { id: "adm1", admissionNo: "VCS/ADM/2026/0001", courseSlug: "dca", courseName: "DCA", status: "APPROVED", createdAt: "2026-12-02T05:00:00.000Z" },
  ],
  results: [],
  certificates: [],
};

export const RESULT_ROW: AdminResultRowDto = {
  attemptId: "at1",
  courseSlug: "dca",
  courseName: "DCA",
  score: 16,
  total: 20,
  percent: 80,
  grade: "A",
  passed: true,
  passPercent: 40,
  status: "SUBMITTED",
  submittedAt: "2026-12-10T06:00:00.000Z",
  admissionId: "adm1",
  admissionNo: "VCS/ADM/2026/0001",
  studentId: "s1",
  regNo: "VCS26-000123",
  studentName: "Sita Devi",
};

export const CERT_ROW: AdminCertificateRowDto = {
  id: "c1",
  certNo: "VCS/CERT/2026/0001",
  courseSlug: "dca",
  courseName: "DCA",
  grade: "A",
  marks: "16/20",
  percent: 80,
  resultAt: "2026-12-10T06:00:00.000Z",
  availableAt: "2026-12-17T06:00:00.000Z",
  status: "AVAILABLE",
  available: true,
  studentId: "s1",
  regNo: "VCS26-000123",
  studentName: "Sita Devi",
  admissionId: "adm1",
};

export const ENQUIRY: AdminEnquiryDto = {
  id: "e1",
  name: "Mohan Lal",
  phone: "9123456789",
  email: "mohan@example.com",
  subject: "Computer Education / Courses",
  message: "What is the fee for DCA?",
  status: "NEW",
  createdAt: "2026-12-18T04:30:00.000Z",
  updatedAt: "2026-12-18T04:30:00.000Z",
};

export const ORDER: AdminStampOrderDto = {
  id: "o1",
  orderNo: "VCS/STM/2026/0001",
  customerName: "Gita Traders",
  mobile: "9000000001",
  stampType: "Self-inking",
  size: "38x14 mm",
  quantity: 2,
  requiredText: "Gita Traders\nBasti",
  address: "Station Road, Basti",
  referenceImageUrl: "https://res.cloudinary.com/demo/ref.jpg",
  status: "NEW",
  createdAt: "2026-12-18T04:30:00.000Z",
  updatedAt: "2026-12-18T04:30:00.000Z",
};

export const USERS: AdminUserDto[] = [
  { id: "u-admin", email: "owner@example.com", role: "ADMIN", createdAt: "2026-01-01T00:00:00.000Z", locked: false, isMe: true },
  { id: "u-staff", email: "staff@example.com", role: "STAFF", createdAt: "2026-02-01T00:00:00.000Z", lastLoginAt: "2026-12-18T04:00:00.000Z", locked: false, isMe: false },
];
