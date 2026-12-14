# Security Policy

Muse is a music player for Android. It plays the music already on your phone, needs no account, and sends nothing about you or your listening anywhere.

## Supported versions

Fixes ship in a new release. Older versions are not patched, so update from [Releases](https://github.com/wahidalways/Muse/releases) or Settings › About & updates.

| Version | Supported |
| --- | --- |
| 2.0.x (newest release) | :white_check_mark: |
| 1.9.9 and older | :x: |

## Reporting a vulnerability

Please report it privately, not in a public issue: open this repo's **Security** tab and choose **Report a vulnerability** ([direct link](https://github.com/wahidalways/Muse/security/advisories/new)).

Include:

- the Muse version (Settings › About & updates);
- your phone and Android version;
- the steps to reproduce it, and what someone could do with it.

Muse is made by one person, so:

- you get a first reply within 7 days;
- if the report is accepted, the fix goes into the next release, and the advisory credits you unless you would rather not be named;
- if it is declined, the reply says why.

## What Muse connects to

Muse works offline. It goes online only for:

- **Update check:** reads this repo's GitHub Releases once a day, and when you tap Check for updates. Turn it off with Settings › About & updates › Tell me about updates. An update downloads from GitHub Releases, and Muse checks its SHA-256 against the one GitHub lists before installing it.
- **Covers:** when you open a song's cover picker, its title, artist and album are sent to Apple (iTunes Search) and Deezer, and to MusicBrainz and the Cover Art Archive if those two find nothing. Only the cover you pick downloads.

There are no analytics, ads, crash reports or accounts.

## Your data

- Settings, playlists, favourites, play counts and listening history stay in Muse's private storage on the phone.
- A backup is a file you choose to save and share yourself.
- From 2.0, Android's automatic backup is turned off for Muse, so nothing goes into your Google backup and uninstalling removes everything. Older versions let Android include Muse's data in that backup, so it could come back after a reinstall.

## Permissions

| Permission | Why |
| --- | --- |
| Music and audio (storage on Android 12 and older) | Finding your songs |
| All files access (optional) | Only if you turn on "Find them automatically" for APE, WavPack and DSD files, which Android does not list |
| Notifications and media playback | The playback notification and playing in the background |
| Change audio settings | The equalizer and bass boost |
| Install apps | Installing a Muse update you downloaded |
| Internet | The update check and cover search above |

## Checking an APK

Download Muse only from this repo's [Releases](https://github.com/wahidalways/Muse/releases). Every release is signed with the same key, and Android refuses an update signed with any other. The signing certificate's SHA-256 is:

```text
2e38a5d8d4a219f202e7d54c78575642f1b811366e882f82ab373d86bcfcfc12
```

To check a download, run `apksigner verify --print-certs Muse-<version>.apk` and compare the "certificate SHA-256 digest" line.
