import { describe, expect, it } from "vitest";

import { propFirmAccess } from "@/lib/compare/prop-firm-access";

const NOW = Date.parse("2027-01-05T00:00:00Z");

describe("prop firm country access", () => {
  it("answers from the firm's own list", () => {
    expect(propFirmAccess("FTMO", "GB", NOW)?.status).toBe("NOT_ON_RESTRICTED_LIST");
    expect(propFirmAccess("ftmo", "ID", NOW)?.status).toBe("NOT_ACCEPTED");
    expect(propFirmAccess("FTMO", "US", NOW)).toMatchObject({ status: "ACCEPTED_WITH_CONDITIONS", conditions: expect.stringContaining("affiliate") });
    expect(propFirmAccess("FundedNext", "MY", NOW)?.status).toBe("NOT_ACCEPTED");
    expect(propFirmAccess("Blue Guardian", "VN", NOW)?.status).toBe("NOT_ACCEPTED");
    expect(propFirmAccess("Blue Guardian", "PH", NOW)?.conditions).toContain("Futures accounts only");
    expect(propFirmAccess("Blue Guardian", "MY", NOW)).toMatchObject({ status: "ACCEPTED_WITH_CONDITIONS", conditions: expect.stringContaining("CFD") });
    expect(propFirmAccess("FTMO", null, NOW)?.status).toBe("COUNTRY_UNKNOWN");
  });

  it("says nothing for a firm without a list, or once our copy is old", () => {
    expect(propFirmAccess("Topstep", "GB", NOW)).toBeNull();
    expect(propFirmAccess("FTMO", "GB", Date.parse("2027-04-15T00:00:00Z"))).toBeNull();
  });
});
