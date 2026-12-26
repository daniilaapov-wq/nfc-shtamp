# KASO COFFEE

Демо кофейной карты с NFC-штампами. Четыре оплаченных напитка дают право на пятый в подарок. Клиент видит отметки, заведения и уведомления. Бариста касается NFC-меткой телефона клиента, сайт начисляет штамп и автоматически готовит следующую одноразовую ссылку.

## Локальный запуск

Понадобится Python 3.10 или новее. Выполните в папке проекта:

```bash
python -m venv .venv
# Windows PowerShell
.venv\Scripts\Activate.ps1
# macOS или Linux
# source .venv/bin/activate
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --host 0.0.0.0 --port 8011
```

Откройте [кофейную карту](http://127.0.0.1:8011/) или [демонстрацию NFC](http://127.0.0.1:8011/nfc-demo). SQLite создаст файл `loyalty.db` при первом запуске.

Для локальной проверки с ESP32 укажите в `firmware/LoyaltyDock/dock_secrets.h` имя Wi-Fi, пароль, IP компьютера и ключ станции. На компьютере задайте те же `NFC_STATION_KEY` и `PUBLIC_BASE_URL` перед запуском. ESP32 опрашивает сервер, а PN532 записывает новую одноразовую ссылку, когда метка находится на антенне. После успешного касания ссылка погашается, сервер создаёт следующую.

Для размещения в интернете задайте `SECRET_KEY`, `ADMIN_PASSWORD`, `NFC_STATION_KEY` и `PUBLIC_BASE_URL` в окружении сервера. Для HTTPS-подключения ESP32 в скетче также укажите корневой сертификат хоста в `TLS_ROOT_CA`.

Подробная настройка платы описана в `firmware/LoyaltyDock/README.md`.

Проект основан на [ssscr1pt/nfc-shtamp](https://github.com/ssscr1pt/nfc-shtamp).
