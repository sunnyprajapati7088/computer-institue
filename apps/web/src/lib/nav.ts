import type { IconName } from "@/components/ui/Icon";

export interface NavItem {
  href: string;
  label: string;
  labelHi?: string;
  /** Route not built yet (student portal, Phase 2+): link works but is never prefetched. */
  soon?: boolean;
}

/**
 * Login-protected routes. Links to them from public pages use prefetch={false}: a prefetch would only fetch the
 * proxy's redirect to /login for visitors, and costs an API-backed render for students.
 */
export const PORTAL_ROUTES = [
  "/dashboard/admission",
  "/dashboard/exams",
  "/dashboard/results",
  "/dashboard/certificates",
  "/dashboard/notifications",
] as const;

/** false for not-yet-built portal routes, otherwise undefined (Next default prefetch). */
export const prefetchFor = (href: string): false | undefined =>
  PORTAL_ROUTES.some((r) => href === r || href.startsWith(`${r}/`) || href.startsWith(`${r}?`)) ? false : undefined;

/** Main navigation, same order as the current site. */
export const MAIN_NAV: readonly NavItem[] = [
  { href: "/", label: "Home", labelHi: "होम" },
  { href: "/about", label: "About Us", labelHi: "हमारे बारे में" },
  { href: "/computer-education", label: "Computer Education", labelHi: "कंप्यूटर शिक्षा" },
  { href: "/janseva-kendra", label: "Janseva Kendra", labelHi: "जनसेवा केंद्र" },
  { href: "/stamps", label: "Stamps Prints", labelHi: "स्टाम्प प्रिंट" },
  { href: "/gallery", label: "Gallery", labelHi: "गैलरी" },
  { href: "/contact", label: "Contact Us", labelHi: "संपर्क करें" },
];

export const SERVICE_LINKS: readonly NavItem[] = [
  { href: "/computer-education", label: "Computer Education" },
  { href: "/janseva-kendra", label: "Janseva Kendra Services" },
  { href: "/stamps", label: "Custom Stamp & Mohar" },
  { href: "/certificate-verification", label: "Certificate Verification" },
  { href: "/register", label: "Student Registration" },
];

export const LEGAL_LINKS: readonly NavItem[] = [
  { href: "/privacy", label: "Privacy Policy" },
  { href: "/terms", label: "Terms & Conditions" },
];

export const isActivePath = (pathname: string | null, href: string) =>
  pathname !== null && (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));

export interface PortalNavItem {
  href: string;
  label: string;
  /** Short helper line under the label (as on the site123 portal menu). */
  hint: string;
  icon: "layout" | "user" | "lock" | "clipboard" | "fileText" | "trendingUp" | "award" | "info";
  /** Arrives in a later phase: shown as "coming soon", never linked (no 404s). */
  soon?: boolean;
}

/** Student portal menu (order follows the site123 student portal). */
export const PORTAL_NAV: readonly PortalNavItem[] = [
  { href: "/dashboard", label: "Dashboard", hint: "Your snapshot", icon: "layout" },
  { href: "/dashboard/profile", label: "My Profile", hint: "Your details", icon: "user" },
  { href: "/dashboard/admission", label: "My Admission", hint: "Apply and print your form", icon: "clipboard" },
  { href: "/dashboard/exams", label: "Online Examination", hint: "Take your exam", icon: "fileText" },
  { href: "/dashboard/results", label: "Examination Results", hint: "Marks and grades", icon: "trendingUp" },
  { href: "/dashboard/certificates", label: "My Certificates", hint: "View your certificates", icon: "award" },
  { href: "/dashboard/notifications", label: "Notifications", hint: "Messages from the institute", icon: "info" },
  { href: "/dashboard/password", label: "Change Password", hint: "Account security", icon: "lock" },
];

/** Exact match for /dashboard, prefix match for its sub-pages. */
export const isPortalActive = (pathname: string | null, href: string) =>
  pathname !== null && (href === "/dashboard" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`));

export type AdminNavGroup = "daily" | "content" | "admin";

export const ADMIN_NAV_GROUPS: readonly { id: AdminNavGroup; label: string }[] = [
  { id: "daily", label: "Daily work" },
  { id: "content", label: "Content" },
  { id: "admin", label: "Administration" },
];

export interface AdminNavItem {
  href: string;
  label: string;
  hint: string;
  icon: IconName;
  group: AdminNavGroup;
  /** Only role ADMIN may open it (see the ROLE MATRIX in @vc/shared api.ts): hidden from STAFF menus. */
  adminOnly?: boolean;
}

/** Admin menu (Phase 6). Items marked adminOnly are hidden for STAFF; opening one anyway shows "Only administrators…". */
export const ADMIN_NAV: readonly AdminNavItem[] = [
  { href: "/admin", label: "Dashboard", hint: "Today at a glance", icon: "layout", group: "daily" },
  { href: "/admin/admissions", label: "Admissions", hint: "Approve or reject", icon: "clipboard", group: "daily" },
  { href: "/admin/students", label: "Students", hint: "Profiles and accounts", icon: "users", group: "daily" },
  { href: "/admin/results", label: "Results", hint: "Exam results", icon: "trendingUp", group: "daily" },
  { href: "/admin/certificates", label: "Certificates", hint: "Issued certificates", icon: "award", group: "daily" },
  { href: "/admin/enquiries", label: "Enquiries", hint: "Messages from the website", icon: "mail", group: "daily" },
  { href: "/admin/stamp-orders", label: "Stamp orders", hint: "Custom stamp orders", icon: "stamp", group: "daily" },
  { href: "/admin/notifications", label: "Notifications", hint: "Message students", icon: "info", group: "daily" },
  { href: "/admin/courses", label: "Courses", hint: "Courses and fees", icon: "graduationCap", group: "content", adminOnly: true },
  { href: "/admin/exams", label: "Exams & questions", hint: "Exam settings", icon: "fileText", group: "content", adminOnly: true },
  { href: "/admin/janseva-services", label: "Janseva services", hint: "Service list", icon: "landmark", group: "content", adminOnly: true },
  { href: "/admin/stamp-types", label: "Stamp types", hint: "Stamp catalogue", icon: "target", group: "content", adminOnly: true },
  { href: "/admin/gallery", label: "Gallery", hint: "Photos", icon: "image", group: "content", adminOnly: true },
  { href: "/admin/settings", label: "Settings", hint: "Bank and contact details", icon: "wallet", group: "admin", adminOnly: true },
  { href: "/admin/users", label: "Staff users", hint: "Staff accounts", icon: "shieldCheck", group: "admin", adminOnly: true },
  { href: "/admin/audit-log", label: "Audit log", hint: "Who changed what", icon: "clock", group: "admin", adminOnly: true },
  { href: "/admin/account", label: "My account", hint: "Change your password", icon: "lock", group: "admin" },
];

/** Exact match for /admin, prefix match for the other admin pages. */
export const isAdminActive = (pathname: string | null, href: string) =>
  pathname !== null && (href === "/admin" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`));

/** True when the admin page at `pathname` is ADMIN-only (STAFF sees "Only administrators can open this page"). */
export const isAdminOnlyPath = (pathname: string | null) =>
  ADMIN_NAV.some((item) => item.adminOnly && isAdminActive(pathname, item.href));

/** Menu items a role may see (STAFF: no ADMIN-only items). */
export const adminNavFor = (role?: string | null) => ADMIN_NAV.filter((item) => !item.adminOnly || role === "ADMIN");
