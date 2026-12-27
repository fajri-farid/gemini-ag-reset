# Changelog

All notable changes to **Gemini Resets** will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.6.1] - 2026-12-27

Monitor SocialData usage in Admin and keep reset tracking on a 20-minute schedule.

### Added

- **SocialData usage** shows your account balance, estimated tweet costs, empty searches, and failed searches. It flags low balance and unusually high tweet volume.

### Improved

- Scheduled reset checks run every 20 minutes. Live Sync shares the search limit with scheduled checks.
- Use **Test cached posts** in Admin to test classification without making a new SocialData search.
- If classification fails, the tracker can retry with the posts it already retrieved.

## [0.6.0] - 2026-12-11

Check the latest Gemini quota reset status on your phone in one single screen without scrolling.

### Added

- **Pocket Mode (`/pocket`)**: Open a compact single-screen mobile view from the **Pocket** button in the header or directly via the Home Screen app shortcut.
- **At-a-glance status & wait pace**: See the latest reset status, time elapsed compared against the average reset interval, and `@_mohansolo`'s announcement preview card that automatically adapts to your screen height.
- **Compact metrics & 14-day mini grid**: View **Resets**, **Avg gap**, and **Max wait** alongside an interactive 14-day grid—tap any day to inspect its reset status and open the original post on X.
- **Thumb-friendly bottom dock**: Toggle **Notify me**, open **Share**, switch between `PT` / `Local` time or `EN` / `ID`, refresh status, or jump back to **Full view** with one hand.

## [0.5.2] - 2026-12-11

Make reset notifications arrive more reliably on iPhone Home Screen apps, Android, and desktop browsers.

### Fixed

- **More reliable delivery on locked phones**: Reset alerts are now sent with high delivery priority so notifications can still wake and reach locked screens or devices in battery-saving mode.
- **Keep alerts queued while offline**: If your device temporarily loses signal or stays offline during a reset, the notification waits up to 12 hours so you can receive it once reconnected.
- **Automatic notification renewal**: If your browser or iPhone refreshes its notification token in the background, your alert subscription and language preference stay active without turning **Notify me** back on.

## [0.5.1] - 2026-11-29

Keep open Gemini Resets tabs up to date automatically when a reset notification arrives or is opened.

### Fixed

- **Automatic soft refresh on reset notifications**: If you already have Gemini Resets open when a reset alert arrives or when you open the notification, the status card, metrics, heatmap, and announcements list update quietly without a manual page reload.
- **No interruption while writing or sharing**: If you have **Write a note** or the **Share** modal open when an alert arrives, the update waits until you close it.
- **Preserve loaded archive history**: Newly announced resets appear at the top of the announcements list without clearing older items you already loaded.

## [0.5.0] - 2026-11-29

Tell at a glance whether a Gemini quota announcement is a regular reset, a banked reset, or both, and which plans are included.

### Added

- **Banked and hybrid reset badges** on the home page status card, daily heatmap, and announcements archive (`BANKED RESET` and `RESET + BANKED`), while keeping the view clean until a banked reset is recorded.
- **Plan labels** (such as **Ultra only** or **Pro & Ultra**) whenever an announcement applies only to specific paid plans, without adding extra labels for resets that apply to everyone.
- **Color-coded heatmap cells** distinguishing **Regular**, **Banked**, and days with **Both** using a diagonal split, with each legend item appearing only when that type exists in the history.
- **Reset type breakdown** under **Resets** once banked or hybrid resets are recorded.

### Improved

- **Share cards, link previews, suggested messages, and browser notifications** now include the reset type and affected plan when specific, and keep banked reset announcement cards fresh for 24 hours.

## [0.4.0] - 2026-11-28

Get a browser notification when a Gemini quota reset is announced in Antigravity.

### Added

- Select **Notify me** on the home page and allow notifications. You can turn on alerts without signing in.
- Select **Turn off alerts** on the home page whenever you want to stop receiving them.
- On iPhone or iPad, add Gemini Resets to your **Home Screen** before turning on alerts.

## [0.3.0] - 2026-11-27

Let friends know when Gemini quota resets in Antigravity.

### Added

- **Share from the reset status** on the home page or from any announcement in the archive.
- **Preview and download an image** for a post or story. Choose the language and time zone before you share.
- Share **an individual announcement or a summary of the reset history**. You can share the image directly from supported browsers.
- **Copy the suggested message**, open it in WhatsApp, or start a draft on X or Threads.
- The Gemini Resets link can show **the latest reset status** in apps that support link previews.

## [0.2.0] - 2026-11-27

Share a note with the Gemini Resets community or tap the heart to show your support.

### Added

- **Community Notes** on the home page, with a shortcut to the wall on desktop and mobile.
- **Write a note** with a live preview, five designs, five colors or a random color, and an optional mood.
- Browse the full notes archive and filter by mood or **Loved by maker**.
- Tap the **Site Love** heart to show your support without signing in.

## [0.1.0] - 2026-11-27

First public release of **Gemini Resets** for tracking `@_mohansolo` Gemini quota reset announcements in Antigravity.

### Added

- Instant status card on the home page showing whether a reset was announced within the last 24 hours (`RESET RECENTLY` vs `WAITING`), with a direct link to `@_mohansolo`'s original post on X.
- Three summary metrics: total resets recorded, average interval between resets, and longest wait.
- 52-week daily reset history heatmap starting from the active tracking date, with interactive per-day details.
- Chronological reset announcements archive with original post excerpts, time gaps between announcements, and pagination.
- Time zone toggle (`Varun time (PT)` vs `Local time`) and bilingual `EN` / `ID` interface with saved preferences.
- Automated hourly checks for new reset announcements with a live "Last checked" status indicator.
- Version badge and dedicated `/changelog` page to follow future product updates.

[0.6.1]: https://github.com/fajri-farid/gemini-ag-reset/compare/v0.6.0...v0.6.1
[0.6.0]: https://github.com/fajri-farid/gemini-ag-reset/compare/v0.5.2...v0.6.0
[0.5.2]: https://github.com/fajri-farid/gemini-ag-reset/compare/v0.5.1...v0.5.2
[0.5.1]: https://github.com/fajri-farid/gemini-ag-reset/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/fajri-farid/gemini-ag-reset/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/fajri-farid/gemini-ag-reset/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/fajri-farid/gemini-ag-reset/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/fajri-farid/gemini-ag-reset/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/fajri-farid/gemini-ag-reset/releases/tag/v0.1.0
