"use strict";

/**
 * Triad Multi-Script Waterfall Live Regression
 * Cascade: AID-Modules -> Entity-Cards -> Inner Entity
 * (aid-getopt is compiled into each script via scripts/build.js)
 *
 * Configurable slots via CLI/env (see ../slot-config.js):
 *   --mut=ec | --ec-local | --all-local | --<slot>-scenario=<shortId>
 */

const assert = require("assert");
const {
    sendTurn,
    driveContinues,
    sendAndExpect,
    assertCard,
    assertNoLeak,
    runSuite
} = require("aid-testlib/live");
const { resolveSlotSpec } = require("../slot-config");

async function main() {
    const amSlot = resolveSlotSpec("am");
    const ecSlot = resolveSlotSpec("ec");
    const ieSlot = resolveSlotSpec("ie");

    console.log("==================================================================");
    console.log("  TESTBED: TRIAD MULTI-SCRIPT WATERFALL REGRESSION");
    console.log("  Cascade: AID-Modules -> Entity-Cards -> Inner Entity");
    console.log("==================================================================");

    await runSuite("Triad Waterfall (AM -> EC -> IE)", {
        cascade: {
            key: "triad_waterfall",
            title: "[TEST] Triad Waterfall: AM + EC + Inner Entity",
            description: "Automated regression testbed for 3-script cascade (viewPublished: false)",
            prompt: "The cold mountain wind howls across the snowy ridge near the dwarven forge.",
            slots: [amSlot, ecSlot, ieSlot]
        }
    }, async ({ client, bed, adv, step }) => {
        console.log(`  Draft Adventure: ${adv.shortId} (Host Scenario: ${bed.hostId})`);
        for (const s of bed.slots) {
            console.log(`    Slot ${s.index + 1} [${s.type}]: ${s.key} -> ${s.shortId}`);
        }

        await step("Slot 1: AID-Modules interception (/aid-modules -v, -d)", async () => {
            await sendAndExpect(
                client,
                adv,
                "/aid-modules -v",
                t => /aid-modules/i.test(t),
                { window: 2, message: "Slot 1 must handle /aid-modules -v" }
            );
            await sendAndExpect(
                client,
                adv,
                "/aid-modules -d",
                t => /cscp|aid-modules/i.test(t),
                { window: 2, message: "Slot 1 must handle /aid-modules -d" }
            );
        });

        await step("Slot 2: Downstream command passthrough (/ec)", async () => {
            await sendTurn(client, adv.id, adv.shortId, "/ec");
            const { text } = await sendAndExpect(
                client,
                adv,
                '/ec -loc "Mountain Forge" / {A blazing dwarven weaponsmith forge}',
                t => t.includes("Mountain Forge") && t.includes("Success"),
                { window: 2, message: "Slot 2 must receive /ec command passed down from Slot 1" }
            );
            if (text.includes('please select "continue"')) {
                await driveContinues(client, adv.id, adv.shortId, 8);
            }
        });

        await step("Slot 3: Downstream command passthrough (/ie)", async () => {
            await sendAndExpect(
                client,
                adv,
                "/ie -v",
                "/IE version -> Inner Entity",
                { window: 2, message: "Slot 3 must receive /ie -v passed down from Slots 1 and 2" }
            );
            await sendAndExpect(
                client,
                adv,
                "/ie -i",
                /Inner Entity Diagnostics/i,
                { window: 2, message: "Slot 3 must output cognitive engine diagnostics for /ie -i" }
            );
        });

        await step("Story card coexistence & NPC/NER configuration", async () => {
            await assertCard(client, adv.shortId, c => /System Modules/i.test(c.title || ""), "Expected System Modules card");
            await assertCard(client, adv.shortId, c => /Auto-Cards|Entity Cards/i.test(c.title || ""), "Expected Auto-Cards / Entity Cards card");
            const innerCard = await assertCard(
                client,
                adv.shortId,
                c => /Inner Self|Inner Entity/i.test(c.title || ""),
                "Expected Inner Entity / Inner Self card"
            );

            let updatedNotes = innerCard.description || "";
            if (!updatedNotes.includes("Balin")) {
                updatedNotes = (updatedNotes.trim() + "\nBalin").trim();
            }
            await client.updateStoryCard(adv.shortId, innerCard, { description: updatedNotes });

            const cards = await client.getStoryCards(adv.shortId);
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
            assertNoLeak(text, [/ENTITY_BEGIN/, /%SC_BEGIN_SENTINEL%/, /\/(?:ec|ie|aid-modules)\b/i]);

            await sendAndExpect(
                client,
                adv,
                "/ie -i",
                /Inner Entity Diagnostics/i,
                { window: 2, message: "Slot 3 must remain responsive after narrative turns" }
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
