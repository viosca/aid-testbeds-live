"use strict";

/**
 * Minimal Live Testbed Template (using `aid-testlib/live`)
 *
 * Copy this file into `<your-aid-app>/test/live/run.js`, install `aid-testlib`
 * and `aid-connector` as devDependencies, and point `hooks` to your script files.
 *
 * Credentials are loaded automatically from (first found wins per key):
 *   process.env -> ./.env -> $AID_ENV_FILE -> ~/.aid.env -> ~/.env
 *
 * Run:
 *   node test/live/run.js                 # Persistent draft scenario (.testbed-state.<key>.json)
 *   node test/live/run.js --keep          # Keep previous draft adventure instead of deleting it
 *   node test/live/run.js --ephemeral     # Delete created scenario & adventure on exit (CI mode)
 */

const assert = require("assert");
const path = require("path");
const {
    REGRESSION_PROMPT,
    getRepoBuildMeta,
    sendAndExpect,
    assertCard,
    assertNoLeak,
    runSuite
} = require("aid-testlib/live");

const APP_ROOT = path.resolve(__dirname, "../..");

async function main() {
    const libPath = path.join(APP_ROOT, "src/library.js");
    const meta = getRepoBuildMeta(APP_ROOT, libPath);

    await runSuite("My AID Script", {
        meta,
        testbed: {
            key: "my_script",
            title: "[TEST-Regression] My AID Script",
            prompt: REGRESSION_PROMPT,
            hooks: {
                // Omitted hooks default to ""
                sharedLibrary: libPath,
                onInput: path.join(APP_ROOT, "src/input.js"),
                onModelContext: path.join(APP_ROOT, "src/context.js"),
                onOutput: path.join(APP_ROOT, "src/output.js")
            }
        }
    }, async ({ client, bed, adv, step }) => {
        console.log(`  Draft Adventure: ${adv.shortId} (Scenario: ${bed.hostId})`);

        await step("Slash command check", async () => {
            await sendAndExpect(client, adv, "/my-cmd -v", /v\d+\.\d+/i);
        });

        await step("Clean continue prose passthrough", async () => {
            const { text } = await sendAndExpect(
                client,
                adv,
                "",
                t => t.trim().length > 0,
                { type: "continue" }
            );
            assertNoLeak(text, [/\/my-cmd\b/i, /SENTINEL/]);
        });

        await step("Configuration Story Card present", async () => {
            const card = await assertCard(client, adv.shortId, /My Script/i);
            assert(card.title, "Expected configuration Story Card");
        });
    });
}

main().catch(err => {
    console.error("\n  ✖ Live test failed:", err);
    process.exit(1);
});
