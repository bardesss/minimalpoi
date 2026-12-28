# 📍 MinimalPOI

**A self-hosted, multi-user map for collecting the places you love — and planning the trips that string them together.**

Drop a pin or paste a link to auto-fill the details, rate the spots you've been, and share one searchable map with your team. When you're ready to go, turn those places into a day-by-day route — all on a server you fully own, with no external services required.

![License](https://img.shields.io/badge/license-MIT-blue) ![Container](https://img.shields.io/badge/image-ghcr.io-2496ED?logo=docker&logoColor=white) ![Backend](https://img.shields.io/badge/FastAPI-Python%203.12-009688?logo=fastapi&logoColor=white) ![Frontend](https://img.shields.io/badge/React%20%2B%20Vite-MapLibre-61DAFB?logo=react&logoColor=black)

**Collect** the places worth remembering, **rate** the ones you've been, and **route** them into a trip — one map, one team, one container you own end to end.

![Map of Lisbon with category-colored pins next to a list of saved places](.github/screenshots/map.webp)

---

## Contents

- [✨ Features](#-features)
- [📸 Screenshots](#-screenshots)
- [🚀 Deploy](#-deploy)
  - [Option A — Docker](#option-a--docker-recommended) · [Option B — docker compose](#option-b--docker-compose) · [Option C — Podman](#option-c--podman)
  - [Other platforms](#other-platforms) · [Unraid](#unraid) · [Proxmox VE (LXC)](#proxmox-ve-lxc)
  - [⚙️ Configuration](#-configuration)
  - [Using Postgres](#using-postgres) · [Migrating to Postgres](#migrating-existing-sqlite-data-to-postgres)
  - [Behind a reverse proxy](#behind-a-reverse-proxy)
  - [Live route collaboration](#live-route-collaboration)
  - [🤖 MCP / AI access](#-mcp--ai-access)
- [⬆️ Upgrading to this release](#-upgrading-to-this-release)
- [🔄 Releases](#-releases)
- [🛠️ Development](#-development)
- [🧰 Tech stack](#-tech-stack)
- [📄 License](#-license)

---

## ✨ Features

### 🗺️ Map & places
- **Interactive map** — a MapLibre map with category-colored pins; click a pin or a list card (showing the place's city and country flag) to open its details, or click anywhere to drop a new place.
- **Search & filter** — narrow the shared list by free text, category, and **visit status** (any · visited · not visited).
- **Two view modes** — switch between *fit-to-results* (auto-frames whatever the filters show) and a *fixed center & zoom*; your choice is remembered.
- **Ratings at a glance** — every place shows its **average rating and review count**, aggregated across everyone's visits.
- **Duplicate detection** — warns you before you save the same spot twice.
- **Customizable basemap** — admins set the map tile source, the attribution for raster tiles, and the default center & zoom. New installs use [OpenFreeMap](https://openfreemap.org/), which needs no API key.
- **Mobile-first** — on phones the list, filters, and detail open as draggable bottom sheets over a full-screen map.
- **Dark mode** — follows your device, or pick light or dark in the account menu. The default basemap switches with it; a basemap you set yourself stays as it is.

### 🔗 Enrichment & quick entry
- **Enrich from a link** — paste a Google Maps or website URL and MinimalPOI auto-fills the name, coordinates, address, phone, image, and description (from OpenGraph, JSON-LD, and Twitter Card metadata), with an optional Google Places key and a Nominatim geocoding fallback; every auto-filled field shows where it came from.
- **Search Google Places** — with a key configured, search by name and pick a result to fill a new place in one step.
- **Worldwide phone numbers** — a country-picker field normalizes entries to E.164 and displays them cleanly formatted.

### 👥 Multi-user & collaboration
- **Accounts & roles** — first-run admin setup, secure cookie login (sessions persist ~30 days), and admin/member roles; admins can enable, disable, re-role, or remove users.
- **Teams** — create teams, add members, and set a **preferred team** that's applied automatically to your new visits.
- **Visits & reviews** — mark a place visited with a **1–5 star rating** and an attributed comment; edit your own review, while admins can moderate.
- **Ownership** — only a place's author (or an admin) can edit or delete it.

### 🏷️ Organization
- **Shared place list** — full create, edit, and delete.
- **Categories** — each with a custom color and icon.
- **Tags** — tracked with usage counts, plus admin-wide **rename and delete**.

### 🧭 Route planner (optional)
- **Build a journey** — an admin-enabled Route module turns your places into a named, dated trip: a **pinned start and end place** (with an optional **round trip** back to the start) wrapping an ordered chain of multi-night **stays** and in-between **stops** (linked POIs or ad-hoc points).
- **Day-by-day itinerary** — the timeline groups the trip under dated day headers (e.g. *THU 16 JUL*), each showing that day's **driving total**; multi-night stays span their whole date range and rest-days fall away.
- **Travel per leg** — each hop shows driving distance and time via **Google Directions**, with an offline **haversine estimate** fallback (flagged *est.*); arrival and departure dates and route totals are derived from the stay nights.
- **Map-primary editor** — a full-screen map draws the numbered polyline while a floating timeline (bottom sheet on mobile) lets you add and **drag a whole row to reorder** stops and re-night stays; **matching numbers** tie each list row to its map pin, **hovering a row highlights** its marker, a **bookmark** flags stops you've saved as places, and adding a place from the map slots it into the best **upcoming** day (never one that's already passed).
- **Weather per day** (optional) — a second admin toggle, **off by default**, puts a daily forecast icon and high / low on each day header, fetched by your server from the keyless **Open-Meteo** API. Each day is forecast at the coordinates of its first stop, rounded to ~1 km, which is all it sends besides the trip dates; it caches for an hour and never appears on a public share link.
- **Share your route** — export a **Strava-style image** of the whole trip in three social formats (square, story, landscape), either over the **map** or as a **transparent overlay** to drop on your own photo, with MinimalPOI branding, the route name and dates, and a distance / days / stops stat strip.
- **Shared & exportable** — every member sees all routes (only the creator or an admin can edit), export any route as **GeoJSON, GPX, or KML**, and attach tickets or confirmations (PDF or image, magic-byte checked, 10 MB cap) to any stop or stay.

### 💾 Data, images & backups
- **Import & export** — bulk-import from **GeoJSON or CSV** (with server-side duplicate detection and automatic category matching), and export your whole collection as **GeoJSON**.
- **Full backup & restore** — download a complete **ZIP archive** of everything (places, photos, users, teams, comments, ratings, settings) and restore it into a fresh instance.
- **Local images** — enriched images are downloaded and served from your own server, and manual upload works too (auto-converted to WebP, 10 MB cap).

### 🔒 Security & self-hosting
- **Hardened by default** — per-action rate limiting, an encrypted-at-rest Google API key, auto-`Secure` login cookies over HTTPS, and a non-root, health-checked container.
- **Sessions you can end** — logging out ends that user's session on **all of their devices**, not just the current browser (API tokens for MCP clients stay valid). Disabling a user, or changing their password or role, signs them out everywhere and revokes their API tokens.
- **Update notifications** — checks GitHub releases and tells you when a newer version is out.
- **Simple to run** — ships as a single multi-arch **Linux** image (`linux/amd64` + `linux/arm64`, so it runs on x86 servers and ARM boards / Apple Silicon alike), stores everything in SQLite on one volume, and needs **no external services**.

---

## 📸 Screenshots

The businesses, people and reviews shown are made up. Map: [OpenFreeMap](https://openfreemap.org/) © [OpenMapTiles](https://www.openmaptiles.org/), data from [OpenStreetMap](https://www.openstreetmap.org/copyright).

**Place details** with tags, notes and your team's reviews

![Details of a restaurant, with tags, notes and three reviews, beside the map](.github/screenshots/place.webp)

**Route planner** with a day-by-day itinerary

![Six-day route from Lisbon to Porto, with the itinerary beside the map](.github/screenshots/route.webp)

**Dark mode**

![The map and place list in dark mode](.github/screenshots/map-dark.webp)

**On a phone**

<img src=".github/screenshots/mobile.webp" alt="The map above the place list on a phone" width="300">

---

## 🚀 Deploy

MinimalPOI runs as one container on **port 7676** — the app process runs **non-root** (default uid/gid `10001`, overridable via `PUID`/`PGID`), with a built-in **healthcheck**. All state (database, images, signing key) lives in a single `/data` volume, and the container fixes that volume's ownership on startup so upgrades and bind-mounts just work.

### Option A — Docker (recommended)

```bash
docker run -d \
  --name minimalpoi \
  -p 7676:7676 \
  -v minimalpoi-data:/data \
  --restart unless-stopped \
  ghcr.io/bardesss/minimalpoi:latest
```

### Option B — docker compose

```bash
docker compose up -d
```

### Option C — Podman

The image is a standard OCI container, so every `docker` command above works
verbatim with `podman` — just swap the binary:

```bash
podman run -d \
  --name minimalpoi \
  -p 7676:7676 \
  -v minimalpoi-data:/data \
  --restart unless-stopped \
  ghcr.io/bardesss/minimalpoi:latest
```

`podman-compose up -d` runs the bundled `docker-compose.yml` too. For a
rootless Podman setup, set `PUID`/`PGID` to your own uid/gid (`id -u` / `id -g`)
so the `/data` volume stays writable.

Then open **http://localhost:7676** and create your admin account on the first-run setup screen. 🎉

> 💡 **Pin a version** instead of `latest` for reproducible deploys, e.g. `ghcr.io/bardesss/minimalpoi:3.8`.

> 🔐 **Permissions & upgrades.** The container fixes `/data` ownership on startup, so upgrades and bind-mounts work with no manual steps. Set `PUID`/`PGID` (e.g. `1000`) to match your host user for bind-mounts.

### Other platforms

MinimalPOI is a single container with one `/data` volume, so it drops into any
container manager without special handling.

- **Portainer** — create a **Stack**, paste this repo's [`docker-compose.yml`](docker-compose.yml)
  into the web editor, and deploy. Or add a standalone container using image
  `ghcr.io/bardesss/minimalpoi:latest`, publish port `7676`, and mount a volume
  at `/data`.
- **Coolify / Dokploy / CapRover** — add a new service from the Docker image
  `ghcr.io/bardesss/minimalpoi:latest`, expose port `7676`, and attach a
  persistent volume at `/data`. Set `TRUST_PROXY=1` since these platforms put a
  reverse proxy in front (see [Behind a reverse proxy](#behind-a-reverse-proxy)).
- **Synology / QNAP / TrueNAS SCALE** — in Container Manager / Container Station,
  pull `ghcr.io/bardesss/minimalpoi:latest`, map host port `7676` → container
  `7676`, and bind a folder to `/data`.

### Unraid

Add MinimalPOI as a custom container template. In **Docker → Add Container**,
set **Template repositories** (or just fill the fields manually) using
[`deploy/unraid-template.xml`](deploy/unraid-template.xml) from this repo — it
pre-configures the `7676` web UI port, a `/data` appdata path, and Unraid's
default `PUID=99` / `PGID=100`. After it starts, click the container's WebUI to
reach the first-run setup screen.

### Proxmox VE (LXC)

[`proxmox/`](proxmox/) holds a [Proxmox VE Community Scripts](https://community-scripts.org/)
installer that sets MinimalPOI up in an unprivileged Debian 13 LXC. It runs natively, without
Docker: Python 3.14 via uv, a frontend built in the container, and a systemd
`minimalpoi` service running one uvicorn worker on `:7676`. Run this in the Proxmox host shell:

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/bardesss/minimalpoi/main/proxmox/ct/minimalpoi.sh)"
```

When it finishes, open `http://<ct-ip>:7676` to reach the first-run setup screen.
Data (database, images, `secret.key`) is stored in `/data` inside the container and settings
in `/opt/minimalpoi.env`. To update, run the same one-liner in the **container's** console. It
installs the latest release and leaves `/data` alone. (The container's built-in `update` command only
works for scripts listed on community-scripts.org, and MinimalPOI isn't listed yet.) The Docker-only `PUID`/`PGID`/`TRUST_PROXY` variables don't
apply here. Behind a reverse proxy, set `FORWARDED_ALLOW_IPS` in `/opt/minimalpoi.env` to the
proxy's IP and run `systemctl restart minimalpoi`.

### ⚙️ Configuration

**No environment variables are required.** Everything persists in the `/data` volume (`minimalpoi.db`, uploaded images, and an auto-generated `secret.key`).

| Variable | Default | Purpose |
| --- | --- | --- |
| `PUID` | `10001` | User ID the app runs as. Set to your host user (often `1000`) when bind-mounting a directory. |
| `PGID` | `10001` | Group ID the app runs as. Pair with `PUID`. |
| `SECRET_KEY` | auto-generated in `/data/secret.key` | Signing key for login cookies — set it yourself only if you'd rather manage it. |
| `SESSION_LIFETIME_DAYS` | `30` | How long a login stays valid before you have to sign in again. |
| `NOMINATIM_ALLOW_PRIVATE` | unset | Set to `1` to let the Nominatim URL from Settings point at a private/LAN address (a self-hosted Nominatim). Only that host is exempt from the private-address block. |
| `MAX_BODY_MB` | `50` | Largest request body accepted, in MiB (413 above it). Backup restore (`/api/restore`) is exempt and uses `RESTORE_MAX_BYTES` instead. |
| `RESTORE_MAX_BYTES` | `524288000` (500 MiB) | Largest backup, in bytes: the restore upload, the archive's unpacked size on restore, and the largest backup **Download backup** will produce (it refuses with a 413 rather than hand out a file restore would reject). Raise it on both the old and the new instance if your images and attachments outgrow it. |
| `TRUST_PROXY` | unset | Honor `X-Forwarded-*` from a reverse proxy (real client IP + scheme). Set to `1` when running behind nginx/Caddy/Traefik/etc. |
| `FORWARDED_ALLOW_IPS` | `127.0.0.1,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16,fc00::/7` | Trusted proxy IPs/CIDR ranges when `TRUST_PROXY` is set. Defaults to loopback and private networks. Set it to your proxy's IP for stricter setups, or `*` to trust any sender (only if the port is unreachable except via the proxy). |

#### Outbound requests

MinimalPOI needs no external service to run. Two Settings toggles are the only
things that make the server call out on your behalf, and both are off until you
turn them on:

- **Enable Route planner** by itself calls nothing. Per-leg driving distances
  use Google Directions only once you save a Google API key; without one, legs
  fall back to an offline haversine estimate.
- **Show weather on routes** makes the server fetch a daily forecast from
  [open-meteo.com](https://open-meteo.com), which needs no key and no account.
  Your browser never contacts Open-Meteo: requests go out from the server, so no
  viewer's IP address is exposed, and results are cached in memory for an hour.
  Each request carries the latitude and longitude of one place on the route,
  **rounded to 2 decimal places (about 1 km)**, plus the dates it is wanted for
  — nothing else. No place names, no user or instance identifier, and no
  coordinates for places outside a route. Every day of a route is forecast where
  it is spent: at that day's first stop, or at the stay it belongs to on a day
  with no stop of its own. Days sharing a rounded coordinate are fetched
  together, and only days within Open-Meteo's 16-day range are fetched at all;
  public route share links get no weather, and with the toggle off
  `/api/routes/{id}/weather` returns 404.

### Using Postgres

By default MinimalPOI stores everything in SQLite on the `/data` volume — no
database setup required. If you'd rather run Postgres, set `DATABASE_URL` to
a `postgresql+psycopg://user:pass@host:5432/minimalpoi`-style connection
string; with no `DATABASE_URL` set, the app stays on SQLite.

You can either bring your own Postgres instance, or use the bundled one via
the `postgres` compose profile:

```bash
docker compose --profile postgres up -d
```

That starts a `postgres:19-alpine` service alongside the app, with its own
named volume. Then uncomment the `DATABASE_URL` line under the `app`
service's `environment:` block in [`docker-compose.yml`](docker-compose.yml)
to point the app at it.

For non-Docker installs, install the optional extra and set `DATABASE_URL`
the same way:

```bash
pip install "minimalpoi-backend[postgres]"
```

Postgres **14 or newer** is required.

### Upgrading the bundled Postgres

This applies only if you run the bundled `postgres` profile. Bring-your-own
Postgres installs are unaffected.

The bundled service now runs `postgres:19-alpine`, and its volume mounts at
`/var/lib/postgresql` rather than `/var/lib/postgresql/data`, because Postgres 18
and later keep the data directory in a per-major subdirectory.

Postgres 19 will not start on a Postgres 16 data directory. It exits with an
error naming the directory it found, and because the service is set to
`restart: unless-stopped` the container then restart-loops;
`docker compose logs postgres` shows the message. Nothing is deleted and no
empty database is served, but the bundled database stays unavailable until you
move the data across.

**If you have already switched** and the container is looping, go back to 16
first so that you can take a backup: set the image to `postgres:16-alpine` and
the mount to `minimalpoi-postgres:/var/lib/postgresql/data`, then
`docker compose --profile postgres up -d`. Your data is still there.

Then:

1. Open **Settings → Backup & restore**, use **Download backup**, and keep the archive
   somewhere safe. Later steps remove the old database.
2. Stop the stack: `docker compose --profile postgres down`.
3. If you want a way back, copy the volume before emptying it. Check its name
   first with `docker volume ls`. It is `<compose project>_minimalpoi-postgres`,
   and the project name defaults to the directory you cloned into, so it is
   `minimalpoi_minimalpoi-postgres` for a plain clone but not after a rename.

   ```bash
   docker volume create minimalpoi-pg16-copy
   docker run --rm -v minimalpoi_minimalpoi-postgres:/from \
     -v minimalpoi-pg16-copy:/to alpine \
     sh -c "cat /from/PG_VERSION && cp -a /from/. /to/"
   ```

   The `cat` is deliberate. A volume name that does not exist makes Docker
   create an empty one rather than fail, so without that check the copy reports
   success and copies nothing.

4. Remove the old volume, so version 19 can initialise a fresh one:
   `docker volume rm minimalpoi_minimalpoi-postgres`
5. Put `postgres:19-alpine` and the `/var/lib/postgresql` mount back, and start
   the stack again. Postgres 19 initialises an empty database, which is what
   restore needs.
6. Restore the archive. The fresh database makes the app show the first-run
   setup screen, so create an admin account to get in, then use **Settings →
   Backup & restore**. The restore replaces that account together with the
   rest of the instance, so sign in afterwards with your old credentials.

Note that `docker compose --profile postgres down -v` deletes the live Postgres
volume along with the stack. Your step 3 copy is not managed by compose, so that
command leaves it alone.

API tokens are not part of a backup, so MCP clients need new tokens afterwards
(**Settings → API access**). Images, attachments and `secret.key` live on the
`/data` volume, which this change does not touch, so encrypted settings keep
working.

To go back to Postgres 16, stop the stack with
`docker compose --profile postgres down`, then put your step 3 copy back. Remove
and recreate the live volume rather than copying over it, so that no Postgres 19
data directory is left inside:

```bash
docker volume rm minimalpoi_minimalpoi-postgres
docker volume create minimalpoi_minimalpoi-postgres
docker run --rm -v minimalpoi-pg16-copy:/from \
  -v minimalpoi_minimalpoi-postgres:/to alpine \
  sh -c "cat /from/PG_VERSION && cp -a /from/. /to/"
```

Postgres 16 does start with a leftover `19/` directory present, but leaving it
there makes a later retry of the upgrade fail for a reason this section does not
cover. Then set the image to `postgres:16-alpine` and the mount to
`minimalpoi-postgres:/var/lib/postgresql/data`.

A database-level `pg_upgrade` avoids the dump and restore and is quicker for a
large database, but it needs an image carrying both major versions: the official
image will not start version 19 while a version 16 cluster is in the volume. See
[docker-library/postgres#37](https://github.com/docker-library/postgres/issues/37)
for that route.

### Migrating existing SQLite data to Postgres

Back up your data volume first. Point `DATABASE_URL` at a **fresh, empty** Postgres, then run the one-shot copy:

- Docker: `docker compose run --rm -e DATABASE_URL=postgresql+psycopg://minimalpoi:change-me@postgres:5432/minimalpoi app python -m app.migrate_sqlite_to_postgres`
- Non-Docker: `DATABASE_URL=postgresql+psycopg://user:pass@host:5432/minimalpoi python -m app.migrate_sqlite_to_postgres`

It refuses to run against a non-empty target. Image files and the encryption key live on the data volume (not the database), so keep the same volume mounted. After a successful migration, set `DATABASE_URL` permanently on the app service and restart.

### Behind a reverse proxy

If you put MinimalPOI behind a TLS-terminating reverse proxy at a (sub)domain
root (e.g. `poi.example.com` → the container's `:7676`), set `TRUST_PROXY=1`
(and optionally `FORWARDED_ALLOW_IPS` to your proxy's IP; the default trusts private ranges only) so the app sees the
real client IP for rate-limiting and the correct `https` scheme for the
**`Secure`** login cookie and the public **share URL** (`/s/<token>`) — without
it, everything looks like it's coming from the proxy over plain HTTP.

> ⚠️ **`TRUST_PROXY` makes the app trust `X-Forwarded-*` headers.** Only
> enable it when uvicorn is reachable **only** through your proxy. If the
> container port is published beyond the proxy — e.g. this repo's default
> `docker-compose.yml` maps `ports: "7676:7676"`, exposing it on the host/LAN —
> a client that reaches uvicorn directly can spoof `X-Forwarded-For`/
> `X-Forwarded-Proto` to defeat IP rate-limiting or fake an `https` scheme.
> Either don't publish the port to untrusted networks (bind it to
> `127.0.0.1` or drop the host mapping once the proxy is the only path in),
> or set `FORWARDED_ALLOW_IPS` to your proxy's specific IP. By default only
> loopback and private ranges (`10/8`, `172.16/12`, `192.168/16`, `fc00::/7`) are
> trusted; a proxy on a public IP needs `FORWARDED_ALLOW_IPS` set explicitly.
> Avoid `*`.

**nginx**

```nginx
server {
    listen 443 ssl;
    server_name poi.example.com;

    # ... ssl_certificate / ssl_certificate_key ...

    location / {
        proxy_pass http://127.0.0.1:7676;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }

    # Server-Sent Events (live route collaboration) need buffering off and a
    # long read timeout — the app already sends X-Accel-Buffering: no, but
    # nginx also needs this at the proxy level.
    location ~ ^/api/routes/.*/events$ {
        proxy_pass http://127.0.0.1:7676;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto https;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_buffering off;
        proxy_read_timeout 3600s;
    }
}
```

**Caddy**

```caddyfile
poi.example.com {
    reverse_proxy 127.0.0.1:7676
}
```

Caddy terminates TLS and forwards `X-Forwarded-Proto`/`X-Forwarded-For`
automatically, and it doesn't buffer SSE responses, so no extra config is
needed for either concern.

**Traefik** (labels on the container)

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.minimalpoi.rule=Host(`poi.example.com`)"
  - "traefik.http.routers.minimalpoi.entrypoints=websecure"
  - "traefik.http.routers.minimalpoi.tls.certresolver=<your-resolver>"
  - "traefik.http.services.minimalpoi.loadbalancer.server.port=7676"
```

Traefik sets `X-Forwarded-*` headers by default; SSE responses stream through
without extra buffering config.

In every case:
- **HTTPS**: terminate TLS at the proxy and make sure `X-Forwarded-Proto: https`
  is forwarded — that's what makes the login cookie `Secure` and the
  `/s/<token>` public share link render with the `https://` scheme and your
  external host, instead of the container's internal `http://…:7676`.
- **Single worker**: live route collaboration still requires the app to run
  as a single process — see [Live route collaboration](#live-route-collaboration)
  below; a reverse proxy in front doesn't change that.

### Public route share links

A route's share link (`/s/<token>`) shows viewers the route name, dates, stops, legs and
totals. Per-stop notes and linked place ids are not included. The map needs your tile
server, so the configured map tile URL, **including any API key embedded in it**, is
visible to anyone with the link. Use a tile key that is restricted by referrer or domain.

### Live route collaboration

Team members editing a shared route see each other's changes live (Server-Sent
Events). This works fully offline on a LAN — it needs no internet and no extra
services. It relies on the default **single-worker** server process: do not run
uvicorn with `--workers > 1` (in-memory update fan-out is per-process). Scaling
to multiple workers would require an external pub/sub (e.g. Redis), which is not
included.

### 🤖 MCP / AI access

MinimalPOI runs an [MCP](https://modelcontextprotocol.io) server so AI clients
(like Claude Desktop or Code) can read and manage places and routes programmatically.

**Setup:**
- Create an API token in **Settings → API access → Create token** (any logged-in user). Copy it immediately — it's shown once and can't be retrieved later; revoke it anytime if needed.
- Configure your MCP client with:
  - **Transport:** Streamable HTTP
  - **URL:** `https://<your-host>/api/mcp` — shown with a copy button in **Settings → API access**
  - **Header:** `Authorization: Bearer <token>`

**Capabilities:**
- **Places (POIs):** list, get, check for duplicates, create, update, delete; create straight from a Google Maps or website link with the details filled in automatically; enrich a URL into a draft place without creating it; search Google Places by name (requires a configured Google API key).
- **Routes & stops/stays:** list, get, create, update, delete, reorder, and set the route's start and end points (requires the admin-enabled Route module).
- **Visits & ratings:** mark visited, set 1–5 rating, remove visit.
- **Comments:** add, edit, delete.
- **Reference data:** read-only categories and tags.

Edits and deletes follow the app's ownership rules: a place's creator or an admin can edit/delete it; only the route editor can modify routes; you can edit/delete only your own visits, and add/edit only your own comments — admins can additionally delete (but not edit) anyone's comment.

---

## ⬆️ Upgrading to this release

- **Everyone signs in once more.** Login cookies now identify users by id, so
  cookies issued by earlier versions are rejected and the app shows the login page.
- **Enrichment ignores `HTTP_PROXY` / `HTTPS_PROXY`.** Link and image fetches pin the
  resolved IP to block SSRF, which a proxy would bypass, so they now always connect
  directly. Allow outbound HTTP(S) from the app if you relied on a proxy.
- **Reverse proxies outside the private ranges must be listed.** With `TRUST_PROXY=1`,
  `X-Forwarded-*` is only honored from `FORWARDED_ALLOW_IPS`, which defaults to loopback
  and the RFC 1918 / ULA ranges. A proxy on another address, including Tailscale's
  `100.64.0.0/10`, must be added there (for example
  `FORWARDED_ALLOW_IPS=127.0.0.1,100.64.0.0/10`), or every request appears to come from
  the proxy and shares its rate-limit bucket.
- **Postgres connections set `timezone=utc` as a startup option** (`options=-c timezone=utc`).
  PgBouncer rejects startup parameters it doesn't know: let `options` through, or set the
  database server's time zone to UTC (if PgBouncer is set to ignore `options`, the server's
  zone is what applies).
- **New `RESTORE_MAX_BYTES`** (default 500 MiB) caps backup size. An oversize restore or
  backup now fails with a message naming the variable; see [Configuration](#-configuration).
- **Proxmox LXC without nesting:** the service unit hardening (`ProtectSystem`,
  `PrivateTmp`) needs mount namespaces. When the container has none, the install and
  update scripts write `/etc/systemd/system/minimalpoi.service.d/no-namespace.conf`
  turning both off and print a warning. Enable nesting on the container and re-run the
  update to get the hardening back.

---

## 🔄 Releases

Versioning and image publishing are automated:

1. Changes land on `main` using [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, …).
2. [release-please](https://github.com/googleapis/release-please) maintains a **release PR** that bumps the version and updates [`CHANGELOG.md`](CHANGELOG.md).
3. Merging that PR tags the release and publishes a multi-arch image to `ghcr.io/bardesss/minimalpoi` (tags `X.Y.Z`, `X.Y`, `X`, and `latest`).

---

## 🛠️ Development

```bash
# Backend API on :8000
cd backend && pip install -e ".[dev]" && uvicorn app.main:app --reload

# Web UI on :7676 (proxies /api and /images to :8000)
cd frontend && npm install && npm run dev
```

Interactive API docs are at **http://127.0.0.1:8000/docs**.

For a production-style single process, `cd frontend && npm run build` emits `frontend/dist`, which the backend serves automatically on port 7676.

### Refreshing the screenshots

Run this after a visible UI change. It needs [uv](https://docs.astral.sh/uv/), Node.js 26 and internet access for the map tiles.

```bash
npm ci --prefix frontend
cd tools/screenshots
npm ci
npx playwright install --only-shell chromium
npm start
```

It builds the frontend, starts a temporary instance with the demo data from `tools/screenshots/data.mjs`, and overwrites the images in `.github/screenshots`. Your own data is not touched.

<sub>Tests: `python -m pytest` (backend) · `npm test` (frontend).</sub>

---

## 🧰 Tech stack

**Backend:** Python 3.12 · FastAPI · SQLModel (SQLite) — **Frontend:** React · Vite · TypeScript · MapLibre GL

## 📄 License

[MIT](LICENSE)
