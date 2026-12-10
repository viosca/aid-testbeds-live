"use strict";

/**
 * CSCP 4-Slot Grand Waterfall Live Regression
 * Cascade: AID-Modules -> AID-Getopt -> Entity-Cards -> Inner-Entity (minds-only)
 */

const assert = require("assert");
const {
    sendTurn,
    sendAndExpect,
    assertCard,
    runSuite
} = require("aid-testlib/live");
const { resolveSlotSpec } = require("../slot-config");

async function main() {
    const amSlot = resolveSlotSpec("am");
    const getoptSlot = resolveSlotSpec("getopt");
    const ecSlot = resolveSlotSpec("ec");
    const ieSlot = resolveSlotSpec("ie", { ieVariant: "minds-only" });

    console.log("==================================================================");
    console.log("  🚀 TESTBED: CSCP 4-SLOT GRAND WATERFALL (LIVE QUICKJS)");
    console.log("  Cascade: AID-Modules -> AID-Getopt -> Entity-Cards -> Inner-Entity");
    console.log("==================================================================");

    await runSuite("CSCP 4-Slot Grand Waterfall", {
        cascade: {
            key: "cscp_grand_waterfall",
            title: "[TEST] CSCP 4-Slot Grand Waterfall",
            description: "Automated regression testbed for CSCP 4-slot cascade (viewPublished: false)",
            prompt: "The cold mountain wind howls across the snowy ridge near the dwarven forge.",
            slots: [amSlot, getoptSlot, ecSlot, ieSlot]
        }
    }, async ({ client, bed, adv, step }) => {
        console.log(`  Draft Adventure: ${adv.shortId} (Host Scenario: ${bed.hostId})`);
        for (const s of bed.slots) {
            console.log(`    Slot ${s.index + 1} [${s.type}]: ${s.key} -> ${s.shortId}`);
        }

        await step("Slot 1: /aid-modules -v", async () => {
            await sendAndExpect(
                client,
                adv,
                "/aid-modules -v",
                t => t.includes("aid-modules") || t.includes("Active AI Dungeon Modules"),
                { window: 2, message: "Step 1 Failed: AID-Modules output missing" }
            );
        });

        await step("Slot 2: /help & /aid-getopt --diag", async () => {
            await sendTurn(client, adv.id, adv.shortId, "/help");
            await sendTurn(client, adv.id, adv.shortId, "/aid-getopt --diag");
        });

        await step("Slot 3: /ec -v via waterfall", async () => {
            await sendAndExpect(
                client,
                adv,
                "/ec -v",
                t => t.includes("/EC version") || t.includes("EntityCards") || t.includes("Entity Cards"),
                { window: 2, message: "Step 3 Failed: EC version missing" }
            );
        });

        await step("Slot 4: /ie -v via waterfall", async () => {
            await sendAndExpect(
                client,
                adv,
                "/ie -v",
                t => t.includes("/IE version") || t.includes("Inner Entity") || t.includes("minds-only"),
                { window: 2, message: "Step 4 Failed: IE version missing" }
            );
        });

        await step("Narrative turn & CSCP 16-VS DLL carrier verification", async () => {
            await sendAndExpect(
                client,
                adv,
                "A travelling scholar named Thorin arrives at the gate, seeking shelter.",
                t => t.trim().length > 2,
                { window: 2, message: "Step 5 Failed: Story prose missing" }
            );

            const carrierCard = await assertCard(
                client,
                adv.shortId,
                c => (c.title || "").includes("System Modules"),
                "Carrier 'System Modules' card was not created"
            );
            assert((carrierCard.keys || "").includes("\u200D\uFE00\u200D"), "Carrier card missing 16-VS DLL stamp");
        });

        console.log("\n  🎉 ALL CSCP 4-SLOT GRAND WATERFALL LIVE TESTS PASSED!");
    });
}

main().catch(err => {
    console.error("\n❌ CSCP Grand Waterfall Failure:", err);
    process.exit(1);
});
