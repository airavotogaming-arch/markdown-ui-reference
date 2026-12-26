export type ReportPortal = {
  label: string;
  region: string;
  description: string;
  url: string;
  phone?: string;
  email?: string;
  address?: string;
  featured?: boolean;
};

export const REPORT_PORTALS: ReportPortal[] = [
  {
    label: "Thane City Police Cyber Cell",
    region: "Thane, Maharashtra",
    description:
      "Local Cyber Crime Investigation Cell for Thane residents and businesses. Bring/attach your report & screenshots.",
    url: "https://thanepolice.gov.in/",
    phone: "022-25429804 / 1930",
    email: "cp.thane.online@mahapolice.gov.in",
    address: "Office of the Commissioner of Police, Near Kalwa Bridge, CIDCO Road, Thane (W) – 400601",
    featured: true,
  },
  {
    label: "Maharashtra Cyber (MahaCyber)",
    region: "Maharashtra State",
    description: "State cyber crime department portal for advisories, awareness, and Maharashtra contacts.",
    url: "https://mhcyber.gov.in/",
    phone: "1930 (Financial Fraud)",
  },
  {
    label: "National Cyber Crime Portal",
    region: "All India",
    description: "Official Government of India portal to paste complaints & upload screenshots/PDFs online.",
    url: "https://cybercrime.gov.in/",
    phone: "1930 (Toll-Free Helpline)",
  },
  {
    label: "CERT-In Incident Reporting",
    region: "India",
    description: "Report phishing domains, cyber attacks, or business security incidents.",
    url: "https://www.cert-in.org.in/",
  },
  {
    label: "Google Safe Browsing",
    region: "Global",
    description: "Submit a phishing URL so browsers warn other users.",
    url: "https://safebrowsing.google.com/safebrowsing/report_phish/",
  },
  {
    label: "VirusTotal — Submit URL / File",
    region: "Global",
    description: "Upload suspicious links or files for multi-engine vendor checks.",
    url: "https://www.virustotal.com/gui/home/upload",
  },
  {
    label: "FBI IC3",
    region: "US / International",
    description: "File an internet crime complaint for international or US-linked fraud.",
    url: "https://www.ic3.gov/",
  },
];

export function safeHttpsUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}
