/**
 * AID-Testbeds-Live: Common Testbed Runner Utilities
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execSync } = require("child_process");

const STATE_PATH = path.resolve(__dirname, "../.testbed-state.json");

const REGRESSION_PROMPT = [
    "You are Detective Miller at Larion Precinct, standing beside the rain-streaked window of the squad room with your partner, Sergeant Vance.",
    "\"The coroner just called from the Dockside Warehouse,\" Vance says, tossing a manila folder onto the desk. \"Victim's name is Marcus Vale. No forced entry, and the night watchman, Charlie, claims he saw Elena slip out the back alley ten minutes before the shots.\"",
    "You pick up the brass shell casing sealed in the evidence bag, weighing Vance's words as thunder rolls across Larion."
].join("\n\n");

async function sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
}

function loadTestbedState() {
    try {
        if (fs.existsSync(STATE_PATH)) {
            return JSON.parse(fs.readFileSync(STATE_PATH, "utf8")) || {};
        }
    } catch (_) {}
    return {};
}

function saveTestbedState(stateObj) {
    try {
        fs.writeFileSync(STATE_PATH, JSON.stringify(stateObj, null, 2), "utf8");
    } catch (_) {}
}

function getRepoBuildMeta(repoRoot, libPath) {
    let gitHash = "unknown";
    let branch = "unknown";
    try {
        gitHash = execSync("git rev-parse --short HEAD", { cwd: repoRoot, stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
        branch = execSync("git rev-parse --abbrev-ref HEAD", { cwd: repoRoot, stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
    } catch (_) {}
    let pkgVersion = "unknown";
    try {
        const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8"));
        pkgVersion = pkg.version || "unknown";
    } catch (_) {}
    let buildStamp = "";
    try {
        const head = fs.readFileSync(libPath, "utf8").slice(0, 2000);
        const m = head.match(/Build Generation:\s*([^\n\r]+)/i) || head.match(/Built:\s*([^\n\r]+)/i);
        if (m) buildStamp = m[1].trim();
    } catch (_) {}
    return { gitHash, branch, pkgVersion, buildStamp };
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

async function createDraftTestbed(client, { key, title, prompt, libPath, inputPath, contextPath, outputPath }) {
    const stateObj = loadTestbedState();
    const keepOld = process.argv.includes("--keep");
    const entry = (key && stateObj[key]) ? stateObj[key] : {};

    if (!keepOld && entry.lastAdvShortId) {
        try {
            await client.deleteAdventure(entry.lastAdvShortId);
            console.log(`  Cleaned up previous regression adventure: ${entry.lastAdvShortId}`);
        } catch (_) {}
    }

    let hostId = entry.hostId || "";
    if (hostId) {
        try {
            const existing = await client.getScenario(hostId, false);
            if (!existing || existing.deletedAt) hostId = "";
        } catch (_) {
            hostId = "";
        }
    }

    if (hostId) {
        await client.updateScenario({
            shortId: hostId,
            title,
            description: "Persistent unpublished [TEST-Regression] draft scenario (viewPublished: false).",
            prompt,
            scriptsEnabled: true
        });
    } else {
        const scnRes = await client.createScenario({
            title,
            description: "Persistent unpublished [TEST-Regression] draft scenario (viewPublished: false).",
            prompt,
            scriptsEnabled: true
        });
        hostId = scnRes.scenario.shortId;
    }

    await client.updateScenarioScripts(hostId, {
        sharedLibrary: fs.readFileSync(libPath, "utf8"),
        onInput: fs.readFileSync(inputPath, "utf8"),
        onModelContext: fs.readFileSync(contextPath, "utf8"),
        onOutput: fs.readFileSync(outputPath, "utf8")
    });

    const play = await client.playAdventure(hostId, { viewPublished: false });
    const adv = play.adventure;

    if (key) {
        stateObj[key] = { hostId, lastAdvShortId: adv.shortId };
        saveTestbedState(stateObj);
    }

    return { hostId, adv };
}

function createTestRecorder(suiteName, meta = {}) {
    const startedAt = new Date().toISOString();
    const steps = [];
    return {
        pass(label) {
            steps.push(`✔ ${label}`);
        },
        fail(label, err) {
            const msg = err?.message ? String(err.message).split("\n")[0] : String(err || "failed");
            steps.push(`✖ ${label}: ${msg}`);
        },
        async writeResultsCard(client, advShortId, passed) {
            if (!advShortId) return;
            const finishedAt = new Date().toISOString();
            const lines = [
                `Suite: ${suiteName}`,
                `Status: ${passed ? "PASS" : "FAIL"}`,
                `Timestamp: ${finishedAt} (started ${startedAt})`,
                `Module: v${meta.pkgVersion || "?"} | Branch: ${meta.branch || "?"} | Git: ${meta.gitHash || "?"}`,
                ...(meta.buildStamp ? [`Build: ${meta.buildStamp}`] : []),
                ...(meta.runtimeVersion ? [`Runtime: ${meta.runtimeVersion}`] : []),
                "",
                "Checks:",
                ...steps
            ];
            const description = lines.join("\n");
            try {
                const cards = await client.getStoryCards(advShortId);
                const existing = cards.find(c => /^Test Results$/i.test((c.title || "").trim()));
                if (existing) {
                    await client.updateStoryCard(advShortId, existing, {
                        type: "Test",
                        keys: "test_results_do_not_trigger",
                        value: "Automated live regression summary (see Notes).",
                        description
                    });
                } else {
                    await client.createStoryCard({
                        shortId: advShortId,
                        contentType: "adventure",
                        title: "Test Results",
                        keys: "test_results_do_not_trigger",
                        value: "Automated live regression summary (see Notes).",
                        type: "Test",
                        description
                    });
                }
                console.log(`  📋 Wrote 'Test Results' Story Card on adventure ${advShortId}`);
            } catch (e) {
                console.warn(`  ⚠️ Could not write 'Test Results' Story Card: ${e.message}`);
            }
        }
    };
}

module.exports = {
    REGRESSION_PROMPT,
    sleep,
    getRepoBuildMeta,
    sendTurn,
    driveContinues,
    createDraftTestbed,
    createTestRecorder
};
