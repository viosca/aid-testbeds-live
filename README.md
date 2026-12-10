# 🧪 AID-Testbeds (`aid-testbeds-live`)

![AID-Testbeds Hero Banner](assets/hero-banner.jpg)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Specification: CSCP v1.2.0](https://img.shields.io/badge/spec-CSCP%20v1.2.0-purple.svg)](https://github.com/viosca/aid-modules/blob/main/CSCP_SPECIFICATION.md)

> Multi-script integration testbeds (offline VM cascades and live AI Dungeon draft waterfalls) powered by [`aid-testlib`](https://www.npmjs.com/package/aid-testlib) and [`aid-connector`](https://www.npmjs.com/package/aid-connector).

Single-app unit and live tests live inside their own repositories (`aid-modules/test/`, `Entity-Cards/test/`, `Inner-Entity/unittest/`). **`aid-testbeds`** focuses exclusively on **multi-script waterfall interactions** that span multiple AI Dungeon script slots, plus a minimal template in [`examples/minimal/`](examples/minimal/).

---

## 🏗️ Architecture

```text
aid-testbeds/
├── unit/
│   └── cascade-waterfall.test.js   (Offline multi-slot VM cascades via aid-testlib/unit)
├── live/
│   ├── slot-config.js              (Configurable local MUT vs. pinned scenario shortIds)
│   ├── triad-waterfall/run.js      (3-Slot Cascade: AID-Modules -> Entity-Cards -> Inner-Entity)
│   ├── autocards/run.js            (Dual Cascade: AID-Modules -> Entity-Cards autonomous NER)
│   ├── waterfall/run.js            (Case 1 Built-in Host vs. Case 3 Dual Attached)
│   └── cscp-grand-waterfall/run.js (3-Slot CSCP v1.2 16-VS DLL carrier verification)
└── examples/
    └── minimal/                    (Copy-paste live testbed template for script creators)
```

---

## 🚀 Quick Start

### 1. Offline Multi-Script Cascades (Zero Network Calls)
Requires sibling checkouts (`../aid-modules`, `../Entity-Cards`, `../Inner-Entity`, or `AID_SLOT_*_DIR` overrides):

```bash
npm test
# or
npm run test:unit
```

### 2. Live Multi-Script Cascades (AI Dungeon Draft Mode)
Place credentials in `.env`, `$AID_ENV_FILE`, `~/.aid.env`, or `~/.env`:

```env
AID_ACCESS_TOKEN=your_token_here
# Or username/password for automatic token refreshing:
AID_EMAIL=your_email@example.com
AID_PASSWORD=your_password
```

Run live cascades against local sibling builds (`--all-local`), a specific Module Under Test (`--mut=ec`), or pinned scenario IDs from `.env` (`AID_SCENARIO_*`):

```bash
# Run all local builds in ephemeral draft scenarios (cleaned up on exit)
node live/triad-waterfall/run.js --all-local --ephemeral
node live/waterfall/run.js --all-local --ephemeral
node live/cscp-grand-waterfall/run.js --all-local --ephemeral
node live/autocards/run.js --all-local --ephemeral

# Or test one local MUT against pinned supporting scenario IDs from .env
node live/triad-waterfall/run.js --mut=ec --ec-dir ../Entity-Cards
```

*(Note: in Windows PowerShell 5.1, pass flags directly to `node live/...` rather than `npm run ... -- ...`, because PowerShell 5.1 consumes `--`.)*

---

## 📄 License

MIT © Randy Viosca ([@Random_Variable](https://github.com/viosca))
