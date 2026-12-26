# LoyaltyDock ESP32

ESP32-WROOM-32 DevKit V1 + PN532 V3, UART/HSU mode.

## Wiring

- PN532 GND → ESP32 GND
- PN532 VCC → ESP32 3V3
- PN532 TXD → GPIO21
- PN532 RXD → GPIO22
- PN532 switches: both OFF (HSU/UART)

## Configure

Copy `dock_secrets.example.h` to `dock_secrets.h` and set the Wi-Fi, `API_URL`, and `STATION_KEY` values there. Keep `dock_secrets.h` private. For local testing, `API_URL` uses the computer's LAN IP and HTTP. Set the same `NFC_STATION_KEY` in the server environment and `PUBLIC_BASE_URL` to the URL phones can open.

Compile for ESP32 Dev Module with the **Huge APP** partition, since BLE + Wi-Fi exceed the default app partition:

```powershell
arduino-cli compile --fqbn "esp32:esp32:esp32:PartitionScheme=huge_app" firmware/LoyaltyDock
```

The ESP32 polls `/api/station/link` every two seconds. When the current token changes, PN532 writes the new URL to a writable NDEF tag placed on its antenna. Keep the stamp tag on the dock after the customer's phone reads it so the next URL can be written. The old link is rejected as soon as the server processes its first use.

For deployment, use HTTPS and set the host's root certificate in `TLS_ROOT_CA`. Never use an empty key or plain HTTP over the public internet.

The existing BLE `WRITE:<url>` and `PING` commands remain available for manual diagnosis.
