import { test } from "node:test";
import assert from "node:assert/strict";
import { makeServer, loadPage, settle, type, enter, yes, COURSE, OTHER, CANVAS, BOT, NORA, LOCK_TEXT } from "./tutor-harness.mjs";

const sends = (s) => s.calls.filter((c) => c.action === "send");
const starts = (s) => s.calls.filter((c) => c.action === "start");

test("directory asks for the tutor group; the page shows Jillian's tutoring desk", async () => {
  const s = makeServer();
  const { d } = await loadPage(s);
  assert.deepEqual(s.calls[0], { action: "directory", course_id: COURSE, canvas_course_id: CANVAS, group: "tutor" });
  assert.equal(d.getElementById("app").hidden, false);
  assert.equal(d.getElementById("alert").hidden, true);
  assert.equal(d.querySelector("h1").textContent, "Ask Jillian: Tutoring");
  assert.match(d.querySelector(".tu-who").textContent, /^Jillian D’Orr, Senior Managerial Accountant, Problem Solvers Inc\.$/);
  assert.equal(d.getElementById("avatar").getAttribute("alt"), "", "decorative: the name is printed beside it");
  assert.equal(d.getElementById("avatar").getAttribute("src"), "jillian-dorr-240.png");
  assert.equal(d.body.classList.contains("ignore-color-scheme"), true);
  assert.equal(d.getElementById("download").disabled, true, "no transcript before a conversation exists");
  assert.equal(starts(s).length, 0, "no empty conversation is created on load");
  assert.match(d.getElementById("usage").textContent, /^Messages today: 3 of 120\.$/);
});

test("Enter starts a conversation with jillian-dorr-1102 tagged TUTOR, sends, and announces the reply", async () => {
  const s = makeServer();
  const { w, d } = await loadPage(s);
  const msg = d.getElementById("msg");
  type(w, msg, "What is a fixed cost?");
  enter(w, msg, true);   // Shift+Enter: new line, no send
  await settle(); await yes(d);
  assert.equal(sends(s).length, 0);
  enter(w, msg);
  await settle(); await yes(d);
  assert.equal(starts(s).length, 1);
  assert.deepEqual(starts(s)[0], { action: "start", course_id: COURSE, canvas_course_id: CANVAS, bot: BOT, assignment: "TUTOR" });
  assert.equal(sends(s).length, 1);
  assert.equal(sends(s)[0].message, "What is a fixed cost?");
  assert.deepEqual(Object.keys(sends(s)[0]).sort(), ["action", "conversation_id", "message"], "send carries no name, email or history");
  assert.equal(d.getElementById("announce").textContent, "Jillian D’Orr says: Good question. What does the problem tell you about how this cost behaves when volume changes?");
  assert.equal(d.getElementById("log").getAttribute("aria-live"), "off");
  assert.equal(d.getElementById("log").querySelectorAll(".sc-msg").length, 2);
  assert.equal(msg.value, "");
  assert.match(d.getElementById("usage").textContent, /^Messages today: 4 of 120\. This conversation: 1 of 30\.$/);
  assert.equal(d.getElementById("past").querySelectorAll("button").length, 1);
  // A second question reuses the conversation.
  type(w, msg, "And a quiz?"); enter(w, msg); await settle(); await yes(d);
  assert.equal(starts(s).length, 1);
  assert.equal(sends(s).length, 2);
  assert.equal(sends(s)[1].conversation_id, starts(s).length && s.convs[0].id);
});

test("600-character limit: the counter flags 601 and nothing is sent", async () => {
  const s = makeServer();
  const { w, d } = await loadPage(s);
  const msg = d.getElementById("msg");
  assert.equal(msg.getAttribute("maxlength"), "600");
  type(w, msg, "x".repeat(601));
  assert.equal(d.getElementById("msgCount").textContent, "601 of 600 characters");
  assert.equal(d.getElementById("msgCount").classList.contains("over"), true);
  enter(w, msg); await settle(); await yes(d);
  assert.equal(starts(s).length + sends(s).length, 0);
  assert.match(d.getElementById("alert").textContent, /600 characters or fewer/);
  type(w, msg, "é".repeat(600));   // counted in characters, not bytes
  enter(w, msg); await settle(); await yes(d);
  assert.equal(sends(s).length, 1);
});

test("starter buttons fill the box and send", async () => {
  const s = makeServer();
  const { d } = await loadPage(s);
  const btns = [...d.querySelectorAll("#starters button")];
  assert.ok(btns.length >= 3 && btns.length <= 4);
  btns[0].click(); await settle(); await yes(d);
  assert.equal(starts(s)[0].bot, BOT);
  assert.equal(sends(s)[0].message, btns[0].dataset.q);
  assert.equal(btns[0].textContent, btns[0].dataset.q);
});

test("transcript download is plain text from the server's copy", async () => {
  const s = makeServer();
  const { w, d, downloads } = await loadPage(s);
  type(w, d.getElementById("msg"), "Can I use AI in this course?"); enter(w, d.getElementById("msg")); await settle(); await yes(d);
  assert.equal(d.getElementById("download").disabled, false);
  d.getElementById("download").click(); await settle(); await yes(d);
  assert.equal(downloads.length, 1);
  const text = await new Promise((r) => { const fr = new w.FileReader(); fr.onload = () => r(fr.result); fr.readAsText(downloads[0]); });
  assert.match(text, /^Problem Solvers tutoring desk \(simulation\)\r\nACCT 1102 · Introduction to Managerial Accounting\r\n/);
  assert.match(text, /Tutor: Jillian D’Orr, Senior Managerial Accountant/);
  assert.match(text, /Student: student@example\.edu/);
  assert.match(text, /Conversation ID: 00000001-aaaa-4bbb-8ccc-dddddddddddd \(card 1\.0\)/);
  assert.match(text, /Your textbook and Professor Goodwin are the final word\./);
  assert.match(text, /\] You: Can I use AI in this course\?/);
  assert.match(text, /\] Jillian D’Orr: Good question/);
  assert.match(downloads.lastName, /^problem-solvers-tutor-jillian-dorr-1102-2027-01-27-00000001\.txt$/);
});

test("not switched on: message shown, sending and starters disabled, nothing started", async () => {
  for (const opts of [{ ready: false }, { botAvailable: false }]) {
    const s = makeServer(opts);
    const { w, d } = await loadPage(s);
    assert.match(d.getElementById("alert").textContent, /tutoring desk isn't switched on yet/);
    assert.equal(d.getElementById("send").disabled, true);
    assert.equal(d.getElementById("msg").disabled, true);
    assert.ok([...d.querySelectorAll("#starters button")].every((b) => b.disabled));
    d.querySelector("#starters button").click();
    type(w, d.getElementById("msg"), "Hello"); enter(w, d.getElementById("msg")); await settle(); await yes(d);
    assert.equal(starts(s).length + sends(s).length, 0);
    assert.ok(!d.querySelector(".tu-help").closest("[hidden]") && /203-932-7333/.test(d.querySelector(".tu-help").textContent));
  }
});

test("an old server that ignores group and course: only jillian-dorr-1102 and her conversations are used", async () => {
  const s = makeServer({ includeAll: true });
  s.convs.push({ id: "11111111-aaaa-4bbb-8ccc-dddddddddddd", bot: "staff-a", name: "Staff A", title: "Interview persona", assignment: null, started_at: "2027-01-26T15:00:00Z", student_messages: 2, course: "other" });
  // The other course's help desk uses the same HR tag: it must not show here either.
  s.convs.push({ id: "22222222-aaaa-4bbb-8ccc-dddddddddddd", bot: "nora-feldman", name: "Nora Feldman", title: "Other HR persona", assignment: "TUTOR", started_at: "2027-01-26T16:00:00Z", student_messages: 1, course: "other" });
  const { d } = await loadPage(s);
  assert.equal(d.getElementById("past").children.length, 0);
  assert.equal(d.getElementById("pastNone").hidden, false);
});

test("errors: server limit message shown and the question kept; card change starts fresh; expired sign-in", async () => {
  const s = makeServer();
  const { w, d } = await loadPage(s);
  const msg = d.getElementById("msg");
  type(w, msg, "First"); enter(w, msg); await settle(); await yes(d);
  s.sendError = { status: 429, error: "day_limit", message: "You've reached today's limit of 120 messages. It resets at midnight." };
  type(w, msg, "Second"); enter(w, msg); await settle(); await yes(d);
  assert.equal(d.getElementById("alert").textContent, "You've reached today's limit of 120 messages. It resets at midnight.");
  assert.equal(msg.value, "Second");
  assert.equal(d.getElementById("log").querySelectorAll(".sc-msg").length, 2, "the failed question is removed from the log");
  s.sendError = { status: 409, error: "card_changed", message: "Nora's instructions were updated." };
  enter(w, msg); await settle(); await yes(d);
  assert.match(d.getElementById("alert").textContent, /updated\. Press Send again to start a new conversation\./);
  enter(w, msg); await settle(); await yes(d);
  assert.equal(starts(s).length, 2);
  s.sendError = { status: 401, error: "x", message: "x" };
  type(w, msg, "Third"); enter(w, msg); await settle(); await yes(d);
  assert.equal(d.getElementById("signin").hidden, false);
  assert.match(d.getElementById("alert").textContent, /sign-in has expired/);
  assert.ok(!d.querySelector(".tu-help").closest("[hidden]"), "crisis info visible on the sign-in screen too");
});

test("no course in the link: clear message, no calls", async () => {
  const s = makeServer();
  const { d } = await loadPage(s, { query: "" });
  assert.match(d.getElementById("alert").textContent, /Open the tutoring desk from the link in Canvas/);
  assert.equal(s.calls.length, 0);
});

test("signed out: sign-in form, then the code signs in and loads the help desk", async () => {
  const s = makeServer();
  const { w, d } = await loadPage(s, { signedIn: false });
  assert.equal(d.getElementById("signin").hidden, false);
  assert.equal(d.activeElement.id, "email");
  d.getElementById("email").value = "student@example.edu";
  d.getElementById("emailForm").requestSubmit(); await settle(); await yes(d);
  d.getElementById("code").value = "123456";
  d.getElementById("codeForm").requestSubmit(); await settle(); await yes(d);
  assert.equal(d.getElementById("app").hidden, false);
  assert.equal(d.activeElement.id, "msg");
});

test("accessibility: one H1, headings in order, every control labelled, live regions", async () => {
  const s = makeServer();
  const { w, d } = await loadPage(s);
  type(w, d.getElementById("msg"), "How does attendance work in this course?"); enter(w, d.getElementById("msg")); await settle(); await yes(d);
  const hs = [...d.querySelectorAll("h1,h2,h3,h4,h5,h6")];
  assert.equal(hs.filter((h) => h.tagName === "H1").length, 1);
  assert.equal(hs[0].tagName, "H1");
  let prev = 1;
  for (const h of hs) { const lv = +h.tagName[1]; assert.ok(lv <= prev + 1, "heading skips a level: " + h.textContent); prev = lv; }
  for (const b of d.querySelectorAll("button")) assert.ok((b.getAttribute("aria-label") || b.textContent).trim(), "button without a name");
  for (const f of d.querySelectorAll("input,textarea,select")) assert.ok(d.querySelector('label[for="' + f.id + '"]') || f.getAttribute("aria-label"), "unlabelled field " + f.id);
  assert.equal(d.getElementById("status").getAttribute("role"), "status");
  assert.equal(d.getElementById("alert").getAttribute("role"), "alert");
  assert.equal(d.getElementById("announce").getAttribute("aria-live"), "polite");
  assert.equal(d.documentElement.getAttribute("lang"), "en");
  for (const img of d.querySelectorAll("img")) assert.ok(img.hasAttribute("alt"));
  assert.ok(d.querySelector("a.skip[href='#main']") && d.getElementById("main"));
  // The simulation and privacy notes are visible text.
  const sim = d.querySelector(".sc-sim").textContent;
  assert.match(sim, /This is a simulation/);
  assert.match(sim, /fictional Problem Solvers employee/);
  assert.equal(sim.match(/Jillian is optional\.[^\n]*/)[0].trim(), "Jillian is optional. Use her to understand ideas, never to do graded work. Don't use her during the midterm or final exam, module quizzes, graded lab attempts, Primer checks or exit tickets. She is switched off during the midterm and final.");
  assert.doesNotMatch(d.body.textContent, /Pre-Class/i, "the syllabus now says Primers");
  assert.match(sim, /saved to your class account, and Professor Goodwin can read them/);
  assert.match(sim, /Anthropic\) without your name or email/);
  assert.match(sim, /Don't share health or personal details here/);
  assert.match(sim, /anything you type goes with them/);
  // Crisis and support information is always on the page, in every state.
  const help = d.querySelector(".tu-help");
  assert.equal(help.getAttribute("role"), "note");
  assert.match(help.textContent, /No one reads this chat as it happens\./);
  assert.equal(help.querySelector("h2").textContent, "Need help now?");
  assert.equal(help.querySelector("p").textContent, "No one reads this chat as it happens. If you're in crisis, call Counseling & Psychological Services (CAPS) at 203-932-7333, including after hours; CAPS offers 24/7 crisis support. In an emergency, call University Police at 203-932-7070 or 911.");
  assert.deepEqual([...help.querySelectorAll("a")].map((a) => a.getAttribute("href")), ["tel:+12039327333", "tel:+12039327070", "tel:911"]);
  assert.ok(!help.closest("[hidden]"));
  assert.doesNotMatch(d.querySelector(".sc-foot").textContent, /time limit/);
  const intro = [...d.querySelectorAll(".tu-intro")].map((p) => p.textContent).join(" ");
  assert.match(intro, /asking questions and giving hints, not answers.*won't work problems or check answers, even practice ones/s);
  assert.match(intro, /policies are for Nora Feldman’s HR help desk/);
});

const faqs = (s) => s.calls.filter((c) => c.action === "faq");

test("saved answers: a starter with a saved answer opens a conversation, then calls faq inside it (no model call)", async () => {
  const s = makeServer({ faq: true });
  const { w, d, downloads } = await loadPage(s);
  assert.match(d.getElementById("startHint").textContent, /saved answer, or type/);
  const help = d.querySelector('#starterList button[data-q="How do you help, and can you check my answers?"]');
  assert.equal(help.dataset.faq, "saved-help");
  assert.equal(d.querySelector('#starterList button[data-q="I\'m stuck on break-even. Where do I start?"]').dataset.faq, undefined, "no saved answer: asks Jillian");
  const more = [...d.querySelectorAll("#faqList button")];
  assert.deepEqual(more.map((b) => b.dataset.faq), ["saved-who"]);
  // No conversation open: confirm first; Cancel starts nothing and returns focus to the button.
  help.click(); await settle();
  assert.equal(d.getElementById("confirm").hidden, false);
  d.getElementById("confirmNo").click(); await settle();
  assert.equal(starts(s).length + faqs(s).length, 0);
  assert.equal(d.activeElement, help);
  // Start chat: one conversation, then the saved answer is stored in it.
  help.click(); await settle(); await yes(d); await settle();
  assert.equal(starts(s).length, 1);
  assert.deepEqual(faqs(s)[0], { action: "faq", course_id: COURSE, canvas_course_id: CANVAS, bot: BOT, id: "saved-help", conversation_id: s.convs[0].id });
  assert.equal(sends(s).length, 0, "no model call");
  const reply = d.querySelector("#log .sc-msg.faq");
  assert.match(reply.querySelector("h3").textContent, /^Jillian D’Orr, saved answer, /);
  assert.equal(reply.querySelector(".tu-src"), null, "tutor saved answers have no syllabus section");
  assert.equal(d.getElementById("announce").textContent, "Saved answer: Saved: I help by asking questions. What topic are you working on?");
  assert.match(d.getElementById("usage").textContent, /3 of 120\. This conversation: 0 of 30\./, "saved answers don't count against model limits");
  // The student's reply goes to the same conversation, which already holds the saved answer.
  type(w, d.getElementById("msg"), "Cost behavior"); enter(w, d.getElementById("msg")); await settle(); await yes(d);
  assert.equal(starts(s).length, 1);
  assert.equal(sends(s)[0].conversation_id, s.convs[0].id);
  assert.equal(s.msgs[s.convs[0].id][1].source, "faq", "the saved answer is in the conversation before the reply");
  // A second saved answer in the open conversation needs no confirmation.
  more[0].click(); await settle();
  assert.equal(d.getElementById("confirm").hidden, true);
  assert.equal(starts(s).length, 1); assert.equal(faqs(s).length, 2);
  d.getElementById("download").click(); await settle();
  const text = await new Promise((r) => { const fr = new w.FileReader(); fr.onload = () => r(fr.result); fr.readAsText(downloads[0]); });
  assert.match(text, /\] Jillian D’Orr \(saved answer\): Saved: I help by asking questions/);
  d.querySelector("#past button").click(); await settle();
  assert.equal(d.querySelectorAll("#log .sc-msg.faq").length, 2);
});

test("saved answers: a typed question the server matches comes back labelled as saved", async () => {
  const s = makeServer({ faq: true });
  const { w, d } = await loadPage(s);
  type(w, d.getElementById("msg"), "can you check my work"); enter(w, d.getElementById("msg")); await settle(); await yes(d);
  assert.equal(sends(s).length, 1);
  assert.equal(d.querySelectorAll("#log .sc-msg.faq").length, 1);
  assert.match(d.getElementById("announce").textContent, /^Saved answer: /);
});

test("fallback: no saved-answer list means starters ask Jillian", async () => {
  const s = makeServer();
  const { d } = await loadPage(s);
  assert.equal(d.getElementById("faqList").hidden, true);
  assert.ok([...d.querySelectorAll("#starterList button")].every((b) => !b.dataset.faq));
  d.querySelector("#starterList button").click(); await settle(); await yes(d);
  assert.equal(faqs(s).length, 0);
  assert.equal(sends(s).length, 1);
});

test("fallback: faq action unavailable or stale sends the question to Jillian instead", async () => {
  for (const [err, turnsOff] of [[{ status: 400, error: "bad_action", message: "Unknown action." }, true], [{ status: 409, error: "faq_stale", message: "Out of date." }, false]]) {
    const s = makeServer({ faq: true, faqError: err });
    const { d } = await loadPage(s);
    d.querySelector('#starterList button[data-faq="saved-help"]').click(); await settle(); await yes(d); await settle(12); await yes(d);
    assert.equal(faqs(s).length, 1);
    assert.equal(sends(s).length, 1);
    assert.equal(starts(s).length, 1, "the fallback reuses the conversation opened for the saved answer");
    assert.equal(sends(s)[0].message, "How do you help, and can you check my answers?");
    assert.equal(d.getElementById("alert").hidden, true, "no error shown");
    assert.equal(d.querySelectorAll("#log .sc-msg").length, 2, "one question, one reply from Jillian");
    assert.equal(d.querySelector("#log .sc-msg.faq"), null);
    assert.equal(d.getElementById("faqList").hidden, turnsOff);
  }
});

test("saved answers: a limit error from faq is shown, not hidden behind a fallback", async () => {
  const s = makeServer({ faq: true, faqError: { status: 429, error: "rate_limited", message: "Too many questions in a minute. Try again in a minute." } });
  const { d } = await loadPage(s);
  d.querySelector('#starterList button[data-faq="saved-help"]').click(); await settle(); await yes(d);
  assert.equal(sends(s).length, 0);
  assert.equal(d.getElementById("alert").textContent, "Too many questions in a minute. Try again in a minute.");
});

test("confirmation: Send with no conversation asks first; Cancel and Escape start nothing and return focus", async () => {
  const s = makeServer();
  const { w, d } = await loadPage(s);
  const msg = d.getElementById("msg"), conf = d.getElementById("confirm");
  type(w, msg, "When is Exam 1?"); enter(w, msg); await settle();
  assert.equal(conf.hidden, false);
  assert.equal(d.getElementById("confirmH").textContent, "Start a new chat with Jillian D’Orr, Senior Managerial Accountant?");
  assert.match(d.getElementById("confirmP").textContent, /new saved conversation.*download its transcript/);
  assert.equal(d.activeElement.id, "confirmH");
  assert.equal(conf.getAttribute("role"), "group");
  assert.equal(starts(s).length + sends(s).length, 0, "nothing starts before Start chat");
  d.getElementById("confirmNo").click(); await settle();
  assert.equal(conf.hidden, true); assert.equal(d.activeElement.id, "msg"); assert.equal(starts(s).length, 0);
  assert.equal(msg.value, "When is Exam 1?", "the question is kept");
  enter(w, msg); await settle();
  conf.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await settle();
  assert.equal(conf.hidden, true); assert.equal(d.activeElement.id, "msg"); assert.equal(starts(s).length, 0);
  // A starter without a saved answer: Cancel returns focus to that button.
  const b = d.querySelector('#starterList button:not([data-faq])'); b.click(); await settle();
  assert.equal(conf.hidden, false); d.getElementById("confirmNo").click();
  assert.equal(d.activeElement, b);
  // Start chat starts and sends.
  type(w, msg, "When is Exam 1?"); enter(w, msg); await settle();
  d.getElementById("confirmYes").click(); await settle();
  assert.equal(starts(s).length, 1); assert.equal(sends(s).length, 1);
  // Further questions in the open conversation need no confirmation.
  type(w, msg, "And Exam 2?"); enter(w, msg); await settle();
  assert.equal(conf.hidden, true); assert.equal(sends(s).length, 2);
  // New conversation asks too; Start chat creates an empty conversation and focuses the box.
  d.getElementById("restart").click(); await settle();
  assert.equal(conf.hidden, false); assert.equal(d.activeElement.id, "confirmH");
  conf.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  assert.equal(d.activeElement.id, "restart"); assert.equal(starts(s).length, 1);
  d.getElementById("restart").click(); d.getElementById("confirmYes").click(); await settle();
  assert.equal(starts(s).length, 2); assert.equal(d.activeElement.id, "msg");
  assert.equal(d.getElementById("chatH").textContent, "Conversation with Jillian D’Orr");
});

test("Jillian's daily limit: usage line, 429 persona_day_limit message, saved answers still work", async () => {
  const s = makeServer({ faq: true, personaLimit: 30 });
  s.personaUsed = 28;
  const { w, d } = await loadPage(s);
  const nu = d.getElementById("personaUsage"), msg = d.getElementById("msg");
  assert.equal(nu.hidden, false);
  assert.equal(nu.textContent, "Questions to Jillian today: 28 of 30.");
  type(w, msg, "Is the final cumulative?"); enter(w, msg); await settle(); await yes(d);
  assert.equal(nu.textContent, "Questions to Jillian today: 29 of 30.");
  type(w, msg, "Is Exam 1 open book?"); enter(w, msg); await settle();
  assert.equal(nu.textContent, "Questions to Jillian today: 30 of 30.");
  type(w, msg, "When is Exam 2?"); enter(w, msg); await settle();
  assert.equal(d.getElementById("alert").textContent, "You've asked Jillian 30 questions today. Saved answers still work, and the limit resets at midnight. For anything urgent, email Professor Goodwin. If you're in crisis, call CAPS at 203-932-7333, or 911 in an emergency.");
  assert.equal(msg.value, "When is Exam 2?", "the question is kept");
  assert.equal(d.querySelectorAll("#log .sc-msg").length, 4, "the refused question is not left in the log");
  assert.equal(d.getElementById("send").disabled, false);
  // Saved answers keep working.
  const before = s.calls.filter((c) => c.action === "faq").length;
  d.querySelector('#starterList button[data-faq="saved-help"]').click(); await settle();
  assert.equal(s.calls.filter((c) => c.action === "faq").length, before + 1);
  assert.equal(d.querySelectorAll("#log .sc-msg.faq").length, 1);
  assert.equal(nu.textContent, "Questions to Jillian today: 30 of 30.");
});

test("Jillian's daily limit: the line is hidden when the server doesn't send it", async () => {
  const s = makeServer();
  const { d } = await loadPage(s);
  assert.equal(d.getElementById("personaUsage").hidden, true);
});

// ---------- ACCT 1102 additions ----------

test("the four starter questions, word for word, in order", async () => {
  const s = makeServer();
  const { d } = await loadPage(s);
  const btns = [...d.querySelectorAll("#starterList button")];
  assert.deepEqual(btns.map((b) => b.dataset.q), [
    "How do you help, and can you check my answers?",
    "What's the difference between a product cost and a period cost?",
    "I'm stuck on break-even. Where do I start?",
    "Can you quiz me on cost behavior?",
  ]);
  assert.ok(btns.every((b) => b.textContent === b.dataset.q));
});

test("header: name and title printed beside a decorative avatar; ACCT 1102 eyebrow and page title", async () => {
  const s = makeServer();
  const { d } = await loadPage(s);
  const img = d.getElementById("avatar");
  assert.equal(img.getAttribute("alt"), "");
  assert.equal(img.closest(".tu-headrow").querySelector(".tu-who b").textContent, "Jillian D’Orr");
  assert.equal(d.querySelector(".eyebrow").textContent, "University of New Haven · ACCT 1102 · Introduction to Managerial Accounting");
  assert.equal(d.title, "Ask Jillian: Tutoring · ACCT 1102");
  assert.match(d.querySelector(".sc-foot").textContent, /^Problem Solvers Inc\. and its people are fictional\./);
});

test("course scope: every class request carries the class id and Canvas course 46803; send carries neither", async () => {
  const s = makeServer({ faq: true });
  const { w, d } = await loadPage(s);
  d.querySelector('#starterList button[data-faq="saved-help"]').click(); await settle(); await yes(d); await settle();
  type(w, d.getElementById("msg"), "What is a fixed cost?"); enter(w, d.getElementById("msg")); await settle(); await yes(d);
  for (const c of s.calls.filter((x) => ["directory", "start", "faq"].includes(x.action))) {
    assert.equal(c.course_id, COURSE, c.action);
    assert.equal(c.canvas_course_id, "46803", c.action);
  }
  for (const c of s.calls.filter((x) => ["start", "faq"].includes(x.action))) assert.equal(c.bot, BOT, c.action);
  assert.deepEqual(Object.keys(sends(s)[0]).sort(), ["action", "conversation_id", "message"]);
  // The mock server logged both the saved-answer view and the model turn with the course.
  assert.deepEqual(s.logs.map((l) => l.course), ["46803", "46803"]);
});

test("course scope: a class from another course gets no tutoring desk", async () => {
  const s = makeServer({ faq: true });
  const { w, d } = await loadPage(s, { query: "?course=" + OTHER });
  assert.match(d.getElementById("alert").textContent, /isn't available for this class/);
  assert.equal(d.getElementById("send").disabled, true);
  assert.ok([...d.querySelectorAll("#starters button")].every((b) => b.disabled));
  assert.equal(d.getElementById("faqList").hidden, true, "no saved answers from another course");
  type(w, d.getElementById("msg"), "Hello"); enter(w, d.getElementById("msg")); await settle(); await yes(d);
  assert.equal(starts(s).length + sends(s).length + faqs(s).length, 0);
  assert.doesNotMatch(d.body.textContent, /Other HR persona/);
  assert.ok(!d.querySelector(".tu-help").closest("[hidden]"), "crisis info still visible");
});

test("course scope: the server's out-of-scope refusal is shown and nothing is left in the log", async () => {
  const s = makeServer();
  const { w, d } = await loadPage(s);
  const real = s.handle;
  s.handle = (body) => (body.action === "start" ? (s.calls.push(body), { status: 403, json: { error: "persona_out_of_scope", message: "This help desk isn't part of your class. Open it from the link in your Canvas course." } }) : real(body));
  type(w, d.getElementById("msg"), "When is the midterm?"); enter(w, d.getElementById("msg")); await settle(); await yes(d);
  assert.equal(d.getElementById("alert").textContent, "This help desk isn't part of your class. Open it from the link in your Canvas course.");
  assert.equal(sends(s).length, 0);
  assert.equal(d.getElementById("log").hidden, true);
  assert.equal(d.getElementById("msg").value, "When is the midterm?");
});

test("an old server that returns every persona: the page still picks only jillian-dorr-1102, never Nora", async () => {
  const s = makeServer({ includeAll: true });
  const { d } = await loadPage(s);
  assert.equal(d.getElementById("send").disabled, false);
  d.querySelector("#starterList button").click(); await settle(); await yes(d);
  assert.equal(starts(s)[0].bot, BOT);
  assert.notEqual(starts(s)[0].bot, NORA);
});

// ---------- tutor additions: exam lock and the HR link ----------

test("exam lock from the directory: everything off, the server's message shown, crisis info still visible", async () => {
  const s = makeServer({ faq: true, locked: true });
  s.convs.push({ id: "33333333-aaaa-4bbb-8ccc-dddddddddddd", bot: BOT, name: "Jillian D\u2019Orr", title: "Senior Managerial Accountant", assignment: "TUTOR", started_at: "2027-03-01T15:00:00Z", student_messages: 2, card_version: "1.0", course: "46803" });
  const { w, d } = await loadPage(s);
  assert.equal(d.getElementById("alert").textContent, LOCK_TEXT);
  assert.equal(d.getElementById("send").disabled, true);
  assert.equal(d.getElementById("msg").disabled, true);
  assert.equal(d.getElementById("restart").disabled, true);
  assert.ok([...d.querySelectorAll("#starters button")].every((b) => b.disabled), "saved answers are off too");
  assert.ok([...d.querySelectorAll("#past button")].every((b) => b.disabled), "past conversations can't be opened");
  d.querySelector("#past button").click();
  d.querySelector("#starters button").click();
  type(w, d.getElementById("msg"), "What is a fixed cost?"); enter(w, d.getElementById("msg")); await settle(); await yes(d);
  assert.equal(s.calls.filter((c) => c.action !== "directory").length, 0, "nothing but the directory is called");
  assert.ok(!d.querySelector(".tu-help").closest("[hidden]") && /203-932-7333/.test(d.querySelector(".tu-help").textContent));
});

test("exam lock mid-conversation: a 423 on send switches everything off, keeps the question, leaves nothing in the log", async () => {
  const s = makeServer({ faq: true });
  const { w, d } = await loadPage(s);
  const msg = d.getElementById("msg");
  type(w, msg, "What is a fixed cost?"); enter(w, msg); await settle(); await yes(d);
  assert.equal(d.querySelectorAll("#log .sc-msg").length, 2);
  s.locked = true;
  type(w, msg, "And a variable cost?"); enter(w, msg); await settle();
  assert.equal(d.getElementById("alert").textContent, LOCK_TEXT);
  assert.equal(d.querySelectorAll("#log .sc-msg").length, 2, "the refused question is not left in the log");
  assert.equal(msg.value, "And a variable cost?");
  assert.equal(d.getElementById("send").disabled, true);
  assert.equal(d.getElementById("download").disabled, true);
  assert.ok([...d.querySelectorAll("#starters button")].every((b) => b.disabled));
});

test("exam lock on a saved answer: a 423 from faq is shown and switches everything off (no fallback to the model)", async () => {
  const s = makeServer({ faq: true });
  const { d } = await loadPage(s);
  s.locked = true;
  d.querySelector('#starterList button[data-faq="saved-help"]').click(); await settle(); await yes(d);
  assert.match(d.getElementById("alert").textContent, /away during the midterm exam/);
  assert.equal(s.calls.filter((c) => c.action === "send" || c.action === "faq").length, 0, "the refused start stops it there");
  assert.equal(d.getElementById("send").disabled, true);
});

test("the HR help desk link keeps the class id; policy questions point to Nora", async () => {
  const s = makeServer();
  const { d } = await loadPage(s);
  const a = d.getElementById("hrLink");
  assert.equal(a.getAttribute("href"), "../hr/?course=" + COURSE);
  assert.equal(a.textContent, "Nora Feldman’s HR help desk");
});

test("the page names no answer-giving: no 'check your answers' promise, and the label invites the student's thinking", async () => {
  const s = makeServer();
  const { d } = await loadPage(s);
  assert.equal(d.querySelector('label[for="msg"]').textContent, "Your question or your thinking so far");
  assert.doesNotMatch(d.body.textContent, /\bwill check your (answers|work)\b/i);
});

test("exam lock on start and on opening a past conversation: 423 shown, everything off, focus on the message", async () => {
  const s = makeServer({ faq: true });
  s.convs.push({ id: "44444444-aaaa-4bbb-8ccc-dddddddddddd", bot: BOT, name: "Jillian D\u2019Orr", title: "Senior Managerial Accountant", assignment: "TUTOR", started_at: "2027-03-01T15:00:00Z", student_messages: 1, card_version: "1.0", course: "46803" });
  s.msgs["44444444-aaaa-4bbb-8ccc-dddddddddddd"] = [];
  let r = await loadPage(s);
  s.locked = true;
  type(r.w, r.d.getElementById("msg"), "What is a fixed cost?"); enter(r.w, r.d.getElementById("msg")); await settle(); await yes(r.d);
  assert.equal(r.d.getElementById("alert").textContent, LOCK_TEXT);
  assert.equal(r.d.activeElement.id, "alert");
  assert.equal(sends(s).length, 0);
  assert.equal(r.d.getElementById("send").disabled, true);
  s.locked = false;
  r = await loadPage(s);
  s.locked = true;
  r.d.querySelector("#past button").click(); await settle();
  assert.equal(r.d.getElementById("alert").textContent, LOCK_TEXT);
  assert.ok([...r.d.querySelectorAll("#past button")].every((b) => b.disabled));
});

test("exam lock with no message from the server: the page's own lock message, not a connection error", async () => {
  const s = makeServer();
  const { w, d } = await loadPage(s);
  const real = s.handle;
  s.handle = (body) => (body.action === "start" ? (s.calls.push(body), { status: 423, json: { error: "persona_locked" } }) : real(body));
  type(w, d.getElementById("msg"), "Hi"); enter(w, d.getElementById("msg")); await settle(); await yes(d);
  assert.match(d.getElementById("alert").textContent, /^Jillian is away during the exam\./);
});
