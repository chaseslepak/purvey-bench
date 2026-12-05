import { describe, expect, it } from "vitest";
import { mailtoLink, personalInvite } from "./claim-email";

describe("personal claim invite", () => {
  it("names the brokerage, a retailer and the profile, ends with Best, and has no em dash", () => {
    const e = personalInvite({ name: "Acme Sales", profileUrl: "https://bench.purveycpg.com/brokers/acme-sales", retailers: ["Kroger", "Meijer", "Hy-Vee"] });
    expect(e.subject).toBe("Acme Sales on Purvey Bench");
    expect(e.body).toContain("Kroger and Meijer");
    expect(e.body).toContain("https://bench.purveycpg.com/brokers/acme-sales");
    expect(e.body.trim().endsWith("Best,")).toBe(true);
    expect(e.body).not.toMatch(/—/);
    const words = e.body.split(/\s+/).filter(Boolean).length;
    expect(words).toBeGreaterThan(60);
    expect(words).toBeLessThan(120);
  });
  it("encodes a mailto with cc, subject and body", () => {
    const m = mailtoLink("info@acme.com", "ashley@purveycpg.com", "Hi there", "Line one\nLine & two");
    expect(m.startsWith("mailto:info%40acme.com?cc=ashley%40purveycpg.com&subject=Hi%20there&body=Line%20one%0ALine%20%26%20two")).toBe(true);
  });
});
