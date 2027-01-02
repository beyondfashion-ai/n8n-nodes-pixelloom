# n8n-nodes-pixelloom

Pixelloom community node for managing image uploads and asynchronous image-to-video renders in n8n.

> **Limited preview open.** Direct API renders are open (1 active render, 3 per UTC day). Credit purchases are temporarily paused — join the waitlist and sign in with the same email for 30 free trial credits (3 renders): https://pixelloom.dev/waitlist?source=n8n

## Install

In n8n, open **Settings > Community Nodes**, choose **Install**, and enter `n8n-nodes-pixelloom`. Follow the confirmation prompts and restart n8n if requested.

## Credentials

Create a **Pixelloom API** credential and paste your API key. Keep the key private. The node uses it for Pixelloom API calls; presigned image uploads and video downloads are sent directly to their returned URLs without the API credential.

## Operations

- **Account > Get Account** returns available credits, active jobs, and account limits.
- **Pricing > Get Pricing** returns current machine-readable pricing information.
- **Upload > Upload Image** reads an incoming n8n binary property and returns its `upload_id`.
- **Render > Create Render** supports `i2v`, `flf2v`, and `t2v`. Image modes upload their input images, then submit the resulting upload IDs. The result includes the render ID, status, the idempotency key, and the upload IDs that were used. A first request also returns the price and poll interval. A replay of the same key returns the stored render status instead.
- **Render > Get** reads the current render state and error/refund details.
- **Render > Get Download URL** returns a short-lived URL; use it promptly.
- **Render > Download Video** fetches the MP4 immediately into binary property `data`.
- **Render > Delete Render** marks a completed render for deletion. It cannot cancel a running render.

The node does not wait or poll internally. Connect **Render > Create** to an n8n **Wait** node, then **Render > Get**. Use an IF node to route `queued`, `payment_pending`, or `running` back through Wait; route `succeeded` to Download Video; and stop on `payment_failed`, `failed`, `rejected`, or `cancelled`. Wait the `poll_after_s` value returned by Create. The Get output adds `recommended_wait_s`, which is the `Retry-After` value when the API sent one and 15 seconds otherwise. This field is added by the node and is not an API field.

## Service limits and cost

Each render costs **10 credits**. Credit purchases are **PayPal-only**. Uploads require available render credits (at least 10) or a completed purchase. Pixelloom returns silent video of 124 frames at 24 fps (about 5.17 seconds), at 1344×768 landscape or 768×1344 portrait. This node cannot send the `likeness_consent` confirmation, so input images that show a photoreal person are rejected here. Use the direct API for those, and see the Acceptable Use Policy. Drawings, illustrations, objects and places work normally. Uploads accept PNG, JPEG, or WebP up to 20 MiB.

See [Pixelloom documentation](https://pixelloom.dev/docs) for current service terms and API details.

## Errors and idempotency

Failures raise a standard n8n error that shows the HTTP status and the Pixelloom error code, for example `HTTP 409, idempotency_conflict`. A 429 error also shows `Retry after N seconds` in its description. Turn on **Continue On Fail** to receive the error text as an item instead of stopping the run. Correct invalid inputs or credentials before retrying. Do not automatically resubmit a failed render as a new request.

Create Render generates and returns a fresh idempotency key when its field is empty. Image modes upload their images on every run, and the API compares the upload IDs as part of the request. To retry the same render safely, reuse the original key and also set **Options > First Frame Upload ID** (and **Last Frame Upload ID** for First and Last Frame) to the `upload_ids` returned by the first run. When Create fails, for example on a timeout, the same `idempotency_key` and `upload_ids` appear in the error description and, with Continue On Fail, in the output item. A timed-out request may already have created the render, so retry with that key instead of starting a new one. The node then skips the upload and replays the same request. A supplied key must be 22 to 128 characters from A-Z, a-z, 0-9, underscore, or hyphen. Do not turn on n8n's **Retry On Fail** for Create Render with an empty key, because every attempt would create a new key and could create a second paid render.

**Options > Seed** is sent only when you add it. Without it the API picks the seed.

## Use as an AI agent tool

The node is marked as usable as a tool. A Render > Create call spends 10 credits, so give an agent this node only when that spending is intended.

## Development

```sh
npm install
npm run build
npm run lint
npm test
```
