# App size and start-up (audit F-01)

Release bundle for Android, real API (no mocks), 2026-12-23.

|                         | Before Stage 5 | Now    |
| ----------------------- | -------------- | ------ |
| JavaScript              | 7.7 MB         | 6.7 MB |
| Fonts and images inside | 4.2 MB         | 0.5 MB |

- **Icon fonts:** four files imported the icon library as a whole, which put all 19 of its fonts in the app. A test now
  refuses that import.
- **CSS parser:** it came with a QR code feature we don't use (a logo in SVG). `svg-css-stub.js` takes its place.

## Lazy start: ready, but off

`NEXA_LAZY_START=1` loads each part of the app when it is first used. It isn't switched on, because it changes the order in
which things start and no phone was available to check that.

Measured by running the release bundle's start-up in Node with stand-ins for the phone's native parts, up to loading the
root layout. The run stops there (the animation library needs the real phone), so take it as a direction, not a time on a phone:

|                       | Everything at once | Lazy        |
| --------------------- | ------------------ | ----------- |
| Parts loaded at start | 1,318              | 241         |
| Time on this computer | about 67 ms        | about 30 ms |

**To decide, on a cheap Android phone:** build twice (`NEXA_LAZY_START=1` in the build's environment for one), open each app
cold ten times, and compare the time to Home. Then go through sign-in, the reader, a video, a payment and the app lock on
the lazy one. If it is faster and nothing breaks, remove the `if` in `metro.config.js`.
