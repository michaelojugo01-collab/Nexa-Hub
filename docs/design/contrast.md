# Contrast table

Generated from `packages/ui` by `node packages/ui/scripts/contrast-table.cjs`; checked on
every test run by `apps/mobile/src/app-tests/contrast.test.ts`. WCAG 2: 4.5:1 for text, 3:1
for large text and non-text UI (indicators, icons, input outlines). `border` is a decorative
hairline (no requirement): anything that must be seen uses `borderStrong`.

## Dark (designed first)

| Foreground             | Background               | Used for                                 | Needs | Ratio   |     |
| ---------------------- | ------------------------ | ---------------------------------------- | ----- | ------- | --- |
| text `#F5F6F7`         | bg `#08090A`             | text                                     | 4.5:1 | 18.42:1 | ✅  |
| textMuted `#BCC1C7`    | bg `#08090A`             | text                                     | 4.5:1 | 11.00:1 | ✅  |
| textSubtle `#9AA0A8`   | bg `#08090A`             | text                                     | 4.5:1 | 7.56:1  | ✅  |
| accentText `#CBD1D8`   | bg `#08090A`             | text                                     | 4.5:1 | 12.95:1 | ✅  |
| text `#F5F6F7`         | surface `#141618`        | text                                     | 4.5:1 | 16.76:1 | ✅  |
| textMuted `#BCC1C7`    | surface `#141618`        | text                                     | 4.5:1 | 10.01:1 | ✅  |
| textSubtle `#9AA0A8`   | surface `#141618`        | text                                     | 4.5:1 | 6.88:1  | ✅  |
| accentText `#CBD1D8`   | surface `#141618`        | text                                     | 4.5:1 | 11.79:1 | ✅  |
| text `#F5F6F7`         | surfaceRaised `#1B1D20`  | text                                     | 4.5:1 | 15.61:1 | ✅  |
| textMuted `#BCC1C7`    | surfaceRaised `#1B1D20`  | text                                     | 4.5:1 | 9.32:1  | ✅  |
| textSubtle `#9AA0A8`   | surfaceRaised `#1B1D20`  | text                                     | 4.5:1 | 6.41:1  | ✅  |
| accentText `#CBD1D8`   | surfaceRaised `#1B1D20`  | text                                     | 4.5:1 | 10.98:1 | ✅  |
| text `#F5F6F7`         | surfaceMuted `#24272B`   | text                                     | 4.5:1 | 13.86:1 | ✅  |
| textMuted `#BCC1C7`    | surfaceMuted `#24272B`   | text                                     | 4.5:1 | 8.28:1  | ✅  |
| textSubtle `#9AA0A8`   | surfaceMuted `#24272B`   | text                                     | 4.5:1 | 5.69:1  | ✅  |
| accentText `#CBD1D8`   | surfaceMuted `#24272B`   | text                                     | 4.5:1 | 9.75:1  | ✅  |
| textInverse `#08090A`  | primary `#F5F6F7`        | primary button label                     | 4.5:1 | 18.42:1 | ✅  |
| textInverse `#08090A`  | primaryPressed `#D3D7DB` | pressed primary button                   | 4.5:1 | 13.77:1 | ✅  |
| text `#F5F6F7`         | accentMuted `#2E3237`    | selected chip                            | 4.5:1 | 11.92:1 | ✅  |
| onChrome `#08090A`     | accent `#B1B8C1`         | chrome badge label (darkest flat chrome) | 4.5:1 | 9.96:1  | ✅  |
| success `#62C391`      | successBg `#10231A`      | success banner text                      | 4.5:1 | 7.62:1  | ✅  |
| success `#62C391`      | surface `#141618`        | success text                             | 4.5:1 | 8.41:1  | ✅  |
| success `#62C391`      | bg `#08090A`             | success text                             | 4.5:1 | 9.24:1  | ✅  |
| warning `#E2B061`      | warningBg `#271E0E`      | warning banner text                      | 4.5:1 | 8.31:1  | ✅  |
| warning `#E2B061`      | surface `#141618`        | warning text                             | 4.5:1 | 9.17:1  | ✅  |
| warning `#E2B061`      | bg `#08090A`             | warning text                             | 4.5:1 | 10.07:1 | ✅  |
| error `#F08A84`        | errorBg `#2B1514`        | error banner text                        | 4.5:1 | 7.11:1  | ✅  |
| error `#F08A84`        | surface `#141618`        | error text                               | 4.5:1 | 7.49:1  | ✅  |
| error `#F08A84`        | bg `#08090A`             | error text                               | 4.5:1 | 8.23:1  | ✅  |
| info `#83AEEA`         | infoBg `#121E30`         | info banner text                         | 4.5:1 | 7.34:1  | ✅  |
| info `#83AEEA`         | surface `#141618`        | info text                                | 4.5:1 | 7.95:1  | ✅  |
| info `#83AEEA`         | bg `#08090A`             | info text                                | 4.5:1 | 8.74:1  | ✅  |
| accent `#B1B8C1`       | bg `#08090A`             | chrome indicator, icon, focus ring       | 3:1   | 9.96:1  | ✅  |
| accent `#B1B8C1`       | surface `#141618`        | chrome indicator, icon, focus ring       | 3:1   | 9.07:1  | ✅  |
| switchKnob `#F5F6F7`   | borderStrong `#6A7079`   | switch that is off                       | 3:1   | 4.61:1  | ✅  |
| borderStrong `#6A7079` | bg `#08090A`             | input outline, secondary button          | 3:1   | 3.99:1  | ✅  |
| borderStrong `#6A7079` | surface `#141618`        | input outline, secondary button          | 3:1   | 3.63:1  | ✅  |

## Light

| Foreground             | Background               | Used for                                 | Needs | Ratio   |     |
| ---------------------- | ------------------------ | ---------------------------------------- | ----- | ------- | --- |
| text `#08090A`         | bg `#F5F6F7`             | text                                     | 4.5:1 | 18.42:1 | ✅  |
| textMuted `#454A51`    | bg `#F5F6F7`             | text                                     | 4.5:1 | 8.25:1  | ✅  |
| textSubtle `#5D636C`   | bg `#F5F6F7`             | text                                     | 4.5:1 | 5.60:1  | ✅  |
| accentText `#5F666F`   | bg `#F5F6F7`             | text                                     | 4.5:1 | 5.37:1  | ✅  |
| text `#08090A`         | surface `#FFFFFF`        | text                                     | 4.5:1 | 19.93:1 | ✅  |
| textMuted `#454A51`    | surface `#FFFFFF`        | text                                     | 4.5:1 | 8.93:1  | ✅  |
| textSubtle `#5D636C`   | surface `#FFFFFF`        | text                                     | 4.5:1 | 6.06:1  | ✅  |
| accentText `#5F666F`   | surface `#FFFFFF`        | text                                     | 4.5:1 | 5.81:1  | ✅  |
| text `#08090A`         | surfaceRaised `#FFFFFF`  | text                                     | 4.5:1 | 19.93:1 | ✅  |
| textMuted `#454A51`    | surfaceRaised `#FFFFFF`  | text                                     | 4.5:1 | 8.93:1  | ✅  |
| textSubtle `#5D636C`   | surfaceRaised `#FFFFFF`  | text                                     | 4.5:1 | 6.06:1  | ✅  |
| accentText `#5F666F`   | surfaceRaised `#FFFFFF`  | text                                     | 4.5:1 | 5.81:1  | ✅  |
| text `#08090A`         | surfaceMuted `#ECEEF0`   | text                                     | 4.5:1 | 17.13:1 | ✅  |
| textMuted `#454A51`    | surfaceMuted `#ECEEF0`   | text                                     | 4.5:1 | 7.68:1  | ✅  |
| textSubtle `#5D636C`   | surfaceMuted `#ECEEF0`   | text                                     | 4.5:1 | 5.21:1  | ✅  |
| accentText `#5F666F`   | surfaceMuted `#ECEEF0`   | text                                     | 4.5:1 | 4.99:1  | ✅  |
| textInverse `#FFFFFF`  | primary `#08090A`        | primary button label                     | 4.5:1 | 19.93:1 | ✅  |
| textInverse `#FFFFFF`  | primaryPressed `#2E3237` | pressed primary button                   | 4.5:1 | 12.90:1 | ✅  |
| text `#08090A`         | accentMuted `#EEF1F4`    | selected chip                            | 4.5:1 | 17.58:1 | ✅  |
| onChrome `#08090A`     | accent `#79818B`         | chrome badge label (darkest flat chrome) | 4.5:1 | 5.05:1  | ✅  |
| success `#1E7A48`      | successBg `#E7F4EC`      | success banner text                      | 4.5:1 | 4.72:1  | ✅  |
| success `#1E7A48`      | surface `#FFFFFF`        | success text                             | 4.5:1 | 5.34:1  | ✅  |
| success `#1E7A48`      | bg `#F5F6F7`             | success text                             | 4.5:1 | 4.94:1  | ✅  |
| warning `#8F570B`      | warningBg `#FAF0DF`      | warning banner text                      | 4.5:1 | 5.26:1  | ✅  |
| warning `#8F570B`      | surface `#FFFFFF`        | warning text                             | 4.5:1 | 5.94:1  | ✅  |
| warning `#8F570B`      | bg `#F5F6F7`             | warning text                             | 4.5:1 | 5.49:1  | ✅  |
| error `#B3261E`        | errorBg `#FBEAE9`        | error banner text                        | 4.5:1 | 5.62:1  | ✅  |
| error `#B3261E`        | surface `#FFFFFF`        | error text                               | 4.5:1 | 6.54:1  | ✅  |
| error `#B3261E`        | bg `#F5F6F7`             | error text                               | 4.5:1 | 6.04:1  | ✅  |
| info `#2558A8`         | infoBg `#E8EFFA`         | info banner text                         | 4.5:1 | 5.97:1  | ✅  |
| info `#2558A8`         | surface `#FFFFFF`        | info text                                | 4.5:1 | 6.91:1  | ✅  |
| info `#2558A8`         | bg `#F5F6F7`             | info text                                | 4.5:1 | 6.38:1  | ✅  |
| accent `#79818B`       | bg `#F5F6F7`             | chrome indicator, icon, focus ring       | 3:1   | 3.64:1  | ✅  |
| accent `#79818B`       | surface `#FFFFFF`        | chrome indicator, icon, focus ring       | 3:1   | 3.94:1  | ✅  |
| switchKnob `#FFFFFF`   | borderStrong `#7A8089`   | switch that is off                       | 3:1   | 3.98:1  | ✅  |
| borderStrong `#7A8089` | bg `#F5F6F7`             | input outline, secondary button          | 3:1   | 3.68:1  | ✅  |
| borderStrong `#7A8089` | surface `#FFFFFF`        | input outline, secondary button          | 3:1   | 3.98:1  | ✅  |
