# Cast recovery release — app 91 / receiver 99

Field baseline: Android Chrome sender90/receiver98 eventually discovered Samsung TVs and delivered22 acknowledged updates with healthy heartbeats. No animations appeared; primer failed twice with zero observed frames. Permanent animation suppression was reproduced from the terminal primer gate. Initial discovery delay cause is not established.

## Changes
- Reconcile sender SDK state on network/page/foreground/document-resume events without resetting the session/options or claiming to force a network scan.
- Truthful Cast Help/retry status; per-document SDK/context timing and bounded pending-condition logs.
- Failed optional primer permits actual effect playback with existing bounded retry/queue handling; first4x probe retained, fallback normal1x instead of2x. Probe failure remains honestly reported, not converted to ready.
- Generation-bound primer video/frame/promise/timer callbacks; retired actual effects ignore stale failure/ended callbacks.
- Receiver media failure events include phase, reason, bounded error details and media states. One decoder and three-frame/.12-second actual-effect reveal protections remain.

## Verification and limits
Core rules/statistics, sender handshake, sender lifecycle/help/Retry integration, existing effect queue/failure/concurrency suites, and new primer-recovery browser suite pass. New suite reproduces old failure and covers two probe errors/timeouts followed by actual playback, bounded repeated media errors/queue progress, normal-speed fallback, old-game callbacks, single decoder and no premature reveal. Browser media events are simulated to test actual DOM/queue logic; they do not verify Samsung decoding or artwork quality. No media/artwork substitutions.

## Field test
Disconnect old Cast session, use update.html to load sender91, then recast to load receiver99. Confirm both in Cast Help. Trigger at least two different effects, confirm scoreboard updates and real animated artwork, then background/resume phone and check another update. Export diagnostics for any failure. No clearing saved game data/reinstall required.
