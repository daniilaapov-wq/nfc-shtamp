(() => {
    const menu = document.getElementById('scan-menu');
    const sheet = document.getElementById('scan-sheet');
    const status = document.getElementById('scan-status');
    const detail = document.getElementById('scan-detail');
    const start = document.getElementById('scan-start');
    const open = document.getElementById('scan-open');
    const cancel = document.getElementById('scan-cancel');
    const hasWebNfc = window.isSecureContext && typeof window.NDEFReader === 'function';
    let scan = null;

    function feedback(phase, title, description) {
        menu.dataset.phase = phase;
        sheet.hidden = phase === 'idle';
        status.textContent = title;
        detail.textContent = description;
        start.hidden = phase !== 'idle' && phase !== 'error';
        cancel.hidden = phase === 'idle';
        open.hidden = phase !== 'found';
    }

    function reset() {
        scan?.abort();
        scan = null;
        open.removeAttribute('href');
        feedback('idle', '', '');
    }

    function rewardPath(records) {
        for (const record of records) {
            if (!['url', 'absolute-url'].includes(record.recordType) || !record.data) continue;
            try {
                const url = new URL(new TextDecoder().decode(record.data));
                if (url.origin === window.location.origin && /^\/redeem\/[a-zA-Z0-9_-]{1,256}$/.test(url.pathname)) {
                    return url.pathname;
                }
            } catch {
                // A malformed URL does not prevent checking other records on the same tag.
            }
        }
        return null;
    }

    feedback('idle', '', '');
    cancel.addEventListener('click', () => {
        reset();
        start.focus();
    });
    if (!hasWebNfc) {
        cancel.textContent = 'Закрыть';
        start.addEventListener('click', () => {
            if (/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) {
                feedback('guide', 'Поднесите телефон к метке', 'Когда телефон распознает метку KASO COFFEE, откройте ссылку из уведомления.');
            } else {
                feedback('guide', 'Сканируйте с телефона', 'Поднесите телефон с NFC к метке. На компьютере можно посмотреть демо.');
            }
            cancel.focus();
        });
        return;
    }

    window.addEventListener('pagehide', () => { if (scan) reset(); });
    start.addEventListener('click', async () => {
        const session = new AbortController();
        scan = session;
        feedback('starting', 'Включаем сканирование', 'Если браузер запросит доступ к NFC, разрешите его.');
        cancel.focus();
        try {
            const reader = new window.NDEFReader();
            reader.addEventListener('readingerror', () => {
                if (scan !== session) return;
                feedback('scanning', 'Метка не считалась', 'Поднесите телефон ближе и удерживайте его у метки.');
            });
            reader.addEventListener('reading', event => {
                if (scan !== session) return;
                const path = rewardPath(event.message.records);
                if (!path) {
                    feedback('scanning', 'Это другая метка', 'Поднесите телефон к метке KASO COFFEE.');
                    return;
                }
                scan = null;
                session.abort();
                open.href = path;
                feedback('found', 'Метка считана', 'Откройте ссылку, чтобы добавить отметки к кофейной карте.');
                open.focus();
            });
            await reader.scan({signal: session.signal});
            if (scan === session) {
                feedback('scanning', 'Поднесите телефон к метке', 'Удерживайте телефон рядом, пока ссылка не появится на экране.');
            }
        } catch {
            if (scan !== session) return;
            scan = null;
            feedback('error', 'Сканирование недоступно', 'Проверьте настройки NFC или откройте ссылку из уведомления телефона.');
            start.focus();
        }
    });
})();
