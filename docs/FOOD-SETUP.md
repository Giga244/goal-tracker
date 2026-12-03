# Food photos: setup guide

This guide turns on the "📷 Add food" button, where the app looks at a photo of your food and estimates the calories.

You do this **once**. It takes about 15 to 20 minutes and is easiest on a computer.

Typing calories yourself works without any of this.

## How it works, in one minute

- Your app is on a public website, so a secret key can never be put inside it. Anyone could read it there.
- So the key lives in a tiny private server of your own (a "Cloudflare Worker", which is free).
- The app sends the photo to your server. Your server adds the secret key and asks the AI (Claude). The answer comes back to the app.
- Your server only answers when it gets your passcode, so strangers cannot use it and spend your money.
- The photo is made small before it is sent, and it is never saved, neither in the app nor on your server.

You will make two things: an **AI key** (part 1) and the **private server** (part 2). Then you connect the app (part 3).

Keep a note open (for example the Notes app) to hold two things for a few minutes: the AI key and your passcode.

---

## Part 1: get the AI key

1. Open **https://platform.claude.com** and make an account (or sign in).
2. Add credit: open **Settings**, then **Billing**, and buy credit. **5 dollars is plenty to start**; it pays for a few hundred food photos.
   - This is prepaid. When the credit is used up, the AI just stops answering. It cannot take more money by itself, as long as you leave "auto reload" switched off.
3. Make the key: open **Settings**, then **API keys**, and choose **Create key**. Give it a name such as `goal-tracker`.
4. The key is shown **only once**. It starts with `sk-ant-`. Copy it into your note.

Treat this key like a bank card number. Do not send it to anyone, and never put it in the app or on GitHub. It only goes into Cloudflare, in part 2.

---

## Part 2: make the private server

### 2a. Create the Worker

1. Open **https://dash.cloudflare.com** and make a free account (or sign in). No bank card is needed.
2. In the menu on the left, open **Workers & Pages**.
3. Choose **Create application** (it may be called **Create**).
4. Pick the simplest starting point, the **Hello World** example (it may be called "Start with Hello World!").
   - If it asks to connect GitHub, you do not need that. Look for the Hello World or template option instead.
5. Give it a name, for example `goal-food`, and press **Deploy**.

Cloudflare changes its screens now and then, so a button may have a slightly different name. If you get stuck here, tell Claude what you see on the screen.

### 2b. Put the server code in

1. Open this page and copy **everything** on it (click in the page, select all, copy):
   **https://raw.githubusercontent.com/Giga244/goal-tracker/main/worker/food-worker.js**
2. Back in Cloudflare, open your Worker and choose **Edit code**.
3. Delete all the code that is already in the editor, and paste yours in its place.
4. Press **Deploy**.

### 2c. Give the server its two secrets

First make up a **passcode**: 12 characters or more, for example four random words with dashes. Write it in your note. Do not reuse a password from somewhere else.

1. In your Worker, open **Settings**.
2. Find **Variables and Secrets** and press **Add**.
3. Choose the type **Secret**. Name: `ANTHROPIC_API_KEY`. Value: paste the AI key from part 1.
4. Add another one. Type **Secret**. Name: `APP_PASSCODE`. Value: your passcode.
5. Press **Deploy** so the changes take effect.

Type the two names exactly as written, in capital letters with the underscores.

### 2d. Copy the server address

On your Worker's page you will see its address. It looks like this:

`https://goal-food.your-name.workers.dev`

Open it in a new browser tab. You should see: **Goal Tracker food server is running.** Copy the address into your note.

---

## Part 3: connect the app

On your iPhone:

1. Open Goal Tracker, then **Settings**.
2. Find **Food photos (AI)**.
3. In **Server address**, type the address from part 2d.
4. In **Passcode**, type your passcode.
5. Tap **Save and test**. You should see **Connected. Food photos are ready.**

Now you can delete the AI key from your note. Keep the passcode somewhere safe: you need it again if you get a new phone or reinstall the app, because it is not put in the backup file.

### If "Save and test" shows a problem

| What it says | What to do |
| --- | --- |
| Wrong passcode | The passcode in the app is not the same as `APP_PASSCODE` in Cloudflare. Type it again in both places. |
| The server has no passcode yet | `APP_PASSCODE` is missing in Cloudflare, or shorter than 12 characters, or you did not press Deploy after adding it. |
| The server has no Anthropic API key yet | `ANTHROPIC_API_KEY` is missing in Cloudflare, or you did not press Deploy after adding it. |
| Could not reach your food server | Check the address for a typing mistake. It must start with `https://` and end with `workers.dev`. Check your internet. |

"Save and test" only checks the address and the passcode. It does not spend money. The first real photo checks the AI key too: if it says the key is wrong or there is no credit, fix that in part 1 or 2c.

---

## Part 4: use it

1. **Make the goal.** Tap **+ Add goal**. Name it (for example `Calories`), choose **Number with a target**, type your target (for example `2500`), and switch on **This is my calories goal**. Save. If you already have a calories goal, tap its pencil and switch that on.
2. **Photo.** On the goal, tap **📷 Add food**. Take a photo or choose one from your gallery. Wait a few seconds.
3. **Check.** You see the food name, the portion the AI assumed, calories, protein, carbs and fat. Change anything that looks wrong. If you ate half of it, or two, tap **Half** or **Double**. Then tap **Add to today**.
4. **Typing instead.** Tap **Type food**, write for example `2 eggs and toast`, then **Estimate with AI**. Or tap **Type the calories myself** to enter the numbers with no AI.
5. **The list.** Under the goal you see what you ate today. Tap an item to change it or delete it. The total goes into your Calories goal by itself.
6. **Stats.** The Stats screen shows a calories chart for the last 7 days.

Tips for better estimates: take the photo from above, with the whole plate in view and good light. The AI guesses the portion from what it sees, so always look at the portion line. It is an estimate, not a measurement.

---

## What it costs

The app shrinks every photo first (to about 1000 pixels on the long side), so requests are small.

| | Roughly |
| --- | --- |
| One food photo | 1 to 2 US cents |
| One typed food ("2 eggs and toast") | under 1 cent |
| Typing the calories yourself | free |
| The Cloudflare server | free (the free plan allows far more requests a day than one person needs) |

So 5 photos a day is roughly 2 to 3 dollars a month. These numbers use Anthropic's listed prices for the model `claude-opus-5-5` at the time this was written; see the current prices at https://platform.claude.com.

### Make it much cheaper (optional)

The server uses Anthropic's most careful model by default. A lighter model costs roughly 30 times less (well under a tenth of a cent per photo) but is less careful with portions and unusual foods.

To switch: in Cloudflare, open your Worker, **Settings**, **Variables and Secrets**, **Add**. Type **Text**. Name: `CLAUDE_MODEL`. Value: `claude-haiku-5-5`. Press **Deploy**. To go back, delete that variable.

---

## Keeping it safe

- The AI key exists in one place only: the secrets of your Cloudflare Worker. It is not in the app, not in GitHub, and not in your backup file.
- The passcode is stored on your phone only, and is not in the backup file either.
- A wrong passcode gets no answer from the AI and costs nothing.
- Your credit is prepaid, so even in the worst case nobody can spend more than what you bought.
- If you ever think the passcode or the key got out: change `APP_PASSCODE` in Cloudflare (and in the app), and at platform.claude.com delete the old key and create a new one.

## When the app's server code changes

If a later version of the app needs newer server code, repeat step 2b: copy the code from the link, paste it over the old code in **Edit code**, and press **Deploy**. Your secrets stay as they are.
