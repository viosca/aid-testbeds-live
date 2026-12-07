/**
 * AID-Testbeds-Live: Pre-Publish Live Regression for AID-Modules (AM)
 *
 * Tests the local built C:/git/aid-modules/library-aid-modules.js in a
 * persistent unpublished [TEST-Regression] draft scenario (viewPublished: false),
 * keeping only the latest adventure unless --keep is passed.
 */

const assert = require("assert");
const path = require("path");
const { AIDClient } = require("aid-connector");
const {
    REGRESSION_PROMPT,
    getRepoBuildMeta,
    sendTurn,
    createDraftTestbed,
    createTestRecorder
} = require("../../shared/runner-utils");

const AM_ROOT = path.resolve(__dirname, "../../../aid-modules");

async function main() {
    const client = new AIDClient();
    const libPath = path.join(AM_ROOT, "library-aid-modules.js");
    const meta = getRepoBuildMeta(AM_ROOT, libPath);
    const rec = createTestRecorder("AID-Modules (AM)", meta);

    console.log("==================================================================");
    console.log("  PRE-PUBLISH REGRESSION: AID-Modules (Live Draft)");
    console.log("==================================================================");

    const bed = await createDraftTestbed(client, {
        key: "am",
        title: "[TEST-Regression] AID-Modules",
        prompt: REGRESSION_PROMPT,
        libPath,
        inputPath: path.join(AM_ROOT, "src/input.js"),
        contextPath: path.join(AM_ROOT, "src/context.js"),
        outputPath: path.join(AM_ROOT, "src/output.js")
    });

    let passed = false;
    let currentStep = "init";
    try {
        const { adv } = bed;
        console.log(`  Draft Adventure: ${adv.shortId} (Scenario: ${bed.hostId})`);

        currentStep = "/aid-modules -v";
        let res = await sendTurn(client, adv.id, adv.shortId, "/aid-modules -v");
        let last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(/aid-modules/i.test(last), `Expected /aid-modules -v output, got: ${last}`);
        const verLine = last.split("\n").find(l => /aid-modules\s+v/i.test(l));
        if (verLine) meta.runtimeVersion = verLine.replace(/^•\s*/, "").trim();
        rec.pass(currentStep);

        currentStep = "/aid-modules -d";
        res = await sendTurn(client, adv.id, adv.shortId, "/aid-modules -d");
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(/cscp|aid-modules/i.test(last), `Expected /aid-modules -d diagnostics, got: ${last}`);
        rec.pass(currentStep);

        currentStep = "/aid-modules -h";
        res = await sendTurn(client, adv.id, adv.shortId, "/aid-modules -h");
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(/aid-modules|\/aid-modules/i.test(last), `Expected /aid-modules -h output, got: ${last}`);
        rec.pass(currentStep);

        currentStep = "continue prose passthrough";
        res = await sendTurn(client, adv.id, adv.shortId, "", "continue");
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(last.trim().length > 0 && !last.includes("/aid-modules"), `Expected clean story prose, got: ${last}`);
        rec.pass(currentStep);

        currentStep = "CSCP SysConfig card present";
        const cards = await client.getStoryCards(adv.shortId);
        const sysCard = cards.find(c => c.type === "SysConfig" || /CSCP|AID-Modules/i.test(c.title || ""));
        assert(sysCard, "Expected AID-Modules CSCP SysConfig card on adventure");
        rec.pass(currentStep);

        passed = true;
        console.log("\n  ✔ AID-Modules pre-publish regression PASSED!");
    } catch (err) {
        rec.fail(currentStep, err);
        throw err;
    } finally {
        await rec.writeResultsCard(client, bed.adv?.shortId, passed);
    }
}

main().catch(err => {
    console.error("\n  ✖ AID-Modules regression FAILED:", err);
    process.exit(1);
});
