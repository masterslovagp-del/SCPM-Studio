/*
SCPM Studio
qrtools.js — QR для NFT (оборотная сторона монеты)
CDN-библиотека qrcode подгружается автоматически из sideb.js / shop.js
*/
window.qrTools = {
    /* ПУБЛИЧНЫЙ URL вашего сайта — замените после хостинга!
       QR ведёт сюда: siteUrl + /nft.html?coin=…&serial=… */
    siteUrl: "https://scpm-studio.example",

       nftUrl: function(coin, serialText) {
        // Замени 'scpm-studio-henna.vercel.app' на свой домен Vercel, если он изменится
        var base = window.location.origin; 
        return base + '/nft.html?coin=' + encodeURIComponent(coin) + '&serial=' + encodeURIComponent(serialText);
    }

    dataUrl(text, size) {
        try {
            if (typeof qrcode === "undefined") return null;
            var qr = qrcode(0, "M");
            qr.addData(text);
            qr.make();
            var cell = Math.max(2, Math.floor((size || 120) / qr.getModuleCount() / 2) * 2);
            return qr.createDataURL(cell, 4);
        } catch (e) {
            console.warn("[qrTools]", e);
            return null;
        }
    }
};