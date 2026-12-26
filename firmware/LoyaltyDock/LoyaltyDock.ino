#include <Wire.h>
#include <PN532_HSU.h>
#include <PN532_I2C.h>
#include <PN532.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>
#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include "dock_secrets.h"

// Локальные сетевые настройки хранятся в dock_secrets.h, исключённом из Git.
const char* WIFI_SSID = DOCK_WIFI_SSID;
const char* WIFI_PASSWORD = DOCK_WIFI_PASSWORD;
const char* API_URL = DOCK_API_URL;
const char* STATION_KEY = DOCK_STATION_KEY;
// Для HTTPS укажите корневой сертификат сервера. Для локального HTTP оставьте пустым.
const char* TLS_ROOT_CA = "";
const unsigned long LINK_POLL_MS = 5000;
const unsigned long TAG_PROBE_MS = 250;

// --- Пины PN532 (UART) ---
#define PN532_RX 21   // RX ESP32 <- TXD PN532
#define PN532_TX 22   // TX ESP32 -> RXD PN532
#define LED_PIN   2   // Встроенный светодиод ESP32

// First try the documented wiring, then the common ESP32 UART2 defaults.
const uint8_t PN532_RX_CANDIDATES[] = {PN532_RX, PN532_TX, 16, 17};
const uint8_t PN532_TX_CANDIDATES[] = {PN532_TX, PN532_RX, 17, 16};
uint8_t pn532RxActive = PN532_RX;
uint8_t pn532TxActive = PN532_TX;

// --- UUID сервиса BLE (Nordic UART Service) ---
#define SERVICE_UUID        "6E400001-B5A3-F393-E0A9-E50E24DCCA9E"
#define CHARACTERISTIC_RX   "6E400002-B5A3-F393-E0A9-E50E24DCCA9E" // приём команд
#define CHARACTERISTIC_TX   "6E400003-B5A3-F393-E0A9-E50E24DCCA9E" // ответы (Notify)

// --- Объекты PN532 ---
// Передаём пины прямо в PN532_HSU: nfc.begin() сам перезапускает Serial2,
// поэтому отдельный Serial2.begin() до nfc.begin() не сохраняет маршрутизацию GPIO.
PN532_HSU pn532hsu21(Serial2, 21, 22);
PN532 nfc21(pn532hsu21);
PN532_HSU pn532hsu21Reversed(Serial2, 22, 21);
PN532 nfc21Reversed(pn532hsu21Reversed);
PN532_HSU pn532hsu16(Serial2, 16, 17);
PN532 nfc16(pn532hsu16);
PN532_HSU pn532hsu16Reversed(Serial2, 17, 16);
PN532 nfc16Reversed(pn532hsu16Reversed);
PN532* const PN532_CANDIDATES[] = {&nfc21, &nfc21Reversed, &nfc16, &nfc16Reversed};
PN532_I2C pn532i2c(Wire);
PN532 nfcI2c(pn532i2c);
PN532* nfc = nullptr;

// --- Глобальный буфер NDEF ---
uint8_t ndefBuffer[256];
int ndefLength = 0;

// --- Объекты BLE ---
BLEServer* pServer = nullptr;
BLECharacteristic* pTxCharacteristic = nullptr;
BLECharacteristic* pRxCharacteristic = nullptr;
bool deviceConnected = false;
bool pn532Ready = false;
uint32_t pn532Version = 0;
portMUX_TYPE bleConnectionMux = portMUX_INITIALIZER_UNLOCKED;
String currentStationUrl = "";
String lastWrittenStationUrl = "";
unsigned long lastLinkPollMs = 0;
unsigned long lastTagProbeMs = 0;
unsigned long nextPn532ProbeMs = 0;

// --- BLE receive state ---
// BLE callbacks run outside loop(), so protect shared state with a mutex and
// move complete commands through a FreeRTOS queue.
struct BleCommand {
  char text[513];
};

QueueHandle_t bleCommandQueue = nullptr;
SemaphoreHandle_t bleBufferMutex = nullptr;
String bleBuffer = "";
bool bleBufferDiscarding = false;
unsigned long lastBleRxMs = 0;

// --- Прототипы ---
void processCommand(String command);
void writeUrlToTag(String url);
bool writeNdefUri(String url);
bool ensurePn532Ready();
void printHex(const uint8_t* data, uint16_t len);
void sendResponse(const String& msg);
void sendBle(const String& msg);
void pollStationLink();
bool writeCurrentStationLink();

// --- Callbacks BLE ---
class MyServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer* pServer) {
    portENTER_CRITICAL(&bleConnectionMux);
    deviceConnected = true;
    portEXIT_CRITICAL(&bleConnectionMux);
    Serial.println("INFO:BLE_CONNECTED");
  }

  void onDisconnect(BLEServer* pServer) {
    portENTER_CRITICAL(&bleConnectionMux);
    deviceConnected = false;
    portEXIT_CRITICAL(&bleConnectionMux);
    Serial.println("INFO:BLE_DISCONNECTED");
    pServer->getAdvertising()->start(); // снова разрешаем подключение
  }
};

class MyRxCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic* pCharacteristic) {
    String value = pCharacteristic->getValue();
    if (value.length() == 0) return;

    if (bleBufferMutex == nullptr || bleCommandQueue == nullptr ||
        xSemaphoreTake(bleBufferMutex, pdMS_TO_TICKS(20)) != pdTRUE) {
      Serial.println("ERR:BLE_BUSY");
      return;
    }

    lastBleRxMs = millis();
    for (int i = 0; i < (int)value.length(); i++) {
      char c = value[i];
      if (c == '\r') continue;
      if (c == '\n') {
        if (bleBufferDiscarding) {
          bleBufferDiscarding = false;
          bleBuffer = "";
        } else if (bleBuffer.length() > 0) {
          BleCommand command = {};
          bleBuffer.toCharArray(command.text, sizeof(command.text));
          if (xQueueSend(bleCommandQueue, &command, 0) != pdTRUE) {
            Serial.println("ERR:BLE_QUEUE_FULL");
          }
          bleBuffer = "";
        }
      } else {
        if (!bleBufferDiscarding && bleBuffer.length() < 512) {
          bleBuffer += c;
        } else if (!bleBufferDiscarding) {
          bleBuffer = "";
          bleBufferDiscarding = true;
          Serial.println("ERR:BLE_COMMAND_TOO_LONG");
        }
      }
    }
    xSemaphoreGive(bleBufferMutex);
  }
};

void setup() {
  pinMode(LED_PIN, OUTPUT);
  digitalWrite(LED_PIN, LOW);

  Serial.begin(115200);
  delay(500);

  bleCommandQueue = xQueueCreate(4, sizeof(BleCommand));
  bleBufferMutex = xSemaphoreCreateMutex();
  if (bleCommandQueue == nullptr || bleBufferMutex == nullptr) {
    Serial.println("ERR:BLE_MEMORY");
    while (1) delay(1000);
  }

  // --- Инициализация PN532 ---
  if (!ensurePn532Ready()) {
    Serial.println("WARN:PN532_NOT_FOUND");
  }

  // --- Инициализация BLE ---
  BLEDevice::init("LoyaltyDock-BLE");
  BLEDevice::setMTU(185);

  pServer = BLEDevice::createServer();
  pServer->setCallbacks(new MyServerCallbacks());

  BLEService* pService = pServer->createService(SERVICE_UUID);

  pTxCharacteristic = pService->createCharacteristic(
    CHARACTERISTIC_TX,
    BLECharacteristic::PROPERTY_NOTIFY | BLECharacteristic::PROPERTY_READ
  );
  pTxCharacteristic->addDescriptor(new BLE2902());

  pRxCharacteristic = pService->createCharacteristic(
    CHARACTERISTIC_RX,
    BLECharacteristic::PROPERTY_WRITE | BLECharacteristic::PROPERTY_WRITE_NR
  );
  pRxCharacteristic->setCallbacks(new MyRxCallbacks());

  pService->start();

  BLEAdvertising* pAdvertising = BLEDevice::getAdvertising();
  pAdvertising->addServiceUUID(SERVICE_UUID);
  pAdvertising->setScanResponse(true);
  pAdvertising->setMinPreferred(0x06);
  pAdvertising->setMinPreferred(0x12);
  BLEDevice::startAdvertising();

  // --- Готово ---
  if (pn532Ready) {
    Serial.printf("INFO:PN532 v%d.%d\n",
                  (pn532Version >> 16) & 0xFF, (pn532Version >> 8) & 0xFF);
  }
  Serial.println("INFO:BLE_READY LoyaltyDock-BLE");
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.println("INFO:WIFI_CONNECTING");
  Serial.println("READY");
  sendBle("READY");

  digitalWrite(LED_PIN, HIGH);
}

void loop() {
  // 1. Команды через USB Serial
  if (Serial.available() > 0) {
    String command = Serial.readStringUntil('\n');
    command.trim();
    if (command.length() > 0) {
      processCommand(command);
    }
  }

  // 2. Complete BLE commands from the thread-safe queue.
  BleCommand queuedCommand;
  while (xQueueReceive(bleCommandQueue, &queuedCommand, 0) == pdTRUE) {
    String command = String(queuedCommand.text);
    command.trim();
    if (command.length() > 0) processCommand(command);
  }

  // 3. BLE commands without a newline are completed after 120 ms of silence.
  BleCommand partialCommand = {};
  bool hasPartialCommand = false;
  if (xSemaphoreTake(bleBufferMutex, 0) == pdTRUE) {
    if (!bleBufferDiscarding && bleBuffer.length() > 0 &&
        (millis() - lastBleRxMs) > 120) {
      bleBuffer.toCharArray(partialCommand.text, sizeof(partialCommand.text));
      bleBuffer = "";
      hasPartialCommand = true;
    }
    xSemaphoreGive(bleBufferMutex);
  }
  if (hasPartialCommand) {
    String command = String(partialCommand.text);
    command.trim();
    if (command.length() > 0) {
      processCommand(command);
    }
  }

  if (millis() - lastLinkPollMs >= LINK_POLL_MS) {
    lastLinkPollMs = millis();
    pollStationLink();
  }
  if (currentStationUrl.length() > 0 && currentStationUrl != lastWrittenStationUrl) {
    if (millis() - lastTagProbeMs >= TAG_PROBE_MS) {
      lastTagProbeMs = millis();
      if (writeCurrentStationLink()) lastWrittenStationUrl = currentStationUrl;
    }
  }

  delay(10);
}

void pollStationLink() {
  if (WiFi.status() != WL_CONNECTED || String(WIFI_SSID).startsWith("SET_")) return;
  HTTPClient http;
  WiFiClient plainClient;
  WiFiClientSecure secureClient;
  bool https = String(API_URL).startsWith("https://");
  if (https) {
    if (strlen(TLS_ROOT_CA) == 0) {
      Serial.println("ERR:TLS_ROOT_CA_REQUIRED");
      return;
    }
    secureClient.setCACert(TLS_ROOT_CA);
    if (!http.begin(secureClient, API_URL)) return;
  } else {
    if (!http.begin(plainClient, API_URL)) return;
  }
  http.addHeader("X-Station-Key", STATION_KEY);
  int status = http.GET();
  if (status == HTTP_CODE_OK) {
    String body = http.getString();
    int start = body.indexOf("\"url\":\"");
    if (start >= 0) {
      start += 7;
      int end = body.indexOf('"', start);
      if (end > start) {
        String url = body.substring(start, end);
        if (url != currentStationUrl) {
          currentStationUrl = url;
          Serial.println("INFO:NEW_STAMP_URL_RECEIVED");
        }
      }
    }
  } else if (status < 0) {
    Serial.printf("ERR:API_HTTP_%d\n", status);
  }
  http.end();
}

bool writeCurrentStationLink() {
  if (!ensurePn532Ready()) return false;
  uint8_t uid[10];
  uint8_t uidLength = 0;
  if (!nfc->readPassiveTargetID(PN532_MIFARE_ISO14443A, uid, &uidLength, 25)) return false;
  if (writeNdefUri(currentStationUrl)) {
    sendResponse("OK:STATION_URL_UPDATED");
    delay(1500); // Даём телефону прочитать метку и убираем повторную запись на месте.
    return true;
  }
  sendResponse("ERR:STATION_URL_WRITE_FAILED");
  delay(500);
  return false;
}

void processCommand(String command) {
  if (command == "PING") {
    sendResponse("PONG");
    return;
  }

  if (command.startsWith("WRITE:")) {
    String url = command.substring(6);
    url.trim();
    if (url.length() == 0) {
      sendResponse("ERR:EMPTY_URL");
      return;
    }
    writeUrlToTag(url);
    return;
  }

  sendResponse("ERR:UNKNOWN_CMD");
}

bool ensurePn532Ready() {
  if (pn532Ready) return true;

  if (nextPn532ProbeMs != 0 && (long)(millis() - nextPn532ProbeMs) < 0) return false;
  nextPn532ProbeMs = millis() + 2000;

  // Retry after boot and probe the documented pins plus ESP32 UART2 defaults.
  for (uint8_t pinSet = 0;
       pinSet < sizeof(PN532_RX_CANDIDATES) / sizeof(PN532_RX_CANDIDATES[0]);
       pinSet++) {
    Serial2.end();
    Serial2.begin(115200, SERIAL_8N1,
                  PN532_RX_CANDIDATES[pinSet], PN532_TX_CANDIDATES[pinSet]);
    delay(50);
    PN532* candidate = PN532_CANDIDATES[pinSet];
    candidate->begin();
    pn532Version = candidate->getFirmwareVersion();
    if (pn532Version != 0) {
      candidate->SAMConfig();
      nfc = candidate;
      pn532Ready = true;
      pn532RxActive = PN532_RX_CANDIDATES[pinSet];
      pn532TxActive = PN532_TX_CANDIDATES[pinSet];
      Serial.printf("INFO:PN532 v%d.%d\n",
                    (pn532Version >> 16) & 0xFF,
                    (pn532Version >> 8) & 0xFF);
      Serial.printf("INFO:PN532_UART RX=%u TX=%u\n",
                    pn532RxActive, pn532TxActive);
      return true;
    }
    delay(100);
  }

  // The PN532 V3 shares its 4-pin header between HSU and I2C. Probe I2C too,
  // so we can diagnose the module without reflashing when testing switch mode.
  Wire.begin(21, 22); // ESP32 default SDA/SCL pins
  nfcI2c.begin();
  pn532Version = nfcI2c.getFirmwareVersion();
  if (pn532Version != 0) {
    nfcI2c.SAMConfig();
    nfc = &nfcI2c;
    pn532Ready = true;
    Serial.printf("INFO:PN532 v%d.%d\n",
                  (pn532Version >> 16) & 0xFF,
                  (pn532Version >> 8) & 0xFF);
    Serial.println("INFO:PN532_I2C SDA=21 SCL=22");
    return true;
  }
  Serial.printf("ERR:PN532_NOT_FOUND; check HSU/UART mode, TX->GPIO%d, RX->GPIO%d, GND and power\n",
                PN532_RX, PN532_TX);
  return false;
}

void writeUrlToTag(String url) {
  if (!ensurePn532Ready()) {
    sendResponse("ERR:PN532_NOT_FOUND");
    return;
  }

  sendResponse("WAITING_FOR_TAG");
  digitalWrite(LED_PIN, LOW);

  // Реальные буферы вместо NULL — иначе библиотека падает
  uint8_t uid[10];
  uint8_t uidLength = 0;

  unsigned long start = millis();
  bool found = false;
  while (millis() - start < 10000) {
    if (nfc->readPassiveTargetID(PN532_MIFARE_ISO14443A, uid, &uidLength)) {
      found = true;
      break;
    }
    delay(50);
  }

  if (!found) {
    sendResponse("ERR:TIMEOUT");
    digitalWrite(LED_PIN, HIGH);
    return;
  }

  String uidMsg = "INFO:TAG_DETECTED UID:";
  for (uint8_t i = 0; i < uidLength && i < sizeof(uid); i++) {
    char hex[4];
    sprintf(hex, "%02X ", uid[i]);
    uidMsg += hex;
  }
  sendResponse(uidMsg);

  if (writeNdefUri(url)) {
    sendResponse("OK:WRITTEN");
    digitalWrite(LED_PIN, HIGH);
  } else {
    sendResponse("ERR:WRITE_FAILED");
    digitalWrite(LED_PIN, HIGH);
  }

  delay(2000); // пауза, чтобы метку успели убрать
}

bool writeNdefUri(String url) {
  // 1. Префикс URI
  uint8_t prefix = 0x00;
  String rest = url;

  if (url.startsWith("https://www.")) {
    prefix = 0x02;
    rest = url.substring(12);
  } else if (url.startsWith("https://")) {
    prefix = 0x04;
    rest = url.substring(8);
  } else if (url.startsWith("http://www.")) {
    prefix = 0x01;
    rest = url.substring(11);
  } else if (url.startsWith("http://")) {
    prefix = 0x03;
    rest = url.substring(7);
  }

  if (rest.length() > 200) {
    sendResponse("ERR:URL_TOO_LONG");
    return false;
  }

  // 2. Формируем NDEF URI Record (Short Record)
  int payloadLen = 1 + rest.length();
  int recordLen = 4 + payloadLen;

  ndefLength = 0;
  ndefBuffer[ndefLength++] = 0x03;       // NDEF Message TLV
  ndefBuffer[ndefLength++] = recordLen;  // Length
  ndefBuffer[ndefLength++] = 0xD1;       // Header: MB=1,ME=1,SR=1,TNF=1
  ndefBuffer[ndefLength++] = 0x01;       // Type Length
  ndefBuffer[ndefLength++] = payloadLen; // Payload Length
  ndefBuffer[ndefLength++] = 'U';        // Type: URI
  ndefBuffer[ndefLength++] = prefix;     // Prefix Code

  for (int i = 0; i < (int)rest.length(); i++) {
    ndefBuffer[ndefLength++] = (uint8_t)rest[i];
  }
  ndefBuffer[ndefLength++] = 0xFE; // Terminator TLV

  // 3. Read the Capability Container without changing tag metadata.
  uint8_t cc[4];
  if (!nfc->mifareultralight_ReadPage(3, cc)) {
    sendResponse("ERR:READ_CC_FAILED");
    return false;
  }
  if (cc[0] != 0xE1 || cc[1] == 0) {
    sendResponse("ERR:NOT_NDEF_TAG");
    return false;
  }
  uint16_t tagCapacity = (uint16_t)cc[2] * 8;
  if (ndefLength > tagCapacity) {
    sendResponse("ERR:TAG_TOO_SMALL");
    return false;
  }

  // 4. Пишем NDEF постранично со страницы 4
  int page = 4;
  for (int i = 0; i < ndefLength; i += 4) {
    uint8_t block[4] = {0xFF, 0xFF, 0xFF, 0xFF};
    for (int j = 0; j < 4 && (i + j) < ndefLength; j++) {
      block[j] = ndefBuffer[i + j];
    }

    Serial.printf("PAGE %d: ", page);
    printHex(block, 4);

    if (!nfc->mifareultralight_WritePage(page, block)) {
      char err[32];
      sprintf(err, "ERR:WRITE_PAGE_%d", page);
      sendResponse(err);
      return false;
    }
    page++;
    delay(50);
  }

  return true;
}

void sendResponse(const String& msg) {
  Serial.println(msg);
  sendBle(msg);
}

void sendBle(const String& msg) {
  portENTER_CRITICAL(&bleConnectionMux);
  bool connected = deviceConnected;
  portEXIT_CRITICAL(&bleConnectionMux);
  if (!connected || pTxCharacteristic == nullptr) return;

  String out = msg + "\n";
  int len = out.length();
  int offset = 0;

  // Отправляем кусками по 20 байт, чтобы не упираться в MTU
  while (offset < len) {
    int chunk = min(20, len - offset);
    String part = out.substring(offset, offset + chunk);
    pTxCharacteristic->setValue((uint8_t*)part.c_str(), part.length());
    pTxCharacteristic->notify();
    offset += chunk;
    delay(15);
  }
}

void printHex(const uint8_t* data, uint16_t len) {
  for (uint16_t i = 0; i < len; i++) {
    Serial.printf("%02X ", data[i]);
  }
  Serial.println();
}
