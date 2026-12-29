# Install Ribbonmark

*[En castellano](../es/install.md)*

You need a computer that stays on while you read: your own, a NAS or a small server. The first part is enough to read on it. The rest can wait.

1. [Install it](#1-install-it), with Docker or without it
2. [Make your account](#2-make-your-account)
3. [Other devices](#3-other-devices)
4. [Update](#4-update)
5. [Backups](#5-backups), and [moving to another computer](#move-to-another-computer)
6. [If something goes wrong](#6-if-something-goes-wrong)

## 1. Install it

### With Docker

For x86-64 and ARM64, with [Docker](https://docs.docker.com/get-started/get-docker/) and Git. Change `/path/to/your/works` for a folder with works, or leave out `LIBRARY=…` if you have none yet.

```sh
git clone https://github.com/TermiSenpai/ribbonmark.git ribbonmark
cd ribbonmark
echo "LIBRARY=/path/to/your/works" > .env
docker compose up --detach --build
```

Your folder is `/library` for the app, which only reads it. The database, the media and the copies are in the `data` volume. It has to be on a disk of that same computer, not on a network one.

### Without Docker

For Windows, macOS and Linux, with [Node 24.11 or later](https://nodejs.org) and Git.

```sh
git clone https://github.com/TermiSenpai/ribbonmark.git ribbonmark
cd ribbonmark
node scripts/read.ts
```

On Windows, instead of the last line, you can double-click `read.cmd`.

The first time it downloads what it needs and builds the app, so it takes a few minutes. Then the browser opens with the first steps. Leave the window open: closing it stops the app. To open it again, do the same.

Your data is in `.data/reading`, inside that folder.

## 2. Make your account

The first time, the app itself goes with you step by step. If the browser did not open by itself, go to <http://localhost:4300>.

1. **Welcome.** Choose the language and press "Start".
2. **Your account.** Write your user name and a password, twice. This first account administers the app. With Docker or from another device it also asks for a code, that is in the window of the server or in `docker compose logs app`. It is there so that nobody gets ahead of you.
3. **Works.** Press "Choose" to look for the folder where you have them, or start empty. With Docker, the folder is `/library`.
4. **Devices.** Turn it on if you will also read from your phone or tablet. [More about it](#3-other-devices).
5. **Backups.** Choose the hour of the daily one.

At the end it shows how everything was left. Your name and your password can be changed later in "Settings", and the rest in "Administration".

"Create" imports files (EPUB, PDF, CBZ, DOCX, Markdown and others) or writes a new work. [Using Ribbonmark](using.md) explains the rest.

Make a second person administrator if you can. Whoever forgets their password needs a link from "Administration" → "Users", and nobody else can give one to the only person who administers.

## 3. Other devices

### In your home

"Administration" → "Other devices" lets in the devices of your network and says the address to open in them. With Docker they can already come in: open `http://` followed by the address of the computer and `:4300`.

What is sent over that network is not encrypted. Do it only where you trust the network.

### A secure address

Browsers only let an app be installed, keep works to read without connection and receive notices if its address starts with `https://`. In the computer that runs Ribbonmark, `http://localhost:4300` already counts as secure. Any other device needs one of these two ways.

Before starting, make the first account, write `TRUST_PROXY=true` in the `.env` file and start the app again. Do it only with a proxy of yours in front. Without one, anybody could pretend to be somebody else.

**Only for your devices, with [Tailscale](https://tailscale.com/docs/features/tailscale-serve).** It needs no domain and opens nothing in your router. Install it on the computer and on each device, with the same account. Then, on the computer:

```sh
tailscale serve --bg 4300
```

The first time it asks you to allow HTTPS certificates. Then it says the address, like `https://computer.your-network.ts.net`. The name of the computer is written in a public register of certificates, so choose one that says nothing about you.

**For anybody with an account, with your own domain and [Caddy](https://caddyserver.com/docs/automatic-https).** The domain has to point to your home, and your router has to send ports 80 and 443 to the computer. With this `Caddyfile`, Caddy gets the certificate and renews it:

```text
read.example.com

reverse_proxy 127.0.0.1:4300
```

Everybody on the internet can reach the page where you sign in, so use long passwords and keep the app up to date. Another proxy has to send `X-Forwarded-For`, `X-Forwarded-Proto` and `X-Forwarded-Host`.

### Install it on a phone

Open the secure address. On Android, "Install app" in the menu of the browser. On iPhone and iPad, in Safari, Share and then "Add to Home Screen": do it before downloading works, because otherwise the system can delete them.

## 4. Update

Read [the changes](../../CHANGELOG.md) first: it says if something has to be done by hand. The app copies the database by itself before changing it.

With Docker:

```sh
git pull
docker compose up --detach --build
```

Without Docker, close the app and:

```sh
git pull
npx pnpm install
node scripts/read.ts --update
node scripts/read.ts
```

The third line also runs every check, and changes nothing if one fails.

## 5. Backups

Every day the app makes a copy with the works, their media, the accounts and what each person reads. It keeps the last seven days and one for each of the four weeks before. "Administration" → "Backups" changes the hour and how many are kept.

**Watched folders are not in the copies.** The app only reads them, so copy them yourself.

A copy on the same disk does not help if the disk breaks. Do one of these:

- Download one from time to time in "Administration" → "Backups".
- Keep them on another disk. Without Docker, write its folder in `BACKUP_DIR`, in the `.env` file. With Docker, add `- /another/disk:/data/backups` to `volumes` in `compose.yaml`. That folder has to belong to the user 1000.

The copies are not encrypted. Keep them where only you can read them.

### Go back to a copy

"Administration" → "Backups" → "Restore", beside the day that you want. The app stops for a moment and comes back by itself. What there was is not deleted: it is set aside, in a folder of `backups` called `before-restore` with the date.

If the app does not open, without Docker:

```sh
node scripts/restore.ts               # says which copies there are
node scripts/restore.ts 2026-12-20    # goes back to that one
```

### Move to another computer

It is the same as recovering from a broken disk. You need a copy downloaded from "Administration" → "Backups": a `.zip` file.

1. [Install the app](#1-install-it) on the new computer and make an account. It is only for this: the ones of the copy take its place.
2. Unzip the file. Inside there are a folder with a date, like `2026-12-20`, and another one called `media`.
3. Put both in the folder of the copies.

   Without Docker it is `.data/reading/backups`. If there is already a `media` folder, join them.

   With Docker, from the folder of `compose.yaml` and with the unzipped files in `copy`:

   ```sh
   docker compose cp copy/. app:/data/backups/
   docker compose exec --user root app chown -R node:node /data/backups
   ```

4. In "Administration" → "Backups", choose "Restore" beside that date.
5. Come in with your usual name and password.

The folders that you watched have to be on the new computer too. If their path is another one, add them again in "Administration" → "Watched folders".

## 6. If something goes wrong

- **The page does not open.** Look at the window of the app, or at `docker compose logs app`. If it says that the address is in use, another program has port 4300. Write `PORT=4301` in `.env`, or change the first number of `ports` in `compose.yaml`.
- **Another device cannot come in.** Both have to be in the same network. On Windows, allow Node in private networks when the firewall asks.
- **A folder is not there with Docker.** The app only sees what is in `volumes`.
- **A work has not changed.** "Administration" → "Watched folders" → "Check now" reads them again.
- **Anything else.** "Administration" → "Log" says what happened. Then [open an issue](https://github.com/TermiSenpai/ribbonmark/issues/new/choose).
