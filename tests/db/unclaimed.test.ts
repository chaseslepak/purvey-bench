import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, closePool, loadFixture, user } from "./db";
import { U, type Fixture } from "./fixtures";

let f: Fixture;
beforeAll(async () => { f = await loadFixture(); });
afterAll(closePool);

describe("unclaimed broker profiles", () => {
  it("brokers can't change their claim status or read claim requests and removals", async () => {
    await as(user(U.xavier), async (q) => {
      await expect(q("update broker_listings set claim_status = 'unclaimed' where org_id = $1", [f.brokerX])).rejects.toThrow(/permission denied/);
      await expect(q("select * from claim_requests")).rejects.toThrow(/permission denied/);
      await expect(q("select * from removed_brokers")).rejects.toThrow(/permission denied/);
    });
  });

  it("a retailer can be 'listed' (named on the website, frequency unknown), and claimed brokers can save it", async () => {
    await as(user(U.xavier), async (q) => {
      const [{ id: listing }] = await q<{ id: string }>("select id from broker_listings where org_id = $1", [f.brokerX]);
      const [{ id: kroger }] = await q<{ id: number }>("select id from retailers where slug = 'kroger'");
      await q("select save_listing_retailers($1, $2::jsonb)", [listing, JSON.stringify([{ retailer_id: kroger, custom_name: null, call_frequency: "listed" }])]);
      const rows = await q<{ call_frequency: string }>("select call_frequency from broker_retailers where listing_id = $1", [listing]);
      expect(rows).toEqual([{ call_frequency: "listed" }]);
    });
  });

  it("existing listings default to claimed and are publicly readable with their claim status", async () => {
    await as(user(U.amy), async (q) => {
      const rows = await q<{ claim_status: string }>("select claim_status from broker_listings where org_id = $1", [f.brokerX]);
      expect(rows).toEqual([{ claim_status: "claimed" }]);
    });
  });
});
