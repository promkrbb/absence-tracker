/* ============================================================
   PromptLa 🎓 — track the school's 20%-per-subject rule.
   Backend: Supabase (schema: attendance). Auth: anonymous sign-in.
   Data: catalog.json (M.6 timetable extracted from the school xlsx).
   Bilingual: English / ไทย.
   ============================================================ */

const SUPABASE_URL = "https://upbgsloshvzthfanmtws.supabase.co";
const SUPABASE_KEY = "sb_publishable_NTuGVL4ve9JEn5opacSrfg_ZzsmkCu7";
const ABSENT_LIMIT = 0.20; // 20% of total periods

// ---------- moved home: github.io → promptla.vercel.app ----------
// Logins live in each website's own storage, so the old address hands the saved login over in the URL
// fragment (never sent to any server). The old site never starts Supabase itself, so the handed-over
// refresh token is only ever used by the new site (no token-reuse revocation).
const NEW_HOME = "https://promptla.vercel.app/";
const SB_STORE_KEY = "sb-upbgsloshvzthfanmtws-auth-token";
const PREF_KEYS = ["atd_name", "atd_lang", "atd_section", "atd_week"];
const MOVING = /\.github\.io$/.test(location.hostname);
let HANDOFF = null;
if (MOVING) {
  const payload = {};
  if (!localStorage.getItem("atd_moved")) {
    try {
      const raw = JSON.parse(localStorage.getItem(SB_STORE_KEY) || "null");
      if (raw && raw.refresh_token && raw.access_token) { payload.at = raw.access_token; payload.rt = raw.refresh_token; }
    } catch {}
    localStorage.setItem("atd_moved", "1");   // hand the login over only once
    localStorage.removeItem(SB_STORE_KEY);    // and forget it here, so a stale cached copy of the old app can't reuse it
  }
  PREF_KEYS.forEach((k) => { const v = localStorage.getItem(k); if (v) payload[k] = v; });
  const enc = btoa(unescape(encodeURIComponent(JSON.stringify(payload)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  location.replace(NEW_HOME + (Object.keys(payload).length ? "#handoff=" + enc : ""));
} else {
  const m = location.hash.match(/handoff=([A-Za-z0-9_-]+)/);
  if (m) {
    history.replaceState(null, "", location.pathname + location.search);
    try {
      let b = m[1].replace(/-/g, "+").replace(/_/g, "/"); while (b.length % 4) b += "=";
      HANDOFF = JSON.parse(decodeURIComponent(escape(atob(b))));
      PREF_KEYS.forEach((k) => { if (typeof HANDOFF[k] === "string" && !localStorage.getItem(k)) localStorage.setItem(k, HANDOFF[k]); });
    } catch { HANDOFF = null; }
  }
}

const sb = MOVING ? null : window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
  db: { schema: "attendance" },
  auth: { persistSession: true, autoRefreshToken: true },
});

// ---------- global state ----------
let UID = null;
let CAT = null;                 // catalog.json
let SECTION = localStorage.getItem("atd_section") || "ม.6/2ย";
let SUBJECTS = [];              // rows from attendance.subjects (current section)
let ABSENCES = [];             // rows from attendance.absences (future-dated = planned)
let PROFILE = null;            // my attendance.profiles row (display name + share code)
let BUDDIES = [];              // [{ profile, subjects, absences }] for linked friends
let LANG = localStorage.getItem("atd_lang") ||
  ((navigator.language || "en").toLowerCase().startsWith("th") ? "th" : "en");

// ============================================================
//  i18n
// ============================================================
const T = {
  en: {
    appName: "PromptLa",
    tabToday: "Today", tabOverview: "Overview", tabSubjects: "Subjects", tabFriends: "Friends", tabSettings: "Settings",
    todaysClasses: "Today's classes",
    noClassReason: "No class today: {r}", termNotStarted: "The term hasn't started yet.",
    termOver: "Regular classes are over for this term 🎉",
    classesLeft: "{n} real classes left this term", plannedN: "{n} planned", plannedTag: "Planned",
    plannedNote: "Pick a future date to plan an absence. It counts against your budget now and becomes a real absence when the day comes.",
    creditsN: "{c} credit",
    dayBtn: "🗓️ Absent a whole / half day", dayTitle: "Absent a whole or half day",
    dayNote: "Logs every class on that day in one go. Pick a future date to plan a day off ahead of time.",
    dayPart: "Which part?", wholeDay: "Whole day", morning: "Morning", afternoon: "Afternoon",
    willLog: "Will log {n} subjects · {p} periods", willPlan: "Will plan {n} subjects · {p} periods",
    noClassThatDay: "No school that day.", noClassOn: "No school that day: {r}", nothingToLog: "Nothing to log — no classes then, or already logged.",
    planIt: "Plan it",
    friendsTitle: "Friends", friendsNote: "Share your code with a friend. Once one of you adds the other's code, you can both see how close each other is to the limit.",
    myCode: "My code", addFriend: "Add a friend's code", friendCodePh: "e.g. 7KQ2XD", link: "Add",
    linked: "Friend added ✓", codeNotFound: "No one has that code", noFriends: "No friends added yet.",
    removeFriend: "Remove", removeFriendQ: "Remove {n} from friends? You'll both stop seeing each other.",
    allGood: "Every subject is fine", closest: "Closest to the limit",
    todayNote: "Tap “Absent” on a class you missed today — it logs those periods against your 20% budget.",
    noClassToday: "No classes today. Enjoy!",
    pickSectionTitle: "Pick your class", pickSection: "Pick my section",
    pickSectionSub: "Choose your M.6 section and all your subjects and 20% limits load automatically.",
    overviewNote: "How many periods you can still miss in each subject before crossing the 20% line. Tap a subject for details.",
    noSubjects: "No subjects yet — pick your section in Settings.",
    mySubjects: "My subjects", addSubject: "+ Subject",
    subjectsNote: "These loaded from your section. Tap one to fix its total periods or budget if the school counts differently.",
    settings: "Settings", mySection: "My section", pickChangeSection: "Pick / change section",
    semester: "Semester", thisWeek: "This week",
    thisWeekHint: "Auto-set from the calendar. Fix it here if a holiday shifts the A/B rotation.",
    weekA: "Week A", weekB: "Week B", language: "Language",
    yourName: "Your name", saveName: "Save name", namePh: "e.g. Prom",
    installTitle: "📲 Install on your phone",
    installBody: "<strong>Android (Chrome):</strong> menu ⋮ → “Add to Home screen”.<br /><strong>iPhone (Safari):</strong> Share ⬆️ → “Add to Home Screen”.",
    backupTitle: "💾 Backup", backupDesc: "Save a code with all your data. Paste it back after a phone wipe or on another device.",
    exportBackup: "Copy my backup code", importBackup: "Paste a code to restore",
    footer: "PromptLa • data synced via Supabase",
    weekOf: "Week {n} / {t}", left: "left", used: "used", periods: "periods",
    ofBudget: "{used} of {budget} used · {total} periods total",
    absent: "Absent", undo: "Undo ↩︎", markedToday: "Marked absent today ✓",
    overBudget: "⚠️ Over the 20% limit",
    subjectDetail: "Subject", noAbsences: "No absences logged yet.",
    addAbsence: "Log or plan an absence", date: "Date", howManyPeriods: "How many periods?",
    noteOptional: "Note (optional)", notePh: "e.g. sick, dentist", save: "Save",
    logged: "Logged ✓", deleted: "Deleted", deleteAbsenceQ: "Delete this absence?",
    editSubject: "Edit subject", subjectName: "Subject name", totalPeriods: "Total periods (semester)",
    budgetPeriods: "Absence budget (periods)", color: "Color", saveChanges: "Save changes",
    deleteSubject: "Delete subject", deleteSubjectQ: "Delete this subject and its absences?",
    addCustomSubject: "Add subject", saved: "Saved", saveFailed: "Save failed",
    pickYourSection: "Pick your section",
    pickSectionNote: "Your subjects and each subject's 20% limit come straight from the school timetable.",
    switchSectionQ: "Switch to {s}? Your logged absences stay saved per subject.",
    signInFirst: "Couldn't connect your account — close and reopen the app", couldntSave: "Couldn't save — check connection",
    authBanner: "⚠️ <strong>Saving is off.</strong> Turn on <strong>Anonymous sign-ins</strong> in Supabase (Authentication → Providers), then refresh.",
    copied: "Copied ✓", copyManually: "Select & copy manually", noData: "Nothing to back up yet",
    pasteCodePrompt: "Paste your backup code:", restoreConfirm: "Restore this backup? It replaces your current data.",
    restored: "Restored ✓", codeDidntWork: "That code didn't work",
    periodShort: "P", roomShort: "Room",
    tabCalendar: "Calendar",
    statMissed: "Missed", statPlanned: "Planned", statSkipsLeft: "Skips left", statDaysLeft: "School days left",
    statPeriods: "periods", statDays: "days", statSkipsHint: "added up across subjects", statDaysHint: "until the last class",
    statClassDaysHint: "class days until the last class ({c})", statAtSchoolHint: "{n} days at school until the last exam ({d})",
    dualClass: "class days · to {c}", dualSchool: "at school · to {d}",
    overShort: "over", attendPct: "{p}%",
    summaryOver: "⚠️ {n} subject(s) over the 20% limit", summaryOk: "✓ Every subject is within the limit",
    riskOver: "⚠️ This would put you over the limit in: {s}",
    riskLast: "Heads up — this uses your last skip in: {s}",
    riskOk: "✓ Still within the limit in every subject",
    calMonth: "Month", calTimetable: "Timetable",
    calHint: "Tap a school day to log or plan which periods you'll miss.",
    legendAbsent: "Absent", legendPlanned: "Planned", legendOff: "No school",
    bestTitle: "✨ Best days to skip",
    bestNote: "Full days that cost the fewest periods, picked so no subject goes over the limit. Just a suggestion — check for tests and events first.",
    bestNone: "No full day off fits your remaining skips.",
    bestRow: "{p} periods · {n} subject(s)",
    pickPeriods: "Tick the periods you missed (or will miss)",
    clear: "Clear", alreadyLogged: "Also logged this day", lunch: "Lunch",
    noTimetable: "Pick your section first.", noChange: "Nothing changed",
    squad: "Squad board", squadNote: "Everyone sorted by attendance. Tap a friend to compare.",
    you: "You", attendance: "Attendance", skipsLeftShort: "{n} skips left", overLimitShort: "{n} over",
    compareTitle: "You vs {n}", missedP: "Missed periods", plannedP: "Planned periods", skipsLeftP: "Skips left", daysOff: "Days absent",
    skippedTogether: "🤝 Skipped together", plannedTogether: "🗓️ Planning to skip together", atSchoolTogether: "🏫 At school together",
    nDays: "{n} days", oneDay: "1 day", ofDays: "{n} of {t} school days so far", noneYet: "None yet",
    subjectsInCommon: "📚 Subjects in common", noCommon: "No shared subjects (different sections).",
    leftVs: "you {a} · them {b} left",
    photo: "Profile photo", changePhoto: "Change photo", removePhoto: "Remove",
    photoNote: "Only you and your friends can see it.", photoSaved: "Photo saved ✓", photoFailed: "Couldn't use that photo",
    ruleTitle: "Skip limit rule", ruleCal: "School calendar", ruleCredit: "Credit hours",
    ruleHint: "School calendar = 20% of the classes that really happen this term (holidays and exams removed) — stricter and safer. Credit hours = 20% of the official hours (0.5 credit = 20 periods).",
    otherCredit: "Credit-hour rule: {n} skips", otherCal: "Calendar rule: {n} skips",
    shareTeacherTitle: "👩‍🏫 Share with teachers", shareOff: "Don't share", shareOn: "Share",
    shareTeacherDesc: "Off unless you turn it on. When on, teachers using the class dashboard can see your name, class, and how many periods you've missed in each subject. Planned skips and notes are never shared. Everyone else only appears as anonymous class totals.",
    shareOnToast: "Teachers can now see your absences", shareOffToast: "Stopped sharing with teachers",
    days: ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"],
    daysShort: ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"],
    months: ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"],
  },
  th: {
    appName: "PromptLa",
    tabToday: "วันนี้", tabOverview: "ภาพรวม", tabSubjects: "รายวิชา", tabFriends: "เพื่อน", tabSettings: "ตั้งค่า",
    todaysClasses: "คาบเรียนวันนี้",
    noClassReason: "วันนี้ไม่มีเรียน: {r}", termNotStarted: "ยังไม่เปิดภาคเรียน",
    termOver: "หมดคาบเรียนปกติของเทอมนี้แล้ว 🎉",
    classesLeft: "เหลือเรียนจริงอีก {n} คาบในเทอมนี้", plannedN: "วางแผนขาด {n}", plannedTag: "วางแผน",
    plannedNote: "เลือกวันในอนาคตเพื่อวางแผนการขาด ระบบจะหักโควตาไว้ก่อน และนับเป็นการขาดจริงเมื่อถึงวันนั้น",
    creditsN: "{c} หน่วยกิต",
    dayBtn: "🗓️ ขาดทั้งวัน / ครึ่งวัน", dayTitle: "ขาดทั้งวันหรือครึ่งวัน",
    dayNote: "บันทึกทุกวิชาของวันนั้นในครั้งเดียว เลือกวันในอนาคตเพื่อวางแผนลาล่วงหน้าได้",
    dayPart: "ช่วงไหน?", wholeDay: "ทั้งวัน", morning: "ช่วงเช้า", afternoon: "ช่วงบ่าย",
    willLog: "จะบันทึก {n} วิชา · {p} คาบ", willPlan: "จะวางแผนขาด {n} วิชา · {p} คาบ",
    noClassThatDay: "วันนั้นไม่มีเรียน", noClassOn: "วันนั้นไม่มีเรียน: {r}", nothingToLog: "ไม่มีอะไรให้บันทึก — ไม่มีคาบเรียน หรือบันทึกไปแล้ว",
    planIt: "วางแผน",
    friendsTitle: "เพื่อน", friendsNote: "แชร์โค้ดให้เพื่อน เมื่อคนใดคนหนึ่งใส่โค้ดของอีกฝ่าย ทั้งสองคนจะเห็นว่าอีกฝ่ายใกล้เกินโควตาแค่ไหน",
    myCode: "โค้ดของฉัน", addFriend: "ใส่โค้ดของเพื่อน", friendCodePh: "เช่น 7KQ2XD", link: "เพิ่ม",
    linked: "เพิ่มเพื่อนแล้ว ✓", codeNotFound: "ไม่พบโค้ดนี้", noFriends: "ยังไม่ได้เพิ่มเพื่อน",
    removeFriend: "ลบ", removeFriendQ: "ลบ {n} ออกจากเพื่อน? ทั้งสองคนจะไม่เห็นข้อมูลของกันและกันอีก",
    allGood: "ทุกวิชายังปลอดภัย", closest: "ใกล้เกินโควตาที่สุด",
    todayNote: "แตะ “ขาด” ที่วิชาที่คุณขาดวันนี้ ระบบจะบันทึกคาบนั้นเข้าโควตา 20% ให้",
    noClassToday: "วันนี้ไม่มีเรียน พักผ่อนได้เลย!",
    pickSectionTitle: "เลือกห้องของคุณ", pickSection: "เลือกห้องของฉัน",
    pickSectionSub: "เลือกห้อง ม.6 ของคุณ แล้ววิชาทั้งหมดพร้อมโควตา 20% จะโหลดให้อัตโนมัติ",
    overviewNote: "คุณยังขาดได้อีกกี่คาบในแต่ละวิชาก่อนจะเกินเส้น 20% แตะที่วิชาเพื่อดูรายละเอียด",
    noSubjects: "ยังไม่มีวิชา — เลือกห้องของคุณในหน้าตั้งค่า",
    mySubjects: "รายวิชาของฉัน", addSubject: "+ วิชา",
    subjectsNote: "โหลดจากห้องของคุณแล้ว แตะเพื่อแก้จำนวนคาบรวมหรือโควตา หากโรงเรียนนับต่างออกไป",
    settings: "ตั้งค่า", mySection: "ห้องของฉัน", pickChangeSection: "เลือก / เปลี่ยนห้อง",
    semester: "ภาคเรียน", thisWeek: "สัปดาห์นี้",
    thisWeekHint: "ตั้งอัตโนมัติจากปฏิทิน ถ้าวันหยุดทำให้สลับ A/B คลาดเคลื่อน แก้ตรงนี้ได้",
    weekA: "สัปดาห์ A", weekB: "สัปดาห์ B", language: "ภาษา",
    yourName: "ชื่อของคุณ", saveName: "บันทึกชื่อ", namePh: "เช่น พรหม",
    installTitle: "📲 ติดตั้งบนโทรศัพท์",
    installBody: "<strong>Android (Chrome):</strong> เมนู ⋮ → “เพิ่มไปที่หน้าจอหลัก”<br /><strong>iPhone (Safari):</strong> แชร์ ⬆️ → “เพิ่มลงในหน้าจอโฮม”",
    backupTitle: "💾 สำรองข้อมูล", backupDesc: "บันทึกโค้ดที่มีข้อมูลทั้งหมด วางกลับหลังล้างเครื่องหรือบนอุปกรณ์อื่น",
    exportBackup: "คัดลอกโค้ดสำรอง", importBackup: "วางโค้ดเพื่อกู้คืน",
    footer: "PromptLa • ซิงค์ผ่าน Supabase",
    weekOf: "สัปดาห์ที่ {n} / {t}", left: "เหลือ", used: "ใช้ไป", periods: "คาบ",
    ofBudget: "ขาดไป {used} จาก {budget} คาบ · ทั้งหมด {total} คาบ",
    absent: "ขาด", undo: "เลิกทำ ↩︎", markedToday: "บันทึกการขาดวันนี้แล้ว ✓",
    overBudget: "⚠️ เกินเส้น 20% แล้ว",
    subjectDetail: "รายวิชา", noAbsences: "ยังไม่มีการบันทึกการขาด",
    addAbsence: "บันทึก / วางแผนการขาด", date: "วันที่", howManyPeriods: "กี่คาบ?",
    noteOptional: "หมายเหตุ (ไม่บังคับ)", notePh: "เช่น ป่วย, หาหมอฟัน", save: "บันทึก",
    logged: "บันทึกแล้ว ✓", deleted: "ลบแล้ว", deleteAbsenceQ: "ลบการขาดนี้?",
    editSubject: "แก้ไขวิชา", subjectName: "ชื่อวิชา", totalPeriods: "จำนวนคาบรวม (ภาคเรียน)",
    budgetPeriods: "โควตาการขาด (คาบ)", color: "สี", saveChanges: "บันทึกการแก้ไข",
    deleteSubject: "ลบวิชา", deleteSubjectQ: "ลบวิชานี้พร้อมประวัติการขาด?",
    addCustomSubject: "เพิ่มวิชา", saved: "บันทึกแล้ว", saveFailed: "บันทึกไม่สำเร็จ",
    pickYourSection: "เลือกห้องของคุณ",
    pickSectionNote: "วิชาและโควตา 20% ของแต่ละวิชา มาจากตารางเรียนของโรงเรียนโดยตรง",
    switchSectionQ: "เปลี่ยนเป็น {s}? ประวัติการขาดของคุณยังถูกเก็บไว้แยกตามวิชา",
    signInFirst: "เชื่อมต่อบัญชีไม่ได้ — ลองปิดแล้วเปิดแอปใหม่", couldntSave: "บันทึกไม่ได้ — ตรวจสอบการเชื่อมต่อ",
    authBanner: "⚠️ <strong>การบันทึกปิดอยู่</strong> เปิด <strong>Anonymous sign-ins</strong> ใน Supabase (Authentication → Providers) แล้วรีเฟรช",
    copied: "คัดลอกแล้ว ✓", copyManually: "เลือกและคัดลอกเอง", noData: "ยังไม่มีข้อมูลให้สำรอง",
    pasteCodePrompt: "วางโค้ดสำรองของคุณ:", restoreConfirm: "กู้คืนข้อมูลนี้? จะแทนที่ข้อมูลปัจจุบัน",
    restored: "กู้คืนแล้ว ✓", codeDidntWork: "โค้ดนี้ใช้ไม่ได้",
    periodShort: "คาบ", roomShort: "ห้อง",
    tabCalendar: "ปฏิทิน",
    statMissed: "ขาดไปแล้ว", statPlanned: "วางแผนขาด", statSkipsLeft: "ขาดได้อีก", statDaysLeft: "วันเรียนที่เหลือ",
    statPeriods: "คาบ", statDays: "วัน", statSkipsHint: "รวมทุกวิชา", statDaysHint: "ถึงวันเรียนวันสุดท้าย",
    statClassDaysHint: "วันที่มีเรียนถึงคาบสุดท้าย ({c})", statAtSchoolHint: "มาโรงเรียนอีก {n} วัน ถึงวันสอบวันสุดท้าย ({d})",
    dualClass: "วันที่มีเรียน · ถึง {c}", dualSchool: "มาโรงเรียน · ถึง {d}",
    overShort: "เกิน", attendPct: "{p}%",
    summaryOver: "⚠️ มี {n} วิชาที่เกินเส้น 20% แล้ว", summaryOk: "✓ ทุกวิชายังอยู่ในโควตา",
    riskOver: "⚠️ ถ้าบันทึกแบบนี้ จะเกินโควตาในวิชา: {s}",
    riskLast: "ระวัง — จะใช้โควตาสุดท้ายของวิชา: {s}",
    riskOk: "✓ ทุกวิชายังอยู่ในโควตา",
    calMonth: "รายเดือน", calTimetable: "ตารางเรียน",
    calHint: "แตะวันเรียนเพื่อบันทึกหรือวางแผนว่าจะขาดคาบไหน",
    legendAbsent: "ขาดแล้ว", legendPlanned: "วางแผน", legendOff: "ไม่มีเรียน",
    bestTitle: "✨ วันที่เหมาะจะลา",
    bestNote: "วันที่ลาทั้งวันแล้วเสียคาบน้อยที่สุด โดยเลือกให้ไม่มีวิชาไหนเกินโควตา เป็นแค่คำแนะนำ — เช็กวันสอบเก็บคะแนนและกิจกรรมก่อน",
    bestNone: "ไม่มีวันลาเต็มวันที่ยังอยู่ในโควตา",
    bestRow: "{p} คาบ · {n} วิชา",
    pickPeriods: "ติ๊กคาบที่ขาด (หรือจะขาด)",
    clear: "ล้าง", alreadyLogged: "บันทึกไว้ในวันนี้ด้วย", lunch: "พักกลางวัน",
    noTimetable: "เลือกห้องของคุณก่อน", noChange: "ไม่มีอะไรเปลี่ยน",
    squad: "กระดานเพื่อน", squadNote: "เรียงตามเปอร์เซ็นต์เข้าเรียน แตะที่เพื่อนเพื่อเปรียบเทียบ",
    you: "คุณ", attendance: "เข้าเรียน", skipsLeftShort: "ขาดได้อีก {n}", overLimitShort: "เกิน {n}",
    compareTitle: "คุณ vs {n}", missedP: "คาบที่ขาด", plannedP: "คาบที่วางแผนขาด", skipsLeftP: "ขาดได้อีก", daysOff: "วันที่ขาด",
    skippedTogether: "🤝 ขาดพร้อมกัน", plannedTogether: "🗓️ วางแผนขาดพร้อมกัน", atSchoolTogether: "🏫 มาเรียนพร้อมกัน",
    nDays: "{n} วัน", oneDay: "1 วัน", ofDays: "{n} จาก {t} วันเรียนที่ผ่านมา", noneYet: "ยังไม่มี",
    subjectsInCommon: "📚 วิชาที่เรียนเหมือนกัน", noCommon: "ไม่มีวิชาที่เรียนร่วมกัน (คนละห้อง)",
    leftVs: "คุณเหลือ {a} · เพื่อนเหลือ {b}",
    photo: "รูปโปรไฟล์", changePhoto: "เปลี่ยนรูป", removePhoto: "ลบรูป",
    photoNote: "เห็นได้เฉพาะคุณและเพื่อนของคุณ", photoSaved: "บันทึกรูปแล้ว ✓", photoFailed: "ใช้รูปนี้ไม่ได้",
    ruleTitle: "วิธีคิดโควตาการขาด", ruleCal: "ตามปฏิทินโรงเรียน", ruleCredit: "ตามหน่วยกิต",
    ruleHint: "ตามปฏิทิน = 20% ของคาบที่เรียนจริงในเทอมนี้ (ตัดวันหยุดและวันสอบออก) — เข้มกว่าและปลอดภัยกว่า  ตามหน่วยกิต = 20% ของชั่วโมงตามหลักสูตร (0.5 หน่วยกิต = 20 คาบ)",
    otherCredit: "ถ้าคิดตามหน่วยกิต: ขาดได้ {n}", otherCal: "ถ้าคิดตามปฏิทิน: ขาดได้ {n}",
    shareTeacherTitle: "👩‍🏫 แชร์ให้ครูดู", shareOff: "ไม่แชร์", shareOn: "แชร์",
    shareTeacherDesc: "ปิดไว้จนกว่าคุณจะเปิดเอง ถ้าเปิด ครูที่ใช้แดชบอร์ดของห้องจะเห็นชื่อ ห้อง และจำนวนคาบที่คุณขาดในแต่ละวิชา (ไม่เห็นแผนการลาและหมายเหตุ) คนที่ไม่เปิดจะถูกนับรวมแบบไม่ระบุชื่อเท่านั้น",
    shareOnToast: "ครูเห็นข้อมูลการขาดของคุณแล้ว", shareOffToast: "หยุดแชร์ให้ครูแล้ว",
    days: ["อาทิตย์","จันทร์","อังคาร","พุธ","พฤหัสบดี","ศุกร์","เสาร์"],
    daysShort: ["อา","จ","อ","พ","พฤ","ศ","ส"],
    months: ["ม.ค.","ก.พ.","มี.ค.","เม.ย.","พ.ค.","มิ.ย.","ก.ค.","ส.ค.","ก.ย.","ต.ค.","พ.ย.","ธ.ค."],
  },
};
function t(key, vars) {
  let s = (T[LANG] && T[LANG][key] != null) ? T[LANG][key] : (T.en[key] != null ? T.en[key] : key);
  if (vars) for (const k in vars) s = String(s).split("{" + k + "}").join(vars[k]);
  return s;
}

// ---------- tiny helpers ----------
const $ = (id) => document.getElementById(id);
const pad = (n) => String(n).padStart(2, "0");
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function toast(msg) {
  const el = $("toast"); el.textContent = msg; el.classList.add("show");
  clearTimeout(el._h); el._h = setTimeout(() => el.classList.remove("show"), 1800);
}
function fmtDate(d) {
  return `${T[LANG].daysShort[d.getDay()]} ${d.getDate()} ${T[LANG].months[d.getMonth()]}`;
}

// ============================================================
//  Week A/B + week number
// ============================================================
function mondayOf(d) { return addDays(d, -(((d.getDay() + 6) % 7))); }
const otherWeek = (w) => (w === "A" ? "B" : "A");
function weekOverride() {
  try { const s = JSON.parse(localStorage.getItem("atd_week") || "null"); if (s && s.monday && s.letter) return s; } catch {}
  return null;
}
function anchor() { return (CAT && CAT.weekAnchor) || { week: 17, letter: "A", monday: "2026-08-31" }; }
function weekInfoFor(date) {
  const a = anchor();
  const aMon = mondayOf(new Date(a.monday + "T00:00:00"));
  const diff = Math.round((mondayOf(date) - aMon) / (7 * 86400000));
  let letter = (((diff % 2) + 2) % 2 === 0) ? a.letter : otherWeek(a.letter);
  const number = a.week + diff;
  const ov = weekOverride();
  if (ov && ov.monday === iso(mondayOf(date))) letter = ov.letter;
  return { letter, number };
}
// Is there school on this date? → { open:true } or { open:false, reason }
function dayInfo(date) {
  const wd = date.getDay();
  if (wd < 1 || wd > 5) return { open: false, reason: "weekend" };
  const cal = CAT && CAT.calendar;
  if (!cal) return { open: true };
  const d = iso(date);
  if (d < cal.start) return { open: false, reason: "before" };
  if (d > cal.lastClass) return { open: false, reason: "over" };
  const off = (cal.noClass || []).find((x) => x.date === d);
  if (off) return { open: false, reason: "holiday", label: off[LANG] || off.en };
  return { open: true };
}
function catSubject(s, section = SECTION) {
  const subs = (CAT && CAT.sections[section] && CAT.sections[section].subjects) || [];
  return subs.find((c) => (s.code && c.code === s.code) || c.name === s.name);
}

// ---------- skip-limit rule: "calendar" (default) or "credit" ----------
// DB rows keep the credit-hour numbers (db_total/db_budget). The calendar numbers = 20% of the periods that
// really happen between term start and the last class (holidays/exams removed). A subject the student edited
// by hand ("custom") keeps their own numbers under both rules.
const RULE = () => (localStorage.getItem("atd_rule") === "credit" ? "credit" : "calendar");
function realTotal(cs) {
  if (!cs || !CAT || !CAT.calendar) return null;
  const end = new Date(CAT.calendar.lastClass + "T00:00:00");
  let n = 0;
  for (let d = new Date(CAT.calendar.start + "T00:00:00"); d <= end; d = addDays(d, 1)) n += periodsOn(cs, d);
  return n;
}
function applyRule(list, section) {
  const cal = RULE() === "calendar";
  (list || []).forEach((s) => {
    if (s.db_budget === undefined) { s.db_budget = s.budget; s.db_total = s.sem_total; }
    const cs = catSubject(s, section);
    s.custom = !cs || s.db_budget !== cs.budget || s.db_total !== cs.semTotal;
    const rt = s.custom ? null : realTotal(cs);
    s.cal_total = rt == null ? s.db_total : rt;
    s.cal_budget = rt == null ? s.db_budget : Math.floor(rt * ABSENT_LIMIT);
    s.budget = cal ? s.cal_budget : s.db_budget;
    s.sem_total = cal ? s.cal_total : s.db_total;
  });
}
// "Credit-hour rule: 8 skips" — the limit under the rule that is NOT selected (null if same/custom)
function otherRuleLine(s) {
  if (s.custom || s.cal_budget === s.db_budget) return null;
  return RULE() === "calendar" ? t("otherCredit", { n: s.db_budget }) : t("otherCal", { n: s.cal_budget });
}
function setRule(r) {
  localStorage.setItem("atd_rule", r);
  renderAll(); toast(t("saved"));
}
// periods this subject meets on a given date (0 if no school or not timetabled)
function periodsOn(cs, date) {
  if (!cs || !dayInfo(date).open) return 0;
  const { letter } = weekInfoFor(date);
  return (cs.slots || []).filter((sl) => sl.week === letter && sl.day === date.getDay()).length;
}
// real class periods still ahead this term (today included), from timetable + calendar
function remainingSessions(s) {
  const cs = catSubject(s);
  if (!cs || !CAT.calendar) return null;
  const end = new Date(CAT.calendar.lastClass + "T00:00:00");
  let n = 0;
  for (let d = today(); d <= end; d = addDays(d, 1)) n += periodsOn(cs, d);
  return n;
}

function setThisWeek(letter) {
  localStorage.setItem("atd_week", JSON.stringify({ monday: iso(mondayOf(today())), letter }));
  renderAll(); toast(t("saved"));
}

// ============================================================
//  STARTUP
// ============================================================
if (!MOVING) init();

// Adopt the login handed over from the old github.io address (see top of file).
async function acceptHandoff() {
  if (!HANDOFF || !HANDOFF.rt || !HANDOFF.at) return;
  let hid = null;
  try { hid = JSON.parse(atob(HANDOFF.at.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub; } catch {}
  const { data: { session } } = await sb.auth.getSession();
  if (session) {
    if (session.user.id === hid) return;
    // this device already uses a real account on the new address → keep it
    const { count } = await sb.from("absences").select("id", { count: "exact", head: true }).eq("user_id", session.user.id);
    if (count) return;
  }
  const { error } = await sb.auth.setSession({ access_token: HANDOFF.at, refresh_token: HANDOFF.rt });
  if (error) console.warn("Login handoff failed:", error.message);
}

async function init() {
  document.documentElement.lang = LANG;
  wireTabs(); wireSettings();
  $("backdrop").onclick = closeSheet;
  applyStaticI18n();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("service-worker.js").catch(() => {});

  try { CAT = await (await fetch("catalog.json")).json(); } catch { CAT = null; }

  await acceptHandoff();
  const authOk = await ensureAuth();
  if (!authOk) { $("whoami").textContent = "⚠️"; showAuthBanner(); }
  else {
    $("whoami").textContent = localStorage.getItem("atd_name") || "Guest";
    await reloadEverything(false);
    // Another tab/reload may have swapped the stored login while we were loading → re-check once.
    if ((await ensureAuth()) === "changed" || (CAT && CAT.sections[SECTION] && !SUBJECTS.length)) await reloadEverything(false);
  }
  renderAll();

  // Keep UID glued to whichever login is actually stored (fixes "Turn on sign-in first" after a double open).
  sb.auth.onAuthStateChange((event, session) => {
    const id = session ? session.user.id : null;
    if (id === UID) return;
    setTimeout(async () => { if (await ensureAuth()) await reloadEverything(); }, 0);
  });
}

// The stored session is the source of truth. Returns false | true | "changed".
let AUTH_BUSY = null;
function ensureAuth() {
  if (AUTH_BUSY) return AUTH_BUSY;
  AUTH_BUSY = (async () => {
    let { data: { session } } = await sb.auth.getSession();
    if (!session) {
      const { data, error } = await sb.auth.signInAnonymously();
      if (error) { console.error("Anon sign-in failed:", error.message); return false; }
      ({ data: { session } } = await sb.auth.getSession());
      if (!session) session = data.session;
    }
    if (!session) return false;
    if (session.user.id !== UID) { UID = session.user.id; return "changed"; }
    return true;
  })().finally(() => { AUTH_BUSY = null; });
  return AUTH_BUSY;
}
async function reloadEverything(render = true) {
  await ensureSeeded(); await loadAll();
  await ensureProfile(); await loadBuddies();
  if (render) renderAll();
}
// Last-ditch repair before giving up on a tap: re-sync login + data.
async function repairSession() {
  if (!(await ensureAuth())) return false;
  await reloadEverything();
  return SUBJECTS.length > 0;
}

function showAuthBanner() {
  let b = $("authBanner");
  if (!b) {
    b = document.createElement("div");
    b.id = "authBanner"; b.className = "note";
    b.style.cssText = "margin:0 0 12px;background:#fde8e8;color:#a11;";
    $("screen-today").insertBefore(b, $("screen-today").firstChild);
  }
  b.innerHTML = t("authBanner");
}

// Seed subjects for the current section if none exist yet for this user.
async function ensureSeeded() {
  if (!UID || !CAT) return;
  const { data: existing } = await sb.from("subjects").select("id").eq("user_id", UID).eq("section", SECTION).eq("semester", CAT.semester).limit(1);
  if (existing && existing.length) return;
  const sec = CAT.sections[SECTION];
  if (!sec) return;
  const rows = sec.subjects.map((s, i) => ({
    user_id: UID, section: SECTION, semester: CAT.semester, code: s.code, name: s.name,
    sem_total: s.semTotal, budget: s.budget, color: s.color, sort: i,
  }));
  if (rows.length) await sb.from("subjects").insert(rows);
}

async function loadAll() {
  const [{ data: subs }, { data: abs }] = await Promise.all([
    sb.from("subjects").select("*").eq("user_id", UID).eq("section", SECTION).eq("semester", CAT ? CAT.semester : "").order("sort"),
    sb.from("absences").select("*").eq("user_id", UID),
  ]);
  SUBJECTS = subs || [];
  const ids = new Set(SUBJECTS.map((s) => s.id));
  ABSENCES = (abs || []).filter((a) => ids.has(a.subject_id));
  applyRule(SUBJECTS, SECTION);
}

// ---------- profile + friends ----------
async function ensureProfile() {
  const { data } = await sb.from("profiles").select("*").eq("user_id", UID).maybeSingle();
  PROFILE = data;
  const name = localStorage.getItem("atd_name") || "Guest";
  if (!PROFILE) {
    const { data: made } = await sb.from("profiles").insert({ user_id: UID, display_name: name, section: SECTION }).select().single();
    PROFILE = made;
  } else if (PROFILE.section !== SECTION || PROFILE.display_name !== name) {
    await saveProfile();
  }
}
async function saveProfile() {
  if (!PROFILE) return;
  const display_name = localStorage.getItem("atd_name") || "Guest";
  const { data } = await sb.from("profiles").update({ display_name, section: SECTION }).eq("user_id", UID).select().single();
  if (data) PROFILE = data;
}
async function loadBuddies() {
  BUDDIES = [];
  if (!CAT) return;
  const { data: links } = await sb.from("buddies").select("owner_id").eq("viewer_id", UID);
  const ids = (links || []).map((l) => l.owner_id);
  if (!ids.length) return;
  const [{ data: profs }, { data: subs }, { data: abs }] = await Promise.all([
    sb.from("profiles").select("*").in("user_id", ids),
    sb.from("subjects").select("*").in("user_id", ids).eq("semester", CAT.semester),
    sb.from("absences").select("*").in("user_id", ids),
  ]);
  BUDDIES = (profs || []).map((p) => {
    const subjects = (subs || []).filter((s) => s.user_id === p.user_id && s.section === p.section);
    const sids = new Set(subjects.map((s) => s.id));
    applyRule(subjects, p.section);
    return { profile: p, subjects, absences: (abs || []).filter((a) => sids.has(a.subject_id)) };
  });
}
async function linkBuddy(code) {
  const { data, error } = await sb.rpc("link_buddy", { code: code.trim().toUpperCase() });
  if (error || !data) { toast(t("codeNotFound")); return; }
  await loadBuddies(); renderBuddies(); toast(t("linked"));
}
async function unlinkBuddy(b) {
  if (!confirm(t("removeFriendQ", { n: b.profile.display_name }))) return;
  await sb.rpc("unlink_buddy", { other: b.profile.user_id });
  await loadBuddies(); renderBuddies(); toast(t("deleted"));
}

// ============================================================
//  Computations
// ============================================================
// used = absences up to today; planned = future-dated ones (they become "used" when the day comes)
function usedFor(subjId, list = ABSENCES) {
  const d = iso(today());
  return list.filter((a) => a.subject_id === subjId && a.the_date <= d).reduce((n, a) => n + (a.periods || 0), 0);
}
function plannedFor(subjId, list = ABSENCES) {
  const d = iso(today());
  return list.filter((a) => a.subject_id === subjId && a.the_date > d).reduce((n, a) => n + (a.periods || 0), 0);
}
function budgetLine(s, used, planned) {
  let txt = t("ofBudget", { used, budget: s.budget, total: s.sem_total });
  if (planned) txt += " · " + t("plannedN", { n: planned });
  return txt;
}
function meterHtml(s, used, planned) {
  const w = (n) => s.budget ? Math.min(100, Math.round((n / s.budget) * 100)) : 0;
  const u = w(used), p = Math.min(100 - u, w(planned));
  return `<div class="meter"><i style="width:${u}%"></i><i class="plan" style="width:${p}%"></i></div>`;
}
function statusOf(used, budget) {
  const left = budget - used;
  if (left <= 0) return { cls: "danger", left };
  if (left <= Math.max(1, Math.round(budget * 0.25))) return { cls: "warn", left };
  return { cls: "ok", left };
}
// part: "all" | "am" (periods 1–4, before lunch) | "pm" (periods 5–8)
const inPart = (p, part) => part === "am" ? p <= 4 : part === "pm" ? p >= 5 : true;
function slotsOn(date, part = "all") {
  if (!CAT || !CAT.sections[SECTION]) return [];
  const wd = date.getDay();                  // 0..6
  if (!dayInfo(date).open) return [];        // weekend, holiday, exams, outside term
  const { letter } = weekInfoFor(date);
  const out = [];
  CAT.sections[SECTION].subjects.forEach((cs) => {
    const periods = (cs.slots || []).filter((sl) => sl.week === letter && sl.day === wd && inPart(sl.period, part)).map((sl) => sl.period).sort((a, b) => a - b);
    if (periods.length) out.push({ name: cs.name, code: cs.code, color: cs.color, periods });
  });
  // sort by earliest period
  out.sort((a, b) => a.periods[0] - b.periods[0]);
  return out;
}
function subjByName(name) { return SUBJECTS.find((s) => s.name === name); }

// skips still free in a subject (negative = over the limit)
function leftFor(s) { return s.budget - usedFor(s.id) - plannedFor(s.id); }
// projected attendance % against the subject's semester total
function attendPct(s) {
  if (!s.sem_total) return 100;
  const p = 100 * (s.sem_total - usedFor(s.id) - plannedFor(s.id)) / s.sem_total;
  return Math.max(0, p);
}
const fmtPct = (p) => (Math.round(p * 10) / 10).toFixed(p % 1 ? 1 : 0);

// "What happens if I save this?" — delta = { subjectId: extra periods }
function riskHtml(delta) {
  const over = [], last = [];
  for (const id in delta) {
    const n = delta[id]; if (n <= 0) continue;
    const s = SUBJECTS.find((x) => x.id === id); if (!s) continue;
    const after = leftFor(s) - n;
    if (after < 0) over.push(s.name); else if (after === 0) last.push(s.name);
  }
  if (over.length) return `<div class="risk over">${escapeHtml(t("riskOver", { s: over.join(", ") }))}</div>`;
  if (last.length) return `<div class="risk last">${escapeHtml(t("riskLast", { s: last.join(", ") }))}</div>`;
  return `<div class="risk ok">${t("riskOk")}</div>`;
}

// open school days from today to the last class
function schoolDaysLeft() {
  if (!CAT || !CAT.calendar) return null;
  const end = new Date(CAT.calendar.lastClass + "T00:00:00");
  let n = 0;
  for (let d = today(); d <= end; d = addDays(d, 1)) if (dayInfo(d).open) n++;
  return n;
}

// days actually at school from today to the last exam day: weekdays minus real days off.
// Exam days (atSchool) count; schoolOff days don't, even though they stay class days for the 20% math.
function daysAtSchoolLeft() {
  const cal = CAT && CAT.calendar;
  if (!cal || !cal.lastDay) return null;
  const end = new Date(cal.lastDay + "T00:00:00");
  const off = new Set([...(cal.noClass || []).filter((x) => !x.atSchool), ...(cal.schoolOff || [])].map((x) => x.date));
  let n = 0;
  for (let d = today(); d <= end; d = addDays(d, 1)) {
    const wd = d.getDay(), dISO = iso(d);
    if (wd >= 1 && wd <= 5 && dISO >= cal.start && !off.has(dISO)) n++;
  }
  return n;
}
function shortDate(isoStr) {
  return new Date(isoStr + "T00:00:00").toLocaleDateString(LANG === "th" ? "th-TH" : "en-GB", { day: "numeric", month: "short" });
}

// Greedy pick of full days off: cheapest days first, never pushing a subject over.
function bestDays(limit = 8) {
  if (!CAT || !CAT.calendar || !SUBJECTS.length) return [];
  const cap = {}; SUBJECTS.forEach((s) => { cap[s.id] = leftFor(s); });
  const end = new Date(CAT.calendar.lastClass + "T00:00:00");
  const cands = [];
  for (let d = addDays(today(), 1); d <= end; d = addDays(d, 1)) {
    if (!dayInfo(d).open) continue;
    const dISO = iso(d), impact = {};
    slotsOn(d).forEach((sl) => {
      const subj = subjByName(sl.name); if (!subj) return;
      if (ABSENCES.some((a) => a.subject_id === subj.id && a.the_date === dISO)) return;
      impact[subj.id] = (impact[subj.id] || 0) + sl.periods.length;
    });
    const p = Object.values(impact).reduce((a, b) => a + b, 0);
    if (p) cands.push({ d, dISO, impact, p, n: Object.keys(impact).length });
  }
  const chosen = [];
  while (chosen.length < limit) {
    const ok = cands.filter((c) => !chosen.includes(c) && Object.entries(c.impact).every(([id, n]) => cap[id] >= n));
    if (!ok.length) break;
    ok.sort((a, b) => a.p - b.p || a.dISO.localeCompare(b.dISO));
    const pick = ok[0]; chosen.push(pick);
    for (const [id, n] of Object.entries(pick.impact)) cap[id] -= n;
  }
  return chosen.sort((a, b) => a.dISO.localeCompare(b.dISO));
}

// ============================================================
//  RENDER
// ============================================================
function renderAll() {
  applyRule(SUBJECTS, SECTION);
  BUDDIES.forEach((b) => applyRule(b.subjects, b.profile.section));
  const info = weekInfoFor(today());
  const wtxt = `${info.letter} · ${t("weekOf", { n: info.number, t: (CAT ? CAT.weeks : 20) })}`;
  ["weekBadge", "weekBadge2", "weekBadge3"].forEach((id) => { if ($(id)) $(id).textContent = wtxt; });
  ["secLabel", "secLabel2", "secLabel3"].forEach((id) => { if ($(id)) $(id).textContent = SECTION; });
  const meP = PROFILE || { display_name: localStorage.getItem("atd_name") || "Guest", user_id: UID };
  if ($("whoAv")) $("whoAv").innerHTML = avatarHtml(meP, "xs");
  if ($("myAvatar")) $("myAvatar").innerHTML = avatarHtml(meP, "lg");
  if ($("removePhoto")) $("removePhoto").style.display = PROFILE && PROFILE.avatar ? "" : "none";
  renderToday(); renderOverview(); renderCalendar(); renderSubjects(); renderBuddies(); renderSettingsInfo();
}

function renderToday() {
  const wrap = $("todayList"); wrap.innerHTML = "";
  const hasSubjects = SUBJECTS.length > 0;
  $("firstRunCTA").style.display = hasSubjects ? "none" : "block";
  const dISO = iso(today());
  const slots = slotsOn(today());
  $("todayEmpty").style.display = (hasSubjects && slots.length === 0) ? "block" : "none";
  const di = dayInfo(today());
  $("todayEmptyText").textContent =
    di.reason === "holiday" ? t("noClassReason", { r: di.label }) :
    di.reason === "over" ? t("termOver") :
    di.reason === "before" ? t("termNotStarted") : t("noClassToday");
  $("todayTitle").textContent = `${t("todaysClasses")} · ${T[LANG].days[new Date().getDay()]}`;

  slots.forEach((sl) => {
    const subj = subjByName(sl.name);
    const loggedToday = subj && ABSENCES.some((a) => a.subject_id === subj.id && a.the_date === dISO);
    const times = sl.periods.map((p) => (CAT.periodTimes[p] || p)).join(", ");
    const pnums = sl.periods.join(", ");
    const card = document.createElement("div");
    card.className = "today-card" + (loggedToday ? " logged" : "");
    card.innerHTML = `
      <div class="bar" style="background:${sl.color}"></div>
      <div class="body">
        <div class="name">${escapeHtml(sl.name)}</div>
        <div class="meta">${t("periodShort")} ${escapeHtml(pnums)} · ${escapeHtml(times)}</div>
      </div>
      <button class="btn ${loggedToday ? "ghost" : "primary"} small mark">${loggedToday ? t("undo") : (t("absent") + " (" + sl.periods.length + ")")}</button>`;
    card.querySelector(".mark").onclick = () => loggedToday ? undoToday(subj, dISO) : markAbsentToday(sl, dISO);
    wrap.appendChild(card);
  });
}

async function markAbsentToday(sl, dISO) {
  let subj = subjByName(sl.name);
  if (!subj && await repairSession()) subj = subjByName(sl.name);
  if (!subj) { toast(t("signInFirst")); return; }
  await addAbsence(subj.id, dISO, sl.periods.length, "");
  toast(t("markedToday"));
}
async function undoToday(subj, dISO) {
  const rows = ABSENCES.filter((a) => a.subject_id === subj.id && a.the_date === dISO);
  for (const r of rows) await sb.from("absences").delete().eq("id", r.id);
  ABSENCES = ABSENCES.filter((a) => !(a.subject_id === subj.id && a.the_date === dISO));
  renderAll();
}

function renderOverview() {
  const wrap = $("overviewList"); wrap.innerHTML = "";
  $("overviewEmpty").style.display = SUBJECTS.length ? "none" : "block";
  const cards = SUBJECTS.map((s) => {
    const used = usedFor(s.id), planned = plannedFor(s.id); const st = statusOf(used + planned, s.budget);
    return { s, used, planned, ...st };
  }).sort((a, b) => a.left - b.left);   // worst first

  // stat cards + one-line health summary
  const stats = $("overviewStats");
  if (!SUBJECTS.length) stats.innerHTML = "";
  else {
    const missed = cards.reduce((n, c) => n + c.used, 0), planned = cards.reduce((n, c) => n + c.planned, 0);
    const free = cards.reduce((n, c) => n + Math.max(0, c.left), 0), overN = cards.filter((c) => c.left < 0).length;
    const days = schoolDaysLeft(), atSchool = daysAtSchoolLeft();
    const daysHint = atSchool == null ? t("statDaysHint")
      : t("statClassDaysHint", { c: shortDate(CAT.calendar.lastClass) }) + " · " +
        t("statAtSchoolHint", { n: atSchool, d: shortDate(CAT.calendar.lastDay) });
    const stat = (cap, num, hint, cls = "") => `<div class="stat ${cls}"><div class="cap">${cap}</div><div class="num">${num}</div><div class="hint">${hint}</div></div>`;
    stats.innerHTML = `<div class="stats">
      ${stat(t("statMissed"), missed, t("statPeriods"), "abs")}
      ${stat(t("statPlanned"), planned, t("statPeriods"), "plan")}
      ${stat(t("statSkipsLeft"), free, t("statSkipsHint"), "good")}
      ${atSchool == null || days == null ? stat(t("statDaysLeft"), days == null ? "—" : days, daysHint) : `<div class="stat days-dual"><div class="cap">${t("statDaysLeft")}</div><div class="dual"><div><div class="num">${days}</div><div class="hint">${t("dualClass", { c: shortDate(CAT.calendar.lastClass) })}</div></div><div class="school"><div class="num">${atSchool}</div><div class="hint">${t("dualSchool", { d: shortDate(CAT.calendar.lastDay) })}</div></div></div></div>`}
    </div>
    <div class="risk ${overN ? "over" : "ok"}" style="margin-bottom:12px;">${overN ? t("summaryOver", { n: overN }) : t("summaryOk")}</div>`;
  }

  cards.forEach(({ s, used, planned, cls, left }) => {
    const rem = remainingSessions(s);
    const card = document.createElement("div");
    card.className = "subj-card " + cls;
    card.innerHTML = `
      <div class="bar" style="background:${s.color}"></div>
      <div class="body">
        <div class="name">${escapeHtml(s.name)}</div>
        <div class="meter-row">${meterHtml(s, used, planned)}<span class="pct">${t("attendPct", { p: fmtPct(attendPct(s)) })}</span></div>
        <div class="sub">${budgetLine(s, used, planned)}</div>
        ${rem != null ? `<div class="sub">${t("classesLeft", { n: rem })}</div>` : ""}
        ${otherRuleLine(s) ? `<div class="sub other-rule">${otherRuleLine(s)}</div>` : ""}
      </div>
      <div class="left"><b>${left < 0 ? "+" + (-left) : left}</b><small>${left < 0 ? t("overShort") : t("left")}</small></div>`;
    card.onclick = () => openSubjectDetail(s);
    wrap.appendChild(card);
  });
}

function renderSubjects() {
  const wrap = $("subjectsList"); wrap.innerHTML = "";
  SUBJECTS.forEach((s) => {
    const used = usedFor(s.id), planned = plannedFor(s.id); const st = statusOf(used + planned, s.budget);
    const row = document.createElement("div");
    row.className = "subj-card " + st.cls;
    row.innerHTML = `
      <div class="bar" style="background:${s.color}"></div>
      <div class="body">
        <div class="name">${escapeHtml(s.name)} <span class="edit-hint">✏️</span></div>
        <div class="sub">${budgetLine(s, used, planned)}</div>
      </div>
      <div class="left"><b>${st.left < 0 ? 0 : st.left}</b><small>${t("left")}</small></div>`;
    row.onclick = () => openSubjectEdit(s);
    wrap.appendChild(row);
  });
}

// ---------- avatars ----------
const AVATAR_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
function avatarHtml(p, cls = "") {
  if (p && typeof p.avatar === "string" && AVATAR_RE.test(p.avatar)) return `<img class="av ${cls}" src="${p.avatar}" alt="" />`;
  const name = (p && p.display_name) || "?";
  let h = 0; for (const ch of String((p && p.user_id) || name)) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `<span class="av ${cls}" style="background:hsl(${h} 55% 45%)">${escapeHtml(Array.from(name)[0] || "?")}</span>`;
}
async function setPhoto(file) {
  try {
    let src;
    try { src = await createImageBitmap(file); }
    catch {
      src = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
    }
    const w = src.width, h = src.height, side = Math.min(w, h), N = 160;
    const c = document.createElement("canvas"); c.width = c.height = N;
    c.getContext("2d").drawImage(src, (w - side) / 2, (h - side) / 2, side, side, 0, 0, N, N);
    let url = c.toDataURL("image/jpeg", 0.82);
    if (url.length > 78000) url = c.toDataURL("image/jpeg", 0.6);
    await savePhoto(url);
  } catch (e) { console.error(e); toast(t("photoFailed")); }
}
async function savePhoto(url) {
  if (!PROFILE) { toast(t("couldntSave")); return; }
  const { data, error } = await sb.from("profiles").update({ avatar: url }).eq("user_id", UID).select().single();
  if (error) { toast(t("photoFailed")); return; }
  PROFILE = data; renderAll(); toast(url ? t("photoSaved") : t("deleted"));
}

// ---------- friends dashboard ----------
function personStats(subjects, absences) {
  const todayISO = iso(today());
  let used = 0, planned = 0, left = 0, total = 0, over = 0, minLeft = Infinity;
  subjects.forEach((s) => {
    const u = usedFor(s.id, absences), p = plannedFor(s.id, absences), l = s.budget - u - p;
    used += u; planned += p; total += s.sem_total || 0; left += Math.max(0, l);
    if (l < 0) over++; minLeft = Math.min(minLeft, l);
  });
  const ids = new Set(subjects.map((s) => s.id));
  const mine = absences.filter((a) => ids.has(a.subject_id));
  const offDays = new Set(mine.filter((a) => a.the_date <= todayISO).map((a) => a.the_date));
  const planDays = new Set(mine.filter((a) => a.the_date > todayISO).map((a) => a.the_date));
  const pct = total ? Math.max(0, 100 * (total - used - planned) / total) : 100;
  const cls = over ? "danger" : minLeft <= 1 ? "warn" : "ok";
  return { used, planned, left, over, pct, offDays, planDays, cls };
}
function schoolDaysSoFar() {
  if (!CAT || !CAT.calendar) return [];
  const out = [], end = today(), last = new Date(CAT.calendar.lastClass + "T00:00:00");
  for (let d = new Date(CAT.calendar.start + "T00:00:00"); d <= end && d <= last; d = addDays(d, 1)) if (dayInfo(d).open) out.push(iso(d));
  return out;
}

function renderBuddies() {
  $("myCode").textContent = PROFILE ? PROFILE.share_code : "—";
  const wrap = $("friendsList"); wrap.innerHTML = "";
  $("friendsEmpty").style.display = BUDDIES.length ? "none" : "block";
  if (!BUDDIES.length) return;
  const me = { me: true, profile: PROFILE || { display_name: localStorage.getItem("atd_name") || "Guest", user_id: UID }, subjects: SUBJECTS, absences: ABSENCES };
  const people = [me, ...BUDDIES].map((b) => ({ b, st: personStats(b.subjects, b.absences) }))
    .sort((x, y) => y.st.pct - x.st.pct);
  const card = document.createElement("div");
  card.className = "card squad";
  card.innerHTML = `
    <div class="t" style="font-weight:700;">🏆 ${t("squad")}</div>
    <div class="d" style="font-size:12px;color:var(--muted);margin:2px 0 6px;">${t("squadNote")}</div>
    ${people.map(({ b, st }, i) => `
      <button type="button" class="squad-row ${st.cls}${b.me ? " me" : ""}" data-i="${b.me ? -1 : BUDDIES.indexOf(b)}">
        <span class="rank">${i + 1}</span>
        ${avatarHtml(b.profile)}
        <span class="who">
          <b>${escapeHtml(b.profile.display_name || "Guest")}${b.me ? ` <span class="you-tag">${t("you")}</span>` : ""}</b>
          <small>${escapeHtml(b.profile.section || SECTION)} · ${st.over ? t("overLimitShort", { n: st.over }) : t("skipsLeftShort", { n: st.left })}</small>
          <span class="pbar"><i style="width:${st.pct}%"></i></span>
        </span>
        <span class="pct">${fmtPct(st.pct)}%</span>
      </button>`).join("")}`;
  card.querySelectorAll(".squad-row").forEach((r) => r.onclick = () => {
    const i = +r.dataset.i;
    if (i < 0) document.querySelector('.tabbar button[data-tab="overview"]').click();
    else openCompare(BUDDIES[i]);
  });
  wrap.appendChild(card);
}

function openCompare(b) {
  const me = personStats(SUBJECTS, ABSENCES), them = personStats(b.subjects, b.absences);
  const name = b.profile.display_name || "Guest";
  const skipped = [...me.offDays].filter((d) => them.offDays.has(d)).sort().reverse();
  const planned = [...me.planDays].filter((d) => them.planDays.has(d)).sort();
  const days = schoolDaysSoFar();
  const together = days.filter((d) => !me.offDays.has(d) && !them.offDays.has(d)).length;
  const key = (s) => s.code || s.name;
  const theirs = new Map(b.subjects.map((s) => [key(s), s]));
  const common = SUBJECTS.filter((s) => theirs.has(key(s))).map((s) => {
    const o = theirs.get(key(s));
    return { s, a: leftFor(s), b: o.budget - usedFor(o.id, b.absences) - plannedFor(o.id, b.absences) };
  });
  // higher=true → bigger number wins
  const row = (label, a, bb, higher, fmt = (x) => x) => {
    const win = a === bb ? 0 : (a > bb) === higher ? 1 : 2;
    return `<div class="cmp-row"><span class="lbl">${label}</span><b class="${win === 1 ? "win" : ""}">${fmt(a)}</b><b class="${win === 2 ? "win" : ""}">${fmt(bb)}</b></div>`;
  };
  const chips = (list) => list.length
    ? `<div class="date-chips">${list.slice(0, 14).map((d) => `<span>${escapeHtml(fmtDate(new Date(d + "T00:00:00")))}</span>`).join("")}</div>`
    : `<div class="d" style="font-size:12px;color:var(--muted);">${t("noneYet")}</div>`;
  const myProfile = PROFILE || { display_name: t("you"), user_id: UID };
  openSheet(`
    <div class="vs-head">
      <div>${avatarHtml(myProfile, "lg")}<b>${t("you")}</b></div>
      <span class="vs">VS</span>
      <div>${avatarHtml(b.profile, "lg")}<b>${escapeHtml(name)}</b><small>${escapeHtml(b.profile.section || "")}</small></div>
    </div>
    <div class="cmp">
      ${row(t("attendance"), me.pct, them.pct, true, (x) => fmtPct(x) + "%")}
      ${row(t("missedP"), me.used, them.used, false)}
      ${row(t("plannedP"), me.planned, them.planned, false)}
      ${row(t("skipsLeftP"), me.left, them.left, true)}
      ${row(t("daysOff"), me.offDays.size, them.offDays.size, false)}
    </div>
    <div class="together">
      <div class="tg"><div class="tg-h"><span>${t("skippedTogether")}</span><b>${(skipped.length === 1 ? t("oneDay") : t("nDays", { n: skipped.length }))}</b></div>${chips(skipped)}</div>
      ${planned.length ? `<div class="tg"><div class="tg-h"><span>${t("plannedTogether")}</span><b>${(planned.length === 1 ? t("oneDay") : t("nDays", { n: planned.length }))}</b></div>${chips(planned)}</div>` : ""}
      <div class="tg"><div class="tg-h"><span>${t("atSchoolTogether")}</span><b>${(together === 1 ? t("oneDay") : t("nDays", { n: together }))}</b></div>
        <div class="d" style="font-size:12px;color:var(--muted);">${t("ofDays", { n: together, t: days.length })}</div></div>
    </div>
    <div class="section-title">${t("subjectsInCommon")} · ${common.length}</div>
    ${common.length ? common.map(({ s, a, b: bl }) => `
      <div class="mini-row"><i style="background:${s.color}"></i><span>${escapeHtml(s.name)}</span>
        <b>${t("leftVs", { a: Math.max(0, a), b: Math.max(0, bl) })}</b></div>`).join("")
      : `<p class="empty" style="padding:12px;">${t("noCommon")}</p>`}
    <button class="btn ghost" id="cmpRemove" style="margin-top:18px;color:var(--danger);border-color:var(--danger);">${t("removeFriend")}</button>
  `);
  $("cmpRemove").onclick = async () => { closeSheet(); await unlinkBuddy(b); };
}

function renderSettingsInfo() {
  $("mySectionName").textContent = SECTION;
  $("semInfo").textContent = CAT ? `${CAT.semester} · ${CAT.weeks} ${LANG === "th" ? "สัปดาห์" : "weeks"}` : "—";
  const cur = weekInfoFor(today()).letter;
  document.querySelectorAll("#thisWeekToggle button").forEach((b) => b.classList.toggle("active", b.dataset.week === cur));
  document.querySelectorAll("#ruleToggle button").forEach((b) => b.classList.toggle("active", b.dataset.rule === RULE()));
  document.querySelectorAll("#shareToggle button").forEach((b) => b.classList.toggle("active", (b.dataset.share === "on") === !!(PROFILE && PROFILE.share_teacher)));
}

// ============================================================
//  CALENDAR tab: month view · best days · timetable A/B
// ============================================================
let CAL_VIEW = "month";
let CAL_MONTH = null;   // Date at the 1st of the shown month
let TT_WEEK = null;     // "A" | "B" for the timetable view

function termBounds() {
  const c = CAT && CAT.calendar; if (!c) return null;
  const s = new Date(c.start + "T00:00:00"), e = new Date(c.lastClass + "T00:00:00");
  return { first: new Date(s.getFullYear(), s.getMonth(), 1), last: new Date(e.getFullYear(), e.getMonth(), 1) };
}
const monthLabel = (d) => `${T[LANG].months[d.getMonth()]} ${d.getFullYear() + (LANG === "th" ? 543 : 0)}`;
const absOn = (dISO) => ABSENCES.filter((a) => a.the_date === dISO);

function renderCalendar() {
  const wrap = $("calBody"); if (!wrap) return;
  document.querySelectorAll("#calViewToggle button").forEach((b) => b.classList.toggle("active", b.dataset.view === CAL_VIEW));
  if (!CAT || !CAT.sections[SECTION] || !SUBJECTS.length) {
    wrap.innerHTML = `<div class="empty"><span class="big">🗓️</span>${t("noTimetable")}</div>`; return;
  }
  wrap.innerHTML = CAL_VIEW === "timetable" ? timetableHtml() : monthHtml();
  if (CAL_VIEW === "timetable") {
    wrap.querySelectorAll("#ttWeek button").forEach((b) => b.onclick = () => { TT_WEEK = b.dataset.week; renderCalendar(); });
    wrap.querySelectorAll(".tt-c[data-name]").forEach((c) => c.onclick = () => { const s = subjByName(c.dataset.name); if (s) openSubjectDetail(s); });
  } else {
    wrap.querySelectorAll(".cal-day[data-d]").forEach((b) => b.onclick = () => openDaySheet(b.dataset.d));
    wrap.querySelectorAll(".best-row").forEach((b) => b.onclick = () => openDaySheet(b.dataset.d, "all"));
    const nav = (n) => { CAL_MONTH = new Date(CAL_MONTH.getFullYear(), CAL_MONTH.getMonth() + n, 1); renderCalendar(); };
    $("calPrev").onclick = () => nav(-1); $("calNext").onclick = () => nav(1);
  }
}

function monthHtml() {
  const tb = termBounds(), now = today(), todayISO = iso(now);
  if (!CAL_MONTH) {
    CAL_MONTH = new Date(now.getFullYear(), now.getMonth(), 1);
    if (tb && CAL_MONTH < tb.first) CAL_MONTH = tb.first;
    if (tb && CAL_MONTH > tb.last) CAL_MONTH = tb.last;
  }
  const m = CAL_MONTH.getMonth(), monthEnd = new Date(CAL_MONTH.getFullYear(), m + 1, 0);
  const canPrev = !tb || CAL_MONTH > tb.first, canNext = !tb || CAL_MONTH < tb.last;
  let cells = `<div></div>` + [1, 2, 3, 4, 5].map((d) => `<div class="cal-wd">${T[LANG].daysShort[d]}</div>`).join("");
  for (let wk = mondayOf(CAL_MONTH); wk <= monthEnd; wk = addDays(wk, 7)) {
    const anyOpen = [0, 1, 2, 3, 4].some((i) => dayInfo(addDays(wk, i)).open || dayInfo(addDays(wk, i)).reason === "holiday");
    cells += `<div class="cal-wk">${anyOpen ? weekInfoFor(wk).letter : ""}</div>`;
    for (let i = 0; i < 5; i++) {
      const d = addDays(wk, i), dISO = iso(d), inMonth = d.getMonth() === m, di = dayInfo(d);
      const sum = absOn(dISO).reduce((n, a) => n + (a.periods || 0), 0);
      const future = dISO > todayISO, tappable = inMonth && (di.open || sum);
      cells += `<button type="button" class="cal-day${inMonth ? "" : " other"}${di.open ? "" : " off"}${dISO === todayISO ? " today" : ""}" ${tappable ? `data-d="${dISO}"` : "disabled"}>
        <span class="dn">${d.getDate()}</span>
        ${sum && inMonth ? `<span class="cnt ${future ? "plan" : "abs"}">−${sum}</span>` : ""}
        ${di.reason === "holiday" && inMonth ? `<span class="hol">${escapeHtml(di.label)}</span>` : ""}
      </button>`;
    }
  }
  const best = bestDays();
  const bestList = best.length ? best.map((b) => `
    <button type="button" class="best-row" data-d="${b.dISO}">
      <span class="bd"><b>${escapeHtml(fmtDate(b.d))}</b><small>${t(weekInfoFor(b.d).letter === "A" ? "weekA" : "weekB")}</small></span>
      <span class="bp">${t("bestRow", { p: b.p, n: b.n })}</span><span class="go">›</span>
    </button>`).join("") : `<p class="empty" style="padding:12px;">${t("bestNone")}</p>`;
  return `
    <div class="card cal-card">
      <div class="cal-head">
        <button type="button" class="btn ghost small" id="calPrev" ${canPrev ? "" : "disabled"}>←</button>
        <h3>${monthLabel(CAL_MONTH)}</h3>
        <button type="button" class="btn ghost small" id="calNext" ${canNext ? "" : "disabled"}>→</button>
      </div>
      <div class="cal-grid">${cells}</div>
      <div class="legend"><span><i class="dot abs"></i>${t("legendAbsent")}</span><span><i class="dot plan"></i>${t("legendPlanned")}</span><span><i class="dot off"></i>${t("legendOff")}</span></div>
    </div>
    <p class="note">${t("calHint")}</p>
    <div class="card">
      <div class="t" style="font-weight:700; margin-bottom:6px;">${t("bestTitle")}</div>
      <div class="d" style="font-size:12px; color:var(--muted); margin-bottom:8px; line-height:1.5;">${t("bestNote")}</div>
      ${bestList}
    </div>`;
}

function timetableHtml() {
  const letter = TT_WEEK || weekInfoFor(today()).letter;
  const grid = {};   // grid[day][period] = catalog subject
  CAT.sections[SECTION].subjects.forEach((cs) => (cs.slots || []).forEach((sl) => {
    if (sl.week !== letter) return;
    (grid[sl.day] = grid[sl.day] || {})[sl.period] = cs;
  }));
  const isThisWeek = letter === weekInfoFor(today()).letter, wd = today().getDay();
  let html = `<div></div>` + [1, 2, 3, 4, 5].map((d) => `<div class="tt-h${isThisWeek && d === wd ? " now" : ""}">${T[LANG].daysShort[d]}</div>`).join("");
  for (let p = 1; p <= 8; p++) {
    if (p === 5) html += `<div class="tt-lunch">${t("lunch")} · 11.30–12.30</div>`;
    const start = String((CAT.periodTimes && CAT.periodTimes[p]) || "").split("-")[0];
    html += `<div class="tt-p"><b>${p}</b><small>${escapeHtml(start)}</small></div>`;
    for (let d = 1; d <= 5; d++) {
      const cs = grid[d] && grid[d][p];
      html += cs
        ? `<div class="tt-c${isThisWeek && d === wd ? " now" : ""}" style="--c:${cs.color}" data-name="${escapeHtml(cs.name)}">${escapeHtml(cs.name)}</div>`
        : `<div class="tt-c empty"></div>`;
    }
  }
  return `
    <div class="toggle-row" id="ttWeek" style="max-width:240px;">
      <button type="button" data-week="A" class="${letter === "A" ? "active" : ""}">${t("weekA")}</button>
      <button type="button" data-week="B" class="${letter === "B" ? "active" : ""}">${t("weekB")}</button>
    </div>
    <div class="card" style="padding:10px;"><div class="tt">${html}</div></div>`;
}

// Tap a day → tick exact periods per subject; shows the over-limit warning before saving.
function openDaySheet(dISO, preset) {
  const date = new Date(dISO + "T00:00:00"), di = dayInfo(date);
  const future = dISO > iso(today());
  const rows = absOn(dISO);
  const items = slotsOn(date).map((sl) => {
    const subj = subjByName(sl.name); if (!subj) return null;
    const mine = rows.filter((a) => a.subject_id === subj.id);
    const oldN = mine.reduce((n, a) => n + (a.periods || 0), 0);
    const picked = new Set(preset === "all" ? sl.periods : sl.periods.slice(0, Math.min(oldN, sl.periods.length)));
    return { sl, subj, mine, oldN, picked };
  }).filter(Boolean);
  const inSlots = new Set(items.map((x) => x.subj.id));
  const extra = rows.filter((a) => !inSlots.has(a.subject_id));
  const oldNote = (rows.find((a) => a.note) || {}).note || "";
  const wk = t(weekInfoFor(date).letter === "A" ? "weekA" : "weekB");

  openSheet(`
    <h2>${escapeHtml(fmtDate(date))} · ${wk}</h2>
    ${!di.open ? `<p class="note">${di.reason === "holiday" ? escapeHtml(t("noClassOn", { r: di.label })) : t("noClassThatDay")}</p>` : ""}
    ${items.length ? `
      <div class="toggle-row" id="qPick" style="margin:10px 0 4px;">
        <button type="button" data-q="all">${t("wholeDay")}</button>
        <button type="button" data-q="am">${t("morning")}</button>
        <button type="button" data-q="pm">${t("afternoon")}</button>
        <button type="button" data-q="none">${t("clear")}</button>
      </div>
      <label class="field">${t("pickPeriods")}</label>
      <div id="pickList">${items.map((x, i) => `
        <div class="pick-row"><i style="background:${x.sl.color}"></i>
          <span class="nm">${escapeHtml(x.sl.name)}</span>
          <span class="chips">${x.sl.periods.map((p) => `<button type="button" class="pchip${future ? " fut" : ""}" data-i="${i}" data-p="${p}">${t("periodShort")}${p}</button>`).join("")}</span>
        </div>`).join("")}</div>
      <div id="pPreview"></div>
      <label class="field">${t("noteOptional")}</label>
      <input type="text" id="pNote" placeholder="${t("notePh")}" value="${escapeHtml(oldNote)}" />
      <button class="btn primary" id="pSave" style="margin-top:16px;">${future ? t("planIt") : t("save")}</button>` : ""}
    ${extra.length ? `<div class="section-title">${t("alreadyLogged")}</div>${extra.map((a) => {
      const s = SUBJECTS.find((x) => x.id === a.subject_id);
      return `<div class="abs-row" data-id="${a.id}"><div style="flex:1;"><div class="d">${escapeHtml(s ? s.name : "?")}</div>${a.note ? `<div class="m">${escapeHtml(a.note)}</div>` : ""}</div><span class="p">−${a.periods} ${t("periodShort")}</span><button class="x">✕</button></div>`;
    }).join("")}` : ""}
  `);

  const paint = () => {
    document.querySelectorAll("#pickList .pchip").forEach((c) => c.classList.toggle("on", items[c.dataset.i].picked.has(+c.dataset.p)));
    const delta = {}; let total = 0, changed = false;
    items.forEach((x) => { total += x.picked.size; delta[x.subj.id] = x.picked.size - x.oldN; if (x.picked.size !== x.oldN) changed = true; });
    if ($("pNote") && $("pNote").value.trim() !== oldNote) changed = true;
    if ($("pPreview")) $("pPreview").innerHTML = `<div class="section-title">${t(future ? "willPlan" : "willLog", { n: items.filter((x) => x.picked.size).length, p: total })}</div>${riskHtml(delta)}`;
    if ($("pSave")) $("pSave").disabled = !changed;
  };
  document.querySelectorAll("#pickList .pchip").forEach((c) => c.onclick = () => {
    const set = items[c.dataset.i].picked, p = +c.dataset.p;
    set.has(p) ? set.delete(p) : set.add(p); paint();
  });
  document.querySelectorAll("#qPick button").forEach((b) => b.onclick = () => {
    items.forEach((x) => { x.picked = new Set(b.dataset.q === "none" ? [] : x.sl.periods.filter((p) => inPart(p, b.dataset.q))); });
    paint();
  });
  if ($("pNote")) $("pNote").oninput = paint;
  document.querySelectorAll("#sheetBody .abs-row .x").forEach((btn) => btn.onclick = async () => {
    if (!confirm(t("deleteAbsenceQ"))) return;
    await deleteAbsence(btn.closest(".abs-row").dataset.id);
    renderAll(); toast(t("deleted")); openDaySheet(dISO);
  });
  if ($("pSave")) $("pSave").onclick = async () => {
    const note = $("pNote").value.trim() || null;
    const noteChanged = (note || "") !== oldNote;
    const delIds = [], inserts = [];
    items.forEach((x) => {
      const n = x.picked.size;
      if (n === x.oldN && !(noteChanged && n)) return;
      delIds.push(...x.mine.map((a) => a.id));
      if (n) inserts.push({ user_id: UID, subject_id: x.subj.id, the_date: dISO, periods: n, note });
    });
    if (!delIds.length && !inserts.length) { toast(t("noChange")); return; }
    $("pSave").disabled = true;
    if (delIds.length) {
      const { error } = await sb.from("absences").delete().in("id", delIds);
      if (error) { toast(t("couldntSave")); $("pSave").disabled = false; return; }
      ABSENCES = ABSENCES.filter((a) => !delIds.includes(a.id));
    }
    if (inserts.length) {
      const { data, error } = await sb.from("absences").insert(inserts).select();
      if (error) { toast(t("couldntSave")); renderAll(); return; }
      ABSENCES.push(...data);
    }
    closeSheet(); renderAll(); toast(t("logged"));
  };
  paint();
}

// ============================================================
//  Absence CRUD
// ============================================================
async function addAbsence(subjectId, dISO, periods, note) {
  if ((await ensureAuth()) === "changed") { await reloadEverything(); toast(t("couldntSave")); return null; }
  const row = { user_id: UID, subject_id: subjectId, the_date: dISO, periods, note: note || null };
  const { data, error } = await sb.from("absences").insert(row).select().single();
  if (error) { toast(t("couldntSave")); return null; }
  ABSENCES.push(data); renderAll(); return data;
}
async function deleteAbsence(id) {
  await sb.from("absences").delete().eq("id", id);
  ABSENCES = ABSENCES.filter((a) => a.id !== id);
}

// ============================================================
//  Sheets: subject detail, add absence, edit subject, pick section
// ============================================================
function openSheet(html) { $("sheetBody").innerHTML = html; $("sheet").classList.add("open"); $("backdrop").classList.add("open"); }
function closeSheet() { $("sheet").classList.remove("open"); $("backdrop").classList.remove("open"); }

function openSubjectDetail(s) {
  const used = usedFor(s.id), planned = plannedFor(s.id); const st = statusOf(used + planned, s.budget);
  const rem = remainingSessions(s); const cs = catSubject(s);
  const todayISO = iso(today());
  const rows = ABSENCES.filter((a) => a.subject_id === s.id).sort((a, b) => b.the_date.localeCompare(a.the_date));
  const list = rows.length ? rows.map((a) => {
    const d = new Date(a.the_date + "T00:00:00");
    const tag = a.the_date > todayISO ? ` <span class="tag-plan">${t("plannedTag")}</span>` : "";
    return `<div class="abs-row" data-id="${a.id}">
      <div style="flex:1;"><div class="d">${escapeHtml(fmtDate(d))}${tag}</div>${a.note ? `<div class="m">${escapeHtml(a.note)}</div>` : ""}</div>
      <span class="p">−${a.periods} ${t("periodShort")}</span>
      <button class="x" title="×">✕</button></div>`;
  }).join("") : `<p class="empty" style="padding:18px;">${t("noAbsences")}</p>`;

  openSheet(`
    <h2>${escapeHtml(s.name)}</h2>
    <div class="big-hero"><div class="n" style="color:${st.cls==="danger"?"var(--danger)":st.cls==="warn"?"var(--warn)":"var(--good)"}">${st.left < 0 ? 0 : st.left}</div>
      <div class="of">${t("left")} · ${budgetLine(s, used, planned)}</div>
      <div class="of">${cs && cs.credits ? t("creditsN", { c: cs.credits }) + " · " : ""}${rem != null ? t("classesLeft", { n: rem }) : ""}</div>
      ${otherRuleLine(s) ? `<div class="of other-rule">${otherRuleLine(s)}</div>` : ""}</div>
    ${st.left <= 0 ? `<p class="note" style="background:#fde8e8;color:var(--danger);text-align:center;">${t("overBudget")}</p>` : ""}
    <button class="btn primary" id="addAbsBtn" style="margin:8px 0 14px;">+ ${t("addAbsence")}</button>
    <div id="absList">${list}</div>
  `);
  $("addAbsBtn").onclick = () => openAddAbsence(s);
  $("absList").querySelectorAll(".abs-row .x").forEach((btn) => {
    btn.onclick = async () => {
      const id = btn.closest(".abs-row").dataset.id;
      if (!confirm(t("deleteAbsenceQ"))) return;
      await deleteAbsence(id);
      renderAll(); toast(t("deleted"));
      openSubjectDetail(SUBJECTS.find((x) => x.id === s.id) || s);
    };
  });
}

// Whole / half day: log every class on that date at once (future date = planned)
function openDayAbsence() {
  let part = "all";
  openSheet(`
    <h2>${t("dayTitle")}</h2>
    <p class="note" style="font-size:12px;">${t("dayNote")}</p>
    <label class="field">${t("date")}</label>
    <input type="date" id="dDate" />
    <label class="field">${t("dayPart")}</label>
    <div class="toggle-row" id="dPart" style="margin:4px 0 0;">
      <button data-part="all" class="active">${t("wholeDay")}</button>
      <button data-part="am">${t("morning")}</button>
      <button data-part="pm">${t("afternoon")}</button>
    </div>
    <div id="dPreview" style="margin-top:12px;"></div>
    <label class="field">${t("noteOptional")}</label>
    <input type="text" id="dNote" placeholder="${t("notePh")}" />
    <button class="btn primary" id="dSave" style="margin-top:18px;">${t("save")}</button>
  `);
  $("dDate").value = iso(today());
  let plan = [];
  const preview = () => {
    const dISO = $("dDate").value || iso(today());
    const date = new Date(dISO + "T00:00:00");
    const di = dayInfo(date);
    plan = slotsOn(date, part).map((sl) => ({ sl, subj: subjByName(sl.name) }))
      .filter(({ subj }) => subj && !ABSENCES.some((a) => a.subject_id === subj.id && a.the_date === dISO));
    const future = dISO > iso(today());
    if (!di.open) {
      $("dPreview").innerHTML = `<p class="empty" style="padding:10px;">${di.reason === "holiday" ? t("noClassOn", { r: di.label }) : t("noClassThatDay")}</p>`;
    } else if (!plan.length) {
      $("dPreview").innerHTML = `<p class="empty" style="padding:10px;">${t("nothingToLog")}</p>`;
    } else {
      const total = plan.reduce((n, x) => n + x.sl.periods.length, 0);
      const delta = {}; plan.forEach(({ sl, subj }) => { delta[subj.id] = (delta[subj.id] || 0) + sl.periods.length; });
      $("dPreview").innerHTML = `<div class="section-title">${t(future ? "willPlan" : "willLog", { n: plan.length, p: total })}</div>` +
        plan.map(({ sl }) => `<div class="mini-row"><i style="background:${sl.color}"></i><span>${escapeHtml(sl.name)}</span><b>${t("periodShort")} ${sl.periods.join(", ")}</b></div>`).join("") +
        riskHtml(delta);
    }
    $("dSave").disabled = !plan.length;
    $("dSave").textContent = future ? t("planIt") : t("save");
  };
  $("dDate").onchange = preview;
  $("dPart").querySelectorAll("button").forEach((b) => b.onclick = () => {
    part = b.dataset.part;
    $("dPart").querySelectorAll("button").forEach((x) => x.classList.toggle("active", x === b));
    preview();
  });
  $("dSave").onclick = async () => {
    if (!plan.length) return;
    const dISO = $("dDate").value || iso(today()), note = $("dNote").value.trim() || null;
    const rows = plan.map(({ sl, subj }) => ({ user_id: UID, subject_id: subj.id, the_date: dISO, periods: sl.periods.length, note }));
    const { data, error } = await sb.from("absences").insert(rows).select();
    if (error) { toast(t("couldntSave")); return; }
    ABSENCES.push(...data); closeSheet(); renderAll(); toast(t("logged"));
  };
  preview();
}

function openAddAbsence(s) {
  let val = 1;
  openSheet(`
    <h2>${t("addAbsence")}</h2>
    <div class="note">${escapeHtml(s.name)}</div>
    <p class="note" style="font-size:12px;">${t("plannedNote")}</p>
    <label class="field">${t("date")}</label>
    <input type="date" id="aDate" />
    <label class="field">${t("howManyPeriods")}</label>
    <div class="stepper"><button id="aMinus">−</button><span class="val" id="aVal">1</span><button id="aPlus">+</button></div>
    <div id="aRisk"></div>
    <label class="field">${t("noteOptional")}</label>
    <input type="text" id="aNote" placeholder="${t("notePh")}" />
    <button class="btn primary" id="aSave" style="margin-top:18px;">${t("save")}</button>
  `);
  $("aDate").value = iso(today());
  const upd = () => { $("aVal").textContent = val; $("aRisk").innerHTML = riskHtml({ [s.id]: val }); };
  upd();
  // pre-fill how many periods this subject has on the picked date
  const cs = catSubject(s);
  const autoFill = () => { const n = periodsOn(cs, new Date($("aDate").value + "T00:00:00")); if (n) { val = n; upd(); } };
  $("aDate").onchange = autoFill; autoFill();
  $("aMinus").onclick = () => { val = Math.max(1, val - 1); upd(); };
  $("aPlus").onclick = () => { val = Math.min(8, val + 1); upd(); };
  $("aSave").onclick = async () => {
    await addAbsence(s.id, $("aDate").value || iso(today()), val, $("aNote").value.trim());
    closeSheet(); toast(t("logged"));
  };
}

const EDIT_COLORS = ["#4f46e5","#16a34a","#d97706","#e11d48","#0ea5e9","#9333ea","#0891b2","#c026d3"];
function openSubjectEdit(s) {
  const isNew = !s;
  s = s || { name: "", sem_total: 40, budget: 8, color: EDIT_COLORS[0] };
  let chosen = s.color;
  openSheet(`
    <h2>${isNew ? t("addCustomSubject") : t("editSubject")}</h2>
    <label class="field">${t("subjectName")}</label>
    <input type="text" id="eName" value="${escapeHtml(s.name)}" />
    <label class="field">${t("totalPeriods")}</label>
    <input type="text" inputmode="numeric" id="eTotal" value="${s.sem_total}" />
    <label class="field">${t("budgetPeriods")}</label>
    <input type="text" inputmode="numeric" id="eBudget" value="${s.budget}" />
    <label class="field">${t("color")}</label>
    <div class="color-row" id="eColors"></div>
    <button class="btn primary" id="eSave" style="margin-top:18px;">${isNew ? t("save") : t("saveChanges")}</button>
    ${isNew ? "" : `<button class="btn ghost" id="eDel" style="margin-top:10px;color:var(--danger);border-color:var(--danger);">${t("deleteSubject")}</button>`}
  `);
  const cc = $("eColors");
  EDIT_COLORS.forEach((c) => {
    const dot = document.createElement("div");
    dot.className = "color-dot" + (c === chosen ? " sel" : "");
    dot.style.background = c;
    dot.onclick = () => { chosen = c; [...cc.children].forEach((x) => x.classList.remove("sel")); dot.classList.add("sel"); };
    cc.appendChild(dot);
  });
  // auto-suggest budget from total on total change
  $("eTotal").oninput = () => {
    const tot = parseInt($("eTotal").value, 10);
    if (!isNaN(tot)) $("eBudget").value = Math.floor(tot * ABSENT_LIMIT);
  };
  $("eSave").onclick = async () => {
    const name = $("eName").value.trim(); if (!name) { toast(t("saveFailed")); return; }
    const sem_total = parseInt($("eTotal").value, 10) || 0;
    const budget = parseInt($("eBudget").value, 10) || 0;
    // Untouched numbers keep the saved (credit-hour) values, so the rule switch keeps working for this subject.
    const numsChanged = isNew || sem_total !== s.sem_total || budget !== s.budget;
    if (isNew) {
      const sort = SUBJECTS.length;
      const { data, error } = await sb.from("subjects").insert({ user_id: UID, section: SECTION, semester: CAT.semester, code: null, name, sem_total, budget, color: chosen, sort }).select().single();
      if (error) { toast(t("saveFailed")); return; }
      SUBJECTS.push(data);
    } else {
      const patch = numsChanged ? { name, sem_total, budget, color: chosen } : { name, color: chosen };
      const { data, error } = await sb.from("subjects").update(patch).eq("id", s.id).select().single();
      if (error) { toast(t("saveFailed")); return; }
      const i = SUBJECTS.findIndex((x) => x.id === s.id); if (i >= 0) SUBJECTS[i] = data;
    }
    closeSheet(); renderAll(); toast(t("saved"));
  };
  if (!isNew) $("eDel").onclick = async () => {
    if (!confirm(t("deleteSubjectQ"))) return;
    await sb.from("absences").delete().eq("subject_id", s.id);
    await sb.from("subjects").delete().eq("id", s.id);
    ABSENCES = ABSENCES.filter((a) => a.subject_id !== s.id);
    SUBJECTS = SUBJECTS.filter((x) => x.id !== s.id);
    closeSheet(); renderAll(); toast(t("deleted"));
  };
}

function openSectionPicker() {
  const secs = CAT ? Object.keys(CAT.sections) : [];
  const grid = secs.map((sec) => `<button type="button" class="preset${sec === SECTION ? " sel" : ""}" data-sec="${escapeHtml(sec)}">${escapeHtml(sec)}</button>`).join("");
  openSheet(`<h2>${t("pickYourSection")}</h2><p class="note">${t("pickSectionNote")}</p><div class="preset-grid">${grid}</div>`);
  document.querySelectorAll("#sheetBody .preset[data-sec]").forEach((b) => {
    b.onclick = () => switchSection(b.dataset.sec);
  });
}
async function switchSection(sec) {
  if (sec === SECTION) { closeSheet(); return; }
  if (SUBJECTS.length && !confirm(t("switchSectionQ", { s: sec }))) return;
  SECTION = sec; localStorage.setItem("atd_section", sec);
  closeSheet();
  await ensureSeeded(); await loadAll(); await saveProfile(); renderAll();
  toast(t("saved"));
}

// ============================================================
//  Backup export / import
// ============================================================
function exportBackup() {
  if (!SUBJECTS.length) { toast(t("noData")); return; }
  const payload = {
    section: SECTION,
    subjects: SUBJECTS.map((s) => ({ id: s.id, code: s.code, name: s.name, sem_total: s.db_total ?? s.sem_total, budget: s.db_budget ?? s.budget, color: s.color, sort: s.sort })),
    absences: ABSENCES.map((a) => ({ subject_id: a.subject_id, the_date: a.the_date, periods: a.periods, note: a.note })),
  };
  const code = "AB1:" + btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
  openSheet(`<h2>${t("backupTitle")}</h2><p class="note">${t("backupDesc")}</p><div class="code-box" id="codeBox">${code}</div><button class="btn primary" id="copyCode" style="margin-top:14px;">${t("exportBackup")}</button>`);
  $("copyCode").onclick = async () => {
    try { await navigator.clipboard.writeText(code); toast(t("copied")); } catch { toast(t("copyManually")); }
  };
}
async function importBackup() {
  const code = prompt(t("pasteCodePrompt")); if (!code) return;
  try {
    if (!code.startsWith("AB1:")) throw new Error("bad");
    const p = JSON.parse(decodeURIComponent(escape(atob(code.slice(4)))));
    if (!confirm(t("restoreConfirm"))) return;
    SECTION = p.section || SECTION; localStorage.setItem("atd_section", SECTION);
    // wipe this section then restore
    await sb.from("subjects").delete().eq("user_id", UID).eq("section", SECTION).eq("semester", CAT.semester);
    const idMap = {};
    for (const s of p.subjects) {
      const { data } = await sb.from("subjects").insert({ user_id: UID, section: SECTION, semester: CAT.semester, code: s.code, name: s.name, sem_total: s.sem_total, budget: s.budget, color: s.color, sort: s.sort }).select().single();
      if (data) idMap[s.id] = data.id;
    }
    const absRows = (p.absences || []).map((a) => ({ user_id: UID, subject_id: idMap[a.subject_id], the_date: a.the_date, periods: a.periods, note: a.note })).filter((a) => a.subject_id);
    if (absRows.length) await sb.from("absences").insert(absRows);
    await loadAll(); renderAll(); toast(t("restored"));
  } catch { toast(t("codeDidntWork")); }
}

// ============================================================
//  Wiring + i18n application
// ============================================================
function wireTabs() {
  document.querySelectorAll(".tabbar button").forEach((btn) => {
    btn.onclick = () => {
      document.querySelectorAll(".tabbar button").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
      $("screen-" + btn.dataset.tab).classList.add("active");
    };
  });
}
function wireSettings() {
  $("nameInput").value = localStorage.getItem("atd_name") || "";
  $("saveNameBtn").onclick = async () => {
    const n = $("nameInput").value.trim() || "Guest";
    localStorage.setItem("atd_name", n); $("whoami").textContent = n;
    await saveProfile(); toast(t("saved"));
  };
  $("photoInput").onchange = (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ""; if (f) setPhoto(f); };
  $("removePhoto").onclick = () => savePhoto(null);
  $("linkBtn").onclick = () => { const c = $("friendCode").value; if (c.trim()) linkBuddy(c).then(() => $("friendCode").value = ""); };
  $("copyMyCode").onclick = async () => {
    if (!PROFILE) return;
    try { await navigator.clipboard.writeText(PROFILE.share_code); toast(t("copied")); } catch { toast(t("copyManually")); }
  };
  $("pickSectionBtn").onclick = openSectionPicker;
  $("pickSectionCta").onclick = openSectionPicker;
  $("addSubjBtn").onclick = () => openSubjectEdit(null);
  $("dayBtn").onclick = openDayAbsence;
  $("exportBtn").onclick = exportBackup;
  $("importBtn").onclick = importBackup;
  document.querySelectorAll("#thisWeekToggle button").forEach((b) => b.onclick = () => setThisWeek(b.dataset.week));
  document.querySelectorAll("#calViewToggle button").forEach((b) => b.onclick = () => { CAL_VIEW = b.dataset.view; renderCalendar(); });
  document.querySelectorAll("#ruleToggle button").forEach((b) => b.onclick = () => setRule(b.dataset.rule));
  document.querySelectorAll("#shareToggle button").forEach((b) => b.onclick = async () => {
    if (!PROFILE) { toast(t("couldntSave")); return; }
    const on = b.dataset.share === "on";
    const { data, error } = await sb.from("profiles").update({ share_teacher: on }).eq("user_id", UID).select().single();
    if (error) { toast(t("couldntSave")); return; }
    PROFILE = data; renderSettingsInfo(); toast(t(on ? "shareOnToast" : "shareOffToast"));
  });
  document.querySelectorAll("#langToggle button").forEach((b) => b.onclick = () => setLang(b.dataset.lang));
}
function applyStaticI18n() {
  document.querySelectorAll("[data-i18n]").forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll("[data-i18n-html]").forEach((el) => { el.innerHTML = t(el.dataset.i18nHtml); });
  document.querySelectorAll("[data-i18n-ph]").forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
  document.querySelectorAll("#langToggle button").forEach((b) => b.classList.toggle("active", b.dataset.lang === LANG));
}
function setLang(lang) {
  if (lang === LANG) return;
  LANG = lang; localStorage.setItem("atd_lang", lang); document.documentElement.lang = lang;
  applyStaticI18n(); renderAll();
  if ($("authBanner")) showAuthBanner();
}
