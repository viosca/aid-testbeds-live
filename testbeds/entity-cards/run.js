/**
 * AID-Testbeds-Live: Pre-Publish Live Regression for Entity-Cards (EC)
 *
 * Tests the local built C:/git/Entity-Cards/src/library.js in a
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
    driveContinues,
    createDraftTestbed,
    createTestRecorder
} = require("../../shared/runner-utils");

const EC_ROOT = path.resolve(__dirname, "../../../Entity-Cards");

async function main() {
    const client = new AIDClient();
    const libPath = path.join(EC_ROOT, "src/library.js");
    const meta = getRepoBuildMeta(EC_ROOT, libPath);
    const rec = createTestRecorder("Entity-Cards (EC)", meta);

    console.log("==================================================================");
    console.log("  PRE-PUBLISH REGRESSION: Entity-Cards (Live Draft)");
    console.log("==================================================================");

    const bed = await createDraftTestbed(client, {
        key: "ec",
        title: "[TEST-Regression] Entity-Cards",
        prompt: REGRESSION_PROMPT,
        libPath,
        inputPath: path.join(EC_ROOT, "src/input.js"),
        contextPath: path.join(EC_ROOT, "src/context.js"),
        outputPath: path.join(EC_ROOT, "src/output.js")
    });

    let passed = false;
    let currentStep = "init";
    try {
        const { adv } = bed;
        console.log(`  Draft Adventure: ${adv.shortId} (Scenario: ${bed.hostId})`);

        currentStep = "/ec -v";
        let res = await sendTurn(client, adv.id, adv.shortId, "/ec -v");
        let last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(/Entity[- ]Cards|Ver\./i.test(last), `Expected /ec -v version output, got: ${last}`);
        meta.runtimeVersion = last.replace(/^\/EC version ->\s*/i, "").trim();
        rec.pass(currentStep);

        currentStep = "/ec -h";
        res = await sendTurn(client, adv.id, adv.shortId, "/ec -h");
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(last.includes("/ec"), `Expected /ec -h help output, got: ${last}`);
        rec.pass(currentStep);

        currentStep = "/ec -i (Do-mode -you alias)";
        res = await sendTurn(client, adv.id, adv.shortId, "/ec -i");
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(/Entity[- ]Cards|Diagnostics|Mode/i.test(last), `Expected /ec -i diagnostics, got: ${last}`);
        rec.pass(currentStep);

        currentStep = "/ec -s (scan rich opening prompt)";
        res = await sendTurn(client, adv.id, adv.shortId, "/ec -s");
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(/scan/i.test(last), `Expected /ec -s scan output, got: ${last}`);
        rec.pass(currentStep);

        currentStep = '/ec "Elena" -p (live Person card gen)';
        res = await sendTurn(client, adv.id, adv.shortId, '/ec "Elena" -p');
        await driveContinues(client, adv.id, adv.shortId, 6);
        let cards = await client.getStoryCards(adv.shortId);
        const cfgCard = cards.find(c => /Configure[\s\S]*(?:Auto-Cards|Entity\s*Cards)|^Entity\s*Cards/i.test(c.title || ""));
        assert(cfgCard, `Expected Configure Auto-Cards / Entity Cards card, found: ${cards.map(c => JSON.stringify(c.title)).join(", ")}`);
        let elenaCard = cards.find(c => /^Elena$/i.test((c.title || "").trim()));
        assert(elenaCard, `Expected generated 'Elena' Story Card, found: ${cards.map(c => c.title).join(", ")}`);
        assert(!/ENTITY_BEGIN|>>>|<<</.test(elenaCard.value || ""), `Sentinel/marker leaked into Elena card: ${elenaCard.value}`);
        rec.pass(currentStep);

        currentStep = "post-generation continue cleanliness";
        res = await sendTurn(client, adv.id, adv.shortId, "", "continue");
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(!/>>>|<<<|ENTITY_BEGIN|\/ec\b/i.test(last), `Post-generation prose leaked EC markers: ${last}`);
        rec.pass(currentStep);

        currentStep = '/ec "Valdor" -loc + /ec --abort';
        res = await sendTurn(client, adv.id, adv.shortId, '/ec "Valdor" -loc');
        res = await sendTurn(client, adv.id, adv.shortId, "/ec --abort");
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(/abort/i.test(last), `Expected abort confirmation, got: ${last}`);
        cards = await client.getStoryCards(adv.shortId);
        assert(!cards.find(c => /^Valdor$/i.test((c.title || "").trim())), "Aborted 'Valdor' card should not have been created");
        rec.pass(currentStep);

        currentStep = '/ec -r "Elena" (redoCard)';
        res = await sendTurn(client, adv.id, adv.shortId, '/ec -r "Elena"');
        await driveContinues(client, adv.id, adv.shortId, 6);
        cards = await client.getStoryCards(adv.shortId);
        elenaCard = cards.find(c => /^Elena$/i.test((c.title || "").trim()));
        assert(elenaCard && (elenaCard.value || "").trim().length > 10, "Expected Elena card populated after /ec -r");
        rec.pass(currentStep);

        currentStep = "/ec -m classic -> /ec -m entity";
        res = await sendTurn(client, adv.id, adv.shortId, "/ec -m classic");
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(/classic/i.test(last), `Expected classic mode switch, got: ${last}`);
        res = await sendTurn(client, adv.id, adv.shortId, "/ec -m entity");
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(/entity/i.test(last), `Expected entity mode switch, got: ${last}`);
        rec.pass(currentStep);

        passed = true;
        console.log("\n  ✔ Entity-Cards pre-publish regression PASSED!");
    } catch (err) {
        rec.fail(currentStep, err);
        throw err;
    } finally {
        await rec.writeResultsCard(client, bed.adv?.shortId, passed);
    }
}

main().catch(err => {
    console.error("\n  ✖ Entity-Cards regression FAILED:", err);
    process.exit(1);
});
