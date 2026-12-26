// Demonstration data only. Every record here is synthetic and must be labelled as demo data in the UI.

export type Privilege = "admin" | "employee" | "unknown";

export type ExposureRecord = {
  id: string;
  email: string;
  breach: string;
  feed: string;
  date: string; // ISO date the record was first seen
  dataTypes: string[];
  reliability: number; // 0..1, how much we trust the feed
};

export const DEMO_TODAY = "2026-12-26";

export const demoCompany = {
  name: "DemoTech Pvt. Ltd.",
  industry: "Software and IT Services",
  domains: ["demotech.com", "demotech.in", "demotech-portal.com"],
  admins: [
    "admin@demotech.com",
    "it.head@demotech.com",
    "devops@demotech.com",
    "security@demotech.com",
    "cto@demotech.com",
  ],
  employeeCount: 100,
  applications: 10,
  assets: [
    "Company website",
    "Employee email accounts",
    "Administrator accounts",
    "Customer portal",
    "Internal applications",
    "API services",
  ],
};

export const demoExposureRecords: ExposureRecord[] = [
  {
    id: "rec-001",
    email: "admin@demotech.com",
    breach: "DemoLeak-2026",
    feed: "Synthetic paste feed A",
    date: "2026-12-14",
    dataTypes: ["email", "password hash"],
    reliability: 0.8,
  },
  {
    id: "rec-002",
    email: "admin@demotech.com",
    breach: "DemoLeak-2026",
    feed: "Synthetic forum feed B",
    date: "2026-12-16",
    dataTypes: ["email", "password hash"],
    reliability: 0.6,
  },
  {
    id: "rec-003",
    email: "priya.sharma@demotech.com",
    breach: "SampleShop-2026",
    feed: "Synthetic paste feed A",
    date: "2026-09-02",
    dataTypes: ["email", "password hash"],
    reliability: 0.8,
  },
  {
    id: "rec-004",
    email: "rahul.verma@demotech.in",
    breach: "NewsletterDump-2025",
    feed: "Synthetic forum feed B",
    date: "2025-11-20",
    dataTypes: ["email"],
    reliability: 0.5,
  },
  {
    id: "rec-005",
    email: "student.demo@example.com",
    breach: "SampleShop-2026",
    feed: "Synthetic paste feed A",
    date: "2026-09-02",
    dataTypes: ["email", "password hash"],
    reliability: 0.8,
  },
];

export const demoSuspiciousEmail = `From: "DemoTech IT Support" <it-support@demotech-helpdesk.xyz>
Subject: URGENT: Your mailbox will be suspended today

Dear user, your mailbox password expires within 24 hours. Verify your account immediately to avoid suspension: http://demotech-login.verify-account.xyz/signin`;

export const demoSuspiciousUrl = "http://demotech-login.verify-account.xyz/signin";
