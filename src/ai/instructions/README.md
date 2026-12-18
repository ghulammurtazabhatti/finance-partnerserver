# How to edit the chat helper

The file `agent.md` in this folder tells the AI how to behave. It is plain text. You can change it.

## How to change it
1. Open `agent.md`.
2. Change the text and save.
3. In development (`NODE_ENV=development`) the next chat message already uses your new text.
   In production, restart the server.

## Good examples
Add one clear rule per line, in simple words:

- `Call the user "sahib" or "sahiba" only if they ask for it.`
- `After showing a day, add one short saving tip.`
- `If the user writes in Urdu script, keep replies under two sentences.`

## Please keep
- The rules under **Changing things** and **Numbers**. Without them the AI may claim it saved something, or make up numbers.
- The rules under **Safety**.

## Do not put here
- Passwords, keys, or anything private. This file is sent to Google Gemini with every message.

## Things this file cannot change
- The AI can never save by itself. The server always asks for Yes first.
- New actions (tools) are defined in `../tools.ts`, not here.

## Try your change
Run `npm run ai:try` in the `server` folder. It sends 10 example sentences and prints what the AI chose.
This uses your key and counts towards your quota.

## Turn the AI off
In `server/.env` write `AI_ENABLED=false` and restart the server. The app then uses its simple rules.
