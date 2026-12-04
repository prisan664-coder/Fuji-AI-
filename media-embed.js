/**
 * ============================================================
 * media-embed.js — Smart Media Embedder for Fuji Smart AI
 * ============================================================
 * ใช้ใน:
 *   - index.html            (หน้าแชทลูกค้า)
 *   - fuji-admin.html       (หน้า admin panel จัดการ FAQ)
 *   - fuji-admin-chat.html  (หน้าแชทแอดมิน)
 *
 * ฟีเจอร์:
 *   1. ตรวจประเภทลิงก์อัตโนมัติ (YouTube/TikTok/FB/IG/Drive/Imgur/ภาพ/วิดีโอ)
 *   2. แปลงเป็น embed HTML พร้อม fallback (thumbnail + ปุ่มเปิดแอป)
 *   3. whitelist domain ป้องกัน XSS/clickjacking
 *   4. parseAdminMediaInput() — แยก #media / [img] / [video] ออกจากข้อความ
 *   5. autoKeywords() — สร้าง keyword อัตโนมัติจาก title/URL
 *   6. renderTextWithMedia() — แปลง URL ในข้อความเป็น embed
 *
 * วิธีใช้:
 *   <script src="media-embed.js"></script>
 *   แล้วเรียก window.MediaEmbed.buildEmbed(url) เป็นต้น
 * ============================================================
 */

(function (global) {
    'use strict';

    // ============================================================
    // 1. WHITELIST DOMAIN
    // ============================================================
    const ALLOWED_DOMAINS = [
        // YouTube
        'youtube.com', 'youtu.be', 'm.youtube.com', 'www.youtube.com', 'music.youtube.com',
        // TikTok
        'tiktok.com', 'vt.tiktok.com', 'vm.tiktok.com', 'www.tiktok.com',
        // Facebook
        'facebook.com', 'fb.watch', 'm.facebook.com', 'www.facebook.com', 'web.facebook.com',
        // Instagram
        'instagram.com', 'instagr.am', 'www.instagram.com',
        // Google
        'drive.google.com', 'photos.google.com', 'docs.google.com',
        // รูปภาพ / ไฟล์
        'imgur.com', 'i.imgur.com',
        'cdn.discordapp.com', 'media.discordapp.net',
        'firebasestorage.googleapis.com',
        'i.ibb.co', 'ibb.co',
        'postimg.cc', 'i.postimg.cc',
        'cloudinary.com', 'res.cloudinary.com',
    ];

    // ============================================================
    // 2. UTILITIES
    // ============================================================
    function isDomainAllowed(url) {
        try {
            const u = new URL(url);
            return ALLOWED_DOMAINS.some(d =>
                u.hostname === d || u.hostname.endsWith('.' + d)
            );
        } catch { return false; }
    }

    function escapeHtml(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#039;'
        }[c]));
    }

    function escapeAttr(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }

    // ============================================================
    // 3. DETECT MEDIA TYPE
    // ============================================================
    function detectMediaType(url) {
        if (!url) return 'link';
        const u = String(url).toLowerCase();
        if (/youtu\.?be/.test(u)) return 'youtube';
        if (/tiktok\.com/.test(u)) return 'tiktok';
        if (/facebook\.com|fb\.watch/.test(u)) return 'facebook';
        if (/instagram\.com|instagr\.am/.test(u)) return 'instagram';
        if (/drive\.google\.com/.test(u)) return 'gdrive';
        if (/photos\.google\.com/.test(u)) return 'gphotos';
        if (/imgur\.com/.test(u)) return 'image';
        if (/\.(jpg|jpeg|png|gif|webp|bmp|svg|avif)(\?|$|#)/i.test(u)) return 'image';
        if (/\.(mp4|webm|ogg|mov|m4v|m3u8)(\?|$|#)/i.test(u)) return 'video';
        return 'link';
    }

    // ============================================================
    // 4. EXTRACT INFO (id / thumbnail)
    // ============================================================
    function extractInfo(url, type) {
        const info = { url, type, id: null, thumbnail: null };
        try {
            if (type === 'youtube') {
                const m = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/|v\/)|youtu\.be\/)([\w-]{11})/);
                if (m) {
                    info.id = m[1];
                    info.thumbnail = `https://img.youtube.com/vi/${m[1]}/hqdefault.jpg`;
                }
            } else if (type === 'gdrive') {
                const m = url.match(/\/file\/d\/([\w-]+)/);
                if (m) {
                    info.id = m[1];
                    info.thumbnail = `https://drive.google.com/thumbnail?id=${m[1]}&sz=w400`;
                }
            } else if (type === 'tiktok') {
                const m = url.match(/\/video\/(\d+)/);
                if (m) info.id = m[1];
            } else if (type === 'instagram') {
                const m = url.match(/\/(p|reel|tv)\/([\w-]+)/);
                if (m) info.id = m[2];
            }
        } catch { /* ignore */ }
        return info;
    }

    // ============================================================
    // 5. BUILD EMBED HTML
    // ============================================================
    function buildEmbed(url, opts = {}) {
        if (!url) return '';
        if (!isDomainAllowed(url)) {
            return `<div class="media-card-error text-rose-400 text-[10px] p-2 border border-rose-500/40 rounded-lg my-1">
                <i class="fa-solid fa-triangle-exclamation mr-1"></i>
                ลิงก์นี้ไม่อยู่ใน whitelist — ไม่สามารถแสดง embed ได้
            </div>`;
        }

        const type = opts.forceType || detectMediaType(url);
        const info = extractInfo(url, type);
        const safeUrl = escapeHtml(url);
        const title = opts.title ? escapeHtml(opts.title) : '';
        const thumb = info.thumbnail ? escapeHtml(info.thumbnail) : '';
        const compact = opts.compact === true;

        // ========== IMAGE ==========
        if (type === 'image') {
            return `<div class="media-image my-1.5 rounded-xl overflow-hidden border border-cyan-500/30 bg-slate-950">
                <img src="${safeUrl}" alt="${title || 'image'}"
                     class="w-full ${compact ? 'max-h-40' : 'max-h-64'} object-contain"
                     loading="lazy"
                     onerror="this.src='data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%22300%22 height=%22150%22><rect width=%22300%22 height=%22150%22 fill=%22%230f172a%22/><text x=%2250%25%22 y=%2250%25%22 fill=%22%2364748b%22 font-size=%2212%22 text-anchor=%22middle%22>ไม่สามารถโหลดรูปได้</text></svg>'">
                ${title ? `<div class="px-2 py-1 text-[10px] text-slate-300 bg-slate-900/80">${title}</div>` : ''}
            </div>`;
        }

        // ========== VIDEO (direct file) ==========
        if (type === 'video') {
            return `<div class="media-video my-1.5 rounded-xl overflow-hidden border border-cyan-500/30 bg-slate-950">
                <video src="${safeUrl}" controls playsinline preload="metadata"
                       class="w-full ${compact ? 'max-h-40' : 'max-h-64'} bg-black"></video>
                ${title ? `<div class="px-2 py-1 text-[10px] text-slate-300 bg-slate-900/80">${title}</div>` : ''}
            </div>`;
        }

        // ========== YOUTUBE (iframe — เสถียรที่สุด) ==========
        if (type === 'youtube' && info.id) {
            return `<div class="media-youtube my-1.5 rounded-xl overflow-hidden border border-rose-500/30 bg-slate-950">
                <div class="relative" style="padding-top:56.25%">
                    <iframe src="https://www.youtube.com/embed/${info.id}"
                        class="absolute inset-0 w-full h-full"
                        frameborder="0"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                        allowfullscreen
                        loading="lazy"></iframe>
                </div>
                <div class="flex items-center justify-between px-2 py-1.5 bg-slate-900/80 gap-2">
                    <span class="text-[10px] text-slate-300 truncate">
                        <i class="fa-brands fa-youtube text-rose-500 mr-1"></i>
                        ${title || 'YouTube'}
                    </span>
                    <a href="${safeUrl}" target="_blank" rel="noopener noreferrer"
                       class="text-[10px] text-cyan-400 hover:text-cyan-300 shrink-0">
                        <i class="fa-solid fa-up-right-from-square mr-1"></i>เปิด YouTube
                    </a>
                </div>
            </div>`;
        }

        // ========== TIKTOK (iframe + ปุ่มเปิดแอป) ==========
        if (type === 'tiktok') {
            const embedUrl = info.id ? `https://www.tiktok.com/embed/v2/${info.id}` : '';
            return `<div class="media-tiktok my-1.5 rounded-xl overflow-hidden border border-pink-500/30 bg-slate-950">
                ${embedUrl ? `<div class="relative" style="padding-top:${compact ? '120%' : '177.78%'}">
                    <iframe src="${embedUrl}"
                        class="absolute inset-0 w-full h-full"
                        frameborder="0"
                        allow="autoplay; encrypted-media; fullscreen"
                        allowfullscreen
                        loading="lazy"></iframe>
                </div>` : ''}
                <div class="px-2 py-1.5 flex items-center justify-between gap-2 bg-slate-900/80">
                    <span class="text-[10px] text-slate-300 truncate">
                        <i class="fa-brands fa-tiktok text-pink-400 mr-1"></i>
                        ${title || 'TikTok'}
                    </span>
                    <a href="${safeUrl}" target="_blank" rel="noopener noreferrer"
                       class="bg-gradient-to-r from-pink-500 to-rose-500 text-white text-[10px] font-bold px-2.5 py-1 rounded flex items-center gap-1 shrink-0">
                        <i class="fa-solid fa-play"></i> เปิด TikTok
                    </a>
                </div>
            </div>`;
        }

        // ========== FACEBOOK (iframe plugin + ปุ่มเปิดแอป) ==========
        if (type === 'facebook') {
            const fbUrl = encodeURIComponent(url);
            return `<div class="media-facebook my-1.5 rounded-xl overflow-hidden border border-blue-500/30 bg-slate-950">
                <div class="relative" style="padding-top:56.25%">
                    <iframe src="https://www.facebook.com/plugins/video.php?href=${fbUrl}&show_text=false&width=400"
                        class="absolute inset-0 w-full h-full"
                        frameborder="0"
                        allow="autoplay; clipboard-write; encrypted-media; picture-in-picture; web-share"
                        allowfullscreen
                        loading="lazy"></iframe>
                </div>
                <div class="px-2 py-1.5 flex items-center justify-between gap-2 bg-slate-900/80">
                    <span class="text-[10px] text-slate-300 truncate">
                        <i class="fa-brands fa-facebook text-blue-500 mr-1"></i>
                        ${title || 'Facebook'}
                    </span>
                    <a href="${safeUrl}" target="_blank" rel="noopener noreferrer"
                       class="bg-blue-600 hover:bg-blue-500 text-white text-[10px] font-bold px-2.5 py-1 rounded flex items-center gap-1 shrink-0">
                        <i class="fa-solid fa-play"></i> เปิด Facebook
                    </a>
                </div>
            </div>`;
        }

        // ========== INSTAGRAM (IG ปิด embed — ใช้ thumbnail + ปุ่ม) ==========
        if (type === 'instagram') {
            return `<div class="media-instagram my-1.5 rounded-xl overflow-hidden border border-purple-500/30 bg-slate-950">
                <a href="${safeUrl}" target="_blank" rel="noopener noreferrer" class="block">
                    ${thumb
                        ? `<img src="${thumb}" class="w-full ${compact ? 'max-h-40' : 'max-h-64'} object-contain bg-black" loading="lazy">`
                        : `<div class="flex items-center justify-center h-32 bg-gradient-to-br from-purple-900 to-pink-900">
                            <i class="fa-brands fa-instagram text-white text-4xl"></i>
                        </div>`}
                </a>
                <div class="px-2 py-1.5 flex items-center justify-between gap-2 bg-slate-900/80">
                    <span class="text-[10px] text-slate-300 truncate">
                        <i class="fa-brands fa-instagram text-purple-400 mr-1"></i>
                        ${title || 'Instagram'}
                    </span>
                    <a href="${safeUrl}" target="_blank" rel="noopener noreferrer"
                       class="bg-gradient-to-r from-purple-600 to-pink-500 text-white text-[10px] font-bold px-2.5 py-1 rounded flex items-center gap-1 shrink-0">
                        <i class="fa-solid fa-up-right-from-square"></i> เปิด IG
                    </a>
                </div>
            </div>`;
        }

        // ========== GOOGLE DRIVE (image) ==========
        if (type === 'gdrive' && info.id) {
            return `<div class="media-gdrive my-1.5 rounded-xl overflow-hidden border border-cyan-500/30 bg-slate-950">
                <img src="https://drive.google.com/thumbnail?id=${info.id}&sz=w800"
                     class="w-full ${compact ? 'max-h-40' : 'max-h-64'} object-contain"
                     loading="lazy"
                     onerror="this.src='data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%22300%22 height=%22150%22><rect width=%22300%22 height=%22150%22 fill=%22%230f172a%22/><text x=%2250%25%22 y=%2250%25%22 fill=%22%2364748b%22 font-size=%2212%22 text-anchor=%22middle%22>ต้องเป็นไฟล์ public</text></svg>'">
                <div class="px-2 py-1.5 flex items-center justify-between bg-slate-900/80 gap-2">
                    <span class="text-[10px] text-slate-300 truncate">
                        <i class="fa-brands fa-google-drive text-cyan-400 mr-1"></i>
                        ${title || 'Google Drive'}
                    </span>
                    <a href="${safeUrl}" target="_blank" rel="noopener noreferrer"
                       class="text-[10px] text-cyan-400 hover:text-cyan-300 shrink-0">
                        <i class="fa-solid fa-up-right-from-square mr-1"></i>เปิด
                    </a>
                </div>
            </div>`;
        }

        // ========== GENERIC LINK ==========
        return `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer"
            class="media-link my-1.5 flex items-center gap-2 p-2 rounded-xl border border-slate-700 bg-slate-900/80 hover:border-cyan-500/50 transition">
            <i class="fa-solid fa-link text-cyan-400 text-xs shrink-0"></i>
            <span class="text-[10px] text-cyan-300 truncate flex-1">${safeUrl}</span>
            <i class="fa-solid fa-up-right-from-square text-slate-500 text-[9px] shrink-0"></i>
        </a>`;
    }

    // ============================================================
    // 6. PARSE ADMIN INPUT
    // ============================================================
    /**
     * parseAdminMediaInput(text)
     * รองรับ syntax:
     *   #media <url>
     *   #media [kw1,kw2] <url>
     *   [img] <url>
     *   [video] <url>
     *
     * คืนค่า:
     *   {isMedia: boolean, type, url, keywords, cleanText}
     */
    function parseAdminMediaInput(text) {
        if (!text) return { isMedia: false };
        const raw = String(text).trim();

        // #media [kw1,kw2] url
        let m = raw.match(/^#media\s*(?:\[([^\]]+)\])?\s*(https?:\/\/\S+)/i);
        if (m) {
            const keywords = (m[1] || '')
                .split(',')
                .map(k => k.trim())
                .filter(Boolean);
            return {
                isMedia: true,
                type: null, // auto-detect
                url: m[2],
                keywords,
                cleanText: raw.replace(m[0], '').trim()
            };
        }

        // [img] url
        m = raw.match(/^\[img\]\s*(https?:\/\/\S+)/i);
        if (m) {
            return {
                isMedia: true,
                type: 'image',
                url: m[1],
                keywords: [],
                cleanText: raw.replace(m[0], '').trim()
            };
        }

        // [video] url
        m = raw.match(/^\[video\]\s*(https?:\/\/\S+)/i);
        if (m) {
            return {
                isMedia: true,
                type: 'video',
                url: m[1],
                keywords: [],
                cleanText: raw.replace(m[0], '').trim()
            };
        }

        return { isMedia: false };
    }

    // ============================================================
    // 7. AUTO KEYWORDS
    // ============================================================
    function autoKeywords(url, title, type) {
        const kw = new Set();
        if (type) kw.add(type);
        if (title) {
            title.toLowerCase().split(/\s+/).forEach(w => {
                if (w.length > 2) kw.add(w);
            });
        }
        try {
            const path = new URL(url).pathname.toLowerCase();
            path.split(/[\/\-_.]/).forEach(w => {
                if (w.length > 2) kw.add(w);
            });
        } catch { /* ignore */ }
        return [...kw];
    }

    // ============================================================
    // 8. RENDER TEXT WITH MEDIA
    // ============================================================
    /**
     * แปลงข้อความที่มี URL หลายอัน ให้เป็นข้อความ + embed สลับกัน
     */
    function renderTextWithMedia(text) {
        if (!text) return '';
        const urlRegex = /(https?:\/\/[^\s<>"']+)/g;
        const parts = [];
        let lastIndex = 0;
        let match;
        while ((match = urlRegex.exec(text)) !== null) {
            if (match.index > lastIndex) {
                const chunk = text.substring(lastIndex, match.index);
                parts.push(escapeHtml(chunk).replace(/\n/g, '<br>'));
            }
            const url = match[1];
            if (isDomainAllowed(url)) {
                parts.push(buildEmbed(url));
            } else {
                // ลิงก์ที่ไม่อยู่ใน whitelist → แสดงเป็น link ธรรมดา
                const safeUrl = escapeHtml(url);
                parts.push(`<a href="${safeUrl}" target="_blank" rel="noopener noreferrer"
                    class="text-cyan-400 underline hover:text-cyan-300 break-all">${safeUrl}</a>`);
            }
            lastIndex = match.index + url.length;
        }
        if (lastIndex < text.length) {
            const chunk = text.substring(lastIndex);
            parts.push(escapeHtml(chunk).replace(/\n/g, '<br>'));
        }
        return parts.join('');
    }

    // ============================================================
    // 9. PREVIEW (สำหรับ admin modal)
    // ============================================================
    /**
     * previewMediaUrl(url) → HTML สำหรับแสดง preview (หรือ error)
     */
    function previewMediaUrl(url) {
        if (!url) return '';
        if (!isDomainAllowed(url)) {
            return `<div class="text-rose-400 text-[11px] p-2 rounded-lg bg-rose-950/40 border border-rose-500/40">
                <i class="fa-solid fa-triangle-exclamation mr-1"></i>
                ລິ້ງນີ້ບໍ່ຢູ່ໃນ whitelist — ຈະບໍ່ສາມາດສະແດງເປັນຮູບ/ວິດີໂອ
            </div>`;
        }
        return buildEmbed(url, { compact: true });
    }

    // ============================================================
    // 10. EXPORT
    // ============================================================
    global.MediaEmbed = {
        // ฟังก์ชันหลัก
        buildEmbed,
        renderTextWithMedia,
        previewMediaUrl,
        parseAdminMediaInput,

        // ฟังก์ชันช่วย
        detectMediaType,
        extractInfo,
        isDomainAllowed,
        autoKeywords,
        escapeHtml,
        escapeAttr,

        // ค่าคงที่
        ALLOWED_DOMAINS,
        VERSION: '1.0.0',
    };

    // log
    if (typeof console !== 'undefined' && console.log) {
        console.log('%c[MediaEmbed] loaded v' + global.MediaEmbed.VERSION,
            'color:#22d3ee;font-weight:bold');
    }

})(window);