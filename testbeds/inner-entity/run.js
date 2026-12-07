/**
 * AID-Testbeds-Live: Pre-Publish Live Regression for Inner-Entity (IE)
 *
 * Tests the local built C:/git/Inner-Entity/src/library.js in a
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

const IE_ROOT = path.resolve(__dirname, "../../../Inner-Entity");

async function main() {
    const client = new AIDClient();
    const libPath = path.join(IE_ROOT, "src/library.js");
    const meta = getRepoBuildMeta(IE_ROOT, libPath);
    const rec = createTestRecorder("Inner-Entity (IE)", meta);

    console.log("==================================================================");
    console.log("  PRE-PUBLISH REGRESSION: Inner-Entity (Live Draft)");
    console.log("==================================================================");

    const bed = await createDraftTestbed(client, {
        key: "ie",
        title: "[TEST-Regression] Inner-Entity",
        prompt: REGRESSION_PROMPT,
        libPath,
        inputPath: path.join(IE_ROOT, "src/input.js"),
        contextPath: path.join(IE_ROOT, "src/context.js"),
        outputPath: path.join(IE_ROOT, "src/output.js")
    });

    let passed = false;
    let currentStep = "init";
    try {
        const { adv } = bed;
        console.log(`  Draft Adventure: ${adv.shortId} (Scenario: ${bed.hostId})`);

        currentStep = "/ie -v (Do mode)";
        let res = await sendTurn(client, adv.id, adv.shortId, "/ie -v");
        let last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(last.includes("/IE version -> Inner Entity"), `Expected /ie -v output, got: ${last}`);
        meta.runtimeVersion = last.replace(/^\/IE version ->\s*/i, "").trim();
        rec.pass(currentStep);

        currentStep = "/ie -v (Story mode + clean continue)";
        res = await sendTurn(client, adv.id, adv.shortId, "/ie -v", "story");
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(/^\s*\/IE version -> Inner Entity/.test(last) && last.startsWith("\n"), `Expected newline-prefixed Story-mode /IE version output, got: ${JSON.stringify(last)}`);
        res = await sendTurn(client, adv.id, adv.shortId, "", "continue");
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(!/\/ie\b|\/IE version/i.test(last), `Story-mode /ie leaked into next continue prose: ${last}`);
        rec.pass(currentStep);

        currentStep = "/ie -h";
        res = await sendTurn(client, adv.id, adv.shortId, "/ie -h");
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(last.includes("--add") && last.includes("--think") && last.includes("--cancel"), `Expected updated /ie -h help, got: ${last}`);
        rec.pass(currentStep);

        currentStep = '/ie -a "Charlie" (Story Card gate refusal)';
        res = await sendTurn(client, adv.id, adv.shortId, '/ie -a "Charlie"');
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(last.includes('No Story Card found for "Charlie"'), `Expected Story Card gate refusal, got: ${last}`);
        rec.pass(currentStep);

        await client.createStoryCard({
            shortId: adv.shortId,
            contentType: "adventure",
            title: "Charlie",
            keys: "charlie",
            value: "The night watchman at the Dockside Warehouse.",
            type: "Person",
            description: ""
        });

        currentStep = '/ie -a "Charlie" (register with existing card)';
        res = await sendTurn(client, adv.id, adv.shortId, '/ie -a "Charlie"');
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(last.includes('Added "Charlie" to Inner Entity'), `Expected Charlie added, got: ${last}`);
        rec.pass(currentStep);

        currentStep = '/ie --think + /ie --cancel';
        res = await sendTurn(client, adv.id, adv.shortId, '/ie --think "Charlie"');
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(last.includes('Thought queued for "Charlie"'), `Expected think queued, got: ${last}`);
        res = await sendTurn(client, adv.id, adv.shortId, "/ie --cancel");
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(last.includes('Cancelled queued thought for "Charlie"'), `Expected cancel confirmation, got: ${last}`);
        rec.pass(currentStep);

        currentStep = '/ie --think "Charlie" + continue (clean prose + Brain card)';
        res = await sendTurn(client, adv.id, adv.shortId, '/ie --think "Charlie"');
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(last.includes('Thought queued for "Charlie"'), `Expected second think queued, got: ${last}`);
        res = await sendTurn(client, adv.id, adv.shortId, "", "continue");
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(!/queued thought|\/ie\b/i.test(last), `Story output leaked /ie command context: ${last}`);

        let cards = await client.getStoryCards(adv.shortId);
        const ieCfg = cards.find(c => /^Inner Entity\s*\[/i.test(c.title || ""));
        assert(ieCfg && (ieCfg.description || "").includes("Charlie"), "Expected Charlie in Inner Entity [ON] card");
        let brain = cards.find(c => String(c.type || "").toLowerCase() === "brain");
        if (brain && (brain.description || "").trim() === "{}") {
            // Live LLM occasionally omits the thought block on a single turn; retry once
            await sendTurn(client, adv.id, adv.shortId, '/ie --think "Charlie"');
            await sendTurn(client, adv.id, adv.shortId, "", "continue");
            cards = await client.getStoryCards(adv.shortId);
            brain = cards.find(c => String(c.type || "").toLowerCase() === "brain");
        }
        assert(brain && (brain.description || "").trim().length > 2, `Expected non-empty Brain card thoughts, got: ${brain?.description}`);
        rec.pass(currentStep);

        passed = true;
        console.log("\n  ✔ Inner-Entity pre-publish regression PASSED!");
    } catch (err) {
        rec.fail(currentStep, err);
        throw err;
    } finally {
        await rec.writeResultsCard(client, bed.adv?.shortId, passed);
    }
}

main().catch(err => {
    console.error("\n  ✖ Inner-Entity regression FAILED:", err);
    process.exit(1);
});
