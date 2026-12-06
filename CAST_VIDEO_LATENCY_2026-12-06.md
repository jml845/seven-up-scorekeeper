# Receiver 105 — earlier warm-up and prepared ending artwork

Jeff9738 reports104 normal gameplay animations now work well, but the first effect in each game takes a few seconds and ending artwork is delayed. No new field diagnostics supplied; avoid claiming measured TV latency or a proven cause of the ending gap.

Code confirms primer starts only on first queued effect. Start the same bounded primer as soon as an active game arrives, allowing warm-up during normal play rather than at first effect. Keep normal-speed retry, failure recovery and one-decoder ownership. If an effect is already present at connection, it may still wait; this is not a guarantee of instant playback. Winner/stats do not start a new primer.

Prepare each queued effect's ending image before its playback slot. Retain and decode an Image per player/effect key, then insert that exact image at completion instead of creating a new async-decoding image at handoff. Separate images prevent same-effect posters on different players stealing one DOM node. Clear image references with game/round/effect reset. No asset changes, animation speed changes, speculative truncation, styling changes or frame-reveal threshold changes.104 persistent video/card path retained.

New browser harness proves primer completes before any effect is requested in a representative game, a single primer is used, and two players' matching ending posters are distinct predecoded images. Existing persistent-video test still observes zero unintended detaches, six effects complete and ending artwork present. Queue, progress, failure, concurrency, primer recovery and diagnostic suites pass. Media is mocked; physical Samsung timing improvement remains unverified. If end gap persists, request fresh diagnostics and affected effect names before further timing changes.

Field test: stop/reconnect verify receiver105(sender93), begin a fresh game and play normally; compare first-effect start and ending-artwork gap. No app reinstall or Play update.
