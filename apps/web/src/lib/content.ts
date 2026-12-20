import type { IconName } from "@/components/ui/Icon";

/**
 * Page copy, rebuilt from the owner's current site123 site (analysed Dec 2026).
 * Business facts (phones, address, hours) live in SITE (@vc/shared); courses, Janseva services and
 * stamp types come from the API.
 */

export interface Feature {
  icon: IconName;
  title: string;
  text: string;
}

export const HOME_SERVICES = [
  {
    icon: "graduationCap",
    title: "VISHAL COMPUTER EDUCATION",
    titleHi: "कंप्यूटर शिक्षा",
    text: "Job-ready computer courses with online exams, certificates and a dedicated student portal.",
    href: "/computer-education",
    cta: "Explore Courses",
  },
  {
    icon: "landmark",
    title: "JANSEVA KENDRA",
    titleHi: "जनसेवा केंद्र",
    text: "Aadhaar, PAN, certificates, government schemes and everyday online form assistance for citizens.",
    href: "/janseva-kendra",
    cta: "View Services",
  },
  {
    icon: "stamp",
    title: "STAMPS PRINTS",
    titleHi: "कस्टम स्टाम्प व मोहर",
    text: "Precision custom rubber stamps and mohar for offices, schools, banks, advocates and notaries.",
    href: "/stamps",
    cta: "Order a Stamp",
  },
] as const satisfies readonly (Feature & { titleHi: string; href: string; cta: string })[];

export const ABOUT_HIGHLIGHTS: Feature[] = [
  { icon: "users", title: "Experienced Faculty", text: "Patient, practical, one-to-one guidance." },
  { icon: "award", title: "Valid Certification", text: "Exam-based certificates with QR verification." },
  { icon: "calendar", title: "Flexible Batches", text: "Morning & evening batches for students and workers." },
  { icon: "lifeBuoy", title: "Full Support", text: "Help at every step, before and after your course." },
];

export const WHY_CHOOSE_US: Feature[] = [
  { icon: "monitor", title: "Modern Computer Lab", text: "Well-equipped lab with high-speed internet for practical learning." },
  { icon: "fileText", title: "Online Admission", text: "Apply from home, upload documents and get a printable admission form." },
  { icon: "clipboard", title: "Online Examinations", text: "Timed MCQ exams with instant checking, marks and grades." },
  { icon: "shieldCheck", title: "QR-Verified Certificates", text: "Downloadable certificates that anyone can verify online." },
  { icon: "layout", title: "Student Dashboard", text: "Track courses, forms, exams and results in a personal portal." },
  { icon: "lock", title: "Safe & Secure", text: "Your details stay protected, from registration to certification." },
];

export const ABOUT_INTRO =
  "VISHAL COMPUTERS SEOHARA is a multi-service centre in Mohalla Milkiyan, Palanpur Road, Seohara. We train students in practical computer skills, help citizens with digital and government services, and make precise custom rubber stamps — all under one roof.";
export const ABOUT_INTRO_HI =
  "विशाल कंप्यूटर्स, मोहल्ला मिल्कियान, पालनपुर रोड पर स्थित एक बहु-सेवा केंद्र है। हम छात्रों को व्यावहारिक कंप्यूटर शिक्षा देते हैं, नागरिकों को डिजिटल व सरकारी सेवाओं में मदद करते हैं और सटीक कस्टम रबर स्टाम्प बनाते हैं।";

export const ABOUT_STORY = [
  "What started as a small computer training centre has grown into a multi-service hub: three independent businesses under one roof, all run with the same commitment to honesty, accuracy and personal attention.",
  "About half of the people who walk in come to learn — often preparing for government typing tests, Tally and accounting jobs, or design work. The rest come for everyday services: Aadhaar updates, PAN cards, certificates, government schemes and custom stamps for their office or shop.",
];
export const ABOUT_STORY_HI =
  "हमारा लक्ष्य है अपने नगर और आसपास के क्षेत्र के लोगों को भरोसेमंद कंप्यूटर शिक्षा, सरकारी सेवाएँ और कस्टम स्टाम्प — एक ही जगह उपलब्ध कराना।";

export const ABOUT_VALUES: Feature[] = [
  { icon: "heart", title: "Honesty First", text: "Clear fees, clear timelines and no false promises for any service." },
  { icon: "target", title: "Accuracy", text: "Correct forms, correct stamps, correct certificates — every time." },
  { icon: "users", title: "Community Focus", text: "Affordable learning and services for Seohara and nearby villages." },
  { icon: "trendingUp", title: "Always Improving", text: "New courses, new facilities and better digital tools each year." },
];

export const ABOUT_STATS = [
  { value: "3", label: "Businesses under one roof" },
  { value: "13+", label: "Courses offered" },
  { value: "1", label: "Address you can trust" },
] as const;

export const EDUCATION_FEATURES: Feature[] = [
  { icon: "monitor", title: "Hands-On Lab", text: "Every student gets their own computer and learns by doing." },
  { icon: "clipboard", title: "Online Exams", text: "Take a timed MCQ exam from your dashboard after the course." },
  { icon: "award", title: "Digital Certificates", text: "Pass the exam and download a QR-verified certificate." },
  { icon: "trendingUp", title: "Progress Tracking", text: "See your course progress and status in your portal." },
  { icon: "clock", title: "Flexible Timings", text: "Choose a morning or evening batch." },
  { icon: "wallet", title: "Affordable Fees", text: "Low fees with no hidden charges." },
];

export const PORTAL_STEPS = [
  { title: "Register & Login", text: "Create your account with a secure email verification code." },
  { title: "Apply for Admission", text: "Choose a course, upload documents and print your admission form." },
  { title: "Learn & Track Progress", text: "Follow your course duration, admission and completion dates." },
  { title: "Appear for the Exam", text: "Take a timed online MCQ exam once the course is complete." },
  { title: "Get Your Certificate", text: "Pass and download your QR-verified certificate any time." },
] as const;

export const JANSEVA_FEATURE_ICONS: IconName[] = ["zap", "users", "wallet"];
