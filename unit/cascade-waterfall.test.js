"use strict";

/**
 * Offline Multi-Script VM Cascade Tests (Zero Network Calls)
 *
 * Uses aid-testlib/unit (`createAdventureSimulator`) to verify real cross-slot
 * interactions across AID-Modules, Entity-Cards, and Inner-Entity in isolated
 * QuickJS-like Node VMs.
 */

const fs = require("fs");
const path = require("path");
const assert = require("assert");
const { createAdventureSimulator } = require("aid-testlib/unit");

const REPOS_ROOT = path.resolve(__dirname, "../..");

function loadSlot(name, repoDir, files) {
    const resolve = rel => path.join(repoDir, rel);
    return {
        name,
        lib: fs.readFileSync(resolve(files.lib), "utf8"),
        input: fs.readFileSync(resolve(files.input), "utf8"),
        context: fs.readFileSync(resolve(files.context), "utf8"),
        output: fs.readFileSync(resolve(files.output), "utf8")
    };
}

const AM_DIR = process.env.AID_SLOT_AM_DIR || path.join(REPOS_ROOT, "aid-modules");
const EC_DIR = process.env.AID_SLOT_EC_DIR || path.join(REPOS_ROOT, "Entity-Cards");
const IE_DIR = process.env.AID_SLOT_IE_DIR || path.join(REPOS_ROOT, "Inner-Entity");

const requiredDirs = [AM_DIR, EC_DIR, IE_DIR];
const missing = requiredDirs.filter(d => !fs.existsSync(d));
if (missing.length > 0) {
    console.error(`Skipping offline cascade tests; missing sibling repo(s): ${missing.join(", ")}`);
    process.exit(0);
}

const SLOT_AM = loadSlot("aid-modules", AM_DIR, {
    lib: "library-aid-modules.js",
    input: "src/input.js",
    context: "src/context.js",
    output: "src/output.js"
});

const SLOT_EC = loadSlot("entity-cards", EC_DIR, {
    lib: "src/library.js",
    input: "src/input.js",
    context: "src/context.js",
    output: "src/output.js"
});

const SLOT_IE = loadSlot("inner-entity", IE_DIR, {
    lib: "src/library.js",
    input: "src/input.js",
    context: "src/context.js",
    output: "src/output.js"
});

function createDefaultMockModel({ ctxText, stop, storyCards }) {
    if (stop) return "";
    const hasECTaskCard = (storyCards || []).some(
        c => /(?:🗂️\s*)?Auto-Cards Task/i.test(c.title || "") && c.keys
    );
    if (/ENTITY_BEGIN|JellyFish|Summarize and condense/i.test(ctxText) || hasECTaskCard) {
        return [
            "ENTITY_BEGIN",
            "entity: Balin",
            "type: Person",
            "category: Veteran",
            "mbti: ISTJ - Logistician",
            "appearance: Broad-shouldered dwarf with a singed braided beard.",
            "personality: Stoic, proud, protective of dwarven craft.",
            "description: Master Balin is a veteran dwarven weaponsmith at the Mountain Forge.",
            "ENTITY_END"
        ].join("\n");
    }
    if (/THOUGHT-WRITING FORMAT|<SYSTEM>/i.test(ctxText)) {
        return 'Balin eyes the chipped blade carefully.\n\n{"Balin": {"thought": "This steel has seen goblin iron."}}';
    }
    return "The forge fire crackles as sparks rise toward the soot-darkened rafters.";
}

console.log("==================================================================");
console.log("  OFFLINE UNIT CASCADE: AM -> EC -> IE (aid-testlib/unit)");
console.log("==================================================================");

// 1. 3-Slot CSCP discovery, command routing, and card coexistence
{
    const sim = createAdventureSimulator({
        slots: [SLOT_AM, SLOT_EC, SLOT_IE]
    });

    // Turn 1: Initialize SysConfig cards and CSCP slot announcements
    const t1 = sim.runTurn("You step into the Mountain Forge.", { modelOutput: createDefaultMockModel });
    assert(t1.outputText.length > 0, "Expected narrative prose on turn 1");

    const titles = sim.storyCards.map(c => c.title);
    assert(titles.some(t => /System Modules/i.test(t)), `Missing System Modules card. Got: ${titles.join(", ")}`);
    assert(titles.some(t => /Auto-Cards/i.test(t)), `Missing Auto-Cards card. Got: ${titles.join(", ")}`);
    assert(titles.some(t => /Entity Cards/i.test(t)), `Missing Entity Cards card. Got: ${titles.join(", ")}`);
    assert(titles.some(t => /Inner Entity/i.test(t)), `Missing Inner Entity card. Got: ${titles.join(", ")}`);
    console.log("  ✔ Turn 1 initialized System Modules, Auto-Cards, Entity Cards, and Inner Entity cards");

    // Turn 2: /aid-modules -v discovers all 3 slots across isolated VMs
    const t2 = sim.runTurn("/aid-modules -v", { modelOutput: "" });
    assert(t2.outputText.includes("Active AI Dungeon Modules (3 loaded)"), `Expected 3 modules in /aid-modules -v, got: ${t2.outputText}`);
    assert(t2.outputText.includes("entity-cards"), "Expected entity-cards in /aid-modules -v");
    assert(t2.outputText.includes("inner-entity"), "Expected inner-entity in /aid-modules -v");
    console.log("  ✔ /aid-modules -v discovered all 3 slots via CSCP");

    // Turn 3: /ec -v passes through Slot 1 (AM) -> handled by Slot 2 (EC) -> untouched by Slot 3 (IE)
    const t3 = sim.runTurn("/ec -v", { modelOutput: "" });
    assert(/\/EC version -> Entity Cards/i.test(t3.outputText), `Expected /ec -v output, got: ${t3.outputText}`);
    console.log("  ✔ /ec -v routed cleanly to Slot 2");

    // Turn 4: /ie -v passes through Slots 1 & 2 -> handled by Slot 3 (IE)
    const t4 = sim.runTurn("/ie -v", { modelOutput: "" });
    assert(t4.outputText.includes("/IE version -> Inner Entity"), `Expected /ie -v output, got: ${t4.outputText}`);
    console.log("  ✔ /ie -v routed cleanly to Slot 3");

    // Turn 5-7: Enable EC and generate a "Balin" Person card via /ec "Balin" -p
    const t5 = sim.runTurn("/ec", { modelOutput: "" });
    assert(/Auto-Cards has been enabled/i.test(t5.outputText), `Expected EC enabled message, got: ${t5.outputText}`);

    let genRes = sim.runTurn('/ec "Balin" -p', { modelOutput: createDefaultMockModel });
    for (let i = 0; i < 4 && genRes.outputText.includes('please select "continue"'); i++) {
        genRes = sim.runTurn("", { modelOutput: createDefaultMockModel, skipHistoryPush: true });
    }

    const balinCard = sim.storyCards.find(c => /^Balin$/i.test((c.title || "").trim()));
    assert(balinCard, `Expected generated 'Balin' card. Last out: ${genRes.outputText}. Cards: ${sim.storyCards.map(c => c.title).join(", ")}`);
    assert(!/ENTITY_BEGIN|ENTITY_END/.test(balinCard.value || ""), "Sentinel markers must not leak into Balin card");
    console.log("  ✔ /ec \"Balin\" -p generated Story Card cleanly across 3-slot waterfall");
}

// 2. Reversed order [AM -> IE -> EC] still coexists with 0 CSCP collisions
{
    const sim = createAdventureSimulator({
        slots: [SLOT_AM, SLOT_IE, SLOT_EC]
    });
    sim.runTurn("A quiet tavern at dusk.", { modelOutput: createDefaultMockModel });
    const modRes = sim.runTurn("/aid-modules -v", { modelOutput: "" });
    assert(modRes.outputText.includes("Active AI Dungeon Modules (3 loaded)"), "Expected 3 modules in [AM -> IE -> EC] order");
    assert(!modRes.outputText.toLowerCase().includes("collision"), `Unexpected collision reported: ${modRes.outputText}`);
    console.log("  ✔ Reversed [AM -> IE -> EC] slot order coexists cleanly with 0 collisions");
}

console.log("\nAll offline multi-script cascade tests passed!");
