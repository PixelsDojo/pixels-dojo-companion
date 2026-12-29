# Changelog

## v0.3.6 — 29 December 2026

### What's new

**Land finder removed**
Pixels now has a built-in Industry Search panel, so the companion no longer scans each land you visit or uploads land id, permissions, industries, and soil to the Pixels Dojo server. Chest finder, storage, Pixin chat, taskboard, diary, notebook, and marketplace features are unchanged.

---
## v0.3.5 — 26 December 2026

### What's new

**Works alongside PGA, Voxels, and Enomis Money**
v0.3.4 captured `window.fetch` and XHR methods once at startup. If PGA, Voxels, or the Enomis Money tracker wrapped those APIs afterwards — or wrapped them first and later replaced the chain — the companion could miss game traffic and show level 0 with empty storage. Hooks now chain whatever wrapper is already installed, re-wrap if another extension replaces `fetch` or XHR later, leave `WebSocket` and `MessageEvent.prototype.data` untouched, and find the gameplay scene even when another extension inserts extra Phaser scenes.

**Smaller chat panel**
The companion chat box is narrower and shorter, with tighter padding, so it stays off the Pixels HUD. Pixin / Royagi / Nyanko, Quiet / Normal / Chatty, and Stop / Send stay on the panel.

**Taskboard copy and Marketplace filter**
Open the Taskboard once and the companion keeps a compact copy of your orders. In the Marketplace, click an item to filter the buy search and fill the quantity you still need. If the Marketplace is closed, the name and quantity are copied and a short hint asks you to open it.

**Storage docks to the chat panel**
The Storage window opens beside or over the companion chat instead of the middle of the game, and stays below the HUD.

**Find an item in your chests**
Click an item in Storage to list every chest that holds it, with chest name, land, and quantity. Matching chests on your current land get a pulsing on-screen marker so you can walk straight to them. Click the item again, or Clear highlight, to turn it off.

**Companion matches your avatar size**
Pixin, Royagi, and Nyanko now scale with the live camera zoom and canvas size so they stand at about the same height as your Pixels avatar. He stays side-pinned to the right of the player, not on top of the avatar. The chat panel is a slim 296 px strip tucked to the side edge.

**Laptop Storage and Tasks stay on the chat**
On laptop and medium screens, Storage and Tasks overlay the chat panel. Side-by-side Storage is only used on wide desktops (1500 px and up) when there is room on the right margin.

**Clearer companion type**
Header tabs, chat, Storage, and Tasks share one type scale: 11 px meta, 12 px buttons, 13 px body, 14 px titles, with 28 px tap targets.

**Menu pop-out while chatting**
The chat header now shows only the companion name, a Menu button, and close. Hover or click Menu to open persona, talkativeness, Storage, Tasks, Diary, Premium, and Dismiss.

**Laptop chat stays fully on screen**
The slim panel, input, and Send button stay inside a 12 px right inset. The yellow Torii button hides while chat is open. The Pixin name uses the same pill as Menu and close. Message text uses a compact sans-serif so it fits the 296 px bubble.

---
## v0.3.4 — 24 December 2026

Prepared for Chrome Web Store upload.

### What's new

**Live game library version**
The companion now reads the Pixels client library version from the game's own requests, with a safe fallback if that request has not been seen yet. Debug logs for the chosen version stay behind `localStorage.pxCompanionDebug = '1'`.

**Royagi and Nyanko intros**
Royagi greets players as a quirky old dojo master. Nyanko greets players as a cozy cheerleader. Fallback lines stay clear about trying again.

**Quiet / Normal / Chatty**
Players can set how talkative Pixin, Royagi, and Nyanko are. The preference stays in `chrome.storage.local` and companion requests send only the mode flag.

**Store packaging**
`npm run pack:extension` validates the MV3 manifest, syntax-checks the extension scripts, and writes `release/pixels-dojo-companion-v0.3.4.zip` with `manifest.json` at the zip root. The stale root zip is no longer kept in git.

---
## v0.3.3 — 11 December 2026 (code only, not released yet)

Prepared for the Chrome Web Store. The download on the Releases page is still v0.3.2.

### What's new

**Pixin follows the map zoom**
Pixin's size and his distance from your character now follow the game's map zoom, so he always looks the same next to your character. He glides smoothly while you zoom, is never shorter than 48 px (so you can still click him), and stays on screen. The speech bubble keeps the same size and text size at every zoom and stays just above his head. The zoom is only read, never changed.

**New backend address**
The companion now talks to www.pixelsdojo.xyz/api/companion instead of the old content-hq server. Every call carries the version number (?v=0.3.3).

**Quieter console**
Debug messages only show with `localStorage.pxCompanionDebug = '1'` in the game tab. Two developer test helpers were removed.

**Testing**
`extension-tests/zoom-test.html` is a fake map for checking Pixin at different zoom levels. `extension-tests/shoot.js` takes screenshots at 0.6, 1, 1.6 and 0.25 and measures them.

---
## v0.3.2 — 9 October 2026

### What's new

**Works alongside PGA and Voxels**
Pixels Game Addons (PGA) and the Voxels extension can now run at the same time without breaking the companion. The Phaser hook chains any existing setter rather than replacing it, a 30-second startup fallback poll ensures the game is always detected, and a setter-overwrite warning fires in the console if another extension rewires `window.Phaser` without chaining. On load the console logs `[coexist] detected: Voxels / PGA` so you can confirm all extensions are active.

**Taskboard finds your orders in several ways**
Six independent detection strategies (CSS wildcards, heading-sibling scan, order-class parent scan, Deliver-button ancestor, React-fiber card scan, presentUI fallback) find the taskboard even when PGA has restructured the DOM. Each strategy logs `[taskboard] S1…S6` so nothing fails silently.

**Morning plan picks your best orders first**
The daily "what should I do today?" answer now surfaces ready-to-deliver orders and orders you can craft from stock at the top, followed by the best Stacked offers you can fill. Orders you cannot do yet are ranked last.

**Backend improvements (already live for all players)**
- Strategy answer uses the same profit maths as the top-7 taskboard ranking
- "Have I got…" questions check storage as well as backpack
- Honey source and recipe have-counts include storage totals
- New-player guide gives beginners a step-by-step path for the first day

---

## v0.3.1 — 7 October 2026

### What's new

**Taskboard works again after the Pixels game update**
The extension now reads taskboard orders directly from the game's internal data layer (React fiber props) rather than scraping rendered text. This means future Pixels style updates, class renames, or layout changes won't break the taskboard reader.

**Shows when an order is ready to deliver**
Each order now reports whether the game itself says you can deliver it right now. Orders you have items for are shown with "✓ ready to deliver" in both the companion panel and in answers like "do I have items for my taskboard?"

**Stacked App and Crafting panel made update-proof the same way**
The Stacked offers list and the Crafting detail panel now use wildcard CSS class matching (`[class*="…"]`) instead of exact hashed selectors. A Stacked or Crafting redeploy used to silently break their readers; this closes that gap.

**Quieter console**
Poller errors (Stacked, Crafting, auth interceptor) now log once per session instead of every 200 ms tick. Several verbose debug entries removed.

---

## v0.3.0 — 4 October 2026

### What's new

**Storage pop-up**
A new overlay lets you browse your chest and storage contents from inside the companion panel. Inventory answers now include storage totals alongside backpack counts, grouped by location.

**Pet detection**
The companion reads whether you have a pet active and factors it into relevant answers (energy, feeding).

**Buy vs craft decisions on taskboard orders**
For each taskboard order, the companion calculates whether buying the missing items on the market or crafting them from your stock is cheaper, and shows a "⚡ energy" note for crafting paths. Market-volume warnings appear when there isn't enough listed stock to fill the order.

**Smarter inventory answers**
Items are grouped by location (backpack, house storage, farm chests), use friendly display names throughout, and no longer show spurious chest-not-opened warnings.

**Onboarding — introduce once, not every session**
The companion introduces itself the first time you open it and remembers not to repeat the pitch on future sessions.

**Sabotage yieldstone counts**
"How many yieldstones does the Hearth Hall sabotage give?" and similar questions now pull from static data instead of sending the question to the AI.

---

## v0.2.0 — 2 October 2026

### What's new

**Activity timers**
Crops (Tato, Popberry, etc.), Stove dishes, Woodwork, Metalworking, Kiln, Winery, and other crafting stations now show live countdown timers. Timers are named by crop or item ("Stove · Vinegar", "Woodwork · Axe"), grouped together, and stay on screen when you move between your farm and your house.

**Manual timers moved to the Timers tab**
Manual timers you set yourself live in the Timers tab alongside the activity timers, keeping the Diary tab clean.

**Today's XP in the Diary tab**
Open the Diary and the first thing you see is a "Today's XP" card: your skill XP gains since the start of your local day, sorted from biggest to smallest, with a level-up marker ("Lv 44 → 45 🎉") when you ding. A total row shows how much XP you earned in one session. Tap "Yesterday" to see the previous day.

**Stop button for companion answers**
While Pixin (or Royagi, or Nyanko) is thinking, the Send button turns into a Stop button ■. Click it — or press Esc — to cancel the request and get your question back in the input box.

**Goals fill in skill levels automatically**
If you type a goal like "reach Stoneshaping \<level>", the companion replaces `<level>` with your current level plus one (e.g. "reach Stoneshaping 45") so your goals always show a concrete target.

**Works alongside other Pixels extensions**
Fixed a conflict that could cause issues when other extensions also modify the fetch API or game state.

**Lighter on the game**
Fixed periodic price-check requests that could slow down the game's own asset loading on slower connections.

---

## v0.1.0 — initial release

First public release. Pixin companion with live context, Goals tracker, Taskboard helper, Stacked App viewer, Shopping list, and Skill XP guide.
