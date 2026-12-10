"use strict";

/**
 * Dual-Script Waterfall Deployment Mode Live Regression
 * Verifies sequential script execution across both deployment topologies:
 *   - Case 1: Built-in Host AID-Modules + Attached Entity-Cards
 *   - Case 3: Blank Host + Dual Attached Scripts (AID-Modules -> Entity-Cards)
 */

const path = require("path");
const {
    sendTurn,
    sendAndExpect,
    assertCard,
    runSuite
} = require("aid-testlib/live");
const { resolveSlotSpec, buildLocalHooks, getArgValue } = require("../slot-config");

const REPOS_ROOT = path.resolve(__dirname, "../../..");

function buildCase1HostHooks() {
    const amDir = getArgValue("--am-dir") || process.env.AID_SLOT_AM_DIR || path.join(REPOS_ROOT, "aid-modules");
    return buildLocalHooks("am", amDir);
}

async function runCase1(ecSlot) {
    console.log("\n==================================================================");
    console.log("  RUNNING CASE 1: Built-in Host AID-Modules + Attached Entity-Cards");
    console.log("==================================================================");

    await runSuite("Waterfall Case 1 (Built-in + Attached)", {
        cascade: {
            key: "waterfall_case1",
            title: "[TEST] Waterfall Case 1 Regression",
            description: "Case 1 Regression Scenario (viewPublished: false)",
            prompt: "The cold mountain wind howls through the valley.",
            hostHooks: buildCase1HostHooks(),
            slots: [ecSlot]
        }
    }, async ({ client, adv, step }) => {
        const advScripts = await client.getAdventureScripts(adv.shortId);
        console.log("  Adventure scripts:", advScripts.map(s => `${s.shortId} [builtIn=${s.builtIn}, enabled=${s.enabled}, localEnabled=${s.localEnabled}]`).join(", "));

        await step("Host interception (/aid-modules -v)", async () => {
            await sendAndExpect(client, adv, "/aid-modules -v", /Active AI Dungeon Modules/i, { window: 2 });
        });

        await step("Downstream attached card initialization (/ec)", async () => {
            await sendTurn(client, adv.id, adv.shortId, "/ec");
            await sendTurn(client, adv.id, adv.shortId, `/ec -loc "Oakhaven Post" / {A secluded timber outpost}`);
            await assertCard(
                client,
                adv.shortId,
                c => (c.title || "").includes("Auto-Cards") || (c.title || "").includes("Entity Cards"),
                "Case 1 Failed: Entity-Cards failed to generate configuration story cards"
            );
        });

        await step("Clean narrative passthrough", async () => {
            await sendAndExpect(
                client,
                adv,
                "You walk toward the entrance in the snow.",
                t => t.trim().length > 2,
                { message: "Case 1 Failed: Story narrative produced no LLM output" }
            );
        });
    });
}

async function runCase3(amSlot, ecSlot) {
    console.log("\n==================================================================");
    console.log("  RUNNING CASE 3: Blank Host + Dual Attached Scripts");
    console.log("==================================================================");

    await runSuite("Waterfall Case 3 (Blank Host + Dual Attached)", {
        cascade: {
            key: "waterfall_case3",
            title: "[TEST] Waterfall Case 3 Regression",
            description: "Case 3 Regression Scenario (viewPublished: false)",
            prompt: "The alpine wind sweeps over the snowfields.",
            slots: [amSlot, ecSlot]
        }
    }, async ({ client, adv, step }) => {
        await step("Attached Slot 1 interception (/aid-modules -v)", async () => {
            await sendAndExpect(client, adv, "/aid-modules -v", /Active AI Dungeon Modules/i, { window: 2 });
        });

        await step("Cross-script routing (/ec)", async () => {
            await sendTurn(client, adv.id, adv.shortId, "/ec");
            await sendTurn(client, adv.id, adv.shortId, `/ec -loc "Pinecrest Inn" / {A warm alpine lodge}`);
            await assertCard(
                client,
                adv.shortId,
                c => (c.title || "").includes("Auto-Cards") || (c.title || "").includes("Entity Cards"),
                "Case 3 Failed: Entity-Cards failed to generate configuration story cards"
            );
        });

        await step("Clean narrative passthrough across dual attached scripts", async () => {
            await sendAndExpect(
                client,
                adv,
                "You open the wooden door and step inside.",
                t => t.trim().length > 2,
                { message: "Case 3 Failed: Story narrative produced no LLM output" }
            );
        });
    });
}

async function main() {
    const amSlot = resolveSlotSpec("am");
    const ecSlot = resolveSlotSpec("ec");
    await runCase1(ecSlot);
    await runCase3(amSlot, ecSlot);
    console.log("\n  🎉 ALL WATERFALL REGRESSION TESTS PASSED (CASE 1 & CASE 3)");
}

main().catch(err => {
    console.error("\n❌ Waterfall Regression Failure:", err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
