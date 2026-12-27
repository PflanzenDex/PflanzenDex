# 0024 · One general interface for sensor readings

- **Status:** accepted by the project owner on 2026-12-27 (issue #28)
- **Decision record:** E-09 in `docs/specs/product/16-releases-and-decisions.md`
- **Refs:** US-MON-06, US-MON-07, FR-MON-06 (`docs/specs/product/09-reminders-and-sensors.md`)

## Context

Release R6 brings sensor readings into the app. E-09 asked for a technology: a message broker, Zigbee or cable, and the pilot plants. A choice of one radio technology would tie the app to the hardware of the pilot.

## Decision

1. The app gets one general interface for sensor readings. It is independent of the radio technology; Zigbee, Thread and BLE are examples.
2. Home Assistant is the first program that uses the interface.
3. The pilot plants are chosen at the start of R6.

## Consequences

- The app needs no code for one radio technology.
- **Open:** the protocol, the sign-in and the data fields of the interface. R6 needs a decision on them before the build starts.
