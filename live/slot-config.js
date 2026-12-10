"use strict";

const fs = require("fs");
const path = require("path");

const REPOS_ROOT = path.resolve(__dirname, "../..");

const SLOT_DEFS = {
    am: {
        envScenario: "AID_SCENARIO_MODULES",
        envDir: "AID_SLOT_AM_DIR",
        defaultDir: "aid-modules",
        title: "[TEST-Slot] AID-Modules",
        files: {
            sharedLibrary: "library-aid-modules.js",
            onInput: "src/input.js",
            onModelContext: "src/context.js",
            onOutput: "src/output.js"
        }
    },
    getopt: {
        envScenario: "AID_SCENARIO_GETOPT",
        envDir: "AID_SLOT_GETOPT_DIR",
        defaultDir: "aid-getopt",
        title: "[TEST-Slot] AID-Getopt Router",
        files: {
            sharedLibrary: "examples/library-sandbox.js",
            onInputCode: `const modifier = (text) => {\n    if (typeof GetoptSandbox === "function") {\n        text = GetoptSandbox("input", text);\n    }\n    return { text };\n};\nmodifier(text);`,
            onModelContextCode: `const modifier = (text) => {\n    if (typeof GetoptSandbox === "function") {\n        [text, stop] = GetoptSandbox("context", text, stop);\n    }\n    return { text, stop };\n};\nmodifier(text);`,
            onOutputCode: `const modifier = (text) => {\n    if (typeof GetoptSandbox === "function") {\n        text = GetoptSandbox("output", text);\n    }\n    return { text };\n};\nmodifier(text);`
        }
    },
    ec: {
        envScenario: "AID_SCENARIO_ENTITY_CARDS",
        envDir: "AID_SLOT_EC_DIR",
        defaultDir: "Entity-Cards",
        title: "[TEST-Slot] Entity-Cards",
        files: {
            sharedLibrary: "src/library.js",
            onInput: "src/input.js",
            onModelContext: "src/context.js",
            onOutput: "src/output.js"
        }
    },
    ie: {
        envScenario: "AID_SCENARIO_INNER_ENTITY",
        envDir: "AID_SLOT_IE_DIR",
        defaultDir: "Inner-Entity",
        title: "[TEST-Slot] Inner-Entity",
        files: {
            sharedLibrary: "src/library.js",
            onInput: "src/input.js",
            onModelContext: "src/context.js",
            onOutput: "src/output.js"
        }
    }
};

function getArgValue(prefix) {
    const exact = process.argv.find(a => a.startsWith(`${prefix}=`));
    if (exact) return exact.slice(prefix.length + 1);
    const idx = process.argv.indexOf(prefix);
    if (idx !== -1 && idx + 1 < process.argv.length) return process.argv[idx + 1];
    return "";
}

function hasFlag(flag) {
    return process.argv.includes(flag);
}

function buildLocalHooks(slotId, repoDir, opts = {}) {
    const def = SLOT_DEFS[slotId];
    if (!def) throw new Error(`Unknown slot id: ${slotId}`);

    if (slotId === "ie" && opts.ieVariant === "minds-only") {
        return {
            sharedLibrary: path.join(repoDir, "dist/inner-self-minds-only.js"),
            onInput: { code: `InnerEntity("input");\nconst modifier = (text) => {\n  return { text };\n};\nmodifier(text);` },
            onModelContext: { code: `InnerEntity("context");\nconst modifier = (text) => {\n  return { text, stop };\n};\nmodifier(text);` },
            onOutput: { code: `InnerEntity("output");\nconst modifier = (text) => {\n  return { text };\n};\nmodifier(text);` }
        };
    }

    const f = def.files;
    return {
        sharedLibrary: path.join(repoDir, f.sharedLibrary),
        onInput: f.onInputCode ? { code: f.onInputCode } : path.join(repoDir, f.onInput),
        onModelContext: f.onModelContextCode ? { code: f.onModelContextCode } : path.join(repoDir, f.onModelContext),
        onOutput: f.onOutputCode ? { code: f.onOutputCode } : path.join(repoDir, f.onOutput)
    };
}

/**
 * Resolve a cascade slot to either `{ type: "local", key, title, hooks }` or `{ type: "scenario", shortId }`.
 *
 * Precedence:
 *   1. CLI `--<slot>-scenario=<id>` or env `AID_SLOT_<SLOT>_SCENARIO`
 *   2. CLI `--<slot>-dir=<path>` or `--<slot>-local` or `--mut=<slot>` or `--all-local`
 *   3. Env `AID_SCENARIO_<NAME>` (released/pinned supporting script)
 *   4. Local sibling checkout `<reposRoot>/<defaultDir>`
 */
function resolveSlotSpec(slotId, opts = {}) {
    const def = SLOT_DEFS[slotId];
    if (!def) throw new Error(`Unknown slot id: ${slotId}`);

    const upper = slotId.toUpperCase();
    const cliScenario = getArgValue(`--${slotId}-scenario`);
    const envOverrideScenario = process.env[`AID_SLOT_${upper}_SCENARIO`];
    const pinnedScenario = cliScenario || envOverrideScenario;
    if (pinnedScenario) {
        return { type: "scenario", key: slotId, shortId: pinnedScenario };
    }

    const mutArg = getArgValue("--mut");
    const forceLocal =
        hasFlag("--all-local") ||
        hasFlag(`--${slotId}-local`) ||
        (mutArg && mutArg.split(",").map(s => s.trim().toLowerCase()).includes(slotId));

    const cliDir = getArgValue(`--${slotId}-dir`);
    const envDir = process.env[def.envDir];
    const defaultRepoDir = path.join(REPOS_ROOT, def.defaultDir);

    if (cliDir || envDir || forceLocal) {
        const repoDir = path.resolve(cliDir || envDir || defaultRepoDir);
        return {
            type: "local",
            key: opts.key || slotId,
            title: def.title,
            hooks: buildLocalHooks(slotId, repoDir, opts)
        };
    }

    const envScenario = process.env[def.envScenario];
    if (envScenario && !opts.preferLocal) {
        return { type: "scenario", key: slotId, shortId: envScenario };
    }

    if (fs.existsSync(defaultRepoDir)) {
        return {
            type: "local",
            key: opts.key || slotId,
            title: def.title,
            hooks: buildLocalHooks(slotId, defaultRepoDir, opts)
        };
    }

    throw new Error(
        `Cannot resolve slot "${slotId}": set ${def.envScenario}, pass --${slotId}-scenario=<id>, or pass --${slotId}-dir=<path>.`
    );
}

module.exports = {
    SLOT_DEFS,
    resolveSlotSpec,
    buildLocalHooks,
    getArgValue,
    hasFlag
};
