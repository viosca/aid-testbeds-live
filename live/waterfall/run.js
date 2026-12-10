"use strict";

/**
 * Dual-Script Waterfall Deployment Mode Live Regression
 * Verifies sequential script execution across both deployment topologies:
 *   - Case 1: Built-in Host Router (AID-Modules + Getopt) + Attached Entity-Cards
 *   - Case 3: Blank Host + Dual Attached Scripts (AID-Getopt -> Entity-Cards)
 */

const fs = require("fs");
const path = require("path");
const assert = require("assert");
const {
    sendTurn,
    sendAndExpect,
    assertCard,
    runSuite
} = require("aid-testlib/live");
const { resolveSlotSpec } = require("../slot-config");

const REPOS_ROOT = path.resolve(__dirname, "../..");

function buildCase1HostHooks() {
    const amDir = process.env.AID_SLOT_AM_DIR || path.join(REPOS_ROOT, "aid-modules");
    const getoptDir = process.env.AID_SLOT_GETOPT_DIR || path.join(REPOS_ROOT, "aid-getopt");

    const modLib = fs.readFileSync(path.join(amDir, "library-aid-modules.js"), "utf8");
    let getoptLib = fs.readFileSync(path.join(getoptDir, "examples/library-sandbox.js"), "utf8");
    const splitStart = getoptLib.indexOf("// Command 1: /roll");
    const splitEnd = getoptLib.indexOf("// Command 4: /help");
    if (splitStart !== -1 && splitEnd !== -1) {
        getoptLib = getoptLib.slice(0, splitStart) + getoptLib.slice(splitEnd);
    }

    const glueCode = `
if (typeof globalThis !== "undefined" && globalThis.AID) {
    if (globalThis.AID_MODULES) {
        for (const [key, rawRec] of Object.entries(globalThis.AID_MODULES)) {
            if (rawRec && typeof rawRec === "object" && !globalThis.AID.has(key)) {
                globalThis.AID.register(rawRec);
            }
        }
    }
    if (typeof globalThis.AID.slashCommand === "function" && typeof app !== "undefined") {
        globalThis.AID.slashCommand(app);
    }
}
`;

    return {
        sharedLibrary: { code: [modLib, getoptLib, glueCode].join("\n") },
        onInput: { code: `const modifier = (text) => {\n    if (typeof GetoptSandbox === "function") {\n        text = GetoptSandbox("input", text);\n    }\n    return { text };\n};\nmodifier(text);` },
        onModelContext: { code: `const modifier = (text) => {\n    if (typeof GetoptSandbox === "function") {\n        [text, stop] = GetoptSandbox("context", text, stop);\n    }\n    return { text, stop };\n};\nmodifier(text);` },
        onOutput: { code: `const modifier = (text) => {\n    if (typeof GetoptSandbox === "function") {\n        text = GetoptSandbox("output", text);\n    }\n    return { text };\n};\nmodifier(text);` }
    };
}

async function runCase1(ecSlot) {
    console.log("\n==================================================================");
    console.log("  RUNNING CASE 1: Built-in Host Router + Attached Entity-Cards");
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
        await step("Upstream router interception (/aid-getopt --diag)", async () => {
            await sendAndExpect(client, adv, "/aid-getopt --diag", "AID-Getopt System Diagnostics");
        });

        await step("Downstream card initialization (/ec)", async () => {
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

async function runCase3(routerSlot, ecSlot) {
    console.log("\n==================================================================");
    console.log("  RUNNING CASE 3: Blank Host + Dual Attached Scripts");
    console.log("==================================================================");

    await runSuite("Waterfall Case 3 (Blank Host + Dual Attached)", {
        cascade: {
            key: "waterfall_case3",
            title: "[TEST] Waterfall Case 3 Regression",
            description: "Case 3 Regression Scenario (viewPublished: false)",
            prompt: "The alpine wind sweeps over the snowfields.",
            slots: [routerSlot, ecSlot]
        }
    }, async ({ client, adv, step }) => {
        await step("Upstream attached router interception (/aid-getopt --diag)", async () => {
            await sendAndExpect(client, adv, "/aid-getopt --diag", "AID-Getopt System Diagnostics");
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
    const routerSlot = resolveSlotSpec("getopt");
    const ecSlot = resolveSlotSpec("ec");
    await runCase1(ecSlot);
    await runCase3(routerSlot, ecSlot);
    console.log("\n  🎉 ALL WATERFALL REGRESSION TESTS PASSED (CASE 1 & CASE 3)");
}

main().catch(err => {
    console.error("\n❌ Waterfall Regression Failure:", err.message);
    if (err.stack) console.error(err.stack);
    process.exit(1);
});
