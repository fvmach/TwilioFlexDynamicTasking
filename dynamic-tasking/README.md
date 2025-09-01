# Flex Conversations Launcher (MVP)

A Twilio Flex **plugin + Functions** bundle that lets agents:

* Search and list active **Twilio Conversations** (WhatsApp-first).
* Quick-view recent messages in a modal.
* **Create a Flex Interaction** (Task) for any Conversation and route it via TaskRouter.
* Open via a **magic link**: `/conversations/view?customer-address=whatsapp:+E164`.

This is the **minimal, working MVP**. See **Known hiccups & TODOs** for polish items.

---

## Contents

* [What’s included](#whats-included)
* [Architecture](#architecture)
* [Prerequisites](#prerequisites)
* [Environment variables](#environment-variables)
* [Install & run (local dev)](#install--run-local-dev)
* [Deploy Functions](#deploy-functions)
* [Build & deploy the Flex plugin](#build--deploy-the-flex-plugin)
* [Using the app](#using-the-app)
* [Endpoints (Functions)](#endpoints-functions)
* [Troubleshooting](#troubleshooting)
* [Known hiccups & TODOs](#known-hiccups--todos)
* [Tech stack](#tech-stack)
* [License](#license)

---

## What’s included

**Flex plugin**

* `src/index.js`

  * Registers notifications with templated content (`{{message}}`).
  * Adds route `/conversations/view` and a SideNav link.
  * Wraps Paste `CustomizationProvider`.

* `src/components/ConversationsView.jsx`

  * Search + table of Conversations.
  * Derives **Customer**, **Queue**, **Category** from list **and** details payloads.
  * Modal with recent messages.
  * **Join** button calls `/join-conversation`, which **creates a Flex Interaction**.

**Twilio Functions & Assets**

* `GET  /list-conversations` – returns recent/active conversations (WhatsApp-first).
* `GET  /get-conversation-details?sid=CH…` – messages, participants, attributes.
* `POST /join-conversation` – **creates a Flex Interaction** using:

  * `channel.type = 'whatsapp'`
  * `channel.properties.media_channel_sid = <Conversation SID>`
  * `routing.properties.workspace_sid = WS…` (env)
  * `routing.properties.workflow_sid  = WW…` (env)
  * `routing.properties.task_channel_unique_name = 'chat'`
  * `routing.properties.attributes = { from: 'whatsapp:+E164', known_worker: 'WR…' }`

---

## Architecture

```
Agent UI (Flex) ─────────────▶ /conversations/view
   │                                   │
   │ search / view / join              │
   ▼                                   ▼
Functions:                    Conversations API (list, details)
 - list-conversations
 - get-conversation-details    Flex Interactions API (create)
 - join-conversation  ────────────────▶ TaskRouter (Workspace/Workflow/Queue)
                                        ▼
                                  Flex Task → Reservation → Chat Canvas
```

**Join flow (precise Interactions payload)**

* `channel.type = 'whatsapp'`
* `channel.properties.media_channel_sid = CHxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx`
* `routing.properties.workspace_sid = WS…` (env)
* `routing.properties.workflow_sid  = WW…` (env)
* `routing.properties.task_channel_unique_name = 'chat'`
* `routing.properties.attributes = { from: 'whatsapp:+E164', known_worker: 'WR…' }`

---

## Prerequisites

* Node 18+
* Twilio CLI with:

  * **Flex Plugins** plugin
  * **Serverless Toolkit**
* A Flex project (Flex UI 2.x)
* **Conversations Service** (SID `IS…`)
* **TaskRouter** Workspace (`WS…`), Workflow (`WW…`), and at least one Queue
* WhatsApp number or sandbox configured on the account

---

## Environment variables

Set these in **Functions → Environment** (or your `.env` if running serverless locally):

**Required**

* `CONVERSATIONS_SERVICE_SID` → `ISXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX`
* `TWILIO_WORKSPACE_SID`     → `WSXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX`
* `WORKFLOW_SID` *(or `DEFAULT_WORKFLOW_SID`)* → `WWXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX`

**Automatically present on Functions**

* `TWILIO_ACCOUNT_SID`
* `TWILIO_AUTH_TOKEN`

**Optional**

* `DEFAULT_QUEUE_SID` (if you want a default Queue)
* `MESSAGING_SERVICE_SID`, `WHATSAPP_BUSINESS_NUMBER` (only if your list/details logic needs them)

> If Functions are **Protected**, the plugin already sends `Authorization: Bearer <Flex JWT>`.

---

## Install & run (local dev)

```bash
# 1) Install dependencies
npm install

# 2) Start the Flex plugin (auth via CLI profile)
twilio flex:plugins:start
```

This runs the plugin with the Flex dev proxy so GraphQL/auth works in the browser.

---

## Deploy Functions

If you’re using the Twilio Serverless Toolkit locally:

```bash
# From the functions project directory (where your serverless.yml lives)
twilio serverless:deploy \
  --environment=dev \
  --service-name dynamic-tasking-plugin \
  --force
```

Copy the deployed domain (e.g., `https://dynamic-tasking-plugin-8421.twil.io`) and confirm `SERVERLESS_DOMAIN` in `ConversationsView.jsx` points to it.

---

## Build & deploy the Flex plugin

```bash
# Build and deploy a new version
twilio flex:plugins:deploy \
  --major \
  --changelog "MVP of Conversations Launcher" \
  --description "List & Join via Interactions"

# Release it
twilio flex:plugins:release \
  --plugin ConversationsPlugin@x.y.z \
  --name "Conversations MVP" \
  --description "Release"
```

---

## Using the app

* In Flex, open **Conversations** from the SideNav or go to `/conversations/view`.
* Type a filter (e.g., `whatsapp:+5511999…`) to narrow the list.
* Click **View** to open the modal with recent messages.
* Click **Join** to create a **Flex Interaction** (Task) that routes via your Workflow.
* **Magic link** from an external CRM:

  ```
  https://flex.twilio.com/conversations/view?customer-address=whatsapp:+551199998888
  ```

  The view will auto-search, load details, and you can tap **Join**.

---

## Endpoints (Functions)

### `GET /list-conversations?search=<term>`

Returns a list like:

```json
{
  "conversations": [
    {
      "sid": "CHxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
      "dateCreated": "2025-08-29T14:10:22Z",
      "attributes": "{\"category\":\"priority\",\"queueName\":\"VIP\"}",
      "customerAddress": "whatsapp:+55119…",
      "proxyAddress": "whatsapp:+1415…"
    }
  ]
}
```

> `attributes` may be a JSON string; the plugin parses it.

---

### `GET /get-conversation-details?sid=CH…`

Returns:

```json
{
  "conversation": { "sid":"CH…", "attributes": { "category":"priority","queueName":"VIP" } },
  "participants": [
    { "address":"whatsapp:+55119…", "proxyAddress":"whatsapp:+1415…" }
  ],
  "messages": [
    { "sid":"IM…", "author":"whatsapp:+55119…", "body":"...", "dateCreated":"..." }
  ],
  "customerAddress": "whatsapp:+55119…",
  "queueName": "VIP"
}
```

---

### `POST /join-conversation`

**Body**

```json
{
  "conversationSid": "CH…",
  "customerAddress": "whatsapp:+55119…",
  "workerSid": "WR…"
}
```

**Response**

```json
{ "ok": true, "interactionSid": "KExxx", "conversationSid": "CH…" }
```

---

## Troubleshooting

**Join shows “Failed to join conversation: {{message}}”**

* Ensure `handleJoin` sends:

  * `conversationSid` (CH…),
  * **derived** `customerAddress` (`whatsapp:+E164`),
  * `workerSid` (WR…).
* Check Function logs (Functions & Assets → Logs).
* Verify env vars `TWILIO_WORKSPACE_SID` and `WORKFLOW_SID`.
* Interactions payload must be:

  * `channel.type: whatsapp`
  * `channel.properties.media_channel_sid: CH…`
  * `routing.properties.task_channel_unique_name: chat`

**502 from `/join-conversation`**

* Function threw before responding; ensure try/catch returns JSON.
* If Protected, include Authorization header from Flex (`Bearer ${manager.user.token}`).

**404 from `flex-api …/Channels/...`**

* Don’t call Flex Channels API for **plain Conversations**.
* This MVP creates **Interactions** directly via `/join-conversation`.

**GraphQL error in Flex**

* Use `twilio flex:plugins:start` so the dev proxy injects auth.
* Ensure you’re on the right Flex account/region.

**React “state update on unmounted”**

* Effects in `ConversationsView` use `alive` guards; keep/adapt if you refactor.

**Empty table cells**

* The plugin derives values from `attributes` + `participants` (details cache).
* If your list payload is sparse, values appear after the first details fetch or you can add background hydration with a small concurrency cap.

---

## Known hiccups & TODOs

* **Background hydration**: Optionally prefetch details for each listed Conversation (with concurrency cap) so the table fills immediately.
* **Queue derivation**: For authoritative queue names, include `attributes.queueName` when creating the Conversation or pass it from your routing.
* **Open Chat Canvas**: The Interaction creates a Task; reserving/accepting is handled by Flex. Add custom auto-accept behavior if desired.
* **Reachability warnings (54201)**: Benign; either ignore or enable Reachability in the Conversations Service.

---

## Tech  stack

* **Flex UI 2.x** (plugin, React)
* **Twilio Conversations** (list/details)
* **Twilio Flex Interactions API** (create tasks from Conversations)
* **TaskRouter** (Workspace, Workflow, Queue)
* **Twilio Functions & Assets** (serverless endpoints)
* **Twilio Paste** (UI components)

---

## License

Internal demo / MVP. Adapt to your organization’s standards.
