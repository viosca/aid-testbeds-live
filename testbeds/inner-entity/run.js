/**
 * AID-Testbeds-Live: Pre-Publish Live Regression for Inner-Entity (IE)
 *
 * Tests the local built C:/git/Inner-Entity/src/library.js in an
 * unpublished draft scenario (viewPublished: false) without publishing.
 */

const assert = require("assert");
const path = require("path");
const { AIDClient } = require("aid-connector");
const { sendTurn, createDraftTestbed, cleanupDraftTestbed } = require("../../shared/runner-utils");

const IE_ROOT = path.resolve(__dirname, "../../../Inner-Entity");

async function main() {
    const client = new AIDClient();
    console.log("==================================================================");
    console.log("  PRE-PUBLISH REGRESSION: Inner-Entity (Live Draft)");
    console.log("==================================================================");

    const bed = await createDraftTestbed(client, {
        title: "[DRAFT-TEST] Inner-Entity Pre-Publish Regression",
        prompt: "You are a detective living in the city of Larion. You enter the crime scene and inspect the study.",
        libPath: path.join(IE_ROOT, "src/library.js"),
        inputPath: path.join(IE_ROOT, "src/input.js"),
        contextPath: path.join(IE_ROOT, "src/context.js"),
        outputPath: path.join(IE_ROOT, "src/output.js")
    });

    try {
        const { adv } = bed;
        console.log(`  Draft Adventure: ${adv.shortId}`);

        let res = await sendTurn(client, adv.id, adv.shortId, "/ie -v");
        let last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(last.includes("/IE version -> Inner Entity"), `Expected /ie -v output, got: ${last}`);

        // Story-mode command check: newline-separated response and no leakage on next continue
        res = await sendTurn(client, adv.id, adv.shortId, "/ie -v", "story");
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(/^\s*\/IE version -> Inner Entity/.test(last) && last.startsWith("\n"), `Expected newline-prefixed Story-mode /IE version output, got: ${JSON.stringify(last)}`);

        res = await sendTurn(client, adv.id, adv.shortId, "", "continue");
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(!/\/ie\b|\/IE version/i.test(last), `Story-mode /ie leaked into next continue prose: ${last}`);

        res = await sendTurn(client, adv.id, adv.shortId, "/ie -h");
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(last.includes("--add") && last.includes("--think") && last.includes("--cancel"), `Expected updated /ie -h help, got: ${last}`);

        // Gate check: --add without Story Card must refuse
        res = await sendTurn(client, adv.id, adv.shortId, '/ie -a "Charlie"');
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(last.includes('No Story Card found for "Charlie"'), `Expected Story Card gate refusal, got: ${last}`);

        // Create Charlie Person card, then add + think + cancel + think + continue
        await client.createStoryCard({
            shortId: adv.shortId,
            contentType: "adventure",
            title: "Charlie",
            keys: "charlie",
            value: "A streetwise bard in Valdor.",
            type: "Person",
            description: ""
        });

        res = await sendTurn(client, adv.id, adv.shortId, '/ie -a "Charlie"');
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(last.includes('Added "Charlie" to Inner Entity'), `Expected Charlie added, got: ${last}`);

        res = await sendTurn(client, adv.id, adv.shortId, '/ie --think "Charlie"');
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(last.includes('Thought queued for "Charlie"'), `Expected think queued, got: ${last}`);

        res = await sendTurn(client, adv.id, adv.shortId, "/ie --cancel");
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(last.includes('Cancelled queued thought for "Charlie"'), `Expected cancel confirmation, got: ${last}`);

        res = await sendTurn(client, adv.id, adv.shortId, '/ie --think "Charlie"');
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(last.includes('Thought queued for "Charlie"'), `Expected second think queued, got: ${last}`);

        // Next story turn must NOT leak /ie or "Thought queued" and MUST populate Charlie's Brain card
        res = await sendTurn(client, adv.id, adv.shortId, "", "continue");
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(!/queued thought|\/ie\b/i.test(last), `Story output leaked /ie command context: ${last}`);

        const cards = await client.getStoryCards(adv.shortId);
        const ieCfg = cards.find(c => /^Inner Entity\s*\[/i.test(c.title || ""));
        assert(ieCfg && (ieCfg.description || "").includes("Charlie"), "Expected Charlie in Inner Entity [ON] card");

        const brain = cards.find(c => String(c.type || "").toLowerCase() === "brain");
        assert(brain && (brain.description || "").trim().length > 2, `Expected non-empty Brain card thoughts, got: ${brain?.description}`);

        console.log("\n  ✔ Inner-Entity pre-publish regression PASSED!");
    } finally {
        await cleanupDraftTestbed(client, bed);
    }
}

main().catch(err => {
    console.error("\n  ✖ Inner-Entity regression FAILED:", err);
    process.exit(1);
});
