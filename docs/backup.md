# Database copies and recovery

[Check the last copies](https://animalbattlestats.com/api/backup). The dates are UTC: `light` is the newest copy of everything but the visit log, `last` the newest whole one. A `light` more than 48 hours old or a `last` more than nine days old needs attention. `ready: false` means copying is off. A successful server note alone does not prove storage or recovery.

## Set up once

Use Node 24 with the repository's dependencies installed and a local MongoDB server program matching production. In a private PowerShell session from the repository root, choose a new folder on an encrypted local drive, outside any checkout or synced folder. Restrict it to the owner.

```powershell
$vault = Join-Path $HOME 'abs-offline'
node scripts/backup/make-keys.cjs $vault
$key = Join-Path $vault 'abs-private.json'
```

This creates both private keys in that one file and refuses to replace it. Never send it to Git, a server, a chat or Cloudflare. Only the public file `config/backup-keys.json` belongs in the release. Deploy it with the normal site release. The workflow installs the private Worker before binding the site to it. Both the origin and the Worker need the existing ABS_EDGE_SECRET. After the first whole copy, run the check below. Until then there is no proven recovery point.

## Weekly drill

```powershell
$key = Join-Path $HOME 'abs-offline/abs-private.json'
$mongod = (Get-Command mongod.exe).Source
node scripts/backup/check.cjs $key $mongod
if ($LASTEXITCODE) { throw 'Recovery check failed' }
```

Run this weekly on the owner computer. A pass prints age in minutes, file bytes, collections, rows, accounts and indexes. The script downloads the newest whole file, rejects one older than nine days (a light one older than 48 hours), starts a private loopback database on a free port, checks the process identity, restores, then rereads and hashes every collection in order. It matches options and indexes and loads every account through the site model. TTL cleanup is paused only on that throwaway instance so old rows do not disappear during comparison. The instance stops and the temporary directory is removed on success or error. No readable export is written.

## One more copy right now

Take one before a release that changes saved data, and keep it on the owner computer until the release has proven itself: the newest copy of a UTC day replaces the older ones of that day.

```powershell
node scripts/backup/now.cjs $key light
node scripts/backup/get.cjs $key (Join-Path $HOME ('abs-before-' + (Get-Date -Format 'MMdd-HHmm'))) light
```

The first command asks with the owner's signature, waits up to 15 minutes and prints the new copy's size and time.

`light` leaves out the visit log (`siteactivity`), which only World Stats reads and which is most of a copy. Accounts, records, votes and everything else are in. The database may move only so many bytes a week, so take light copies before releases and leave the whole ones to the night. Without the word both commands make and fetch a whole copy. Light copies stand in their own list and never replace a whole one. Seven nights, one per older week and the newest five stay. The public status gives only the two dates and how many whole copies there are. The drill checks the newest light copy with `light` as its third word.

## If the database is gone

The newest light copy is usually younger than the newest whole one. Download both (`light` as the last word, then without it) and give the whole one to the restore command with `--with $whole`: everything comes from the light copy and the visit log from the whole one.

1. Stop site writes and scheduled jobs. Keep the old database isolated. Record the old connection setting privately for rollback. Create an empty replacement database with matching MongoDB features and a new connection string that explicitly names it. Do not point the site there yet.
2. On the owner's computer, from this checkout, download the most recent whole file into a fresh private directory. The command prints the local filename, byte count and UTC timestamp after checking the length and SHA-256. If a recent copy already contains damage, append a rank to the download command, for example `2` for the previous whole file. Always use a fresh directory.

```powershell
$key = Join-Path $HOME 'abs-offline/abs-private.json'
$folder = Join-Path $HOME ('abs-recovery-' + [guid]::NewGuid())
node scripts/backup/get.cjs $key $folder
if ($LASTEXITCODE) { throw 'Download failed' }
$copy = (Get-ChildItem -LiteralPath $folder -Filter '*.abs' -File).FullName
```

3. Verify the newest copy with the weekly drill if available. An old copy can still be recovered in an emergency. Confirm the chosen copy predates the damage. Use the private file whose encryption key matches that copy. For an older key, change `$key` after downloading. Read the replacement URI privately on the owner computer and avoid shell history. Run this only on a trusted machine because the database URI is a process argument.

```powershell
$new = Read-Host 'New empty database URI' -MaskInput
node scripts/backup/restore.cjs $key $copy $new --yes-this-is-the-new-live-database
$code = $LASTEXITCODE
Remove-Variable new
if ($code) { throw 'Keep writes stopped. Use another empty target for a retry.' }
```

The flag is unnecessary for a database whose name ends in `-test`. It never overrides the emptiness check. The first pass authenticates the header and GCM tag, reads every document, and verifies the final manifest, counts, metadata and hashes. The second checks each encrypted block against pass one before inserting batches and recreating indexes. A storage or index failure can leave a partial destination. Never put it into service or rerun into it.

4. Compare restored counts with the last drill or server note if available. Check the site against the replacement privately, including sign-in, cards, level and streaks. Reconcile any deletions and other changes since the copy before reopening. Change the host's MONGODB_URI privately, restart the application with its normal release process, verify reads, then resume writes and jobs. If checks fail, keep writes stopped and reconnect only to a known-good database. Check the next nightly copy and run the drill again. Securely remove any recovery downloads when no longer needed.

## Keys and failure modes

The RSA private key opens files. The Ed25519 private key authorizes downloads. Losing the only private file makes the corresponding encrypted copies unrecoverable. If the database still works, generate a new pair immediately in a new private folder, release the changed public file, then verify a fresh copy. Rotate the same way. Keep the old private file offline until all files encrypted for it are gone. Use the current signing key for downloads, even for older copies. A new key cannot protect a file already taken with its old private key.

The server can read the live database while it runs. Compromising it could expose live data or affect future copies. Neither server nor storage has a private key for existing files. Encryption does not prevent deletion or substitution by a compromised storage provider. Keep the owner computer protected and investigate unexpected changes in dates, counts or hashes.

## What runs

At 09:17 UTC the private Worker gives the health endpoint 90 seconds to wake, then requests the origin stream with a five-minute HMAC. The site blocks that route. Only one stream runs at once, with eight starts per hourly rate-limit bucket. Every night makes a light copy. Once a week the whole one follows, so the visit log can be up to a week older than everything else: our server may send only so much a month, and the log is four fifths of a copy. A failed run gets up to four further attempts at 20-minute intervals, the whole copy two in one night. The visit log (`siteactivity`) is most of a copy. It comes last and outside the snapshot, because MongoDB keeps the history a snapshot needs for five minutes only. A timed-out snapshot (error 239 after those five minutes) discards the partial transfer and starts a new one without snapshot reads. For the next three days copies begin without one, so nothing is sent twice. The connection asks for zlib, which would make a copy about seven times smaller on its way out of the database. Our plan's server declines it (the start line `[mongo] compression:` in the server's log tells). Unsupported snapshots also fall back. The manifest records this as `snapshot: false`, so writes made during that copy could span different moments. Catalog and index listings are separate from the snapshot. Avoid schema changes during the copy.

All application collections, including `ownrounds` (the seven opponents and their table), except `presence`, `rate_limit_buckets` and `deleted_accounts` are included, and activity rows with an end date stay out: 30 days after someone deletes an account, no copy holds it any more. Internal MongoDB system collections are managed by MongoDB. Views carry definitions. The writer orders rows by _id, or natural order for capped collections. Within the encrypted body, a negative little-endian length introduces BSON metadata or the final manifest. Positive lengths belong to raw BSON rows. Gzip level 6 precedes AES-256-GCM with a fresh key and IV. The public header includes the RSA-OAEP-SHA256 wrapped key and is authenticated as additional data. The tag and an end marker finish the stream.

Cloudflare stores pieces up to 1 MB and promotes a whole copy only after clean completion, envelope and length checks, SHA-256 and a stored-byte recount. Unfinished pieces go at the next start. It keeps seven distinct nights and one per older UTC calendar week, up to 30 days. If no replacement succeeds, only the last good copy may outlive that limit. Status then shows `overdue: true`. Limits are 400 MB per file and 3 GB combined, including the incoming file. The owner's signed list reports the last transfer failure. The server's SiteSetting `backup` records its own result separately. Download signatures cover method, exact path with query and time, valid for 120 seconds. Check both clocks if access fails.

For a synthetic end-to-end test only, supply a fresh local database. The proof creates a second local test database, compares both to the authenticated manifest, measures RSS during HTTP copying and removes the fixtures.

```powershell
node scripts/backup.proof.cjs 'mongodb://127.0.0.1:27017/abs-proof-test'
```
