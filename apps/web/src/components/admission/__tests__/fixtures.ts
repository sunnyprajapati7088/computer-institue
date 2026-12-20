import type { AdmissionDetailDto, AdmissionDto, CourseDto, ProfileDto } from "@vc/shared";
import { errorResponse, jsonResponse } from "@/test/forms";

export const PROFILE: ProfileDto = {
  regNo: "VCS26-000123",
  email: "sita@example.com",
  fullName: "Sita Devi",
  fatherName: "Ram Lal",
  motherName: "Kamla Devi",
  dob: "2003-01-15",
  gender: "FEMALE",
  mobile: "9876543210",
  address: "Main Market",
  district: "Bijnor",
  state: "Uttar Pradesh",
  pincode: "246746",
  aadhaarMasked: "XXXX XXXX 1234",
  photoUrl: "https://res.cloudinary.com/demo/sita.jpg",
  createdAt: "2026-12-01T10:00:00.000Z",
};

const course = (slug: string, name: string, durationMonths: number, fee: number): CourseDto => ({
  slug,
  name,
  nameHi: `${name} (हिंदी)`,
  category: "DIPLOMA",
  durationMonths,
  fee,
  popular: false,
  description: "",
  syllabus: [],
});

export const COURSES: CourseDto[] = [course("dca", "DCA", 6, 4500), course("adca", "ADCA", 12, 8000), course("tally", "Tally Prime", 3, 3000)];

export const ADMISSION: AdmissionDto = {
  id: "adm1",
  admissionNo: "VCS/ADM/2026/0001",
  courseSlug: "adca",
  courseName: "ADCA",
  status: "PENDING",
  createdAt: "2026-12-18T05:30:00.000Z",
};

export const DETAIL: AdmissionDetailDto = {
  ...ADMISSION,
  qualification: "12th pass (UP Board, 2024)",
  signatureUrl: "https://res.cloudinary.com/demo/sign.png",
  student: {
    regNo: PROFILE.regNo,
    fullName: PROFILE.fullName,
    fatherName: PROFILE.fatherName,
    motherName: PROFILE.motherName,
    dob: PROFILE.dob,
    gender: PROFILE.gender,
    mobile: PROFILE.mobile,
    email: PROFILE.email,
    address: PROFILE.address,
    district: PROFILE.district,
    state: PROFILE.state,
    pincode: PROFILE.pincode,
    aadhaarMasked: PROFILE.aadhaarMasked,
    photoUrl: PROFILE.photoUrl,
  },
  course: { slug: "adca", name: "ADCA", nameHi: "एडीसीए", durationMonths: 12, fee: 8000 },
  bank: { accountName: "Vishal Computers", bankName: "State Bank of India", accountNo: "12345678901", ifsc: "SBIN0001234", branch: "Seohara", upiId: "vishal@sbi" },
};

type Handler = (init: RequestInit | undefined, url: string) => Response | Promise<Response>;

/**
 * fetch mock that answers by "METHOD path" (path without /api/v1 and without the query string).
 * A handler array is used in order (last one repeats). Unknown routes → 404.
 */
export function routeFetch(routes: Record<string, Handler | Handler[]>) {
  const calls: Record<string, number> = {};
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    const path = url.replace(/^\/api\/v1/, "").split("?")[0];
    const key = `${(init?.method ?? "GET").toUpperCase()} ${path}`;
    const h = routes[key];
    if (!h) return errorResponse(404, "NOT_FOUND", `No mock for ${key}`);
    const list = Array.isArray(h) ? h : [h];
    const n = calls[key] ?? 0;
    calls[key] = n + 1;
    return list[Math.min(n, list.length - 1)](init, url);
  };
}

export const ok = (body: unknown, status = 200): Handler => () => jsonResponse(status, body);
