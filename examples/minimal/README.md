# Minimal `aid-testlib` Creator Template

Copy [run.js](run.js) into `<your-script-repo>/test/live/run.js` and install dev dependencies:

```bash
npm install -D aid-testlib aid-connector
```

## Real-World Examples
For full production test suites (single-app unit + live), inspect the app repositories directly:
- **Basic slash commands + SysConfig card (`aid-modules`):** `aid-modules/test/live/run.js` and `aid-modules/test/test_cscp.js`
- **Async `driveContinues`, card generation, & `--abort` (`Entity-Cards`):** `Entity-Cards/test/live/run.js` and `Entity-Cards/test/test_cscp_entity_cards.js`
- **`do`/`story` mode switching, pre-seeded cards, & retries (`Inner-Entity`):** `Inner-Entity/unittest/live/run.js` and `Inner-Entity/unittest/test_lifecycle.js`
