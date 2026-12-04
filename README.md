# Home Dashboard for iPad

A full-screen family dashboard for an iPad on the wall or kitchen counter:

- **Clock & weather**: the current temperature, "feels like" and today's high/low, a rain/snow heads-up for the next 12 hours, and a multi-day forecast. Tap the weather for the full day (hour by hour, high/low, chance and amount of rain or snow, wind and gusts, humidity, UV, sunrise and sunset), or tap a forecast day for that day (Open-Meteo, free, no account)
- **Calendar**: events merged from all your Google Calendars, colour-coded, with the current event highlighted. Tap an event for its full details (exact times, calendar, full address and notes). The month button opens a month grid; tap any day to see all of its events, and use ‹ › to move between months
- **Tasks**: the Google Tasks lists you choose (just **Family** by default), sorted by due date. Tap **+** to add one (type or say it, pick the list and an optional due date), and tap a task to check it off (tap again within 2½ seconds to undo)
- **Groceries**: type, tap the mic, or tap the barcode button and scan a product to add items ("milk, eggs and bread" becomes three items). The list lives in Google Tasks (the **Groceries** list unless you pick another in Settings), so it is also on your phone in the Google Tasks app at the store.
- **Ask Gemini**: a voice assistant in a pop-up. Tap the button, ask out loud, and the answer appears and is read aloud; follow-up questions keep the conversation going. It knows what's on the dashboard ("What's on tomorrow?", "Do we need eggs?") and can add to the grocery list or start a timer when you ask
- **Messages**: a family message board kept in a Google Tasks list called **Messages**. Post from your phone or tap **+** on the iPad, address a message to someone so it gets their coloured name tag, and tap it to clear it.
- **School lunches**: Monday to Friday lunch orders (titled with your child's name, set in Settings); tap a day to edit, with quick picks for repeat orders
- **Timers**: tap the timer button (top right) for 5, 10, 15 or 20 minutes, or a custom time with a name. Running timers count down under the clock, and a full-screen alert beeps and says what's done
- **Night clock**: from 10 PM to 6 AM the screen goes black with a dim clock; tap to wake

There are no servers to run and nothing to pay for. The dashboard is a static web page, and your Google data comes from a small script that runs inside your own Google account.

```
index.html, app.js, styles.css, manifest.webmanifest, icon-*.png   ← the dashboard (host these)
apps-script/Code.gs, apps-script/appsscript.json                   ← the Google back end
```

You can try it right away: open `index.html` from any web host and it runs on **demo data**. Groceries and lunches you add in demo mode are saved on that device only.

---

## Step 1: Google back end (about 10 minutes)

Do this on a computer, signed in to the Google account that owns your calendars.

1. Go to **https://script.google.com** → **New project**. Rename it "Home Dashboard".
2. Delete the sample code in `Code.gs` and paste in the whole of `apps-script/Code.gs`. Click 💾 **Save**.
3. In the left sidebar, click **Services ➕**, choose **Google Calendar API**, then **Add**. Do it again for **Google Tasks API**. Keep the default identifiers `Calendar` and `Tasks`.
4. In the toolbar's function menu, choose **`setup`** and click **▶ Run**.
   - Google asks for permission: **Review permissions** → pick your account → **Advanced** → **Go to Home Dashboard (unsafe)** → **Allow**. ("Unsafe" only means Google hasn't reviewed a script you wrote for yourself.)
   - The **Execution log** lists the calendars it found and ends with **`YOUR DASHBOARD KEY → …`**. Copy that key.
5. Click **Deploy → New deployment** → ⚙️ **Web app**, and set:
   - **Execute as:** Me
   - **Who has access:** Anyone *(needed so the iPad can reach it without signing in; the key keeps strangers out)*
   - Click **Deploy** and copy the **Web app URL** (it ends in `/exec`).

**Which calendars show up?** Pick them on the dashboard itself: ⚙️ **Settings → Calendars** has a checkbox for every calendar in your account. Unticking one hides it on the dashboard only, not in Google Calendar. Until you pick, the dashboard shows the calendars ticked in Google Calendar's sidebar on the web, and **Match Google Calendar** switches back to that. A calendar added later won't appear until you tick it, unless you're following Google Calendar's ticks.

- To include someone else's calendar (a partner's, say), have them share it with your Google account (**Settings → [their calendar] → Share with specific people**).
- To add a school or team calendar that has an iCal link, use **Other calendars ➕ → From URL**.
- To rename calendars, or to keep one off the dashboard entirely (it won't even get a checkbox), edit `CONFIG` at the top of `Code.gs`.

**Which task lists show up?** ⚙️ **Settings → Tasks** has a checkbox for every Google Tasks list. New tasks added with **+** can go into any of the lists shown, starting with Family; the dashboard remembers the list you used last. Until you pick, the Tasks card shows only the list called **Family**, or every list if you don't have one called that. **Use default** switches back. The default list names are set by `DEFAULT_TASK_LISTS` in `Code.gs`.

**Which list holds the groceries?** ⚙️ **Settings → Groceries** lets you choose any Google Tasks list. Until you pick, it's the list called **Groceries**, which `setup` creates if needed. Items added on the iPad go into that list, and checking them off on the iPad or in the Google Tasks app updates both. The grocery list never appears in the Tasks card, so it isn't shown twice.

**Updating `Code.gs` later** (after editing it, or when pasting in a newer version):
1. Select all the code in the editor, paste the new code over it, and click 💾 **Save**.
2. Go to **Deploy → Manage deployments → ✏️ → Version: New version → Deploy**. The URL and key stay the same. Without this step, the dashboard keeps using the old version.

## Step 2: Put the dashboard online (free, HTTPS)

The dashboard must be served over **https://**. Otherwise the iPad blocks the microphone button.

**Easiest: Netlify Drop.** Go to **https://app.netlify.com/drop** and drag in the `home-dashboard` folder. You get a URL like `https://something.netlify.app` (a free account keeps it permanently).

**Or GitHub Pages.** Create a repository, upload these files, then go to **Settings → Pages → Deploy from branch → main / (root)**. Your URL will be `https://<username>.github.io/<repo>/`. The code contains no secrets: your key lives only on the iPad.

## Step 3: Set up the iPad

1. Open your dashboard URL in **Safari** and tap ⚙️ (top right).
2. Paste the **Web app URL** and **Dashboard key**, then tap **Test connection** and look for ✓ Connected.
3. Search for your town under **Weather** and pick °C/°F. Check the other options, then tap **Save**.
4. Tap **Share → Add to Home Screen**. Always launch it from that icon: it opens full screen with no Safari bars.
   - Home Screen apps keep their own storage, so if the settings don't carry over, open ⚙️ again in the Home Screen app. Typing a long URL on the iPad is a pain, so on your computer open the dashboard, fill in Settings, tap **Copy setup link**, send the link to the iPad (AirDrop, Messages or email), and paste it into **Paste a setup link → Import**.
5. Kiosk settings:
   - **Settings → Display & Brightness → Auto-Lock → Never**
   - **Settings → Accessibility → Guided Access → On.** Then in the dashboard, triple-click the top (or Home) button → **Start**. This locks the iPad to the dashboard; triple-click again and enter your passcode to leave. Under **Guided Access → Display Auto-Lock**, choose **Never**.
   - Keep it plugged in. If your iPad offers it (**Settings → Battery → Charging**), turn on the **80% limit** to protect the battery.

The page refreshes Google data every 5 minutes and weather every 15, reloads itself at 3:30 AM to stay fresh, and keeps showing the last data if the Wi-Fi drops (the status pill turns red).

**Updates install themselves.** About every 30 minutes the dashboard checks whether the website has a newer version and, if so, reloads. You can also tap ⚙️ → **Reload dashboard**. The version number is at the bottom of Settings. If you change the files yourself, raise the `?v=` numbers in `index.html` and `APP_VERSION` in `app.js` to the same new value, or iPads won't notice the change.

---

## Adding groceries by voice

- **Mic button on the dashboard**: tap it and say "milk, eggs and bread", then just stop talking. Items are split on commas and "and", but common pairs like "mac and cheese" and "salt and pepper" stay together. On the iPad's Home Screen app this uses Gemini to write down what you said (see "Voice on the iPad" under Ask Gemini), so it needs the Gemini key and the newest `Code.gs`. Without them, tap the text box and use the 🎤 key on the keyboard instead.
- **"Hey Siri, add groceries"** works from your iPhone, Apple Watch, HomePod or the iPad itself:
  1. Open the **Shortcuts** app → **➕** → add the action **Dictate Text**.
  2. Add **Get Contents of URL**. Paste your Web app URL, tap ▸ to expand it, and set **Method: POST** and **Request Body: JSON** with three text fields:
     - `key` = your dashboard key
     - `action` = `addGrocery`
     - `text` = the **Dictated Text** variable
  3. Optionally add **Show Notification** ("Added!").
  4. Name the shortcut **Add groceries**. Now say "Hey Siri, add groceries", then "milk and bananas".

  The shortcut adds to the list called **Groceries**. If you picked a different grocery list in the dashboard's Settings, set `GROCERY_LIST_NAME` in `Code.gs` to that list's name (then deploy a new version) so Siri and the dashboard use the same list.
- **Phone at the store**: open the **Google Tasks** app, go to your grocery list, and check items off. They disappear from the dashboard too.

## Scanning groceries

Tap the barcode button in the Groceries card (next to the mic) and hold a product's barcode up to the camera, about a hand's length away.

- The product is looked up in [Open Food Facts](https://world.openfoodfacts.org), a free product database, and its name appears in a box, for example "Kraft Smooth Peanut Butter 1 kg". Edit it if you like, then tap **Add to list**. The camera stays on for the next item; tap **Done** when finished.
- If a product isn't in the database (some store brands aren't), type a name for it instead.
- The scanner starts with the **front camera**, since a dashboard on a stand usually has its back camera facing the wall. **Use back camera** switches, and the dashboard remembers your choice.
- The first time, the iPad asks for permission to use the camera. If you said no, go to **Settings → Safari → Camera** and choose **Allow** (or **Ask**).
- Only the barcode number is sent to Open Food Facts, nothing else. The barcode reader is the open-source ZXing library, included in `vendor/` (Apache 2.0 licence), and loads only when you open the scanner.

## Ask Gemini

Tap **Ask Gemini** and a pop-up starts listening straight away. Ask out loud, and just stop talking when you're done. The answer appears in the pop-up and is read aloud. Tap the mic again for a follow-up: the pop-up remembers the conversation until you tap **New conversation**, or for 15 minutes after you last used it. You can also type. The speaker button turns reading aloud on or off; there's the same switch in ⚙️ **Settings → Ask Gemini**.

Google doesn't allow the Gemini website to be shown inside another page, so the pop-up talks to Gemini through your Apps Script. That needs a free Gemini API key, which you add once (about 2 minutes, on a computer):

1. Go to **https://aistudio.google.com/apikey**, sign in with your Google account, and click **Create API key**. Copy the key.
2. In **script.google.com**, open your Home Dashboard project → ⚙️ **Project Settings** → **Script Properties** → **Add script property**. Property: `GEMINI_API_KEY`, value: your key. Click **Save script properties**.
3. Paste in the newest `Code.gs` (if you haven't already) and save. Choose **`testGemini`** in the function menu and click **▶ Run**. Allow the new permission ("Connect to an external service"). The log should show a short hello from Gemini.
4. **Deploy → Manage deployments → ✏️ → Version: New version → Deploy.**

**What Gemini knows about your dashboard.** With ⚙️ **Settings → Ask Gemini → Share dashboard info with Gemini** ticked (the default), every question also sends a short, plain-text summary of what the dashboard shows:

- the weather now, today's high/low and the next three days
- calendar events that haven't ended yet in the days the Calendar card shows (title, time, calendar, first line of the location; not event notes)
- open tasks with their due dates, the grocery list, this week's lunch orders and the message board

So you can ask "What's on tomorrow?", "When is soccer?", "Do we need eggs?" or "What's Sam having for lunch Thursday?". Gemini can only read this summary; it can't change your calendar, tasks or messages. Untick the box to send just your question, the date, time, your town and your units.

**Gemini can do two things for you**, when you ask (or say yes when it offers):

- **Add to the grocery list**: "Add eggs and butter to the grocery list", or "What can I make with chicken and rice? … Yes, add what I'm missing."
- **Start a kitchen timer**: "Set a 12-minute timer for the pasta."

What it did shows under its answer in green (for example "✓ Timer started: Pasta, 12 min"), and the item or timer appears on the dashboard as usual, so you can check it off or cancel it there.

Good to know:
- The key stays in your Apps Script, never on the iPad or on GitHub.
- The summary goes to Google the same way your question does. Google's free tier has daily limits that are generous for a family, and Google's terms let it use free-tier conversations to improve its products. If that matters to you, untick **Share dashboard info with Gemini**, and don't put anything private in calendar titles, tasks or messages.
- The first time after the dashboard reloads (it does so every night), iPadOS only lets a page talk after it's been tapped. If **Ask Gemini** is the very first thing you tap, the answer shows **Tap to hear the answer**; after that it reads answers aloud on its own. (The dashboard avoids "unlocking" speech in the same tap that turns the mic on, because that can cut the mic off. Tapping the mic to stop recording does unlock it.)

**Voice on the iPad.** iPadOS doesn't let Home Screen web apps use Safari's speech recognition. That's why older versions said the mic "isn't available". So the dashboard records your question with the microphone, which Home Screen apps *are* allowed to use, and sends the recording through your Apps Script to Gemini. Gemini works out what you said, which shows in the chat as your question, and answers it. The grocery, task and message mic buttons work the same way, with Gemini just writing down what you said.
- Paste the newest `Code.gs` and deploy a new version (steps 3–4 above). With an older script, the pop-up asks you to.
- The first time (and sometimes after the iPad restarts), iPadOS asks to use the microphone: tap **Allow**. If you tapped **Don't Allow**, turn it back on in the iPad's **Settings → Safari → Microphone** (on newer iPadOS: **Settings → Apps → Safari → Microphone**), then close and reopen the dashboard.
- The mic button turns red and grows a little as you talk. It stops by itself about 1½ seconds after you stop talking, or tap it to stop sooner.
- The dashboard doesn't keep the recording. It goes to Google the same way a typed question does (see the note about Google's free tier above). The mic turns off as soon as you stop talking.
- In Safari (not the Home Screen app), the dashboard still uses Safari's own speech recognition if Siri & Dictation are on, and switches to recording if Safari refuses.
- **Open the Gemini website** at the bottom of the pop-up still opens the full Gemini site if you need it.

## Timers

Tap the **timer button** (top right, between the sync status and ⚙️) to open Timers.

- Or just ask Gemini: "Set a 10-minute timer for the eggs."
- Tap **5**, **10**, **15** or **20 min** to start one straight away, or enter minutes and seconds under **Custom** and tap **Start**. Type a **Name** first (for example "Pasta") to label it; otherwise it's called "10-minute timer" and so on.
- The soonest timer counts down under the clock, with "+2" when more are running. Tap it to see them all, add a minute, pause or cancel.
- When a timer finishes, a full-screen alert shows its name, beeps every second or so (for up to 3 minutes), and says "Pasta is done." Tap **Stop**, or **+1 minute** to keep going. It also wakes the night clock.
- Timers keep running if the dashboard reloads, and it won't install an update in the middle of a timer.
- For the beep to sound, the iPad needs its volume up and must not be muted. A timer that finished while the dashboard was reloading beeps once the screen has been touched.

## Messages

The Messages card shows the open tasks in a Google Tasks list called **Messages**, newest first. `setup` creates the list, or you can pick another in ⚙️ **Settings → Messages**.

- **Set it up once:** in ⚙️ **Settings → Messages**, give the card a title (for example "Messages for the kids") and the names to address messages to, separated by commas. Both are saved on the iPad only.
- **Post from the iPad:** tap **+**, choose who it's for (or Everyone), and type or say the message.
- **Post from your phone:** add a task to the **Messages** list in the Google Tasks app. Start it with a name and a colon, such as `Sam: piano at 4`, to address someone. A task's details appear under the message, and its date shows as "for today" or "for Friday".
- **Clear a message:** tap it once it's been read (tap again within 2½ seconds to undo). It's marked complete in Google Tasks.
- **"Hey Siri, message the kids":** make a Shortcut exactly like the grocery one, but with `action` = `addMessage`.

## Privacy & security

- Your Google data never passes through anyone else's server. The iPad talks directly to *your* Apps Script, which runs as *you*.
- The exception is Ask Gemini: your question (and, if **Share dashboard info with Gemini** is ticked, a summary of the dashboard) goes from your Apps Script to Google's Gemini API. On the iPad that includes the recording of a spoken question, and of anything said to the grocery, task or message mic buttons. See "Ask Gemini" above.
- The web app URL plus the key give access to your calendar titles, tasks and lists, so treat the setup link like a password. If it leaks, run **`resetKey`** in Apps Script and enter the new key on the iPad.

## Troubleshooting

| Symptom | Fix |
|---|---|
| "Google sent back a web page instead of data" | Redeploy with **Who has access: Anyone** and use the URL ending in `/exec`. |
| "Wrong dashboard key" | Re-copy the key from the `setup()` log (or run `setup` again; it prints the same key). |
| What's the cloud next to the timer button? | The sync status: a green cloud with ✓ and the time of the last sync with Google (tap to sync now). Amber: one section failed (for example, the Tasks API wasn't added); tap it to see which. Red with a slash: "Offline", Google can't be reached. |
| Event details have no notes | Paste the newest `Code.gs` and deploy a new version: older scripts don't send event notes. |
| Gemini doesn't know what's on the calendar | Tick ⚙️ Settings → Ask Gemini → **Share dashboard info with Gemini**, and update to the newest `Code.gs` (older scripts cut the summary short). |
| A calendar is missing | Tick it in ⚙️ Settings → Calendars on the dashboard. If it isn't listed there, check `EXCLUDE_CALENDARS` in `Code.gs`. |
| Settings says to update the Apps Script | Paste the newest `Code.gs` and deploy a new version (see "Updating `Code.gs` later"). |
| Tasks card is missing some lists | By default it shows only **Family**. Tick more lists in ⚙️ Settings → Tasks. |
| Settings looks different from this guide | The iPad is running an older copy: tap ⚙️ → **Reload dashboard**, and check the version at the bottom of Settings. |
| Weather says "Sample" | Set your town in Settings → Weather. |
| Gemini says it isn't connected | Follow the steps under "Ask Gemini" above. |
| The mic says "The microphone is blocked" | iPad **Settings → Safari → Microphone** (on newer iPadOS: **Settings → Apps → Safari → Microphone**): set it to **Ask** or **Allow**, then close and reopen the dashboard. |
| Gemini pop-up says to paste the newest `Code.gs` to talk from the Home Screen app | Your Apps Script is older than the voice recording support: paste the newest `Code.gs` and deploy a new version. |
| The mic button says "Tap the mic to talk" | iPadOS didn't let the recording start on its own. Tap the mic once more. |
| Adding a task says to update the Apps Script | Paste the newest `Code.gs` and deploy a new version (see "Updating `Code.gs` later"). |
| Messages card says to update the Apps Script | Paste the newest `Code.gs` and deploy a new version (see "Updating `Code.gs` later"). |
