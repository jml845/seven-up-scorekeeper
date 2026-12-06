# Receiver 102: hardware-safe in-card videos

Jeff reported on receiver101: Plain Bust moved and looked good; Styled was a rounded black rectangle. This supports a styling/compositing failure, not a file/codec incompatibility, but does not isolate one CSS property.

Use a normal opaque video surface inside the existing rounded, clipped game card. Remove screen blending, video filters, tiny transforms/clip-path and strict containment from the live-video layer. Disable animated card transforms while video is active. Preserve card geometry, badges, foreground scores, approved assets, playback queue, readiness checks, retries and final-poster styling. Tradeoff: black pixels in the approved clip now appear as black, not transparent screen blending; glow/color enhancements on moving video are removed. No new asset or sender release.

Tests cover safe computed styles for every effect, rounded clipping and foreground score layering; existing queue, progress fallback and failure/recovery tests cover production lifecycle. Headless tests cannot prove Samsung hardware compositing. Reconnect for receiver102, then try normal game Bust and Flip Seven. Diagnostic Styled phase now also uses the corrected production CSS, not the original failing CSS.
