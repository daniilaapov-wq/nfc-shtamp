# KASO COFFEE

Демо кофейной карты с NFC-штампами. Четыре оплаченных напитка дают право на пятый в подарок. Клиент видит отметки, заведения и уведомления. Сотрудник выдаёт одноразовые ссылки на штампы и подтверждает выдачу подарка.

## Локальный запуск

Понадобится Python 3.10 или новее. Выполните в папке проекта:

```bash
python -m venv .venv
# Windows PowerShell
.venv\Scripts\Activate.ps1
# macOS или Linux
# source .venv/bin/activate
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --host 127.0.0.1 --port 8011
```

Откройте [кофейную карту](http://127.0.0.1:8011/) или [демонстрацию NFC](http://127.0.0.1:8011/nfc-demo). SQLite создаст файл `loyalty.db` при первом запуске.

Для запуска за пределами локального компьютера задайте собственные `SECRET_KEY` и `ADMIN_PASSWORD` в окружении сервера. Для работы сайта нужен запущенный сервер FastAPI.

Проект основан на [ssscr1pt/nfc-shtamp](https://github.com/ssscr1pt/nfc-shtamp).
