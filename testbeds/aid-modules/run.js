/**
 * AID-Testbeds-Live: Pre-Publish Live Regression for AID-Modules (AM)
 *
 * Tests the local built C:/git/aid-modules/library-aid-modules.js in an
 * unpublished draft scenario (viewPublished: false) without publishing.
 */

const assert = require("assert");
const path = require("path");
const { AIDClient } = require("aid-connector");
const { sendTurn, createDraftTestbed, cleanupDraftTestbed } = require("../../shared/runner-utils");

const AM_ROOT = path.resolve(__dirname, "../../../aid-modules");

async function main() {
    const client = new AIDClient();
    console.log("==================================================================");
    console.log("  PRE-PUBLISH REGRESSION: AID-Modules (Live Draft)");
    console.log("==================================================================");

    const bed = await createDraftTestbed(client, {
        title: "[DRAFT-TEST] AID-Modules Pre-Publish Regression",
        prompt: "You stand at the edge of a quiet cobblestone square at dawn.",
        libPath: path.join(AM_ROOT, "library-aid-modules.js"),
        inputPath: path.join(AM_ROOT, "src/input.js"),
        contextPath: path.join(AM_ROOT, "src/context.js"),
        outputPath: path.join(AM_ROOT, "src/output.js")
    });

    try {
        const { adv } = bed;
        console.log(`  Draft Adventure: ${adv.shortId}`);

        let res = await sendTurn(client, adv.id, adv.shortId, "/aid-modules -v");
        let last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(/aid-modules/i.test(last), `Expected /aid-modules -v output, got: ${last}`);

        res = await sendTurn(client, adv.id, adv.shortId, "/aid-modules -d");
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(/cscp|aid-modules/i.test(last), `Expected /aid-modules -d diagnostics, got: ${last}`);

        res = await sendTurn(client, adv.id, adv.shortId, "/aid-modules -h");
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(/aid-modules|\/aid-modules/i.test(last), `Expected /aid-modules -h output, got: ${last}`);

        res = await sendTurn(client, adv.id, adv.shortId, "", "continue");
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(last.trim().length > 0 && !last.includes("/aid-modules"), `Expected clean story prose, got: ${last}`);

        const cards = await client.getStoryCards(adv.shortId);
        const sysCard = cards.find(c => c.type === "SysConfig" || /CSCP|AID-Modules/i.test(c.title || ""));
        assert(sysCard, "Expected AID-Modules CSCP SysConfig card on adventure");

        console.log("\n  ✔ AID-Modules pre-publish regression PASSED!");
    } finally {
        await cleanupDraftTestbed(client, bed);
    }
}

main().catch(err => {
    console.error("\n  ✖ AID-Modules regression FAILED:", err);
    process.exit(1);
});
