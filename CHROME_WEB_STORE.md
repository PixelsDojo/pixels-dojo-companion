# Chrome Web Store submission pack

Ready-to-paste copy and dashboard steps for **Pixels Dojo Companion**.
Privacy policy URL: `https://www.pixelsdojo.xyz/privacy`

Build the upload zip with:

```bash
npm run pack:extension
```

That writes `release/pixels-dojo-companion-v<version>.zip` with `manifest.json` at the zip root.

---

## Store listing

**Name**
Pixels Dojo Companion

**Short summary** (≤132 characters)

```
AI companion for Pixels Online. Ask Pixin, Royagi, or Nyanko about recipes, inventory, taskboard, and earnings.
```

Character count: 111

**Full description**

```
Pixels Dojo Companion is an in-game helper for Pixels Online. Open the torii arch on play.pixels.xyz and ask questions in plain English.

Meet your companions:
• Pixin — a warm, witty companion for learning the game and getting clear answers.
• Royagi — a wise, quirky old dojo master for deeper strategy. Every number and price stays crystal clear.
• Nyanko — a cozy, enthusiastic cheerleader who notices effort, celebrates small wins, and keeps the facts easy to scan.

What it can do:
• Answer questions about recipes, items, tools, energy, and land
• Read your backpack, storage, skills, taskboard, and Stacked offers so answers match your current game
• Help with crafting maths, shopping lists, goals, and activity timers
• Suggest coin and earnings ideas from live marketplace prices
• Choose Quiet, Normal, or Chatty so replies match how talkative you want the companion to be

The companion reads game data to answer your questions. It never plays for you, never clicks or trades on your behalf, and never asks for your wallet seed phrase.

Works in Chrome, Brave, and Edge on play.pixels.xyz.
```

**Category recommendation**
Productivity

**Single-purpose statement**

```
Pixels Dojo Companion has one purpose: help a player understand and plan their Pixels Online session by reading the current game page and answering questions in an in-game panel.
```

---

## Permission justification

**`storage`**

```
The extension uses chrome.storage.local to remember the player's chosen companion, Quiet / Normal / Chatty verbosity, intro flags, goals, timers, shopping list, profile answers, and cached taskboard / Stacked / chest snapshots. This keeps the panel useful across reloads without asking the player to re-enter the same information. No browsing history or unrelated site data is stored.
```

The extension does not request host permissions beyond the content-script match `*://*.pixels.xyz/*`.

---

## Data-use disclosure

Use this for the Chrome Web Store privacy questionnaire. It lists exactly what `extension/content.js` and `extension/injected.js` send, and what stays local.

### Sent to `https://www.pixelsdojo.xyz/api/companion`

Every backend call is HTTPS and includes `?v=<extension version>` so the server can see which versions are still in use.

| When | Endpoint | What is sent |
|---|---|---|
| Player asks a question | `POST /ask` | The question text; current persona (`pixin`, `goat`, or `cat`); verbosity mode flag (`quiet`, `normal`, or `chatty`); live player context (player id, display name, energy, skills, inventory, coins, taskboard, Stacked offers, market prices already fetched, storage chest snapshots, pet flags, faction/guild/VIP flags, map position used by the panel); optional wallet address if the game exposes one; optional profile answers |
| Land snapshot changes | `POST /api/land-report` | Land id, observed time, permissions, industry state, soil tiers |
| Chest opened / updated | `POST /api/player-storage/chest` | Player id, chest id, item list, size, storage name, land id |
| Chest removed | `DELETE /api/player-storage/chest` | Player id and chest id |
| Panel cache restore | `GET /api/player-storage?playerId=` | Player id |
| Intro / profile / XP baseline | `GET`/`POST /api/player-prefs` | Player id and preference keys/values (`hasSeenIntro`, `hasSeenRoyagiIntro`, `hasSeenNyankoIntro`, `playerProfile`, `playerProfileDraft`, `xpBaseline`) |
| Goals, timers, shopping list, notebook, diary | `/api/goals`, `/api/timers`, `/api/shopping-list`, `/api/notebook`, `/api/diary` | Player id and the goal, timer, or shopping-list text the player entered |
| Item / currency labels | `GET /api/items-meta`, `GET /api/currencies` | No player payload |
| Marketplace collector | `POST /api/market/prices` | Item id, min/avg price, volume, and listing rows with listing id, price, quantity, purchased quantity, and created time. Owner id and owner username are stripped before send |
| Marketplace collector queue | `GET /api/market/priority-items` | No player payload |

The extension also calls Pixels' own public game endpoints (`pixels-server.pixels.xyz`) for the item library, English names, and marketplace listings. Those calls go to Pixels, not to Pixels Dojo.

### Stays local

**`chrome.storage.local`** (root key `pixelsCompanion`):
- companion persona, intro flags
- verbosity preference (`quiet` / `normal` / `chatty`); this stays on device. Companion requests send only the mode flag.
- notes, recipes, hearth-hall state, land snapshots
- per-player profile, profile draft, goals-related UI state, XP baselines
- taskboard / Stacked panel caches, activity timers, plot seeds, chest caches

**`localStorage` on the Pixels tab**:
- `pixels-companion-player-id` — a random local id used only until the game player id is known
- `pxCompanionDebug` — optional debug flag; logs stay off unless this is `'1'`

The extension does not sell data, does not use advertising cookies, and does not collect data from sites other than Pixels Online.

### Suggested Chrome Web Store privacy answers

- Personally identifiable information: **Yes** — player id, display name, and wallet address if the game exposes it, sent only to generate companion answers and save the player's own goals/profile
- Health, financial, authentication, personal communications, location, web history, user activity, website content: **No**, except website content limited to the Pixels game page the player already has open
- Data is used only to provide the companion feature
- Data is not sold or used for unrelated purposes
- Data is not used for creditworthiness or lending

---

## Privacy Policy section to add

Paste this onto `https://www.pixelsdojo.xyz/privacy` before submitting the listing.

```
## Pixels Dojo Companion (Chrome extension)

Last updated: 24 December 2026

The Pixels Dojo Companion Chrome extension runs only on Pixels Online (pixels.xyz). It reads game data from the open game tab so it can answer the player's questions.

What the extension sends to https://www.pixelsdojo.xyz/api/companion:
- Questions the player types, the chosen companion (Pixin, Royagi, or Nyanko), the verbosity mode flag (`quiet`, `normal`, or `chatty`), and current game context such as player id, display name, energy, skills, inventory, taskboard orders, Stacked offers, and storage contents
- Wallet address only if the game itself exposes it; we never request a seed phrase or private key
- Land industry snapshots, chest contents, profile answers, goals, timers, shopping-list items, and preference flags
- Aggregated marketplace listing prices (listing id, price, quantity, purchased quantity, created time). Seller owner id and username are not sent

What stays on the player's device:
- chrome.storage.local remembers companion choice, Quiet / Normal / Chatty verbosity, intro flags, profile, timers, and cached panel data. Verbosity stays on device; requests send only the mode flag
- localStorage on the Pixels tab may store a random local player id and an optional debug flag

We use this data only to provide companion answers and the player's own notebook features. We do not sell it, use it for advertising, or collect data from other websites. The extension never automates play and never signs wallet transactions.

To ask about or delete companion data, contact orders@pixelsdojo.xyz.
```

---

## Screenshot checklist

Chrome Web Store requires at least one screenshot. Preferred sizes: **1280×800** or **640×400**.

Capture these from a logged-in `play.pixels.xyz` session:

1. **1280×800** — torii arch visible, Pixin beside the character, panel closed
2. **1280×800** — Pixin panel open with a clear answer (for example “where do I get salt?”)
3. **1280×800** — Royagi selected, intro or strategy answer visible
4. **1280×800** — Nyanko selected, encouraging answer visible
5. **1280×800** — Taskboard or inventory answer showing have / missing counts
6. **640×400** — optional small promo tile crop of the panel + companion

Keep the game UI readable. Do not include other players' names, wallet pop-ups, or debug console output.

Optional store assets:
- Small promo tile: 440×280
- Marquee: 1400×560

---

## Dashboard steps for Lizzy

1. Build the zip locally: `npm run pack:extension`. Confirm the file is `release/pixels-dojo-companion-v0.3.4.zip` and that `manifest.json` is at the zip root.
2. Add the Companion section above to `https://www.pixelsdojo.xyz/privacy` and publish it.
3. Open the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole).
4. Click **New item** and upload `release/pixels-dojo-companion-v0.3.4.zip`.
5. Fill **Store listing**:
   - Name, short summary, and full description from this file
   - Category: Productivity
   - Language: English
   - Upload the screenshots from the checklist
6. Fill **Privacy**:
   - Single-purpose statement from this file
   - `storage` justification from this file
   - Privacy policy URL: `https://www.pixelsdojo.xyz/privacy`
   - Data-use answers matching the disclosure table
7. Fill **Distribution**: public, all regions you want, free.
8. In **Test instructions**, note: install the extension, open `https://play.pixels.xyz`, log in, click the torii arch, ask “where do I get salt?”.
9. Submit for review. Do **not** upload a zip that contains the `extension/` folder as a nested directory.
10. After approval, update the website download button if you want the Store listing to be the main install path.

If review asks for a video or extra screenshots, reuse the same play.pixels.xyz session and keep answers showing exact numbers.
