import type { Check, Mode } from "./detection";

export type PreviewKind = "site" | "email" | "onion" | "invalid";

export type SiteSnapshot = {
  uuid: string;
  snapshotSource: "urlscan.io" | "microlink.io" | null;
  screenshotUrl: string | null;
  reportUrl: string | null;
  scannedAt: string | null;
  title: string | null;
  description: string | null;
  finalUrl: string | null;
  httpStatus: string | null;
  ip: string | null;
  country: string | null;
  city: string | null;
  asnName: string | null;
  tlsIssuer: string | null;
  tlsValidDays: number | null;
  tlsAgeDays: number | null;
  tlsAuthorized: boolean | null;
  domainAgeDays: number | null;
  umbrellaRank: number | null;
  requests: number | null;
  uniqueIps: number | null;
  uniqueCountries: number | null;
  dataLengthBytes: number | null;
  flaggedLabels: string[];
};

export type DnsProfile = {
  ipv4: string[];
  ipv6: string[];
  nameservers: string[];
  mx: string[];
  caa: string[];
  hasSpf: boolean | null;
  hasDmarc: boolean | null;
};

export type BreachDetailItem = {
  name: string;
  domain: string | null;
  year: string | null;
  industry: string | null;
  verified: boolean;
  dataTypes: string[];
  recordsCount: number | null;
};

export type EmailExposureProfile = {
  email: string;
  domain: string;
  sourcesChecked: string[];
  status: "hit" | "clean" | "unavailable";
  totalBreaches: number;
  latestYear: string | null;
  pasteCount: number;
  plainTextCount: number;
  easyToCrackCount: number;
  strongHashCount: number;
  exposedDataTypes: string[];
  breaches: BreachDetailItem[];
};

export type SafeReferenceLink = {
  label: string;
  description: string;
  url: string;
};

export type SitePreviewData = {
  kind: PreviewKind;
  target: string;
  mode: Mode;
  check: Check | null;
  snapshot: SiteSnapshot | null;
  dns: DnsProfile | null;
  subdomains: string[];
  openPhishMatch: boolean | null;
  exposure: EmailExposureProfile | null;
  references: SafeReferenceLink[];
  note: string | null;
  fetchedAt: string;
};
