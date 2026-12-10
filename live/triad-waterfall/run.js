"use strict";

/**
 * Triad Multi-Script Waterfall Live Regression
 * Cascade: AID-Getopt Router -> Entity-Cards -> Inner Entity
 *
 * Configurable slots via CLI/env (see ../slot-config.js):
 *   --mut=ec | --ec-local | --all-local | --<slot>-scenario=<shortId>
 */

const assert = require("assert");
const {
    sendTurn,
    driveContinues,
    sendAndExpect,
    runSuite
} = require("aid-testlib/live");
const { resolveSlotSpec } = require("../slot-config");

async function main() {
    const routerSlot = resolveSlotSpec("getopt");
    const ecSlot = resolveSlotSpec("ec");
    const ieSlot = resolveSlotSpec("ie");

    console.log("==================================================================");
    console.log("  TESTBED: TRIAD MULTI-SCRIPT WATERFALL REGRESSION");
    console.log("  Cascade: AID-Getopt -> Entity-Cards -> Inner Entity");
    console.log("==================================================================");

    await runSuite("Triad Waterfall (Getopt -> EC -> IE)", {
        cascade: {
            key: "triad_waterfall",
            title: "[TEST] Triad Waterfall: Router + EC + Inner Entity",
            description: "Automated regression testbed for 3-script cascade (viewPublished: false)",
            prompt: "The cold mountain wind howls across the snowy ridge near the dwarven forge.",
            slots: [routerSlot, ecSlot, ieSlot]
        }
    }, async ({ client, bed, adv, step }) => {
        console.log(`  Draft Adventure: ${adv.shortId} (Host Scenario: ${bed.hostId})`);
        for (const s of bed.slots) {
            console.log(`    Slot ${s.index + 1} [${s.type}]: ${s.key} -> ${s.shortId}`);
        }

        await step("Upstream router interception (/aid-getopt --diag, /aid-modules, /help)", async () => {
            await sendAndExpect(
                client,
                adv,
                "/aid-getopt --diag",
                "AID-Getopt System Diagnostics",
                { message: "Script 1 must intercept /aid-getopt --diag and halt before downstream scripts" }
            );
            await sendAndExpect(
                client,
                adv,
                "/aid-modules",
                text => text.includes("Module") || text.includes("AID-Getopt"),
                { message: "Script 1 must intercept /aid-modules cleanly" }
            );
            await sendAndExpect(
                client,
                adv,
                "/help",
                "ADVENTURE COMMAND DIRECTORY",
                { message: "Script 1 must render the master /help directory" }
            );
        });

        await step("Downstream command passthrough to Script 2 (/ec)", async () => {
            await sendTurn(client, adv.id, adv.shortId, "/ec");
            const { text } = await sendAndExpect(
                client,
                adv,
                '/ec -loc "Mountain Forge" / {A blazing dwarven weaponsmith forge}',
                t => t.includes("Mountain Forge") && t.includes("Success"),
                { window: 2, message: "Script 2 must receive /ec command passed down from Script 1" }
            );
            if (text.includes('please select "continue"')) {
                await driveContinues(client, adv.id, adv.shortId, 8);
            }
        });

        await step("Downstream command passthrough to Script 3 (/ie)", async () => {
            await sendAndExpect(
                client,
                adv,
                "/ie -v",
                "/IE version -> Inner Entity",
                { window: 2, message: "Script 3 must receive /ie -v passed down from Scripts 1 and 2" }
            );
            const diagTurn = await sendTurn(client, adv.id, adv.shortId, "/ie -i");
            const ieDiagText = (diagTurn.actionWindow || []).slice(-2).map(a => a.text || "").join("\n");
            const ieDiagMsg = diagTurn.gameState?.message || "";
            assert(
                ieDiagText.includes("/IE info -> Inner Entity Diagnostics:") ||
                ieDiagMsg.includes("/IE info -> Inner Entity Diagnostics:"),
                "Script 3 must output cognitive engine diagnostics for /ie -i"
            );
        });

        await step("Story card coexistence & NPC/NER configuration", async () => {
            const cards = await client.getStoryCards(adv.shortId);
            const hasAC = cards.some(c => c.title.includes("Auto-Cards") || c.title.includes("Entity Cards"));
            const hasIS = cards.some(c => c.title.includes("Inner Self") || c.title.includes("Inner Entity"));
            assert(hasAC, "Configure Auto-Cards or Configure Entity Cards must exist");
            assert(hasIS, "Configure Inner Self / Inner Entity card must exist");

            const innerCard = cards.find(c => /^(?:Configure[\s\S]*)?(?:Inner Self|Inner Entity)(?:\s*\[(?:ON|OFF|Disabled)\])?$/i.test((c.title || "").trim()));
            if (innerCard) {
                let updatedNotes = innerCard.description || "";
                if (!updatedNotes.includes("Balin")) {
                    updatedNotes = (updatedNotes.trim() + "\nBalin").trim();
                }
                await client.updateStoryCard(adv.shortId, innerCard, { description: updatedNotes });
            }

            const configCard = cards.find(c => /^(?:Configure[\s\S]*)?Auto-Cards(?:\s*\[(?:ON|OFF|Disabled)\])?$/i.test((c.title || "").trim()));
            if (configCard) {
                const tunedValue = configCard.value
                    .replace(/>\s*Minimum turns cooldown for new cards:\s*\d+/i, "> Minimum turns cooldown for new cards: 0")
                    .replace(/>\s*Also detect titles from player inputs:\s*\S+/i, "> Also detect titles from player inputs: true")
                    .replace(/>\s*Minimum turns age for title detection:\s*\d+/i, "> Minimum turns age for title detection: 1");
                await client.updateStoryCard(adv.shortId, configCard, { value: tunedValue });
            }
        });

        await step("Natural narrative & Triad coexistence check", async () => {
            await sendTurn(client, adv.id, adv.shortId, "You step inside the warmth of the forge and greet Master Balin the dwarven weaponsmith.");
            await sendTurn(client, adv.id, adv.shortId, "Balin wipes sweat from his brow and looks at your broken blade.");
            const { text } = await sendAndExpect(
                client,
                adv,
                "You ask Balin how much gold it will take to reforge the sword.",
                t => t.trim().length > 10,
                { message: "Expected narrative output from Balin interaction" }
            );
            assert(!/ENTITY_BEGIN|%SC_BEGIN_SENTINEL%|\/(?:ec|ie|aid-getopt)\b/i.test(text), `Unexpected marker leak: ${text}`);

            await sendAndExpect(
                client,
                adv,
                "/ie -i",
                /Inner Entity Diagnostics/i,
                { window: 2, message: "Script 3 must remain responsive after narrative turns" }
            );
        });

        console.log("\n  🎉 ALL TRIAD WATERFALL REGRESSION TESTS PASSED!");
    });
}

main().catch(err => {
    console.error("\n❌ Triad Regression Test Failure:", err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
