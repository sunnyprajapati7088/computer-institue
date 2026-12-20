import type { CertificateDetailDto, CertificateDto } from "@vc/shared";

export const CERT_AVAILABLE: CertificateDto = {
  id: "c1",
  certNo: "VCS-2026-7K3QX9",
  courseSlug: "adca",
  courseName: "ADCA",
  grade: "A",
  marks: "18/20",
  percent: 90,
  resultAt: "2026-12-01T06:00:00.000Z",
  availableAt: "2026-12-08T06:00:00.000Z",
  status: "AVAILABLE",
  available: true,
};

export const CERT_PENDING: CertificateDto = {
  ...CERT_AVAILABLE,
  id: "c2",
  certNo: "VCS-2026-PEND01",
  courseSlug: "dca",
  courseName: "DCA",
  grade: "B",
  marks: "13/20",
  percent: 65,
  resultAt: "2026-12-18T06:00:00.000Z",
  // 25 Dec 2026, 00:30 IST: still 24 Dec in UTC, so the IST date must be used.
  availableAt: "2026-12-24T19:00:00.000Z",
  status: "PENDING",
  available: false,
};

export const CERT_REVOKED: CertificateDto = {
  ...CERT_AVAILABLE,
  id: "c3",
  certNo: "VCS-2026-REV001",
  courseSlug: "tally",
  courseName: "Tally Prime",
  status: "REVOKED",
  available: false,
  revokedAt: "2026-12-10T06:00:00.000Z",
  revokeReason: "Exam taken by another person",
};

export const CERT_DETAIL: CertificateDetailDto = {
  ...CERT_AVAILABLE,
  student: { fullName: "Sita Devi", fatherName: "Ram Lal", regNo: "VCS26-000123", photoUrl: "https://res.cloudinary.com/demo/sita.jpg" },
  course: { slug: "adca", name: "ADCA", nameHi: "एडीसीए", durationMonths: 12 },
  issuedOn: "2026-12-08",
  verifyUrl: "https://vishalcomputers.example/certificate-verification?id=VCS-2026-7K3QX9",
};
