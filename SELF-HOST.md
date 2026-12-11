# Run your own Postiz and plan your first week

This is the full upstream open-source scheduler, not a calendar mockup or a hosted account. The application code is licensed under [AGPL-3.0](LICENSE); anyone may use, modify and share it under that license. You do not need a Postiz subscription for self-hosting. A server or a network's API may still cost money.

This fork adds, all free and on your own computer when you want:

- **AI writing with any provider**, chosen in **Settings → AI provider**: a model on this computer with [Ollama](https://ollama.com), your GitHub Copilot subscription through GitHub Models, OpenAI, or any OpenAI-compatible service, with a switch to turn a model's slow "thinking" off. The AI post generator is offered without billing.
- **AI pictures and videos from a generation server on this computer** (`LOCAL_STUDIO_URL`), instead of paid image and video services.
- **A built-in design editor** that needs no license key.
- **Clipping on this computer**: long videos of your media library become captioned vertical clips (section 4).
- **A setup guide for every network** in **Settings → Social networks** and **Add Channel**: what you can post, the developer site, the exact callback address to register, and boxes to save the keys without editing files.
- A setup helper and configuration check for a personal installation.

The setup helper installs this fork's published app image, which has all of them; the official Postiz image has none (section 1).

## 1. Start a personal installation

You need Git, **Node.js 22+**, and a running **Docker engine with Compose v2.24.4+**. On a Mac, install and start a compatible runtime such as [Docker Desktop](https://docs.docker.com/desktop/setup/install/mac-install/). `docker info` should succeed and `docker compose version` should print a version. No `pnpm install`, source compilation, social credentials or AI key is required for this route.

For a **new installation with empty volumes**, from a terminal:

```sh
git clone https://github.com/shivam098/postiz-app.git
cd postiz-app
node var/docker/personal.mjs init
node var/docker/personal.mjs check
docker compose up -d
```

`init` writes `docker-compose.override.yaml` in the checkout. It generates fresh application/database secrets once, pins this fork's published image (`ghcr.io/shivam098/postiz-app:v2.26.3-free.1`, built from Postiz v2.26.3) by digest (Apple silicon and x86 Linux supported), adds the `clipper` service for clipping on this computer (built and started only when you ask for it, see section 4), and binds published ports to your computer's loopback interface. The override is excluded from Git and Docker build contexts. Keep a private backup. **Do not run init against an existing Postiz database, regenerate its password, or overwrite its override.** Existing users can run `check` against their current Compose project without initializing anything.

**To build the app image yourself** instead, for example after changing the code (about 20 minutes, Docker needs about 8 GB of memory for it), build it from your checkout and point the override at it:

```sh
docker buildx build --load -f Dockerfile.dev -t postiz-fork:local --build-arg NEXT_PUBLIC_VERSION=fork .
```

In `docker-compose.override.yaml`, set `image: postiz-fork:local` under `services.postiz`, then run `docker compose up -d postiz`. The database gets the fork's one extra table by itself when the app starts.

**Open [http://localhost:4007](http://localhost:4007)** and create your local account. This is your server, not `platform.postiz.com`. The first boot may take a few minutes. To distinguish an unready service from a bad login:

```sh
docker compose ps
curl -fsS http://localhost:4007/api/
```

The second command should return `App is running!`. It tests the web API, not the publishing worker. To verify the worker can reach its Temporal namespace:

```sh
docker compose exec -T postiz node -e "fetch('http://127.0.0.1:3002/health/status').then(async r => { console.log(r.status, await r.text()); process.exitCode = Number(!r.ok) })"
```

Expect HTTP 200 and `{"status":"ok"}`. From the checkout, `docker compose stop` pauses the stack and `docker compose start` resumes it. Every part restarts by itself whenever Docker starts again, for example after your computer restarts: start Docker (or run `colima start`) and the app is back in about a minute. Do not remove volumes to troubleshoot a login problem. Your computer and Docker must be awake when a post is due; closing the browser is fine.

## 2. Connect one account, then prove one post

1. Pick a test account you own on a network that authorizes through its own sign-in page, such as LinkedIn. First configure its developer app and permitted callback (instructions below); if it requires public HTTPS, finish the domain setup in section 5 before connecting. In **Calendar → Add Channel**, select that platform and authorize on its site. Use the [provider registration guide](https://docs.postiz.com/self-host/providers/overview) for the network you actually use.
2. Select the actual destination. A successful LinkedIn login does not itself select a company Page; a Facebook user is not the Facebook Page you intend to publish to.
3. Click an empty calendar slot, enter a short test, and **Save as Draft**. Reopen it. A draft can have a date on the calendar and still never publish.
4. When you personally want to send it, choose a future time and **Add to calendar**. Check the browser time zone. Leave the server running.
5. After the due time, open the card and the destination itself. Confirm the right account, content, time and visibility. A TikTok inbox handoff still needs a person to finish publishing; an unaudited integration can be private.

**For a provider that needs developer credentials:** open **Settings → Social networks** (or click the network in **Add Channel**, which shows **Needs setup** until it is ready). Its guide says what you can post there, links to the developer site, shows the exact callback address to register (it differs per network) and has boxes for the keys: paste them and press **Save keys**, then connect. These are your developer-app settings, not an end user's password. A network marked as needing a public address downloads your pictures and videos from the app, so its media posts only work once the app has one (section 5). Keys can also go in the private override, under `services.postiz.environment` (for example `LINKEDIN_CLIENT_ID` and `LINKEDIN_CLIENT_SECRET`): there they win over the app and show as set by the server configuration. After editing the override, run `node var/docker/personal.mjs check`, then `docker compose up -d postiz`. Changing `.env` alone does not override literal values in the upstream Compose file.

## 3. Use it efficiently every week

| When | Action | Why it saves work |
|---|---|---|
| Once per brand | Put related channels in a customer group. Set posting slots per channel. Save a **Set** for the channel combination you use most. | You pick a client/combination once instead of rebuilding a distribution list for each post. A set restores destinations/settings, not old copy. |
| Once per voice | Save a signature for the CTA or disclosure you reuse. Leave auto-add off if it only makes sense on some platforms. | Reuse the text without putting the wrong footer on every network. |
| At the start of the week | Open Week view, choose three slots, create three drafts and tag them by campaign. Write in **Global**, then detach only the channel needing a different length, media or mention. | One edit reaches the channels that still share a version. Each detached variant has its own preview, settings and schedule. |
| Before scheduling | Check destination, required fields, media and time in each preview. Share a draft preview link for feedback if needed. | A comment or a resolved thread is **not** a publishing lock. Keep it a draft until you decide to schedule. Anyone with the preview link can read that post. |
| After publication | Check remote receipts per channel. If one fails, fix that channel only. If a timeout may have happened after acceptance, inspect the remote feed and use result reconciliation where supported before retrying. | Avoid publishing a successful channel twice just because another failed. |
| End of the week | Compare the same metric and date window on a supported channel. Duplicate a useful post into a new draft and adapt it. | Missing analytics are not zero, and duplicating a draft is not the same as republishing a live card. |

**A useful first exercise:** write one announcement for two channels. Keep the long version on LinkedIn, detach the shorter channel, and give the two cards different times. Send a preview before scheduling. You have now practiced the main workflow without treating every network as identical.

## 4. Turn on extras only when you need them

| Feature | What is required beyond a local installation |
|---|---|
| Social publishing and insights | Authorize your own accounts. Many providers require developer apps, scopes, quotas or review. Account/post analytics and allowed media differ by provider. [Rules by channel](https://docs.postiz.com/general/platforms/overview) |
| API, CLI and agent clients | Start at **Settings → Developers**. Point the client at **your** server, not the Cloud default. Start by listing channels or creating a draft; confirm it appears in the calendar before automating schedules. Keep the workspace key private. [API](https://docs.postiz.com/public-api/introduction) · [CLI](https://docs.postiz.com/cli/introduction) · [MCP](https://docs.postiz.com/mcp/setup) |
| RSS, callbacks and engagement rules | Use **Settings → Auto Post** to bring feed items in as drafts. Use **Webhooks → Send Test** before relying on a callback. Plugs and comment-triggered actions are limited to supported providers and permissions. |
| AI writing | **Settings → AI provider.** *Free AI on this computer:* install [Ollama](https://ollama.com), run `ollama pull qwen3.6:35b` (23 GB; any chat model works, smaller ones answer faster), choose the option and press **Save**, then **Test**. Leave **Thinking before answering** off: a thinking model otherwise spends about a minute before each answer. *Your GitHub Copilot subscription:* create a fine-grained token with the **Models: read** permission, paste it, **Load models** and pick one. *OpenAI or another compatible service:* paste its key. It applies straight away to writing, the assistants, the post generator and Auto Post. |
| AI pictures and videos | *On this computer:* a generation server that answers `/api/generate` and `/api/jobs/:id`, set with `LOCAL_STUDIO_URL` (from the container, `http://host.docker.internal:<port>`) and `AI_IMAGE_PROVIDER: "local-studio"` in the override; pictures then come from it, and videos get a **Local studio** generator that runs in the background and adds the clip to the media library when it is done. A picture takes minutes, a video can take an hour. *Paid:* OpenAI image models with an OpenAI key. |
| Visual design editor | Built in and free: sizes, backgrounds, text, images, shapes, layers and AI pictures, exported as a PNG to the post. |
| Long-video clipping | Free on this computer for videos of your media library: the `clipper` service and an AI model (below). The hosted route for YouTube links needs R2, RunPod media workers, Deepgram and Oxylabs. Clips can become drafts. Core scheduling does not require any of it. Use media you have rights to process. [Clipping setup](https://docs.postiz.com/self-host/configuration/clipping) |
| Teams and email | Add members in Settings; use a shareable team invitation or configure SMTP/Resend for mail. A team invite, a client connect link and a post preview link do different things. |

The check reports **BLOCKED** for missing core settings, **PARTIAL** for incomplete optional keys and **SET** for supplied keys. It checks core configuration and selected extras, not all provider contracts. It never prints values, contacts providers, sends a post, or treats a credential as evidence of account approval. For a custom Compose layout, let the helper read Compose's output privately:

```sh
COMPOSE_FILE=your-compose.yaml node var/docker/personal.mjs check
```

### Make clips on this computer

Clipping turns a long video of your media library into short vertical clips (1080x1920) with word-by-word captions. Everything runs here: the `clipper` service cuts and captions with ffmpeg and transcribes with faster-whisper, and your AI model picks the moments. No RunPod, Deepgram, Oxylabs or R2 account is used, and YouTube links are never downloaded: upload the videos you have rights to.

1. It needs this fork's app image (what `init` installs; the official image ignores the clipper) and an AI model: `OPENAI_API_KEY`, or a model on this computer through `OPENAI_BASE_URL` (see `.env.example`).
2. A new `init` writes the `clipper` service and the five settings that point the app at it. For an existing installation, add them to your override:

```yaml
services:
  postiz:
    environment:
      RUNPOD_API_URL: "http://clipper:8000/v2"
      RUNPOD_API_KEY: "local"
      RUNPOD_INGEST_ENDPOINT_ID: "ingest"
      RUNPOD_CLIPPER_ENDPOINT_ID: "clip"
      LOCAL_CLIPPER_URL: "http://clipper:8000"
  clipper:
    build: ./var/docker/clipper
    profiles: ["clipping"]
    restart: unless-stopped
    volumes:
      - postiz-uploads:/uploads/
    networks:
      - postiz-network
```

3. Run `docker compose up -d clipper postiz`. A plain `docker compose up -d` leaves the clipper out; naming it builds it with its speech model, which needs the internet once (a few minutes, about 2 GB), and from then on it restarts with the rest. `check` reports `SET  Local clipping` once the AI key is set as well. If you never start the clipper, delete the five settings, or the app offers clips it cannot make.
4. In the media library, hover a video and click **Make clips**. Choose how many clips (1 to 10), how the horizontal picture fills the vertical clip (**Whole picture** over a blurred copy of itself, or **Fill the screen**, which cuts the sides), and optionally channels: every clip then becomes a draft post on them, nothing is scheduled. The clips appear in the media library when they are ready.

Transcribing takes about a third of the video's length on a laptop processor, and each clip a few seconds to a minute after that. One clipping runs at a time, up to 20 a day, for videos up to an hour and a half (`LOCAL_CLIPPER_MAX_MINUTES` raises it on a fast computer). `docker compose logs -f clipper` shows what it is doing and `docker compose exec clipper python -m unittest` tests it. The clipper publishes no port and only reads and writes the media volume. A faster, less accurate speech model is a build argument: `build: { context: ./var/docker/clipper, args: { WHISPER_MODEL: base } }`.

## 5. Before relying on it unattended

Use an always-on server and HTTPS for remote access, OAuth and providers that fetch your media. The generated profile is intentionally local. For a [Caddy reverse proxy](https://docs.postiz.com/self-host/reverse-proxies/caddy) running on the Docker host, use **`reverse_proxy 127.0.0.1:4007`**; `5000` is the container port. Set `MAIN_URL` and `FRONTEND_URL` to your public HTTPS origin and `NEXT_PUBLIC_BACKEND_URL` to that origin plus `/api`. Keep internal services private and leave `NOT_SECURED` unset.

**A free public address for a computer at home, with [Tailscale Funnel](https://tailscale.com/kb/1223/funnel):** install Tailscale, sign in, then run `tailscale funnel --bg 4007` and approve Funnel in the page it links to. It prints your address, for example `https://my-mac.tailnet-name.ts.net`. Put that address in `MAIN_URL` and `FRONTEND_URL` and add `/api` for `NEXT_PUBLIC_BACKEND_URL` in the override, run `docker compose up -d postiz`, and from then on open the app at that address instead of localhost. The callback addresses in the setup guides change with it, so register those. It works while the computer is awake; `tailscale funnel --https=443 off` takes it down.

Publishing free software does not require opening your own server to new signups. The upstream Compose file allows registration. Before exposing your deployment, decide who may register and incur vendor costs: for a personal server, create your account locally and set `DISABLE_REGISTRATION: "true"` under `postiz.environment` if you do not want further public signups. Recreate the app after editing. In this fork the AI provider and the network keys saved in the app belong to the whole installation: the admin of any account can change them. Review the [token-storage options](https://docs.postiz.com/self-host/configuration/token-encryption) before connecting production accounts.

Back up the private override, application database, media, and Temporal persistence. Restore to a separate instance with delivery paused before trusting a backup. The app image is deliberately pinned: review a new upstream version and its migrations, test it on a copy, then update the digest deliberately. Pulling `latest` is not an upgrade plan. The fork does not grant Postiz Cloud's provider approvals, commercial support, mobile distribution rights or third-party licenses.

**Repeatable check for maintainers:** `node --test var/docker/personal.test.mjs`. The manual [self-host smoke workflow](.github/workflows/personal-smoke.yml) uses a disposable Linux runner, starts the pinned stack, checks the web/API/worker, and signs into an ephemeral local workspace. It uses no real social accounts or API keys.
