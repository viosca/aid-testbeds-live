/**
 * AID-Testbeds-Live: Pre-Publish Live Regression for Entity-Cards (EC)
 *
 * Tests the local built C:/git/Entity-Cards/src/library.js in an
 * unpublished draft scenario (viewPublished: false) without publishing.
 *
 * Covers:
 *  1. /ec -v, -h, -i, -s (scan)
 *  2. /ec "Elena" -p (live Person card generation + cleanliness check)
 *  3. Clean story continue after generation (no >>> or /ec leakage)
 *  4. /ec "Valdor" -loc + /ec --abort (mid-generation cancellation)
 *  5. /ec -r "Elena" (regenerate existing card)
 *  6. /ec -m classic and /ec -m entity (mode switching)
 */

const assert = require("assert");
const path = require("path");
const { AIDClient } = require("aid-connector");
const { sendTurn, driveContinues, createDraftTestbed, cleanupDraftTestbed } = require("../../shared/runner-utils");

const EC_ROOT = path.resolve(__dirname, "../../../Entity-Cards");

async function main() {
    const client = new AIDClient();
    console.log("==================================================================");
    console.log("  PRE-PUBLISH REGRESSION: Entity-Cards (Live Draft)");
    console.log("==================================================================");

    const bed = await createDraftTestbed(client, {
        title: "[DRAFT-TEST] Entity-Cards Pre-Publish Regression",
        prompt: "You enter the Grand Archive of Valdor, where archivist Elena greets you beside the brass astrolabe.",
        libPath: path.join(EC_ROOT, "src/library.js"),
        inputPath: path.join(EC_ROOT, "src/input.js"),
        contextPath: path.join(EC_ROOT, "src/context.js"),
        outputPath: path.join(EC_ROOT, "src/output.js")
    });

    try {
        const { adv } = bed;
        console.log(`  Draft Adventure: ${adv.shortId}`);

        // 1. Version, Help, Info, Scan
        let res = await sendTurn(client, adv.id, adv.shortId, "/ec -v");
        let last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(/Entity[- ]Cards|Ver\./i.test(last), `Expected /ec -v version output, got: ${last}`);

        res = await sendTurn(client, adv.id, adv.shortId, "/ec -h");
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(last.includes("/ec"), `Expected /ec -h help output, got: ${last}`);

        res = await sendTurn(client, adv.id, adv.shortId, "/ec -i");
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(/Entity[- ]Cards|Diagnostics|Mode/i.test(last), `Expected /ec -i diagnostics, got: ${last}`);

        res = await sendTurn(client, adv.id, adv.shortId, "/ec -s");
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(/scan/i.test(last), `Expected /ec -s scan output, got: ${last}`);

        // 2. Generate Person card for Elena
        res = await sendTurn(client, adv.id, adv.shortId, '/ec "Elena" -p');
        await driveContinues(client, adv.id, adv.shortId, 6);

        let cards = await client.getStoryCards(adv.shortId);
        const cfgCard = cards.find(c => /Configure[\s\S]*(?:Auto-Cards|Entity\s*Cards)|^Entity\s*Cards/i.test(c.title || ""));
        assert(cfgCard, `Expected Configure Auto-Cards / Entity Cards card, found: ${cards.map(c => JSON.stringify(c.title)).join(", ")}`);

        let elenaCard = cards.find(c => /^Elena$/i.test((c.title || "").trim()));
        assert(elenaCard, `Expected generated 'Elena' Story Card, found: ${cards.map(c => c.title).join(", ")}`);
        assert(!/ENTITY_BEGIN|>>>|<<</.test(elenaCard.value || ""), `Sentinel/marker leaked into Elena card: ${elenaCard.value}`);

        // 3. Clean story continue after generation
        res = await sendTurn(client, adv.id, adv.shortId, "", "continue");
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(!/>>>|<<<|ENTITY_BEGIN|\/ec\b/i.test(last), `Post-generation prose leaked EC markers: ${last}`);

        // 4. Start generation and abort mid-flight
        res = await sendTurn(client, adv.id, adv.shortId, '/ec "Valdor" -loc');
        res = await sendTurn(client, adv.id, adv.shortId, "/ec --abort");
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(/abort/i.test(last), `Expected abort confirmation, got: ${last}`);
        cards = await client.getStoryCards(adv.shortId);
        const valdorCard = cards.find(c => /^Valdor$/i.test((c.title || "").trim()));
        assert(!valdorCard, "Aborted 'Valdor' card should not have been created");

        // 5. Redo existing Elena card
        res = await sendTurn(client, adv.id, adv.shortId, '/ec -r "Elena"');
        await driveContinues(client, adv.id, adv.shortId, 6);
        cards = await client.getStoryCards(adv.shortId);
        elenaCard = cards.find(c => /^Elena$/i.test((c.title || "").trim()));
        assert(elenaCard && (elenaCard.value || "").trim().length > 10, "Expected Elena card populated after /ec -r");

        // 6. Mode switching: classic -> entity
        res = await sendTurn(client, adv.id, adv.shortId, "/ec -m classic");
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(/classic/i.test(last), `Expected classic mode switch, got: ${last}`);

        res = await sendTurn(client, adv.id, adv.shortId, "/ec -m entity");
        last = (res.actionWindow || []).slice(-1)[0]?.text || "";
        assert(/entity/i.test(last), `Expected entity mode switch, got: ${last}`);

        console.log("\n  ✔ Entity-Cards pre-publish regression PASSED!");
    } finally {
        await cleanupDraftTestbed(client, bed);
    }
}

main().catch(err => {
    console.error("\n  ✖ Entity-Cards regression FAILED:", err);
    process.exit(1);
});
