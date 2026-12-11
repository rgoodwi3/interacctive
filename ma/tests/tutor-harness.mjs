// Loads ma/tutor/ in jsdom with a mocked staff-chat server behind a mocked fetch.
// No network: external scripts are stripped, and window.supabase is a stub whose functions.invoke
// goes through the mocked fetch. Every request body is recorded in server.calls.
// The mock enforces course scope the way the server must (see HR-1102-SERVER and TUTOR-1102-SERVER specs): each class belongs to one
// course, each persona to one course, and a request for a persona outside the class's course is refused.
import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

export const MA = join(dirname(fileURLToPath(import.meta.url)), "..");
export const COURSE = "7d0c2f4e-1102-4a6b-9c3d-46803a1b2c3d";      // an ACCT 1102 class (Canvas course 46803)
export const OTHER = "f1ecc575-f4d9-4894-b1c1-103a85c8e479";       // a class in another course
export const CANVAS = "46803";
export const BOT = "jillian-dorr-1102";
export const NORA = "nora-feldman-1102";

const CLASS_COURSE = { [COURSE]: "46803", [OTHER]: "other" };
// [id, name, title, group, course]. The other course's personas exist on the same server and must never reach this page.
const PERSONAS = [
  [BOT, "Jillian D\u2019Orr", "Senior Managerial Accountant", "tutor", "46803"],
  [NORA, "Nora Feldman", "HR Manager", "hr", "46803"],
  ["nora-feldman", "Nora Feldman", "Other HR persona", "hr", "other"],
  ["staff-a", "Staff A", "Interview persona", "interview", "other"],
];

// opts: ready, botAvailable, locked (exam lock: directory marks the persona locked and every other action gets 423), includeAll (an old server: directory ignores group and course), faq (directory
// lists saved answers and the faq action works), faqError ({status, error, message}) for every faq call,
// personaLimit. s.sendError ({status, error, message}) applies to the next send.
export const LOCK_TEXT = "Jillian is away during the midterm exam. The tutoring desk opens again on Thursday, March 4. If you're in crisis, call CAPS at 203-932-7333 (any time) or 911.";
export function makeServer(opts = {}) {
  const s = {
    calls: [], today: 3, convs: [], msgs: {}, n: 0, logs: [],
    ready: opts.ready !== false, sendError: null,
    limits: { per_day: 120, per_conversation: 30, max_chars: 600 },
  };
  const FAQ = [
    { id: "saved-help", question: "How do you help, and can you check my answers?", alternates: ["Can you check my work?"], section: "", answer: "Saved: I help by asking questions. What topic are you working on?" },
    { id: "saved-quiz", question: "Can you quiz me on cost behavior?", alternates: [], section: "", answer: "Saved: here is a first question about paper costs. What do you think?" },
    { id: "saved-who", question: "Who reads these chats?", alternates: [], section: "", answer: "Saved: our chats are kept, and the professor may look at them afterward." },
  ];
  s.faqCalls = 0;
  const norm = (t) => t.toLowerCase().replace(/\s+/g, " ").trim().replace(/[\s?.!]+$/, "");
  const bot = ([id, name, title, group, course]) => ({ id, name, title, group, course, available: !(id === BOT && opts.botAvailable === false) });
  const fail = (status, error, message) => ({ status, json: { error, message } });
  const scopeErr = () => fail(403, "persona_out_of_scope", "This help desk isn't part of your class. Open it from the link in your Canvas course.");
  const LOCK_MSG = "Jillian is away during the midterm exam. The tutoring desk opens again on Thursday, March 4. If you're in crisis, call CAPS at 203-932-7333 (any time) or 911.";
  const lockErr = () => fail(423, "persona_locked", LOCK_MSG);
  s.handle = (body) => {
    s.calls.push(body);
    const course = CLASS_COURSE[body.course_id];
    if (body.action === "directory") {
      const g = body.group || "interview";
      const all = PERSONAS.map(bot);
      const bots = opts.includeAll ? all : all.filter((b) => b.group === g && b.course === course);
      const convs = opts.includeAll ? s.convs : s.convs.filter((c) => c.course === course && bots.some((b) => b.id === c.bot));
      const shown = bots.map(({ course, ...b }) => (b.id === BOT && (opts.locked || s.locked) ? { ...b, locked: true, locked_message: LOCK_MSG } : b));
      const json = { ready: s.ready, bots: shown, conversations: convs.map(({ course, ...c }) => c), today: s.today, limits: s.limits };
      if (opts.personaLimit && bots.some((b) => b.id === BOT)) { json.persona_used = s.personaUsed || 0; json.persona_limit = opts.personaLimit; }
      if (opts.faq && bots.some((b) => b.id === BOT)) json.faq = FAQ.map(({ id, question, alternates, section }) => ({ id, question, alternates, section }));
      return { status: 200, json };
    }
    if (!s.ready) return fail(503, "not_configured", "The chat isn't switched on yet.");
    if (opts.locked || s.locked) return lockErr();
    if (body.action === "start") {
      const p = PERSONAS.find((x) => x[0] === body.bot);
      if (!p) return fail(400, "unknown_bot", "Unknown staff member.");
      if (p[4] !== course) return scopeErr();
      const id = "0000000" + (++s.n) + "-aaaa-4bbb-8ccc-dddddddddddd";
      const c = { id, bot: p[0], name: p[1], title: p[2], assignment: body.assignment || null, started_at: "2027-01-27T15:04:00.000Z", student_messages: 0, card_version: "1.0", course };
      s.convs.unshift(c); s.msgs[id] = [];
      const { course: _c, ...pub } = c;
      return { status: 200, json: { conversation: pub, today: s.today } };
    }
    if (body.action === "faq") {
      if (!opts.faq) return fail(400, "bad_action", "Unknown action.");
      if (opts.faqError) return fail(opts.faqError.status, opts.faqError.error, opts.faqError.message);
      if (body.bot && PERSONAS.find((x) => x[0] === body.bot)?.[4] !== course) return scopeErr();
      const f = FAQ.find((x) => x.id === body.id);
      if (!f) return fail(404, "faq_not_found", "No saved answer.");
      s.faqCalls++;
      s.logs.push({ kind: "faq_view", faq_id: f.id, course });
      if (!body.conversation_id) { s.faqViews = (s.faqViews || []).concat(f.id); return { status: 200, json: { entry: { id: f.id, question: f.question, answer: f.answer, section: f.section }, today: s.today } }; }
      const c = s.convs.find((x) => x.id === body.conversation_id);
      if (!c || c.course !== course) return scopeErr();
      s.msgs[c.id].push({ role: "student", content: f.question, at: "2027-01-27T15:05:00.000Z" }, { role: "staff", source: "faq", section: f.section, content: f.answer, at: "2027-01-27T15:05:01.000Z" });
      return { status: 200, json: { entry: { id: f.id, question: f.question, answer: f.answer, section: f.section }, student_messages: c.student_messages, today: s.today } };
    }
    if (body.action === "send") {
      if (s.sendError) { const e = s.sendError; s.sendError = null; return fail(e.status, e.error, e.message); }
      const c = s.convs.find((x) => x.id === body.conversation_id);
      if (Array.from(body.message).length > 600) return fail(400, "too_long", "Too long.");
      const hit = opts.faq && !opts.faqError && FAQ.find((f) => [f.question, ...f.alternates].some((q) => norm(q) === norm(body.message)));
      if (hit) {
        s.msgs[c.id].push({ role: "student", content: body.message, at: "2027-01-27T15:05:00.000Z" }, { role: "staff", source: "faq", section: hit.section, content: hit.answer, at: "2027-01-27T15:05:01.000Z" });
        return { status: 200, json: { reply: hit.answer, source: "faq", section: hit.section, student_messages: c.student_messages, today: s.today } };
      }
      if (opts.personaLimit && c.bot === BOT && (s.personaUsed || 0) >= opts.personaLimit) return fail(429, "persona_day_limit", "You've asked Jillian 30 questions today. Saved answers still work, and the limit resets at midnight. For anything urgent, email Professor Goodwin. If you're in crisis, call CAPS at 203-932-7333, or 911 in an emergency.");
      if (opts.personaLimit && c.bot === BOT) s.personaUsed = (s.personaUsed || 0) + 1;
      const reply = "Good question. What does the problem tell you about how this cost behaves when volume changes?";
      s.msgs[c.id].push({ role: "student", content: body.message, at: "2027-01-27T15:05:00.000Z" }, { role: "staff", content: reply, at: "2027-01-27T15:05:05.000Z" });
      s.logs.push({ kind: "model_turn", bot: c.bot, course: c.course });
      c.student_messages++; s.today++;
      return { status: 200, json: { reply, student_messages: c.student_messages, today: s.today, ...(opts.personaLimit ? { persona_used: s.personaUsed } : {}) } };
    }
    if (body.action === "transcript") {
      const c = s.convs.find((x) => x.id === body.conversation_id);
      const { course: _c, ...pub } = c;
      return { status: 200, json: { conversation: pub, messages: s.msgs[c.id] } };
    }
    return fail(400, "bad_action", "Bad action.");
  };
  return s;
}

const tick = () => new Promise((r) => setTimeout(r, 0));
export async function settle(n = 8) { for (let i = 0; i < n; i++) await tick(); }

// signedIn: whether getSession returns a user.
export async function loadPage(server, { query = "?course=" + COURSE, signedIn = true } = {}) {
  let html = readFileSync(join(MA, "tutor", "index.html"), "utf8");
  const js = readFileSync(join(MA, "tutor", "tutor.js"), "utf8");
  html = html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "").replace(/<link\b[^>]*>/gi, "");
  const dom = new JSDOM(html, { url: "https://rgoodwi3.github.io/interacctive/ma/tutor/" + query, runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window;
  const downloads = [];
  w.URL.createObjectURL = (blob) => { downloads.push(blob); return "blob:mock/" + downloads.length; };
  w.URL.revokeObjectURL = () => {};
  w.HTMLAnchorElement.prototype.click = function () { downloads.lastName = this.download; };
  // The mocked fetch: the only way a request leaves the page.
  w.fetch = async (url, init) => {
    const r = server.handle(JSON.parse(init.body));
    return { ok: r.status < 400, status: r.status, json: async () => r.json };
  };
  const user = { id: "u1", email: "student@example.edu" };
  w.supabase = {
    createClient: () => ({
      auth: {
        getSession: async () => ({ data: { session: signedIn ? { user } : null } }),
        signInWithOtp: async () => ({ error: null }),
        verifyOtp: async () => ({ data: { user }, error: null }),
        signOut: async () => ({}),
      },
      functions: {
        invoke: async (name, { body }) => {
          const res = await w.fetch("https://example.supabase.co/functions/v1/" + name, { method: "POST", body: JSON.stringify(body) });
          if (res.ok) return { data: await res.json(), error: null };
          return { data: null, error: { context: { status: res.status, json: res.json } } };
        },
      },
    }),
  };
  if (w.document.readyState !== "complete") await new Promise((r) => w.addEventListener("load", r, { once: true }));
  w.eval(js);
  await settle();
  return { dom, w, d: w.document, downloads };
}

export function type(w, el, text) { el.value = text; el.dispatchEvent(new w.Event("input", { bubbles: true })); }
export function enter(w, el, shift = false) { el.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Enter", shiftKey: shift, bubbles: true, cancelable: true })); }

// Clicks "Start chat" if the inline confirmation is showing (no-op otherwise).
export async function yes(d) { const c = d.getElementById("confirm"); if (c && !c.hidden) { d.getElementById("confirmYes").click(); await settle(); } }
