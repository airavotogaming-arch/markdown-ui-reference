import { describe, expect, it } from "vitest";
import { analyzeUrl, buildDemoIncidents, checkExposure, riskLevel, runChecks } from "@/lib/detection";

describe("risk scoring", () => {
  it("uses the prototype thresholds 0–29 Low, 30–49 Medium, 50–74 High, 75–100 Critical", () => {
    expect([0, 29, 30, 49, 50, 74, 75, 100].map(riskLevel)).toEqual([
      "Low", "Low", "Medium", "Medium", "High", "High", "Critical", "Critical",
    ]);
  });

  it("ranks an exposed administrator above an exposed employee", () => {
    const admin = checkExposure("admin@demotech.com", "business")[0]!;
    const employee = checkExposure("priya.sharma@demotech.com", "business")[0]!;
    expect(admin.score).toBeGreaterThan(employee.score);
  });
});

describe("duplicate detection", () => {
  it("merges the same exposure reported by two feeds into one finding", () => {
    const found = checkExposure("admin@demotech.com", "business");
    expect(found).toHaveLength(1);
    expect(found[0]!.duplicates).toBe(1);
  });
});

describe("evidence", () => {
  it("reports no finding, not a safe verdict, when nothing is detected", () => {
    const check = analyzeUrl("https://example.org", "personal");
    expect(check.evidence).toBe("none");
    expect(check.signals).toEqual([]);
  });

  it("flags a brand look-alike link as a potential risk, never as confirmed", () => {
    const [check] = runChecks("Is http://secure-paytm-kyc.verify-user.xyz/login safe?", "personal");
    expect(check?.evidence).toBe("potential");
    expect(["High", "Critical"]).toContain(check?.level);
  });

  it("labels exposure results as demonstration data", () => {
    expect(buildDemoIncidents().filter((i) => i.check.kind === "exposure").every((i) => i.check.demo)).toBe(true);
  });

  it("recognizes official bank.in domains without false brand-misuse warnings", () => {
    const legit = analyzeUrl("https://onlinesbi.sbi.bank.in/", "personal");
    expect(legit.evidence).toBe("none");
    expect(legit.level).toBe("Low");
    expect(legit.score).toBe(0);

    const spoof = analyzeUrl("https://sbi.fake.bank.in/", "personal");
    expect(spoof.evidence).toBe("potential");
    expect(spoof.signals.some((s) => s.label === "Brand name misuse")).toBe(true);
  });
});
