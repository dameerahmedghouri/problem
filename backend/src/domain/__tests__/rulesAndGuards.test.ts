import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  RULES,
  getWarrantyExpiryDate,
  canTransitionBooking,
  canTransitionWarrantyClaim,
} from "../rules/rules";
import { getMaxSlotsFromStats } from "../slots/slots.service";

describe("Phase 0-4 Business Rules & State Guards", () => {
  it("keeps warranty expiry immutable even when a later timestamp exists", () => {
    const completedAt = new Date("2026-12-11T10:00:00.000Z");
    const expiry = getWarrantyExpiryDate(completedAt, 24);
    assert.equal(expiry.toISOString(), "2026-12-12T10:00:00.000Z");

    const laterUpdate = new Date("2026-12-11T18:00:00.000Z");
    assert.ok(laterUpdate.getTime() < expiry.getTime());
    assert.equal(getWarrantyExpiryDate(completedAt, 24).getTime(), expiry.getTime());
  });

  it("enforces valid booking transitions and blocks invalid roles or states", () => {
    const cases: Array<
      [
        "PENDING" | "ACCEPTED" | "ON_THE_WAY" | "IN_PROGRESS" | "COMPLETED",
        "accept" | "on_the_way" | "start" | "complete" | "cancel",
        "customer" | "worker",
        boolean
      ]
    > = [
      ["PENDING", "accept", "worker", true],
      ["PENDING", "accept", "customer", false],
      ["PENDING", "start", "worker", false],
      ["ACCEPTED", "on_the_way", "worker", true],
      ["ACCEPTED", "start", "worker", true],
      ["IN_PROGRESS", "complete", "worker", true],
      ["COMPLETED", "cancel", "customer", false],
      ["ON_THE_WAY", "cancel", "customer", true],
    ];

    for (const [status, action, role, expectedAllowed] of cases) {
      assert.equal(canTransitionBooking(status, action, role).allowed, expectedAllowed);
    }
  });

  it("blocks warranty actions on unclaimed bookings and enforces expiry + claim cap", () => {
    const completedAt = new Date("2026-12-11T08:00:00.000Z");
    const endsAt = getWarrantyExpiryDate(completedAt, 24).getTime();

    assert.deepEqual(
      canTransitionWarrantyClaim({
        bookingStatus: "COMPLETED",
        currentClaimStatus: "NONE",
        action: "resolve",
        actorRole: "worker",
        nowMs: completedAt.getTime() + 60_000,
        warrantyEndsAtMs: endsAt,
        warrantyHours: 24,
      }),
      { allowed: false, code: "INVALID_WARRANTY_STATE" }
    );

    assert.deepEqual(
      canTransitionWarrantyClaim({
        bookingStatus: "COMPLETED",
        currentClaimStatus: "NONE",
        action: "claim",
        actorRole: "customer",
        nowMs: completedAt.getTime() + 3600_000,
        warrantyEndsAtMs: endsAt,
        warrantyHours: 24,
        claimsUsed: 0,
      }),
      { allowed: true }
    );

    assert.deepEqual(
      canTransitionWarrantyClaim({
        bookingStatus: "COMPLETED",
        currentClaimStatus: "NONE",
        action: "claim",
        actorRole: "customer",
        nowMs: endsAt + 1000,
        warrantyEndsAtMs: endsAt,
        warrantyHours: 24,
        claimsUsed: 0,
      }),
      { allowed: false, code: "WARRANTY_EXPIRED" }
    );

    assert.deepEqual(
      canTransitionWarrantyClaim({
        bookingStatus: "COMPLETED",
        currentClaimStatus: "NONE",
        action: "claim",
        actorRole: "customer",
        nowMs: completedAt.getTime() + 3600_000,
        warrantyEndsAtMs: endsAt,
        warrantyHours: 24,
        claimsUsed: RULES.warranty.claimCap,
      }),
      { allowed: false, code: "CLAIM_CAP_REACHED" }
    );
  });

  it("computes slot tiers and late downgrade properly", () => {
    assert.deepEqual(
      getMaxSlotsFromStats({ completedCount: 0, reliability: 100, lateCount30d: 0 }),
      { tier: "NEW", maxSlots: 2 }
    );
    assert.deepEqual(
      getMaxSlotsFromStats({ completedCount: 12, reliability: 85, lateCount30d: 0 }),
      { tier: "STANDARD", maxSlots: 3 }
    );
    assert.deepEqual(
      getMaxSlotsFromStats({
        completedCount: 12,
        reliability: 85,
        lateCount30d: RULES.slots.downgradeAtLateCount30d,
      }),
      { tier: "STANDARD", maxSlots: 2 }
    );
  });
});
