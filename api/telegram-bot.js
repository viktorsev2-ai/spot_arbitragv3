// api/telegram-bot.js - Telegram бот для спотового арбитража

const TELEGRAM_BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const TELEGRAM_CHAT_ID = process.env.TELEGRAM_CHAT_ID;

/**
 * ВАЖНО! Про TELEGRAM_CHAT_ID:
 * 
 * CHAT_ID - это ID конкретного чата или пользователя, куда бот отправляет сообщения.
 * Бот отправляет только в тот CHAT_ID, который указан в настройках Vercel!
 * 
 * Если ты передаешь бота другому человеку, нужно:
 * 1. Узнать его CHAT_ID (можно через @userinfobot или @getidsbot)
 * 2. Добавить его CHAT_ID в Environment Variables на Vercel
 * 3. Или сделать бот мультипользовательским (см. ниже)
 * 
 * Чтобы бот работал для всех:
 * - Создай БД (например, Vercel KV) для хранения списка CHAT_ID
 * - При старте бота (команда /start) сохраняй CHAT_ID пользователя
 * - Отправляй уведомления всем сохранённым CHAT_ID
 */

// Deep links для открытия в приложениях бирж
const EXCHANGE_DEEP_LINKS = {
    'Bybit': {
        web: 'https://www.bybit.com/trade/spot/',
        // Deep link для мобильного приложения Bybit
        // Формат: bybit://spot/trade/SYMBOL
        app: 'bybit://spot/trade/'
    },
    'MEXC': {
        web: 'https://www.mexc.com/exchange/',
        // MEXC пока не поддерживает публичные deep links
        app: 'https://www.mexc.com/exchange/'
    },
    'Gate.io': {
        web: 'https://www.gate.io/trade/',
        // Gate.io deep link: gateio://trade/SYMBOL
        app: 'gateio://trade/'
    }
};

/**
 * Отправка сообщения в Telegram
 */
async function sendTelegramMessage(message) {
    if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) {
        console.error('❌ Telegram credentials not configured');
        console.error('   Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in Vercel Environment Variables');
        return false;
    }

    try {
        const url = `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`;
        
        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                chat_id: TELEGRAM_CHAT_ID,
                text: message,
                parse_mode: 'HTML',
                disable_web_page_preview: false
            })
        });

        const result = await response.json();
        
        if (result.ok) {
            console.log('✅ Telegram notification sent');
            return true;
        } else {
            console.error('❌ Telegram API error:', result);
            return false;
        }
    } catch (error) {
        console.error('❌ Error sending Telegram message:', error);
        return false;
    }
}

/**
 * Расчёт времени окна для арбитража
 */
function calculateTimeWindow(spread) {
    if (spread >= 9.0) {
        return '1-2 минуты ⚡️⚡️';
    } else if (spread >= 7.0) {
        return '2-3 минуты ⚡️';
    } else if (spread >= 5.5) {
        return '3-5 минут';
    } else {
        return '5-7 минут';
    }
}

/**
 * Форматирование объёма в читаемый вид
 */
function formatVolume(volume) {
    if (volume >= 1000000) {
        return `$${(volume / 1000000).toFixed(1)}M`;
    } else if (volume >= 1000) {
        return `$${(volume / 1000).toFixed(0)}K`;
    } else {
        return `$${volume.toFixed(0)}`;
    }
}

/**
 * Форматирование сообщения об арбитраже
 */
function formatArbitrageMessage(opp) {
    const cleanSymbol = opp.symbol.replace('_USDT', '').replace('USDT', '');
    
    // Получаем deep links для мобильных приложений
    const buyDeepLink = EXCHANGE_DEEP_LINKS[opp.buyExchange];
    const sellDeepLink = EXCHANGE_DEEP_LINKS[opp.sellExchange];
    
    // Формируем ссылки (deep link для app + web fallback)
    const buyAppLink = `${buyDeepLink.app}${cleanSymbol}`;
    const buyWebLink = `${buyDeepLink.web}${cleanSymbol}_USDT`;
    const sellAppLink = `${sellDeepLink.app}${cleanSymbol}`;
    const sellWebLink = `${sellDeepLink.web}${cleanSymbol}_USDT`;
    
    // Время обнаружения
    const now = new Date();
    const detectedAt = now.toLocaleString('ru-RU', {
        timeZone: 'Europe/Moscow',
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
    });
    
    // Окно возможности
    const timeWindow = calculateTimeWindow(opp.spread);
    
    // Расчёт прибыли
    const profit = (opp.netSpread / 100) * 5000;
    
    // Информация об объёмах
    let volumeInfo = '';
    if (opp.bybitVolume || opp.gateVolume) {
        const volumes = [];
        if (opp.bybitVolume) volumes.push(`Bybit: ${formatVolume(opp.bybitVolume)}`);
        if (opp.mexcVolume) volumes.push(`MEXC: ${formatVolume(opp.mexcVolume)}`);
        if (opp.gateVolume) volumes.push(`Gate.io: ${formatVolume(opp.gateVolume)}`);
        volumeInfo = `\n\n📊 <b>Объём 24ч:</b>\n${volumes.join(' | ')}`;
    }
    
    const message = `
🚨 <b>АРБИТРАЖ СПОТ!</b> 🚨

💎 <b>${cleanSymbol}/USDT</b>
📊 Спред: <b>${opp.spread.toFixed(2)}%</b>

🟢 <b>Купить на ${opp.buyExchange}</b>
💰 Цена: $${opp.minPrice.toFixed(4)}
📱 <a href="${buyAppLink}">Открыть в приложении</a>
🌐 <a href="${buyWebLink}">Открыть в браузере</a>

🔴 <b>Продать на ${opp.sellExchange}</b>
💰 Цена: $${opp.maxPrice.toFixed(4)}
📱 <a href="${sellAppLink}">Открыть в приложении</a>
🌐 <a href="${sellWebLink}">Открыть в браузере</a>

💵 <b>Прибыль (на $5000):</b> $${profit.toFixed(2)}${volumeInfo}

⏱ <b>Обнаружено:</b> ${detectedAt} MSK
⚡️ <b>Окно возможности:</b> ~${timeWindow}

<i>⚠️ Действуй быстро! Спред может закрыться в любой момент.</i>
    `.trim();

    return message;
}

/**
 * API endpoint handler
 */
export default async function handler(req, res) {
    // Разрешаем только POST
    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    try {
        const { opportunities } = req.body;
        
        if (!Array.isArray(opportunities)) {
            return res.status(400).json({ error: 'Invalid opportunities data' });
        }
        
        if (opportunities.length === 0) {
            return res.status(200).json({ success: true, processed: 0 });
        }
        
        let sent = 0;
        
        // Отправляем уведомления по каждой возможности
        for (const opp of opportunities) {
            const message = formatArbitrageMessage(opp);
            const success = await sendTelegramMessage(message);
            
            if (success) {
                sent++;
                console.log(`📨 Sent: ${opp.symbol} - ${opp.spread.toFixed(2)}%`);
            }
            
            // Небольшая задержка между сообщениями
            if (opportunities.length > 1) {
                await new Promise(resolve => setTimeout(resolve, 500));
            }
        }
        
        res.status(200).json({ 
            success: true, 
            processed: sent,
            total: opportunities.length
        });
        
    } catch (error) {
        console.error('Error processing notifications:', error);
        res.status(500).json({ error: error.message });
    }
}
