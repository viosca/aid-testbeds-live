"use strict";

/**
 * Auto-Cards Autonomous NER & Context Injection Live Regression
 * Cascade: AID-Getopt Router -> Entity-Cards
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
    const routerSlot = resolveSlotSpec("getopt");
    const ecSlot = resolveSlotSpec("ec");

    console.log("==================================================================");
    console.log("  TESTBED: AUTONOMOUS CARD GENERATION & CONTEXT INJECTION");
    console.log("  Cascade: AID-Getopt Router -> Entity-Cards");
    console.log("==================================================================");

    await runSuite("Auto-Cards Autonomous NER Cascade", {
        cascade: {
            key: "autocards_ner",
            title: "[TEST] Autonomous NER & Context Injection",
            description: "Testing passive entity detection and cascade coexistence (viewPublished: false)",
            prompt: "The cold mountain wind howls across the snowy ridge.",
            slots: [routerSlot, ecSlot]
        }
    }, async ({ client, bed, adv, step }) => {
        console.log(`  Draft Adventure: ${adv.shortId} (Host Scenario: ${bed.hostId})`);

        await step("Upstream Router active alongside Entity-Cards", async () => {
            await sendAndExpect(client, adv, "/aid-getopt --diag", "AID-Getopt System Diagnostics");
        });

        await step("Initialize & tune Auto-Cards SysConfig", async () => {
            await sendTurn(client, adv.id, adv.shortId, "/ec");
            const configCard = await assertCard(
                client,
                adv.shortId,
                c => /^(?:Configure[\s\S]*)?Auto-Cards(?:\s*\[(?:ON|OFF|Disabled)\])?$/i.test((c.title || "").trim()),
                "Auto-Cards SysConfig card must exist"
            );
            const tunedValue = configCard.value
                .replace(/>\s*Minimum turns cooldown for new cards:\s*\d+/i, "> Minimum turns cooldown for new cards: 0")
                .replace(/>\s*Also detect titles from player inputs:\s*\S+/i, "> Also detect titles from player inputs: true")
                .replace(/>\s*Minimum turns age for title detection:\s*\d+/i, "> Minimum turns age for title detection: 2");
            await client.updateStoryCard(adv.shortId, configCard, { value: tunedValue });
        });

        await step("Passive NER detection & autonomous Story Card creation", async () => {
            await sendTurn(client, adv.id, adv.shortId, "You walk into the forge of Master Balin the dwarven weaponsmith.");
            await sendTurn(client, adv.id, adv.shortId, "Master Balin inspects your chipped broadsword with a deep scowl.");
            const turnRes = await sendTurn(client, adv.id, adv.shortId, "He strikes the glowing anvil with a heavy hammer.");

            const lastAction = (turnRes.actionWindow || []).slice(-1)[0]?.text || "";
            if (lastAction.includes('please select "continue"')) {
                await driveContinues(client, adv.id, adv.shortId);
            } else {
                const turn4 = await sendTurn(client, adv.id, adv.shortId, "Master Balin sets the red-hot iron into the quenching trough.");
                if ((turn4.actionWindow || []).slice(-1)[0]?.text.includes('please select "continue"')) {
                    await driveContinues(client, adv.id, adv.shortId);
                }
            }

            const balinCard = await assertCard(
                client,
                adv.shortId,
                c => (c.title || "").toLowerCase().includes("balin"),
                "Master Balin story card must be autonomously generated"
            );
            assert((balinCard.keys || "").includes("Balin"), "Card keys must contain 'Balin'");
            assert((balinCard.value || "").trim().length > 20, "Generated card value must be populated");
            assertNoLeak(balinCard.value || "", [/ENTITY_BEGIN/, /%SC_BEGIN_SENTINEL%/]);
        });

        await step("Triggered narrative turn & /ec -i lore verification", async () => {
            const { text } = await sendAndExpect(
                client,
                adv,
                "You ask Balin if the sword can be reforged before sunset.",
                t => t.trim().length > 10,
                { message: "Expected narrative output when triggering Balin card" }
            );
            assertNoLeak(text, [/ENTITY_BEGIN/, /%SC_BEGIN_SENTINEL%/, /\/ec\b/i]);

            await sendAndExpect(
                client,
                adv,
                "/ec -i",
                t => /Total Cards:\s*[1-9]/i.test(t) && /Lore:\s*[1-9]/i.test(t),
                { message: "Expected /ec -i to report generated Lore card" }
            );
        });

        console.log("\n  🎉 ALL AUTONOMOUS NER & CASCADE TESTS PASSED!");
    });
}

main().catch(err => {
    console.error("\n❌ Auto-Cards Regression Failure:", err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
