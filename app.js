/* =====================================================================
   OPTIONAL CLOUD SYNC CONFIG (SUPABASE REST API)
   Leave empty to use instant Local Persistence (IndexedDB + localStorage + JSON).
   If configured with a table `honor_records` having columns `id` (text) and `payload` (jsonb),
   changes sync automatically to cloud storage as well.
====================================================================== */
const CLOUD_CONFIG = {
    supabaseUrl: "",
    supabaseAnonKey: "",
    tableName: "honor_records",
    recordId: "moe135_primary_state"
};

const STORAGE_KEY = "moe135_honor_30d_v6";
const IDB_NAME = "moe135_honor_v6_db";
const IDB_STORE = "state_store";
const START_ISO = "2026-12-01";
const TOTAL_DAYS = 30;

const STUDENTS_26 = [
    "آلاء محمد أحمد الأحمري", "أرجوان ناصر علي سليمان", "أفين سعيد بن سالم الخالد",
    "الريم فواز محمد المالكي", "الماس بريك عايض العتيبي", "الين عبدالرحمن أحمد شويش",
    "تالا مساعد منصور الدوسري", "جنى محمد حسن عسيري", "جود يحي علي شراحيلي",
    "حصة فراج عبدالله القحطاني", "دارين أحمد حسن كاسب", "رفيف بنت خالد بن حسن بن مفتاح المقبلي الزهراني",
    "رند سلطان محمد بن طالع", "ضي عبدالله سالم القحطاني", "غاليا بنت تركي بن بخيت مجرشي",
    "غزل إبراهيم قاسم زبانـي", "غنى علي أحمد عسيري", "في خلف فهد الدوسري",
    "لولو عبدالله عوض الأحمري", "ليندا فهد سالم العلياني", "ميلا فواز خلف الغامدي",
    "نهى محمد يحي ملي", "نوير محمد خليف الدوسري", "هيا سالم صقر القحطاني",
    "وريف علي أحمد كشر", "وضحى بندر سالم الدوسري"
];

const WEEKDAYS_AR = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
const HIJRI_MONTHS_AR = [
    "المحرم", "صفر", "ربيع الأول", "ربيع الآخر",
    "جمادى الأولى", "جمادى الآخرة", "رجب", "شعبان",
    "رمضان", "شوال", "ذو القعدة", "ذو الحجة"
];

function buildThirtyDays() {
    const list = [];
    const [y, m, d] = START_ISO.split("-").map(Number);
    const baseUtc = Date.UTC(y, m - 1, d);
    for (let i = 0; i < TOTAL_DAYS; i++) {
        const dt = new Date(baseUtc + i * 86400000);
        const iso = dt.toISOString().slice(0, 10);
        const weekdayName = WEEKDAYS_AR[dt.getUTCDay()];
        let hijriText = "";
        try {
            hijriText = new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura", {
                day: "numeric", month: "long", year: "numeric", timeZone: "UTC"
            }).format(dt);
        } catch (err) {
            const offsetTotal = 21 + i;
            const monthIdx = 5 + Math.floor(offsetTotal / 29);
            const hDay = (offsetTotal % 29) + 1;
            const hYear = 1448 + Math.floor(monthIdx / 12);
            hijriText = `${hDay} ${HIJRI_MONTHS_AR[monthIdx % 12]} ${hYear}هـ`;
        }
        list.push({ dayNumber: i + 1, iso, weekdayName, hijriText });
    }
    return list;
}

const DAYS_30 = buildThirtyDays();
const memoryStore = {};
let cloudConnected = false;

function readLocal(key) {
    try {
        if (window.localStorage) return window.localStorage.getItem(key);
    } catch (e) {}
    return Object.prototype.hasOwnProperty.call(memoryStore, key) ? memoryStore[key] : null;
}

function writeLocal(key, val) {
    memoryStore[key] = val;
    try {
        if (window.localStorage) window.localStorage.setItem(key, val);
    } catch (e) {}
}

function clearLocal(key) {
    delete memoryStore[key];
    try {
        if (window.localStorage) window.localStorage.removeItem(key);
    } catch (e) {}
}

function openIdb() {
    return new Promise((resolve) => {
        if (!window.indexedDB) return resolve(null);
        try {
            const req = window.indexedDB.open(IDB_NAME, 1);
            req.onupgradeneeded = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => resolve(null);
        } catch (e) { resolve(null); }
    });
}

async function writeIdb(val) {
    const db = await openIdb();
    if (!db) return;
    try {
        const tx = db.transaction(IDB_STORE, "readwrite");
        tx.objectStore(IDB_STORE).put(val, STORAGE_KEY);
    } catch (e) {}
}

async function readIdb() {
    const db = await openIdb();
    if (!db) return null;
    return new Promise((resolve) => {
        try {
            const tx = db.transaction(IDB_STORE, "readonly");
            const req = tx.objectStore(IDB_STORE).get(STORAGE_KEY);
            req.onsuccess = () => resolve(req.result || null);
            req.onerror = () => resolve(null);
        } catch (e) { resolve(null); }
    });
}

async function clearIdb() {
    const db = await openIdb();
    if (!db) return;
    try {
        const tx = db.transaction(IDB_STORE, "readwrite");
        tx.objectStore(IDB_STORE).delete(STORAGE_KEY);
    } catch (e) {}
}

function hasCloudConfig() {
    return Boolean(CLOUD_CONFIG.supabaseUrl && CLOUD_CONFIG.supabaseAnonKey);
}

async function pullFromCloud() {
    if (!hasCloudConfig()) return null;
    try {
        const url = `${CLOUD_CONFIG.supabaseUrl.replace(/\/+$/, "")}/rest/v1/${CLOUD_CONFIG.tableName}?id=eq.${encodeURIComponent(CLOUD_CONFIG.recordId)}&select=payload`;
        const res = await fetch(url, {
            headers: {
                apikey: CLOUD_CONFIG.supabaseAnonKey,
                Authorization: `Bearer ${CLOUD_CONFIG.supabaseAnonKey}`
            }
        });
        if (!res.ok) return null;
        const rows = await res.json();
        if (Array.isArray(rows) && rows.length > 0 && rows[0].payload) {
            cloudConnected = true;
            return rows[0].payload;
        }
        cloudConnected = true;
        return null;
    } catch (e) {
        return null;
    }
}

async function pushToCloud(payloadObj) {
    if (!hasCloudConfig()) return;
    try {
        const url = `${CLOUD_CONFIG.supabaseUrl.replace(/\/+$/, "")}/rest/v1/${CLOUD_CONFIG.tableName}?on_conflict=id`;
        const res = await fetch(url, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Prefer: "resolution=merge-duplicates",
                apikey: CLOUD_CONFIG.supabaseAnonKey,
                Authorization: `Bearer ${CLOUD_CONFIG.supabaseAnonKey}`
            },
            body: JSON.stringify([{ id: CLOUD_CONFIG.recordId, payload: payloadObj }])
        });
        if (res.ok) {
            cloudConnected = true;
            updateStorageBadge();
        }
    } catch (e) {}
}

function calcAbsent(presentArr, rosterArr) {
    const setPresent = new Set(Array.isArray(presentArr) ? presentArr : []);
    const roster = Array.isArray(rosterArr) && rosterArr.length ? rosterArr : STUDENTS_26;
    return roster.filter((name) => !setPresent.has(name));
}

function createInitialState() {
    const dailyRecords = {};
    DAYS_30.forEach((day, idx) => {
        const initialPresent = idx === 0 ? [...STUDENTS_26] : [];
        dailyRecords[day.iso] = {
            present: initialPresent,
            absent: calcAbsent(initialPresent, STUDENTS_26),
            note: idx === 0
                ? "انطلاقة مباركة لليوم الأول من البرنامج المستمر؛ نحتفي بالطالبات المنضبطات."
                : `رصد الانضباط والغياب لليوم ${day.dayNumber} (${day.iso}).`
        };
    });

    return {
        schoolName: "الابتدائية الخامسة والثلاثون بعد المائة 135",
        academicYear: "1448-1449هـ",
        gradeSection: "الرابع الابتدائي (1)",
        initiativeTitle: "نجمات الانضباط والتميز اليومي",
        principalName: "أ. نورة المطيري",
        adminName: "أ. نورة القحطاني",
        ceremonyTarget: "2026-12-30T10:00",
        principalMessage:
            "بناتي طالبات الصف الرابع الابتدائي (1)، إن الانضباط المدرسي والمواظبة اليومية هما أساس التفوق وبناء الشخصية المتميزة. نفخر بكل طالبة تحرص على حضورها والتزامها كل يوم، ونشكر الإدارية أ. نورة القحطاني على متابعتها اليومية المستمرة.",
        students: [...STUDENTS_26],
        dailyRecords,
        reactions: { like: 42, clap: 58, heart: 74, star: 63 },
        poll: {
            question: "ما أكثر ما تحبين إنجازه على منصة مدرستي؟",
            selectedIndex: null,
            options: [
                { label: "الحضور المبكر والانضباط في جميع الحصص", votes: 140 },
                { label: "حل الواجبات والأنشطة أولاً بأول", votes: 118 },
                { label: "التفاعل الإيجابي والاختبارات الإلكترونية", votes: 96 },
                { label: "مراجعة الدروس والاستعداد اليومي", votes: 84 }
            ]
        }
    };
}

function normalizeState(parsed) {
    const fallback = createInitialState();
    if (!parsed || typeof parsed !== "object") return fallback;
    const roster = Array.isArray(parsed.students) && parsed.students.length ? parsed.students : fallback.students;
    const records = {};
    DAYS_30.forEach((d) => {
        const base = fallback.dailyRecords[d.iso];
        const saved = parsed.dailyRecords && parsed.dailyRecords[d.iso] ? parsed.dailyRecords[d.iso] : base;
        const present = Array.isArray(saved.present)
            ? saved.present
            : (Array.isArray(saved.disciplined) ? saved.disciplined : []);
        const absent = Array.isArray(saved.absent)
            ? saved.absent
            : (Array.isArray(saved.absentStudents) ? saved.absentStudents : calcAbsent(present, roster));
        records[d.iso] = {
            present,
            absent,
            note: typeof saved.note === "string" ? saved.note : base.note
        };
    });
    return {
        ...fallback,
        ...parsed,
        students: roster,
        dailyRecords: records,
        reactions: { ...fallback.reactions, ...(parsed.reactions || {}) },
        poll: { ...fallback.poll, ...(parsed.poll || {}) }
    };
}

function loadStateSync() {
    try {
        const raw = readLocal(STORAGE_KEY);
        if (!raw) return createInitialState();
        return normalizeState(JSON.parse(raw));
    } catch (e) {
        return createInitialState();
    }
}

let state = loadStateSync();
let currentDayIso = DAYS_30[0].iso;
let podiumShown = false;
let soundOn = true;
let printMode = "daily";
let wheelAngle = 0;
let wheelSpinning = false;

function updateStorageBadge() {
    const badge = document.getElementById("storage-status-badge");
    if (!badge) return;
    if (hasCloudConfig() && cloudConnected) {
        badge.textContent = "☁️ مزامنة سحابية + محلية نشطة";
    } else {
        badge.textContent = "💾 حفظ محلي دائم (IndexedDB + Local)";
    }
}

function persistState() {
    const serialized = JSON.stringify(state);
    writeLocal(STORAGE_KEY, serialized);
    writeIdb(serialized);
    pushToCloud(state);
}

function autoSaveDay(presentList, noteVal, showToastMsg = false) {
    const absentList = calcAbsent(presentList, state.students);
    const currentNote = typeof noteVal === "string"
        ? noteVal.trim()
        : (state.dailyRecords[currentDayIso]?.note || "");
    state.dailyRecords[currentDayIso] = {
        present: [...presentList],
        absent: absentList,
        note: currentNote || `تم حفظ ${presentList.length} منضبطة و ${absentList.length} غائبة لليوم.`
    };
    persistState();
    if (showToastMsg) {
        toast(`💾 تم الحفظ التلقائي: ${presentList.length} منضبطة • ${absentList.length} غائبة`);
    }
}

function getDayInfo(iso) { return DAYS_30.find((d) => d.iso === iso) || DAYS_30[0]; }
function formatDayLong(iso) {
    const info = getDayInfo(iso);
    return `اليوم ${info.dayNumber} • ${info.weekdayName} ${info.hijriText} (${info.iso})`;
}

function getActiveRecord() {
    const rec = state.dailyRecords[currentDayIso];
    if (!rec) return { present: [], absent: [...state.students], note: "" };
    const present = Array.isArray(rec.present) ? rec.present : [];
    const absent = Array.isArray(rec.absent) ? rec.absent : calcAbsent(present, state.students);
    return { present, absent, note: rec.note || "" };
}

function toast(message) {
    const box = document.getElementById("toast-container");
    if (!box) return;
    const item = document.createElement("div");
    item.className = "toast-msg";
    item.textContent = message;
    box.appendChild(item);
    setTimeout(() => {
        item.style.opacity = "0";
        item.style.transition = "opacity 0.25s ease";
        setTimeout(() => item.remove(), 260);
    }, 2500);
}

function playChime(notes = [523.25, 659.25, 783.99, 1046.5]) {
    if (!soundOn) return;
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        notes.forEach((hz, idx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "triangle";
            const t0 = ctx.currentTime + idx * 0.08;
            osc.frequency.setValueAtTime(hz, t0);
            gain.gain.setValueAtTime(0.07, t0);
            gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.24);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(t0);
            osc.stop(t0 + 0.25);
        });
    } catch (e) {}
}

function spawnConfetti() {
    const palette = ["#006c35", "#d4af37", "#00897b", "#f59e0b", "#0284c7", "#e11d48"];
    for (let i = 0; i < 40; i++) {
        const piece = document.createElement("div");
        piece.className = "confetti-piece";
        piece.style.left = `${Math.random() * 100}vw`;
        piece.style.width = `${6 + Math.random() * 6}px`;
        piece.style.height = `${10 + Math.random() * 10}px`;
        piece.style.background = palette[i % palette.length];
        piece.style.animationDuration = `${1.7 + Math.random() * 1.3}s`;
        document.body.appendChild(piece);
        setTimeout(() => piece.remove(), 3200);
    }
}

function renderAll() {
    updateStorageBadge();
    renderHeaderAndHero();
    renderDaysStrip();
    renderDayStatsAndAbsences();
    renderPodium();
    renderHonorGrid();
    renderMessageAndReactions();
    renderPoll();
    renderMonthlySummary();
    drawWheel(wheelAngle);
}

function renderHeaderAndHero() {
    document.getElementById("nav-school").textContent = state.schoolName;
    document.getElementById("nav-year").textContent = state.academicYear;
    document.getElementById("nav-grade").textContent = state.gradeSection;
    document.getElementById("nav-admin").textContent = state.adminName;
    document.getElementById("nav-principal").textContent = state.principalName;

    document.getElementById("hero-title").textContent = state.initiativeTitle;
    document.getElementById("hero-grade").textContent = state.gradeSection;
    document.getElementById("hero-principal").textContent = state.principalName;
    document.getElementById("hero-admin").textContent = state.adminName;

    document.getElementById("ftr-school").textContent = state.schoolName;
    document.getElementById("ftr-year").textContent = state.academicYear;
    document.getElementById("ftr-principal").textContent = state.principalName;
    document.getElementById("ftr-admin").textContent = state.adminName;
}

function renderDaysStrip() {
    const strip = document.getElementById("days-strip");
    strip.innerHTML = "";
    DAYS_30.forEach((d) => {
        const isActive = d.iso === currentDayIso;
        const rec = state.dailyRecords[d.iso] || { present: [], absent: [] };
        const pCnt = Array.isArray(rec.present) ? rec.present.length : 0;
        const aCnt = Array.isArray(rec.absent) ? rec.absent.length : 0;
        const isLogged = pCnt > 0 || aCnt > 0;

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `day-chip ${isActive ? "active" : ""} ${isLogged ? "logged" : ""}`;
        btn.addEventListener("click", () => {
            currentDayIso = d.iso;
            podiumShown = false;
            playChime([523.25]);
            renderAll();
            toast(`تم الانتقال إلى ${formatDayLong(d.iso)}`);
        });

        btn.innerHTML = `
            <span style="font-size:11px;font-weight:900;color:${isActive ? "#fde68a" : "var(--green)"}">اليوم ${d.dayNumber}</span>
            <span style="font-size:12px;font-weight:900;">${d.iso.slice(5)}</span>
            <span style="font-size:10px;opacity:0.85;">${d.weekdayName}</span>
            <span style="font-size:10px;font-weight:800;padding:2px 7px;border-radius:999px;background:${
                isActive ? "rgba(255,255,255,0.22)" : isLogged ? "#16a34a" : "#e2e8f0"
            };color:${isActive || isLogged ? "#fff" : "#475569"}">
                ${isLogged ? `ح:${pCnt} | غ:${aCnt}` : "بانتظار الرصد"}
            </span>
        `;
        strip.appendChild(btn);
    });
}

function renderDayStatsAndAbsences() {
    document.getElementById("active-day-heading").textContent = formatDayLong(currentDayIso);
    const rec = getActiveRecord();
    const total = state.students.length || 26;
    const presentCnt = rec.present.length;
    const absentCnt = rec.absent.length;
    const rate = Math.round((presentCnt / total) * 100);

    let loggedDays = 0;
    DAYS_30.forEach((d) => {
        const r = state.dailyRecords[d.iso];
        if (r && ((r.present && r.present.length > 0) || (r.absent && r.absent.length > 0))) loggedDays++;
    });

    document.getElementById("stat-present").textContent = `${presentCnt} من ${total}`;
    document.getElementById("stat-absent").textContent = `${absentCnt} طالبة`;
    document.getElementById("stat-logged").textContent = `${loggedDays} / ${TOTAL_DAYS} يوم`;
    document.getElementById("stat-rate").textContent = `${rate}%`;

    document.getElementById("absent-chips-count").textContent = absentCnt;
    const chipsBox = document.getElementById("absent-chips-box");
    chipsBox.innerHTML = "";
    if (absentCnt === 0) {
        chipsBox.innerHTML = `<span style="font-size:12px;font-weight:800;color:var(--green);">لا توجد طالبات غائبات مسجلات لهذا اليوم.</span>`;
    } else {
        rec.absent.forEach((name) => {
            const span = document.createElement("span");
            span.className = "absent-tag";
            span.textContent = name;
            chipsBox.appendChild(span);
        });
    }

    document.getElementById("daily-note-display").textContent = rec.note || "نحتفي بالطالبات المنضبطات والمواظبات لليوم.";
}

function renderPodium() {
    const grid = document.getElementById("podium-grid");
    const rec = getActiveRecord();
    const list = rec.present;
    const slots = [
        { rank: 2, idx: 1, medal: "🥈", title: "المركز الثاني", cls: "podium-2" },
        { rank: 1, idx: 0, medal: "🥇", title: "المركز الأول", cls: "podium-1" },
        { rank: 3, idx: 2, medal: "🥉", title: "المركز الثالث", cls: "podium-3" }
    ];
    grid.innerHTML = "";
    slots.forEach((s) => {
        const studentName = list[s.idx] || null;
        const revealed = podiumShown && Boolean(studentName);
        const card = document.createElement("div");
        card.className = `podium-card ${s.cls}`;

        const topDiv = document.createElement("div");
        topDiv.innerHTML = `<div style="font-size:28px;">${s.medal}</div><div style="font-size:12px;font-weight:900;color:#334155;">${s.title}</div>`;

        const midDiv = document.createElement("div");
        if (revealed) midDiv.innerHTML = `<div style="font-size:15px;font-weight:900;color:var(--navy);">${studentName}</div>`;
        else if (studentName) midDiv.innerHTML = `<div style="font-size:12px;font-weight:700;color:#64748b;">مخفي — اضغطي «اكشفي المتصدرات»</div>`;
        else midDiv.innerHTML = `<div style="font-size:12px;font-weight:700;color:#94a3b8;">غير متوفر لليوم</div>`;

        const botDiv = document.createElement("div");
        if (revealed) {
            const certBtn = document.createElement("button");
            certBtn.type = "button";
            certBtn.className = "btn btn-green";
            certBtn.textContent = "📜 الشهادة";
            certBtn.addEventListener("click", () => openCertificateModal(studentName, s.rank));
            botDiv.appendChild(certBtn);
        } else {
            botDiv.innerHTML = `<span style="font-size:11px;font-weight:700;color:#94a3b8;">شهادة التقدير</span>`;
        }

        card.appendChild(topDiv);
        card.appendChild(midDiv);
        card.appendChild(botDiv);
        grid.appendChild(card);
    });
}

function renderHonorGrid() {
    const grid = document.getElementById("honor-list-grid");
    const rec = getActiveRecord();
    document.getElementById("honor-count-badge").textContent = rec.present.length;
    grid.innerHTML = "";

    if (rec.present.length === 0) {
        grid.innerHTML = `<div style="grid-column:1/-1;background:#f8fafc;border:1px dashed #cbd5e1;border-radius:16px;padding:18px;text-align:center;font-size:13px;font-weight:800;color:#475569;">لا توجد طالبات منضبطات مسجلات لهذا اليوم بعد.</div>`;
        return;
    }

    rec.present.forEach((studentName, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "honor-btn";
        btn.addEventListener("click", () => openCertificateModal(studentName, idx + 1));
        btn.innerHTML = `
            <span style="display:flex;align-items:center;gap:8px;min-width:0;">
                <span class="honor-num">${idx + 1}</span>
                <span style="font-size:12px;font-weight:800;color:#0f172a;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${studentName}</span>
            </span>
            <span class="badge-pill" style="background:#fff;flex-shrink:0;">📜 شهادة</span>
        `;
        grid.appendChild(btn);
    });
}

function renderMessageAndReactions() {
    document.getElementById("msg-principal-name").textContent = state.principalName;
    document.getElementById("msg-principal-body").textContent = state.principalMessage;
    document.getElementById("cnt-like").textContent = state.reactions.like || 0;
    document.getElementById("cnt-clap").textContent = state.reactions.clap || 0;
    document.getElementById("cnt-heart").textContent = state.reactions.heart || 0;
    document.getElementById("cnt-star").textContent = state.reactions.star || 0;
}

function renderPoll() {
    const wrap = document.getElementById("poll-options");
    const opts = state.poll.options || [];
    const totalVotes = opts.reduce((s, o) => s + (Number(o.votes) || 0), 0);
    document.getElementById("poll-question").textContent = state.poll.question;
    document.getElementById("poll-total").textContent = totalVotes;
    document.getElementById("poll-status").textContent = state.poll.selectedIndex !== null ? "تم تسجيل صوتك ✓" : "اختاري خياراً للتصويت";
    wrap.innerHTML = "";
    opts.forEach((opt, i) => {
        const v = Number(opt.votes) || 0;
        const pct = totalVotes > 0 ? Math.round((v / totalVotes) * 100) : 0;
        const isSel = state.poll.selectedIndex === i;
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = `poll-opt-btn ${isSel ? "selected" : ""}`;
        btn.addEventListener("click", () => {
            if (state.poll.selectedIndex !== null && state.poll.selectedIndex !== i) {
                const prev = state.poll.selectedIndex;
                state.poll.options[prev].votes = Math.max(0, (state.poll.options[prev].votes || 0) - 1);
            }
            if (state.poll.selectedIndex !== i) {
                state.poll.options[i].votes = (state.poll.options[i].votes || 0) + 1;
                state.poll.selectedIndex = i;
                persistState();
                playChime([659.25]);
                renderPoll();
                toast("تم تسجيل تصويتك بنجاح!");
            }
        });
        btn.innerHTML = `
            <div style="display:flex;justify-content:space-between;gap:8px;font-size:12px;font-weight:800;color:#0f172a;">
                <span>${opt.label}</span>
                <span style="color:var(--navy);flex-shrink:0;">${pct}% (${v})</span>
            </div>
            <div class="poll-bar-bg"><div class="poll-bar-fill" style="width:${pct}%"></div></div>
        `;
        wrap.appendChild(btn);
    });
}

function renderMonthlySummary() {
    const box = document.getElementById("monthly-summary-list");
    const pMap = {};
    const aMap = {};
    state.students.forEach((s) => { pMap[s] = 0; aMap[s] = 0; });
    DAYS_30.forEach((d) => {
        const r = state.dailyRecords[d.iso];
        if (!r) return;
        (Array.isArray(r.present) ? r.present : []).forEach((s) => { if (pMap[s] !== undefined) pMap[s] += 1; });
        (Array.isArray(r.absent) ? r.absent : []).forEach((s) => { if (aMap[s] !== undefined) aMap[s] += 1; });
    });
    const sorted = [...state.students].sort((a, b) => pMap[b] - pMap[a]);
    box.innerHTML = "";
    sorted.forEach((name, idx) => {
        const row = document.createElement("div");
        row.className = "monthly-row";
        row.innerHTML = `
            <span style="font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${idx + 1}. ${name}</span>
            <span style="flex-shrink:0;font-weight:900;">
                <span style="background:#dcfce7;color:var(--green);padding:2px 7px;border-radius:999px;">${pMap[name]} ح</span>
                <span style="background:#ffe4e6;color:var(--rose);padding:2px 7px;border-radius:999px;">${aMap[name]} غ</span>
            </span>
        `;
        box.appendChild(row);
    });
}

const WHEEL_ITEMS = [
    { tag: "نجمة تميز ⭐", text: "أنتِ نجمة منضبطة؛ استمري في حضورك وتميزك اليومي!" },
    { tag: "همة عالية 🚀", text: "همتك تسبق الجميع؛ واصلي التزامك في كل حصة!" },
    { tag: "قدوة حسنة 🌸", text: "انضباطك وهدوءك مصدر إلهام لزميلاتك!" },
    { tag: "وسام مواظبة 🏅", text: "مواظبتك اليومية تصنع الفارق؛ أحسنتِ وبارك الله فيكِ!" },
    { tag: "تحدي الإبداع 💡", text: "شاركي بإجابة متميزة اليوم وأثري حصتك!" },
    { tag: "تاج الانضباط 👑", text: "تاج الانضباط يليق بمواظبتك المستمرة!" }
];

function drawWheel(angle) {
    const canvas = document.getElementById("star-wheel-canvas");
    if (!canvas || !canvas.getContext) return;
    const ctx = canvas.getContext("2d");
    const cx = canvas.width / 2, cy = canvas.height / 2, r = Math.min(cx, cy) - 6;
    const slice = (Math.PI * 2) / WHEEL_ITEMS.length;
    const colors = ["#006c35", "#d4af37", "#00897b", "#0f4c5c", "#f59e0b", "#059669"];
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    WHEEL_ITEMS.forEach((item, i) => {
        const start = angle + i * slice, end = start + slice;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, r, start, end); ctx.closePath();
        ctx.fillStyle = colors[i % colors.length]; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = "#ffffff"; ctx.stroke();
        ctx.save(); ctx.translate(cx, cy); ctx.rotate(start + slice / 2); ctx.textAlign = "right";
        ctx.fillStyle = "#ffffff"; ctx.font = "bold 11px Tahoma, Arial, sans-serif"; ctx.fillText(item.tag, r - 12, 4); ctx.restore();
    });
    ctx.beginPath(); ctx.arc(cx, cy, 18, 0, Math.PI * 2); ctx.fillStyle = "#fffdf7"; ctx.fill(); ctx.lineWidth = 3; ctx.strokeStyle = "#d4af37"; ctx.stroke();
}

function spinWheel() {
    if (wheelSpinning) return;
    wheelSpinning = true;
    const btn = document.getElementById("btn-spin-wheel");
    btn.disabled = true;
    const startAngle = wheelAngle;
    const delta = (5 + Math.random() * 3) * Math.PI * 2;
    const duration = 2000;
    const tStart = performance.now();
    playChime([440, 554.37]);
    function frame(now) {
        const t = Math.min(1, (now - tStart) / duration);
        const ease = 1 - Math.pow(1 - t, 3);
        wheelAngle = startAngle + delta * ease;
        drawWheel(wheelAngle);
        if (t < 1) requestAnimationFrame(frame);
        else {
            wheelAngle = wheelAngle % (Math.PI * 2);
            drawWheel(wheelAngle);
            const slice = (Math.PI * 2) / WHEEL_ITEMS.length;
            const ptr = (Math.PI * 1.5 - wheelAngle + Math.PI * 4) % (Math.PI * 2);
            const idx = Math.floor(ptr / slice) % WHEEL_ITEMS.length;
            const chosen = WHEEL_ITEMS[idx];
            document.getElementById("wheel-result").textContent = `${chosen.tag}: ${chosen.text}`;
            playChime([783.99, 1046.5]);
            wheelSpinning = false;
            btn.disabled = false;
        }
    }
    requestAnimationFrame(frame);
}

function openAdminModal() {
    const rec = getActiveRecord();
    document.getElementById("admin-day-subtitle").textContent = `اليوم المحدد: ${formatDayLong(currentDayIso)}`;
    document.getElementById("admin-day-note").value = rec.note || "";
    document.getElementById("admin-bulk-paste").value = "";
    document.getElementById("cfg-school").value = state.schoolName;
    document.getElementById("cfg-year").value = state.academicYear;
    document.getElementById("cfg-grade").value = state.gradeSection;
    document.getElementById("cfg-principal").value = state.principalName;
    document.getElementById("cfg-admin").value = state.adminName;
    document.getElementById("cfg-ceremony").value = state.ceremonyTarget || "2026-12-30T10:00";
    document.getElementById("cfg-message").value = state.principalMessage;
    renderAdminCheckboxes(rec.present);
    document.getElementById("admin-modal").classList.remove("hidden");
}

function getCheckedNames() {
    return Array.from(document.querySelectorAll("#admin-checkbox-list input[type='checkbox']:checked")).map((el) => el.value);
}

function renderAdminCheckboxes(selectedNames, shouldAutoSave = false) {
    const listEl = document.getElementById("admin-checkbox-list");
    const selSet = new Set(selectedNames);
    listEl.innerHTML = "";

    state.students.forEach((studentName, idx) => {
        const isChecked = selSet.has(studentName);
        const lbl = document.createElement("label");
        lbl.className = `student-chk-item ${isChecked ? "checked" : ""}`;

        const left = document.createElement("span");
        left.style.cssText = "display:flex;align-items:center;gap:6px;min-width:0;";

        const chk = document.createElement("input");
        chk.type = "checkbox";
        chk.value = studentName;
        chk.checked = isChecked;
        chk.addEventListener("change", () => {
            const updated = getCheckedNames();
            const noteVal = document.getElementById("admin-day-note").value;
            autoSaveDay(updated, noteVal, true);
            renderAdminCheckboxes(updated, false);
            renderAll();
        });

        const txt = document.createElement("span");
        txt.style.cssText = "overflow:hidden;text-overflow:ellipsis;white-space:nowrap;";
        txt.textContent = `${idx + 1}. ${studentName}`;

        left.appendChild(chk);
        left.appendChild(txt);

        const tag = document.createElement("span");
        tag.style.cssText = `font-size:10px;font-weight:900;padding:2px 6px;border-radius:999px;flex-shrink:0;background:${
            isChecked ? "#15803d" : "#fecdd3"
        };color:${isChecked ? "#fff" : "#881337"}`;
        tag.textContent = isChecked ? "منضبطة" : "غائبة";

        lbl.appendChild(left);
        lbl.appendChild(tag);
        listEl.appendChild(lbl);
    });

    refreshAdminCountsAndAbsentPreview(selectedNames);
    if (shouldAutoSave) {
        autoSaveDay(selectedNames, document.getElementById("admin-day-note").value, true);
        renderAll();
    }
}

function refreshAdminCountsAndAbsentPreview(selectedNames) {
    const absentArr = calcAbsent(selectedNames, state.students);
    document.getElementById("admin-cnt-present").textContent = selectedNames.length;
    document.getElementById("admin-cnt-absent").textContent = absentArr.length;
    document.getElementById("admin-absent-preview-cnt").textContent = absentArr.length;

    const previewBox = document.getElementById("admin-absent-preview-chips");
    previewBox.innerHTML = "";
    if (absentArr.length === 0) {
        previewBox.innerHTML = `<span style="font-size:11px;font-weight:800;color:var(--green);">لا توجد طالبات غائبات (الجميع منضبطات).</span>`;
    } else {
        absentArr.forEach((name) => {
            const chip = document.createElement("span");
            chip.className = "absent-tag";
            chip.textContent = name;
            previewBox.appendChild(chip);
        });
    }
}

function normalizeName(s) {
    return String(s || "").replace(/[أإآا]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/\s+/g, " ").trim().toLowerCase();
}

function applyPastedNames() {
    const raw = document.getElementById("admin-bulk-paste").value || "";
    const parts = raw.split(/[\n،,]+/).map((line) => line.replace(/^\d+[\.\-\)]\s*/, "").trim()).filter(Boolean);
    if (!parts.length) { toast("يرجى لصق اسم أو أكثر أولاً."); return; }

    const merged = new Set(getCheckedNames());
    let matched = 0;
    parts.forEach((p) => {
        const np = normalizeName(p);
        const found = state.students.find((st) => {
            const ns = normalizeName(st);
            return ns === np || ns.includes(np) || np.includes(ns);
        });
        if (found) { merged.add(found); matched++; }
    });
    renderAdminCheckboxes(Array.from(merged), true);
    toast(`تم تحديد ${matched} طالبة وحفظ الغائبات تلقائياً.`);
}

function saveDayAndSettings() {
    const presentList = getCheckedNames();
    const absentList = calcAbsent(presentList, state.students);
    const noteVal = document.getElementById("admin-day-note").value.trim();

    state.schoolName = document.getElementById("cfg-school").value.trim() || state.schoolName;
    state.academicYear = document.getElementById("cfg-year").value.trim() || state.academicYear;
    state.gradeSection = document.getElementById("cfg-grade").value.trim() || state.gradeSection;
    state.principalName = document.getElementById("cfg-principal").value.trim() || state.principalName;
    state.adminName = document.getElementById("cfg-admin").value.trim() || state.adminName;
    state.ceremonyTarget = document.getElementById("cfg-ceremony").value || state.ceremonyTarget;
    state.principalMessage = document.getElementById("cfg-message").value.trim() || state.principalMessage;

    autoSaveDay(presentList, noteVal, false);
    podiumShown = false;
    document.getElementById("admin-modal").classList.add("hidden");
    renderAll();
    playChime([659.25, 880]);
    toast(`✅ تم حفظ المنضبطات (${presentList.length}) والغائبات (${absentList.length}) لليوم.`);
}

function resetActiveDayRecord() {
    state.dailyRecords[currentDayIso] = { present: [], absent: [], note: "" };
    persistState();
    renderAdminCheckboxes([]);
    renderAll();
    toast("تم تصفير سجل اليوم المحدد.");
}

function exportBackupJson() {
    try {
        const jsonStr = JSON.stringify(state, null, 2);
        const blob = new Blob([jsonStr], { type: "application/json;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `نسخة-احتياطية-الغياب-${currentDayIso}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        toast("✅ تم تصدير النسخة الاحتياطية JSON.");
    } catch (e) {
        toast("تعذر تصدير ملف JSON.");
    }
}

function handleImportJsonFile(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
        try {
            const parsed = JSON.parse(String(reader.result || "{}"));
            state = normalizeState(parsed);
            persistState();
            renderAdminCheckboxes(getActiveRecord().present, false);
            renderAll();
            toast("✅ تم استعادة النسخة الاحتياطية بنجاح.");
        } catch (e) {
            toast("ملف JSON غير صالح.");
        }
    };
    reader.readAsText(file, "utf-8");
    event.target.value = "";
}

function openCertificateModal(studentName, rank) {
    document.getElementById("cert-school").textContent = state.schoolName;
    document.getElementById("cert-year").textContent = state.academicYear;
    document.getElementById("cert-year-2").textContent = state.academicYear;
    document.getElementById("cert-grade").textContent = state.gradeSection;
    document.getElementById("cert-date").textContent = formatDayLong(currentDayIso);
    document.getElementById("cert-student").textContent = studentName;
    document.getElementById("cert-admin").textContent = state.adminName;
    document.getElementById("cert-principal").textContent = state.principalName;
    let rankLabel = "نجمة الانضباط والمواظبة اليومية";
    if (rank === 1) rankLabel = "المركز الأول في الانضباط المدرسي اليومي";
    else if (rank === 2) rankLabel = "المركز الثاني في الانضباط المدرسي اليومي";
    else if (rank === 3) rankLabel = "المركز الثالث في الانضباط المدرسي اليومي";
    document.getElementById("cert-rank").textContent = rankLabel;
    document.getElementById("certificate-modal").classList.remove("hidden");
    playChime([659.25, 783.99]);
}

function populateDailyReport() {
    const rec = getActiveRecord();
    const total = state.students.length || 26;
    const pCnt = rec.present.length, aCnt = rec.absent.length;
    const rate = Math.round((pCnt / total) * 100);
    document.getElementById("dr-school").textContent = state.schoolName;
    document.getElementById("dr-year").textContent = state.academicYear;
    document.getElementById("dr-grade").textContent = state.gradeSection;
    document.getElementById("dr-date").textContent = formatDayLong(currentDayIso);
    document.getElementById("dr-present-cnt").textContent = pCnt;
    document.getElementById("dr-absent-cnt").textContent = aCnt;
    document.getElementById("dr-total-cnt").textContent = total;
    document.getElementById("dr-rate-val").textContent = `${rate}%`;
    document.getElementById("dr-note").textContent = rec.note || "-";
    document.getElementById("dr-admin").textContent = state.adminName;
    document.getElementById("dr-principal").textContent = state.principalName;

    const pBox = document.getElementById("dr-present-list");
    pBox.innerHTML = rec.present.length
        ? ""
        : `<div style="grid-column:1/-1;text-align:center;color:#64748b;font-weight:700;">لا توجد طالبات منضبطات مسجلات لهذا اليوم.</div>`;
    rec.present.forEach((name, i) => {
        const div = document.createElement("div");
        div.style.cssText = "background:#fff;border:1px solid #cbd5e1;border-radius:8px;padding:6px 10px;font-weight:800;";
        div.textContent = `${i + 1}. ${name}`;
        pBox.appendChild(div);
    });

    const aBox = document.getElementById("dr-absent-list");
    aBox.innerHTML = rec.absent.length
        ? ""
        : `<div style="grid-column:1/-1;text-align:center;color:var(--green);font-weight:800;">لا توجد طالبات غائبات لهذا اليوم.</div>`;
    rec.absent.forEach((name, i) => {
        const div = document.createElement("div");
        div.style.cssText = "background:#fff;border:1px solid #fecdd3;border-radius:8px;padding:6px 10px;font-weight:800;color:#881337;";
        div.textContent = `${i + 1}. ${name}`;
        aBox.appendChild(div);
    });
}

function populateInitiativeReport() {
    const total = state.students.length || 26;
    let loggedDays = 0, presentSum = 0, absentSum = 0;
    const pCount = {}, aCount = {};
    state.students.forEach((s) => { pCount[s] = 0; aCount[s] = 0; });
    DAYS_30.forEach((d) => {
        const r = state.dailyRecords[d.iso];
        if (!r) return;
        const pArr = Array.isArray(r.present) ? r.present : [];
        const aArr = Array.isArray(r.absent) ? r.absent : [];
        if (pArr.length > 0 || aArr.length > 0) loggedDays++;
        presentSum += pArr.length; absentSum += aArr.length;
        pArr.forEach((s) => { if (pCount[s] !== undefined) pCount[s] += 1; });
        aArr.forEach((s) => { if (aCount[s] !== undefined) aCount[s] += 1; });
    });
    const avg = loggedDays > 0 ? Math.round((presentSum / (loggedDays * total)) * 100) : 0;
    document.getElementById("ir-school").textContent = state.schoolName;
    document.getElementById("ir-year").textContent = state.academicYear;
    document.getElementById("ir-grade").textContent = state.gradeSection;
    document.getElementById("ir-logged").textContent = `${loggedDays} / ${TOTAL_DAYS}`;
    document.getElementById("ir-present-sum").textContent = presentSum;
    document.getElementById("ir-absent-sum").textContent = absentSum;
    document.getElementById("ir-avg").textContent = `${avg}%`;
    document.getElementById("ir-admin").textContent = state.adminName;
    document.getElementById("ir-principal").textContent = state.principalName;

    const listBox = document.getElementById("ir-students-summary");
    listBox.innerHTML = "";
    state.students.forEach((s, i) => {
        const row = document.createElement("div");
        row.style.cssText = "display:flex;justify-content:space-between;background:#fff;border:1px solid #cbd5e1;border-radius:8px;padding:6px 10px;font-size:12px;font-weight:800;";
        row.innerHTML = `<span>${i + 1}. ${s}</span><span><span style="color:var(--green);">${pCount[s]} ح</span> • <span style="color:var(--rose);">${aCount[s]} غ</span></span>`;
        listBox.appendChild(row);
    });
}

function openPrintStage(mode) {
    printMode = mode;
    let sourceId = "daily-report-source", title = "معاينة التقرير اليومي", extraBtnText = "💾 تحميل التقرير اليومي (HTML)";
    if (mode === "certificate") { sourceId = "certificate-paper-source"; title = "معاينة شهادة الشكر والتقدير"; extraBtnText = "🖼️ حفظ صورة PNG"; }
    else if (mode === "initiative") { populateInitiativeReport(); sourceId = "init-report-source"; title = "معاينة تقرير تنفيذ المبادرة"; extraBtnText = "💾 تحميل تقرير المبادرة (HTML)"; }
    else { populateDailyReport(); }

    const srcEl = document.getElementById(sourceId), bodyEl = document.getElementById("print-stage-body");
    document.getElementById("print-stage-title").textContent = title;
    document.getElementById("btn-stage-extra").textContent = extraBtnText;
    bodyEl.innerHTML = "";
    if (srcEl) { const clone = srcEl.cloneNode(true); clone.removeAttribute("id"); bodyEl.appendChild(clone); }
    document.getElementById("print-stage-overlay").classList.remove("hidden");
    setTimeout(() => { try { window.print(); } catch (e) {} }, 120);
}

function openPrintWindowTab() {
    const bodyEl = document.getElementById("print-stage-body");
    const title = document.getElementById("print-stage-title").textContent;
    if (!bodyEl) return;
    const win = window.open("", "_blank", "noopener,noreferrer");
    if (!win) { toast("استخدمي زر «تحميل ملف HTML» للطباعة أو حفظ PDF."); return; }
    win.document.open();
    win.document.write(`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"><title>${title}</title><style>
        body{font-family:Tahoma,Arial,sans-serif;padding:20px;background:#f8fafc;}
        .certificate-paper{background:#fffdf7;border:8px solid #006c35;outline:3px solid #d4af37;outline-offset:-14px;border-radius:18px;padding:24px;text-align:center;}
        .cert-student-box{margin:14px auto;max-width:540px;background:#fef3c7;border:2px solid #d4af37;border-radius:12px;padding:10px;font-size:22px;font-weight:900;color:#0f4c5c;}
        .report-paper{background:#fff;border:1px solid #cbd5e1;border-radius:14px;padding:18px;}
        .stats-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;}
        .stat-card{border-radius:12px;padding:10px;border:1px solid #cbd5e1;}
        .stat-label{font-size:11px;font-weight:700;}.stat-val{font-size:18px;font-weight:900;}
        @media print{@page{size:A4 portrait;margin:10mm;}.no-print{display:none;}body{background:#fff;padding:0;}{-webkit-print-color-adjust:exact;print-color-adjust:exact;}}
    </style></head><body>
        <div class="no-print" style="margin-bottom:12px;display:flex;justify-content:space-between;align-items:center;">
            <strong>${title}</strong>
            <button onclick="window.print()" style="background:#006c35;color:#fff;border:none;padding:8px 16px;border-radius:8px;font-weight:bold;cursor:pointer;">طباعة / حفظ PDF</button>
        </div>
        ${bodyEl.innerHTML}
    </body></html>`);
    win.document.close();
    win.focus();
}

function exportCertificatePng() {
    try {
        const studentName = document.getElementById("cert-student").textContent.trim();
        const rankText = document.getElementById("cert-rank").textContent.trim();
        const dateText = document.getElementById("cert-date").textContent.trim();
        const schoolText = document.getElementById("cert-school").textContent.trim();
        const yearText = document.getElementById("cert-year").textContent.trim();
        const gradeText = document.getElementById("cert-grade").textContent.trim();
        const adminText = document.getElementById("cert-admin").textContent.trim();
        const principalText = document.getElementById("cert-principal").textContent.trim();

        const canvas = document.createElement("canvas");
        canvas.width = 1360; canvas.height = 960;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#fffdf7"; ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.strokeStyle = "#006c35"; ctx.lineWidth = 22; ctx.strokeRect(24, 24, canvas.width - 48, canvas.height - 48);
        ctx.strokeStyle = "#d4af37"; ctx.lineWidth = 6; ctx.strokeRect(46, 46, canvas.width - 92, canvas.height - 92);
        ctx.textAlign = "right"; ctx.fillStyle = "#006c35"; ctx.font = "bold 24px Tahoma, Arial, sans-serif";
        ctx.fillText("المملكة العربية السعودية", canvas.width - 100, 120);
        ctx.fillStyle = "#0f172a"; ctx.font = "bold 20px Tahoma, Arial, sans-serif";
        ctx.fillText("وزارة التعليم — الإدارة العامة للتعليم بمنطقة الرياض", canvas.width - 100, 155);
        ctx.fillText(schoolText, canvas.width - 100, 188);
        ctx.textAlign = "left"; ctx.fillStyle = "#0f4c5c";
        ctx.fillText(`العام الدراسي: ${yearText}`, 100, 125); ctx.fillText(`الصف: ${gradeText}`, 100, 160);
        ctx.textAlign = "center"; ctx.fillStyle = "#006c35"; ctx.font = "bold 54px Tahoma, Arial, sans-serif";
        ctx.fillText("شهادة شكر وتقدير", canvas.width / 2, 300);
        ctx.fillStyle = "#92400e"; ctx.font = "bold 22px Tahoma, Arial, sans-serif";
        ctx.fillText(rankText, canvas.width / 2, 345);
        ctx.fillStyle = "#475569"; ctx.font = "bold 22px Tahoma, Arial, sans-serif";
        ctx.fillText("تتقدم إدارة المدرسة بخالص التهنئة والتقدير للطالبة المنضبطة:", canvas.width / 2, 410);
        ctx.fillStyle = "#fef3c7"; ctx.fillRect(210, 445, canvas.width - 420, 92);
        ctx.strokeStyle = "#d4af37"; ctx.lineWidth = 2; ctx.strokeRect(210, 445, canvas.width - 420, 92);
        ctx.fillStyle = "#0f4c5c"; ctx.font = "bold 38px Tahoma, Arial, sans-serif";
        ctx.fillText(studentName, canvas.width / 2, 504);
        ctx.fillStyle = "#0f172a"; ctx.font = "bold 21px Tahoma, Arial, sans-serif";
        ctx.fillText(`نظير انضباطها المدرسي ومواظبتها اليومية في ${dateText}`, canvas.width / 2, 610);
        ctx.fillText(`للعام الدراسي ${yearText}، متمنين لها دوام التفوق والتميز.`, canvas.width / 2, 648);
        ctx.fillStyle = "#64748b"; ctx.font = "bold 20px Tahoma, Arial, sans-serif";
        ctx.fillText("الإدارية", canvas.width * 0.25, 765); ctx.fillText("مديرة المدرسة", canvas.width * 0.75, 765);
        ctx.fillStyle = "#0f4c5c"; ctx.font = "bold 25px Tahoma, Arial, sans-serif";
        ctx.fillText(adminText, canvas.width * 0.25, 805); ctx.fillStyle = "#006c35"; ctx.fillText(principalText, canvas.width * 0.75, 805);

        const a = document.createElement("a");
        a.download = `شهادة-${studentName}-${currentDayIso}.png`;
        a.href = canvas.toDataURL("image/png");
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        toast("✅ تم حفظ الشهادة بصيغة PNG.");
    } catch (e) { toast("تعذر حفظ الصورة؛ استخدمي الطباعة أو تحميل HTML."); }
}

function downloadReportHtml(sourceId, filename, heading) {
    try {
        const el = document.getElementById(sourceId);
        if (!el) return;
        const htmlStr = `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"><title>${heading}</title><style>
            body{font-family:Tahoma,Arial,sans-serif;padding:20px;background:#f8fafc;color:#0f172a;}
            .report-paper{background:#fff;border:1px solid #cbd5e1;border-radius:14px;padding:18px;max-width:920px;margin:0 auto;}
            .stats-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:12px 0;}
            .stat-card{border-radius:12px;padding:10px;border:1px solid #cbd5e1;}
            .stat-green{background:#ecfdf5;}.stat-rose{background:#fff1f2;}.stat-amber{background:#fffbeb;}.stat-sky{background:#f0f9ff;}
            .stat-label{font-size:11px;font-weight:700;}.stat-val{font-size:18px;font-weight:900;}
            .note-box{background:#fffbeb;border:1px solid #fde68a;border-radius:12px;padding:10px;margin:10px 0;font-weight:700;}
            @media print{@page{size:A4 portrait;margin:10mm;}.no-print{display:none;}body{background:#fff;padding:0;}{-webkit-print-color-adjust:exact;print-color-adjust:exact;}}
        </style></head><body>
            <div class="no-print" style="max-width:920px;margin:0 auto 12px;display:flex;justify-content:space-between;align-items:center;">
                <strong>${heading}</strong>
                <button onclick="window.print()" style="background:#006c35;color:#fff;border:none;padding:8px 16px;border-radius:8px;font-weight:bold;cursor:pointer;">طباعة / حفظ PDF</button>
            </div>
            ${el.outerHTML}
        </body></html>`;
        const blob = new Blob([htmlStr], { type: "text/html;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url; a.download = filename;
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        toast(`✅ تم تحميل ${filename}`);
    } catch (e) { toast("تعذر تحميل ملف HTML."); }
}

function startCountdown() {
    function tick() {
        const target = new Date(state.ceremonyTarget || "2026-12-30T10:00").getTime();
        const rem = Math.max(0, target - Date.now());
        document.getElementById("cd-days").textContent = String(Math.floor(rem / 86400000)).padStart(2, "0");
        document.getElementById("cd-hours").textContent = String(Math.floor((rem / 3600000) % 24)).padStart(2, "0");
        document.getElementById("cd-minutes").textContent = String(Math.floor((rem / 60000) % 60)).padStart(2, "0");
        document.getElementById("cd-seconds").textContent = String(Math.floor((rem / 1000) % 60)).padStart(2, "0");
    }
    tick();
    setInterval(tick, 1000);
}

window.addEventListener("DOMContentLoaded", async () => {
    try {
        const localRaw = readLocal(STORAGE_KEY);
        if (!localRaw) {
            const idbRaw = await readIdb();
            if (idbRaw) {
                state = normalizeState(JSON.parse(idbRaw));
                writeLocal(STORAGE_KEY, idbRaw);
            }
        }

        renderAll();
        startCountdown();

        if (hasCloudConfig()) {
            const cloudPayload = await pullFromCloud();
            if (cloudPayload) {
                state = normalizeState(cloudPayload);
                const serialized = JSON.stringify(state);
                writeLocal(STORAGE_KEY, serialized);
                writeIdb(serialized);
                renderAll();
            }
        }

        document.getElementById("btn-toggle-sound").addEventListener("click", () => {
            soundOn = !soundOn;
            document.getElementById("btn-toggle-sound").textContent = soundOn ? "🔊 الصوت مفعل" : "🔇 الصوت مكتوم";
            toast(soundOn ? "تم تفعيل الصوت" : "تم كتم الصوت");
        });

        document.getElementById("btn-open-admin").addEventListener("click", openAdminModal);
        document.getElementById("btn-quick-record").addEventListener("click", openAdminModal);
        document.getElementById("btn-edit-absent-link").addEventListener("click", openAdminModal);
        document.getElementById("btn-close-admin").addEventListener("click", () => document.getElementById("admin-modal").classList.add("hidden"));
        document.getElementById("btn-cancel-admin").addEventListener("click", () => document.getElementById("admin-modal").classList.add("hidden"));

        document.getElementById("btn-select-all").addEventListener("click", () => renderAdminCheckboxes([...state.students], true));
        document.getElementById("btn-clear-all").addEventListener("click", () => renderAdminCheckboxes([], true));
        document.getElementById("btn-reset-day").addEventListener("click", resetActiveDayRecord);
        document.getElementById("btn-apply-paste").addEventListener("click", applyPastedNames);
        document.getElementById("btn-save-day").addEventListener("click", saveDayAndSettings);

        document.getElementById("btn-export-json").addEventListener("click", exportBackupJson);
        document.getElementById("import-json-input").addEventListener("change", handleImportJsonFile);

        document.getElementById("admin-day-note").addEventListener("input", () => {
            autoSaveDay(getCheckedNames(), document.getElementById("admin-day-note").value, false);
            renderDayStatsAndAbsences();
        });

        document.getElementById("btn-factory-reset").addEventListener("click", async () => {
            clearLocal(STORAGE_KEY);
            await clearIdb();
            state = createInitialState();
            persistState();
            currentDayIso = DAYS_30[0].iso;
            podiumShown = false;
            document.getElementById("admin-modal").classList.add("hidden");
            renderAll();
            toast("تمت استعادة البيانات الافتراضية.");
        });

        document.getElementById("btn-prev-day").addEventListener("click", () => {
            const idx = DAYS_30.findIndex((d) => d.iso === currentDayIso);
            if (idx > 0) { currentDayIso = DAYS_30[idx - 1].iso; podiumShown = false; renderAll(); toast(`اليوم ${DAYS_30[idx - 1].dayNumber} (${currentDayIso})`); }
            else toast("أنتِ في اليوم الأول (2026-12-01)");
        });

        document.getElementById("btn-next-day").addEventListener("click", () => {
            const idx = DAYS_30.findIndex((d) => d.iso === currentDayIso);
            if (idx < DAYS_30.length - 1) { currentDayIso = DAYS_30[idx + 1].iso; podiumShown = false; renderAll(); toast(`اليوم ${DAYS_30[idx + 1].dayNumber} (${currentDayIso})`); }
            else toast("وصلتِ إلى اليوم 30 (2026-12-30)");
        });

        document.getElementById("btn-reveal-podium").addEventListener("click", () => {
            const rec = getActiveRecord();
            if (!rec.present.length) { toast("لا توجد طالبات منضبطات مسجلات لهذا اليوم بعد؛ افتحي لوحة الإدارية."); return; }
            podiumShown = true; playChime(); spawnConfetti(); renderPodium(); toast("تم كشف المتصدرات لليوم!");
        });

        document.getElementById("btn-hide-podium").addEventListener("click", () => { podiumShown = false; renderPodium(); });

        document.querySelectorAll(".reaction-btn").forEach((b) => {
            b.addEventListener("click", () => {
                const key = b.getAttribute("data-react");
                if (key && typeof state.reactions[key] === "number") {
                    state.reactions[key] += 1; persistState(); playChime([698.46]); renderMessageAndReactions(); toast("تم تسجيل تفاعلك!");
                }
            });
        });

        document.getElementById("btn-spin-wheel").addEventListener("click", spinWheel);

        document.getElementById("btn-close-cert").addEventListener("click", () => document.getElementById("certificate-modal").classList.add("hidden"));
        document.getElementById("btn-print-cert").addEventListener("click", () => openPrintStage("certificate"));
        document.getElementById("btn-png-cert").addEventListener("click", exportCertificatePng);

        const openDaily = () => { populateDailyReport(); document.getElementById("daily-report-modal").classList.remove("hidden"); };
        document.getElementById("btn-open-daily-report").addEventListener("click", openDaily);
        document.getElementById("btn-honor-daily-report").addEventListener("click", openDaily);
        document.getElementById("btn-close-daily").addEventListener("click", () => document.getElementById("daily-report-modal").classList.add("hidden"));
        document.getElementById("btn-print-daily").addEventListener("click", () => openPrintStage("daily"));
        document.getElementById("btn-html-daily").addEventListener("click", () => { populateDailyReport(); downloadReportHtml("daily-report-source", `التقرير-اليومي-${currentDayIso}.html`, `التقرير اليومي (${currentDayIso})`); });

        document.getElementById("btn-open-init-report").addEventListener("click", () => { populateInitiativeReport(); document.getElementById("init-report-modal").classList.remove("hidden"); });
        document.getElementById("btn-close-init").addEventListener("click", () => document.getElementById("init-report-modal").classList.add("hidden"));
        document.getElementById("btn-print-init").addEventListener("click", () => openPrintStage("initiative"));
        document.getElementById("btn-html-init").addEventListener("click", () => { populateInitiativeReport(); downloadReportHtml("init-report-source", `تقرير-تنفيذ-المبادرة-${currentDayIso}.html`, "تقرير تنفيذ المبادرة"); });

        document.getElementById("btn-close-print-stage").addEventListener("click", () => document.getElementById("print-stage-overlay").classList.add("hidden"));
        document.getElementById("btn-print-now").addEventListener("click", () => { try { window.print(); } catch (e) { toast("استخدمي زر «نافذة مستقلة» أو «تحميل ملف HTML»."); } });
        document.getElementById("btn-open-new-tab").addEventListener("click", openPrintWindowTab);
        document.getElementById("btn-stage-extra").addEventListener("click", () => {
            if (printMode === "certificate") exportCertificatePng();
            else if (printMode === "initiative") { populateInitiativeReport(); downloadReportHtml("init-report-source", `تقرير-تنفيذ-المبادرة-${currentDayIso}.html`, "تقرير تنفيذ المبادرة"); }
            else { populateDailyReport(); downloadReportHtml("daily-report-source", `التقرير-اليومي-${currentDayIso}.html`, `التقرير اليومي (${currentDayIso})`); }
        });
    } catch (err) {
        console.error("Init error:", err);
        toast("تم تشغيل الموقع في وضع الأمان.");
    }
});
