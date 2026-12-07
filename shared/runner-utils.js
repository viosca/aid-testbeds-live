/**
 * AID-Testbeds-Live: Common Testbed Runner Utilities
 */

const fs = require("fs");
const crypto = require("crypto");

async function sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
}

async function sendTurn(client, advId, advShortId, text, type = "do") {
    const key = crypto.randomUUID();
    console.log(`\n  >>> Action: [${type}] "${text}"`);
    await client.actionRequest({ adventureId: advId, type, text, key });

    for (let i = 0; i < 40; i++) {
        await sleep(1500);
        const chk = await client.checkActionRequest({ adventureId: advId, key });
        if (!chk.isProcessing && chk.processingState !== "request_received") {
            if (chk.processingState === "failed") {
                throw new Error(`AID actionRequest failed for [${type}] "${text}"`);
            }
            break;
        }
    }

    const updated = await client.getAdventure(advShortId);
    const lastActions = (updated.actionWindow || []).slice(-2);
    for (const a of lastActions) {
        console.log(`  <<< [${a.type}]: ${a.text.trim()}`);
    }
    return updated;
}

async function createDraftTestbed(client, { title, prompt, libPath, inputPath, contextPath, outputPath }) {
    const scnRes = await client.createScenario({
        title,
        description: "Ephemeral pre-publish draft regression testbed (safe to delete).",
        prompt,
        scriptsEnabled: true
    });
    const hostId = scnRes.scenario.shortId;
    await client.updateScenarioScripts(hostId, {
        sharedLibrary: fs.readFileSync(libPath, "utf8"),
        onInput: fs.readFileSync(inputPath, "utf8"),
        onModelContext: fs.readFileSync(contextPath, "utf8"),
        onOutput: fs.readFileSync(outputPath, "utf8")
    });
    const play = await client.playAdventure(hostId, { viewPublished: false });
    const adv = play.adventure;
    return { hostId, adv };
}

async function cleanupDraftTestbed(client, { hostId, adv }) {
    if (process.argv.includes("--keep")) {
        console.log(`\n  [--keep] Preserving scenario ${hostId} and adventure ${adv?.shortId}`);
        return;
    }
    if (adv?.shortId) {
        try { await client.deleteAdventure(adv.shortId); } catch (_) {}
    }
    if (hostId) {
        try { await client.deleteScenario(hostId); } catch (_) {}
    }
}

async function driveContinues(client, advId, advShortId, maxTurns = 6) {
    console.log("\n  Driving continue turns for background generation/thought cycles...");
    for (let i = 1; i <= maxTurns; i++) {
        const updated = await sendTurn(client, advId, advShortId, "", "continue");
        const lastAction = (updated.actionWindow || []).slice(-1)[0];
        if (lastAction && !lastAction.text.includes("please select \"continue\"")) {
            break;
        }
    }
}

module.exports = {
    sleep,
    sendTurn,
    driveContinues,
    createDraftTestbed,
    cleanupDraftTestbed
};
