# Automatio for Beekeeper Studio

A plugin for [Beekeeper Studio](https://www.beekeeperstudio.io). Select rows, ask an AI agent about them, and read its answer in a tab. The agent at [automatio.ai](https://automatio.ai) can search the web and read pages, so it can add what your database does not hold.

For example:

- "Add the official website and the country of each of these companies. Answer with a table."
- "Which of these package versions have a known security fix?"
- "Is this query plan a problem for a table with 40 million rows?" (from the query editor)

![The menu of the selected rows](docs/menu.png)

![A question about two rows and its answer](docs/answer.png)

## Set up

You need Beekeeper Studio 6.2 or newer. The free version is enough.

1. In Beekeeper Studio, open Tools, Manage Plugins, find Automatio and press Install. If it is not in your list, see "Install by hand" below.
2. Make an API key at [automatio.ai, Integrations, API Keys](https://automatio.ai/integrations?tab=api-keys) and tick "Agent runs". "Max credits per job" limits what one question can spend.
3. Paste the key when the plugin asks for it.

An account is free to start: 1,000 credits, no card. Paid plans start at $18 a month.

### Install by hand

1. Download `automatio-1.0.0.zip` from the [latest release](https://github.com/automatio-co/automatio-beekeeper-studio/releases/latest) and unpack it into a new folder named `automatio` in the plugins folder: `~/.config/beekeeper-studio/plugins/` on Linux, `~/Library/Application Support/beekeeper-studio/plugins/` on macOS, `%APPDATA%\beekeeper-studio\plugins\` on Windows.
2. Allow plugins that are not in the list, in the [configuration file](https://docs.beekeeperstudio.io/user_guide/configuration/):

   ```ini
   [pluginSystem]
   unlistedDisabled = false
   ```

3. Start Beekeeper Studio again.

## Use it

| Where | Menu item | What is sent |
|---|---|---|
| Rows of a query result or a table: right-click a cell, a row number, a column name or the corner | Ask Automatio about this | The selected cells as CSV, and your question |
| Query editor: right-click | Ask Automatio about this query | The selected text or the statement under the cursor, and your question |
| Tools menu, or the arrow beside the new tab button | Ask Automatio | Your question |

Above the Ask button you see what goes with your question. Open it to read every character, or press "Send without it".

A question usually takes a minute or a few. If you close Beekeeper Studio, the tab looks for the answer again when you open the same saved connection.

## What is sent, and where

- Your question, the rows or the query shown above the Ask button, and your API key go to `automatio.ai`, and to no other server. Nothing is sent before you press Ask.
- The plugin never runs a query and never reads other tables.
- One question holds 25,000 characters. Rows that do not fit are left out whole, and the plugin says how many are sent.
- Beekeeper Studio keeps the key encrypted on your computer.
- Pictures in an answer become links, so showing it loads nothing from other servers.
- [Privacy policy of Automatio](https://automatio.ai/privacy)

Think before you send rows about people. The answer is written by an AI. Check what matters.

## When something goes wrong

| Message | What to do |
|---|---|
| The API key is wrong or was deleted | Press "Change key" and paste a new one. |
| Could not reach Automatio | Check the connection, then ask again. |
| Too large to send | Select fewer columns. |

Other problems: [open an issue](https://github.com/automatio-co/automatio-beekeeper-studio/issues) or write to support@automatio.ai.

## Development

```bash
npm ci
npm test         # unit tests
npm run build    # dist/ and automatio-<version>.zip (needs zip)
```

CI puts the packed plugin into the real desktop app (6.3.7 on Linux) with a small SQLite database and uses it with mouse and keyboard, with a restart in the middle of a question. The calls to automatio.ai are answered inside that test. Windows, macOS and other databases are not tested.

The plugin is made by Automatio, not by the makers of Beekeeper Studio. MIT licence.
