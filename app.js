const CFG = window.APP_CONFIG || {
  url: "",
  key: "PASTE",
  school: "School",
  motto: "",
}; // values live in config.js
let sb = null;
function boot() {
  if (typeof supabase === "undefined")
    return "The Supabase library did not load. Check the internet connection, and open this page from a normal website address (not inside another app).";
  if (!/^https?:\/\//.test(CFG.url) || CFG.key.startsWith("PASTE"))
    return "Setup not finished: paste your Supabase URL and anon key into CFG near the bottom of index.html.";
  try {
    sb = supabase.createClient(CFG.url, CFG.key);
  } catch (e) {
    return "Supabase settings look wrong: " + e.message;
  }
  sb.auth.onAuthStateChange(async (ev) => {
    if (ev === "PASSWORD_RECOVERY") {
      const np = prompt("Type your new password (8 or more characters)");
      if (np && np.length >= 8) {
        const { error } = await sb.auth.updateUser({ password: np });
        alert(error ? error.message : "Password changed.");
      }
    }
  });
  return "";
}
const $ = (i) => document.getElementById(i);
const SUBJ = [
  "English Language",
  "Mathematics",
  "Basic Science",
  "Social Studies",
  "Civic Education",
  "Computer Studies",
];
let ALL = [],
  role = null,
  me = null,
  mySig = null,
  myName = "",
  PEOPLE = {},
  curMeta = null,
  curRows = [],
  padCtx = null,
  padDrawn = false;
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c],
  );
const nameOf = (id) =>
  !id
    ? ""
    : PEOPLE[id]?.full_name ||
      (PEOPLE[id]
        ? PEOPLE[id].role +
          (PEOPLE[id].role === "teacher" ? " (name not set)" : "")
        : "another staff member");
const canEditOwner = (owner) => role === "admin" || !owner || owner === me;
const sigDate = (at) => (at ? new Date(at).toLocaleDateString() : "");
const gr = (t) =>
  t >= 70
    ? ["A", "Excellent"]
    : t >= 60
      ? ["B", "Very Good"]
      : t >= 50
        ? ["C", "Good"]
        : t >= 45
          ? ["D", "Fair"]
          : t >= 40
            ? ["E", "Pass"]
            : ["F", "Fail"];
const ord = (n) => {
  if (!n) return "-";
  const s = ["th", "st", "nd", "rd"],
    v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};
const say = (id, t, ok) => {
  $(id).textContent = t;
  $(id).className = "msg" + (ok ? " ok" : "");
};
document.title = CFG.school + " Report Portal";
$("title").textContent = CFG.school;

function sheet(st, m, rs, term, sess) {
  let tot = 0;
  const body = rs
    .map((r) => {
      const t = +r.ca1 + +r.ca2 + +r.exam,
        g = gr(t);
      tot += t;
      return `<tr><td class="l">${esc(r.subject)}</td><td>${r.ca1}</td><td>${r.ca2}</td><td>${r.exam}</td><td><b>${t}</b></td><td>${g[0]}</td><td class="l">${g[1]}</td></tr>`;
    })
    .join("");
  const av = rs.length ? tot / rs.length : 0,
    g = gr(av);
  $("sheet").innerHTML =
    `<h2>${esc(CFG.school)}</h2><div class="tag">${esc(CFG.motto)}</div>
 <div class="tag"><b>Student Report Sheet</b> &ndash; ${esc(term)}, ${esc(sess)} Session</div>
 <div class="meta"><span>Name: <b>${esc(st.name)}</b></span><span>Class: <b>${esc(st.class)}</b></span>
 <span>Admission No: <b>${esc(st.admission_no)}</b></span><span>Position: <b>${ord(m.position)}</b></span>
 <span>Number in class: <b>${m.num_in_class ?? "-"}</b></span><span>Attendance: <b>${m.times_present ?? "-"} of ${m.times_opened ?? "-"}</b></span></div>
 <div class="sc"><table><thead><tr><th class="l">Subject</th><th>1st CA (20)</th><th>2nd CA (10)</th><th>Exam (70)</th><th>Total (100)</th><th>Grade</th><th class="l">Remark</th></tr></thead><tbody>${body}</tbody></table></div>
 <div class="sum"><span>Total: <b>${tot}</b></span><span>Student average: <b>${av.toFixed(1)}%</b></span><span>Class average: <b>${m.class_avg ?? "-"}%</b></span><span>Overall grade: <b>${rs.length ? g[0] : "-"}</b></span></div>
 <div class="rem"><b>Teacher's remark:</b> ${esc(m.teacher_remark)}</div><div class="rem"><b>Principal's comment:</b> ${esc(m.principal_remark)}</div>
 <div class="sig"><div>${m.teacher_signature ? `<img class="sigimg" src="${esc(m.teacher_signature)}" alt="Class teacher signature">` : ""}<div class="sl"></div>Class Teacher's Signature &amp; Date${m.teacher_signed_by ? `<div class="signame">Signed by ${esc(m.teacher_signed_name || nameOf(m.teacher_signed_by) || "Teacher")} &middot; ${sigDate(m.teacher_signed_at)}</div>` : ""}</div>
 <div>${m.principal_signature ? `<img class="sigimg" src="${esc(m.principal_signature)}" alt="Principal signature">` : ""}<div class="sl"></div>Principal's Signature &amp; Date${m.principal_signed_by ? `<div class="signame">Signed by ${esc(m.principal_signed_name || nameOf(m.principal_signed_by) || "Principal")} &middot; ${sigDate(m.principal_signed_at)}</div>` : ""}</div></div>`;
  $("shp").hidden = false;
}

async function init() {
  const {
    data: { session },
  } = await sb.auth.getSession();
  if (!session) {
    $("auth").hidden = false;
    ["parent", "staff", "shp"].forEach((i) => ($(i).hidden = true));
    $("out").hidden = true;
    return;
  }
  me = session.user.id;
  const { data: p } = await sb
    .from("profiles")
    .select("role,full_name,signature")
    .eq("id", session.user.id)
    .maybeSingle();
  if (!p) {
    $("auth").hidden = true;
    $("out").hidden = false;
    $("who").textContent = session.user.email;
    $("claim").hidden = false;
    $("parent").hidden = true;
    $("staff").hidden = true;
    return;
  }
  role = p.role;
  mySig = p.signature || null;
  myName = p.full_name || "";
  $("auth").hidden = true;
  $("out").hidden = false;
  $("who").textContent =
    (p.full_name || session.user.email) +
    (role !== "parent" ? " (" + role + ")" : "");
  $("myName").value = myName;
  refreshMySig();
  const { data: st } = await sb
    .from("students")
    .select("*")
    .order("class")
    .order("name")
    .range(0, 1999);
  ALL = st || [];
  $("claim").hidden = role !== "parent";
  if (role === "parent") {
    $("parent").hidden = false;
    $("pkid").innerHTML = ALL.map(
      (s) =>
        `<option value="${s.id}">${esc(s.name)} (${esc(s.class)})</option>`,
    ).join("");
  } else {
    $("staff").hidden = false;
    $("t2").hidden = role !== "admin";
    $("t3").hidden = role === "principal";
    $("t1").textContent =
      role === "principal" ? "Reports, comment & signatures" : "Enter scores";
    const { data: dir } = await sb.rpc("staff_directory");
    PEOPLE = Object.fromEntries((dir || []).map((x) => [x.id, x]));
    fill("");
    $("xcls").innerHTML = [...new Set(ALL.map((s) => s.class))]
      .sort()
      .map((c) => `<option>${esc(c)}</option>`)
      .join("");
    renderStudentTable();
    if (role === "admin") renderUsers();
  }
}
function refreshMySig() {
  $("mySigPrev").hidden = !mySig;
  $("mySigNone").hidden = !!mySig;
  $("mySigClear").hidden = !mySig;
  if (mySig) $("mySigPrev").src = mySig;
}
function fill(q) {
  q = q.toLowerCase();
  $("skid").innerHTML = ALL.filter(
    (s) =>
      !q ||
      s.name.toLowerCase().includes(q) ||
      s.admission_no.toLowerCase().includes(q),
  )
    .slice(0, 200)
    .map(
      (s) =>
        `<option value="${s.id}">${esc(s.name)} - ${esc(s.class)} (${esc(s.admission_no)})</option>`,
    )
    .join("");
}
function renderStudentTable() {
  const box = $("studTable");
  if (!box || role !== "admin") return;
  const q = ($("astudFind").value || "").toLowerCase();
  const rows = ALL.filter(
    (s) =>
      !q ||
      s.name.toLowerCase().includes(q) ||
      s.admission_no.toLowerCase().includes(q) ||
      s.class.toLowerCase().includes(q),
  );
  box.innerHTML = rows.length
    ? `<div class="sc"><table><thead><tr><th class="l">Name</th><th>Admission No</th><th>Class</th><th class="l">Added by</th><th></th></tr></thead><tbody>${rows
        .map(
          (s) =>
            `<tr><td class="l">${esc(s.name)}</td><td>${esc(s.admission_no)}</td><td>${esc(s.class)}</td><td class="l">${esc(nameOf(s.created_by) || "—")}</td><td><button class="g" data-edit="${s.id}">Edit</button></td></tr>`,
        )
        .join(
          "",
        )}</tbody></table></div><p style="font-size:.85rem;color:var(--mut)">${rows.length} student(s) shown.</p>`
    : '<p style="font-size:.85rem;color:var(--mut)">No students match.</p>';
  box.querySelectorAll("[data-edit]").forEach(
    (b) =>
      (b.onclick = () => {
        tabs(1);
        $("sfind").value = "";
        fill("");
        $("skid").value = b.dataset.edit;
        loadStaff();
        $("sName").focus();
        $("enter").scrollIntoView({ behavior: "smooth" });
      }),
  );
}
$("astudFind")?.addEventListener("input", renderStudentTable);
async function upsertRows(table, rows, onConflict, labelFn) {
  let saved = 0;
  const skipped = [];
  for (let i = 0; i < rows.length; i += 500) {
    const chunk = rows.slice(i, i + 500);
    const { error } = await sb.from(table).upsert(chunk, { onConflict });
    if (!error) {
      saved += chunk.length;
      continue;
    }
    for (const r of chunk) {
      const one = await sb.from(table).upsert(r, { onConflict });
      if (one.error) skipped.push(labelFn(r));
      else saved++;
    }
  }
  return { saved, skipped };
}

$("pwEye").onclick = () => {
  const p = $("pw"),
    show = p.type === "password";
  p.type = show ? "text" : "password";
  $("pwEye").textContent = show ? "Hide" : "Show";
  p.focus();
};
$("reg").onclick = async () => {
  if (!sb) return;
  const em = $("em").value.trim(),
    pw = $("pw").value;
  if (!em || pw.length < 8) {
    say("amsg", "Enter your email and a password of at least 8 characters.");
    return;
  }
  $("reg").disabled = true;
  say("amsg", "Creating your account...", true);
  const { data, error } = await sb.auth.signUp({ email: em, password: pw });
  $("reg").disabled = false;
  if (error) {
    say(
      "amsg",
      /already.*registered/i.test(error.message)
        ? "That email already has an account. Use Sign in instead, or Forgot password if you don't remember your password."
        : error.message,
    );
    return;
  }
  if (data.session) {
    say("amsg", "Account created successfully. You are now signed in.", true);
    setTimeout(init, 700);
  } else
    say(
      "amsg",
      "Account created successfully. Check your email to confirm it, then sign in here. Afterwards an admin will assign your role (teacher, principal or parent).",
      true,
    );
};
$("forgot").onclick = async () => {
  if (!sb) return;
  const em = $("em").value.trim();
  if (!em) {
    say("amsg", "Type your email first.");
    return;
  }
  const { error } = await sb.auth.resetPasswordForEmail(em, {
    redirectTo: location.href.split("#")[0],
  });
  say(
    "amsg",
    error
      ? error.message
      : "If that email has an account, a reset link has been sent.",
    !error,
  );
};
$("cgo").onclick = async () => {
  const { data, error } = await sb.rpc("claim_child", {
    p_adm: $("cadm").value.trim(),
    p_code: $("ccode").value.trim(),
  });
  if (error || data !== "ok") {
    say("cmsg", error ? error.message : data);
    return;
  }
  say("cmsg", "Child linked.", true);
  $("cadm").value = $("ccode").value = "";
  init();
};
$("go").onclick = async () => {
  if (!sb) return;
  const { error } = await sb.auth.signInWithPassword({
    email: $("em").value.trim(),
    password: $("pw").value,
  });
  if (error) say("amsg", "Wrong email or password.");
  else {
    say("amsg", "");
    init();
  }
};
$("out").onclick = async () => {
  await sb.auth.signOut();
  location.reload();
};

async function load(sid, term, sess) {
  const [m, r] = await Promise.all([
    sb
      .from("report_meta")
      .select("*")
      .eq("student_id", sid)
      .eq("term", term)
      .eq("session", sess)
      .maybeSingle(),
    sb
      .from("results")
      .select("*")
      .eq("student_id", sid)
      .eq("term", term)
      .eq("session", sess)
      .order("subject"),
  ]);
  return { m: m.data, r: r.data || [] };
}
$("pload").onclick = async () => {
  const st = ALL.find((s) => s.id === $("pkid").value);
  if (!st) return;
  const { m, r } = await load(st.id, $("pterm").value, $("psess").value.trim());
  if (!m) {
    $("shp").hidden = true;
    say("pmsg", "No published report for this term yet.");
    return;
  }
  say("pmsg", "");
  sheet(st, m, r, $("pterm").value, $("psess").value);
};
$("pprint").onclick = () => {
  if ($("shp").hidden) say("pmsg", "Tap View report first.");
  else window.print();
};

function addRow(n = "", c1 = "", c2 = "", ex = "", locked = false, owner = "") {
  const d = document.createElement("div");
  d.className = "sr";
  if (locked) d.dataset.locked = "1";
  const dis = locked ? " disabled" : "";
  d.innerHTML =
    `<input class="n" value="${esc(n)}"${dis}><input class="c1" type="number" min="0" max="20" placeholder="CA1" value="${c1}"${dis}><input class="c2" type="number" min="0" max="10" placeholder="CA2" value="${c2}"${dis}><input class="ex" type="number" min="0" max="70" placeholder="Exam" value="${ex}"${dis}>` +
    (locked
      ? `<span class="owner" style="grid-column:1/-1">Locked — uploaded by ${esc(owner || "another teacher")}. Only they or an admin can change this subject.</span>`
      : "");
  $("subs").appendChild(d);
}
const rowsNow = () =>
  [...document.querySelectorAll("#subs .sr")]
    .filter((r) => !r.dataset.locked)
    .map((r) => ({
      subject: r.querySelector(".n").value.trim(),
      c1: r.querySelector(".c1").value,
      c2: r.querySelector(".c2").value,
      exam: r.querySelector(".ex").value,
    }))
    .filter((r) => r.subject && (r.c1 !== "" || r.c2 !== "" || r.exam !== ""));
function sigBox(kind, m) {
  const isT = kind === "teacher",
    img = $(isT ? "tSigImg" : "pSigImg"),
    none = $(isT ? "tSigNone" : "pSigNone"),
    who = $(isT ? "tSigWho" : "pSigWho");
  const sig = isT ? m?.teacher_signature : m?.principal_signature,
    by = isT ? m?.teacher_signed_by : m?.principal_signed_by,
    at = isT ? m?.teacher_signed_at : m?.principal_signed_at,
    nm = isT ? m?.teacher_signed_name : m?.principal_signed_name;
  img.hidden = !sig;
  none.hidden = !!sig;
  if (sig) img.src = sig;
  who.textContent = sig
    ? `Signed by ${nm || nameOf(by) || (isT ? "Teacher" : "Principal")} on ${sigDate(at)}.`
    : "";
  const mineSigned = by && by === me;
  let canSign = false;
  if (role === "admin") canSign = true;
  else if (isT && role === "teacher")
    canSign = canEditOwner(m?.uploaded_by) && (!by || mineSigned);
  else if (!isT && role === "principal") canSign = !by || mineSigned;
  $(isT ? "tDraw" : "pDraw").disabled = !canSign;
  $(isT ? "tSaved" : "pSaved").disabled = !canSign || !mySig;
  $(isT ? "tClear" : "pClear").hidden = !(
    sig &&
    (mineSigned || role === "admin")
  );
  if (isT)
    $("tSaved").title = mySig
      ? ""
      : "Save your signature above first, then use it here.";
  else
    $("pSaved").title = mySig
      ? ""
      : "Save your signature above first, then use it here.";
}
async function loadStaff() {
  const sid = $("skid").value;
  if (!sid) return;
  const st = ALL.find((s) => s.id === sid);
  const { m, r } = await load(sid, $("sterm").value, $("ssess").value.trim());
  curMeta = m;
  curRows = r;
  const ownerM = m?.uploaded_by || null,
    canMeta = role !== "principal" && canEditOwner(ownerM),
    lockedMeta = !canMeta;
  $("sAdm").value = st?.admission_no ?? "";
  $("sName").value = st?.name ?? "";
  $("sCls").value = st?.class ?? "";
  const canStud = role !== "principal" && canEditOwner(st?.created_by);
  ["sAdm", "sName", "sCls"].forEach((i) => ($(i).disabled = !canStud));
  $("sStudSave").disabled = !canStud;
  $("sOwn").textContent = !st
    ? ""
    : canStud
      ? st.created_by
        ? `Student added by ${nameOf(st.created_by) || "you"}. You can edit these details.`
        : "No owner recorded yet — saving these details makes you the owner."
      : role === "principal"
        ? "Principals can view student details but not change them."
        : `Added by ${nameOf(st.created_by)}. Only they or an admin can edit this student's details.`;
  $("subs").innerHTML = "";
  const by = Object.fromEntries(r.map((x) => [x.subject, x]));
  [...new Set([...SUBJ, ...r.map((x) => x.subject)])].forEach((n) => {
    const row = by[n],
      own = row?.uploaded_by || null;
    const locked = role === "principal" || !canEditOwner(own);
    addRow(
      n,
      row?.ca1 ?? "",
      row?.ca2 ?? "",
      row?.exam ?? "",
      locked,
      nameOf(own),
    );
  });
  $("sop").value = m?.times_opened ?? "";
  $("spr").value = m?.times_present ?? "";
  $("srem").value = m?.teacher_remark ?? "";
  $("sprin").value = m?.principal_remark ?? "";
  $("spub").checked = !!m?.published;
  ["sop", "spr", "srem", "spub"].forEach((i) => ($(i).disabled = lockedMeta));
  $("sprin").disabled = !(role === "principal" || role === "admin");
  $("pComSave").hidden = !(role === "principal" || role === "admin");
  $("ssave").disabled = lockedMeta || role === "principal";
  $("scomp").disabled = role === "principal";
  $("ownNote").textContent =
    role === "principal"
      ? "You can read this report, set the principal's comment and sign the principal line below. Scores and student details are read-only for principals."
      : canMeta
        ? ownerM
          ? "This report was created by you, so you can edit its scores, remarks and publishing."
          : !m
            ? "No report saved for this term yet — saving creates it under your name."
            : "No owner recorded yet — saving makes you the owner of this report."
        : `This report was created by ${nameOf(ownerM)}. Only they or an admin can change its remarks, attendance and publishing. Subjects you uploaded yourself are still editable below.`;
  sigBox("teacher", m);
  sigBox("principal", m);
}
["skid", "sterm", "ssess"].forEach((i) => ($(i).onchange = loadStaff));
$("sfind").oninput = (e) => {
  fill(e.target.value);
  loadStaff();
};
$("addsub").onclick = () => addRow();
$("ssave").onclick = async () => {
  const sid = $("skid").value;
  if (!sid) {
    say("smsg", "Pick a student first.");
    return;
  }
  if (role === "principal") {
    say(
      "smsg",
      "Principals don't edit scores. Use the principal's comment and signature boxes below.",
    );
    return;
  }
  if (curMeta && !canEditOwner(curMeta.uploaded_by)) {
    say(
      "smsg",
      "This report belongs to another teacher. Only they or an admin can save it — subjects you uploaded yourself still save from the Excel upload tab.",
    );
    return;
  }
  const term = $("sterm").value,
    session = $("ssess").value.trim();
  const subjOwner = {};
  curRows.forEach((x) => (subjOwner[x.subject] = x.uploaded_by || null));
  const rs = rowsNow().map((r) => {
    const o = {
      subject: r.subject,
      ca1: +r.c1 || 0,
      ca2: +r.c2 || 0,
      exam: +r.exam || 0,
      student_id: sid,
      term,
      session,
    };
    if (role !== "admin" && !subjOwner[r.subject]) o.uploaded_by = me;
    return o;
  });
  let e1 = null;
  if (rs.length)
    e1 = (
      await sb
        .from("results")
        .upsert(rs, { onConflict: "student_id,term,session,subject" })
    ).error;
  const metaP = {
    student_id: sid,
    term,
    session,
    times_opened: $("sop").value === "" ? null : +$("sop").value,
    times_present: $("spr").value === "" ? null : +$("spr").value,
    teacher_remark: $("srem").value,
    published: $("spub").checked,
  };
  if (role !== "admin" && !curMeta?.uploaded_by) metaP.uploaded_by = me;
  if (role === "admin") metaP.principal_remark = $("sprin").value;
  const e2 = (
    await sb
      .from("report_meta")
      .upsert(metaP, { onConflict: "student_id,term,session" })
  ).error;
  if (e1 || e2)
    say(
      "smsg",
      "Could not save: " +
        (e1 || e2).message +
        " (Only the teacher who uploaded a record, or an admin, can change it.)",
    );
  else {
    say("smsg", "Saved.", true);
    loadStaff();
  }
};
$("sStudSave").onclick = async () => {
  const sid = $("skid").value,
    st = ALL.find((s) => s.id === sid);
  if (!st) {
    say("smsg", "Pick a student first.");
    return;
  }
  if (role === "principal") {
    say("smsg", "Principals can view student details but not change them.");
    return;
  }
  if (!canEditOwner(st.created_by)) {
    say(
      "smsg",
      "Only the teacher who added this student, or an admin, can edit their details.",
    );
    return;
  }
  const adm = $("sAdm").value.trim(),
    nm = $("sName").value.trim(),
    cls = $("sCls").value.trim();
  if (!adm || !nm || !cls) {
    say("smsg", "Admission number, name and class are all needed.");
    return;
  }
  const p = { admission_no: adm, name: nm, class: cls };
  if (role !== "admin" && !st.created_by) p.created_by = me;
  const { error } = await sb.from("students").update(p).eq("id", sid);
  if (error) {
    say("smsg", "Could not save student details: " + error.message);
    return;
  }
  Object.assign(st, p);
  const keep = $("xcls").value;
  $("xcls").innerHTML = [...new Set(ALL.map((s) => s.class))]
    .sort()
    .map((c) => `<option>${esc(c)}</option>`)
    .join("");
  if ([...$("xcls").options].some((o) => o.value === keep))
    $("xcls").value = keep;
  fill($("sfind").value);
  $("skid").value = sid;
  renderStudentTable();
  say("smsg", "Student details saved.", true);
  loadStaff();
};
$("pComSave").onclick = async () => {
  const sid = $("skid").value;
  if (!sid) {
    say("smsg", "Pick a student first.");
    return;
  }
  const { error } = await sb.rpc("save_principal_comment", {
    p_student: sid,
    p_term: $("sterm").value,
    p_session: $("ssess").value.trim(),
    p_comment: $("sprin").value,
  });
  if (error) say("smsg", error.message);
  else {
    say("smsg", "Principal's comment saved.", true);
    loadStaff();
  }
};
const pad = $("sigPad"),
  pctx = pad.getContext("2d");
function padClear() {
  $("sigType").value = "";
  padDrawn = false;
  pctx.clearRect(0, 0, pad.width, pad.height);
}
function openPad(target, title) {
  padCtx = {
    target,
    sid: $("skid").value,
    term: $("sterm").value,
    session: $("ssess").value.trim(),
  };
  $("padTitle").innerHTML = "<b>" + esc(title) + "</b>";
  padClear();
  $("padBox").hidden = false;
  say("padmsg", "");
  $("padBox").scrollIntoView({ behavior: "smooth", block: "center" });
}
let drawing = false,
  lastPos = null;
pad.addEventListener("pointerdown", (e) => {
  drawing = true;
  pad.setPointerCapture(e.pointerId);
  const r = pad.getBoundingClientRect();
  lastPos = {
    x: ((e.clientX - r.left) * pad.width) / r.width,
    y: ((e.clientY - r.top) * pad.height) / r.height,
  };
});
pad.addEventListener("pointermove", (e) => {
  if (!drawing) return;
  const r = pad.getBoundingClientRect();
  const p = {
    x: ((e.clientX - r.left) * pad.width) / r.width,
    y: ((e.clientY - r.top) * pad.height) / r.height,
  };
  pctx.strokeStyle = "#111";
  pctx.lineWidth = 5;
  pctx.lineCap = "round";
  pctx.lineJoin = "round";
  pctx.beginPath();
  pctx.moveTo(lastPos.x, lastPos.y);
  pctx.lineTo(p.x, p.y);
  pctx.stroke();
  lastPos = p;
  padDrawn = true;
});
["pointerup", "pointercancel"].forEach((ev) =>
  pad.addEventListener(ev, () => (drawing = false)),
);
$("sigPadClear").onclick = padClear;
$("sigCancel").onclick = () => {
  $("padBox").hidden = true;
  padCtx = null;
};
$("sigTyped").onclick = () => {
  const t = $("sigType").value.trim();
  if (!t) {
    say("padmsg", "Type your name first.");
    return;
  }
  padClear();
  let size = 64;
  pctx.fillStyle = "#111";
  pctx.textAlign = "center";
  pctx.textBaseline = "middle";
  do {
    pctx.font = size + "px cursive";
    size -= 6;
  } while (pctx.measureText(t).width > pad.width - 30 && size > 18);
  pctx.fillText(t, pad.width / 2, pad.height / 2);
  padDrawn = true;
  say("padmsg", "", true);
};
function padFromImageFile(f) {
  if (!f) return;
  const rd = new FileReader();
  rd.onload = (e) => {
    const img = new Image();
    img.onload = () => {
      padClear();
      const sc = Math.min(
        (pad.width - 20) / img.width,
        (pad.height - 20) / img.height,
      );
      const w = img.width * sc,
        h = img.height * sc;
      pctx.drawImage(img, (pad.width - w) / 2, (pad.height - h) / 2, w, h);
      padDrawn = true;
    };
    img.src = e.target.result;
  };
  rd.readAsDataURL(f);
}
$("sigFile").onchange = (e) => {
  padFromImageFile(e.target.files[0]);
  e.target.value = "";
};
async function applySignature(target, dataUrl, ctx) {
  if (dataUrl && dataUrl.length > 1500000) {
    say("padmsg", "That signature image is too large. Please draw it again.");
    return false;
  }
  if (target === "mine") {
    const { error } = await sb.rpc("set_my_signature", {
      p_signature: dataUrl || "",
    });
    if (error) {
      say("padmsg", error.message);
      return false;
    }
    mySig = dataUrl || null;
    refreshMySig();
    loadStaff();
    return true;
  }
  const c = ctx || {
    sid: $("skid").value,
    term: $("sterm").value,
    session: $("ssess").value.trim(),
  };
  if (!c.sid) {
    say("padmsg", "Pick a student first.");
    return false;
  }
  const { error } = await sb.rpc("sign_report", {
    p_student: c.sid,
    p_term: c.term,
    p_session: c.session,
    p_kind: target,
    p_signature: dataUrl || "",
  });
  if (error) {
    say("smsg", error.message);
    return false;
  }
  say(
    "smsg",
    dataUrl ? "Signature saved on this report." : "Signature cleared.",
    true,
  );
  loadStaff();
  return true;
}
$("sigUse").onclick = async () => {
  if (!padCtx) return;
  if (!padDrawn) {
    say("padmsg", "Draw, type or upload a signature first.");
    return;
  }
  if (await applySignature(padCtx.target, pad.toDataURL("image/png"), padCtx)) {
    $("padBox").hidden = true;
    padCtx = null;
  }
};
$("tDraw").onclick = () => openPad("teacher", "Sign the class teacher line:");
$("pDraw").onclick = () => openPad("principal", "Sign the principal line:");
$("tSaved").onclick = async () => {
  if (mySig) await applySignature("teacher", mySig);
};
$("pSaved").onclick = async () => {
  if (mySig) await applySignature("principal", mySig);
};
$("tClear").onclick = async () => {
  if (confirm("Remove the teacher signature from this report?"))
    await applySignature("teacher", "");
};
$("pClear").onclick = async () => {
  if (confirm("Remove the principal signature from this report?"))
    await applySignature("principal", "");
};
$("mySigDraw").onclick = () => openPad("mine", "Draw your saved signature:");
$("mySigUpload").onclick = () => $("mySigFile").click();
$("mySigFile").onchange = (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f) return;
  const rd = new FileReader();
  rd.onload = async (ev) => {
    const img = new Image();
    img.onload = async () => {
      const c = document.createElement("canvas").getContext("2d");
      const sc = Math.min(640 / img.width, 180 / img.height, 1);
      const cv = c.canvas;
      cv.width = 640;
      cv.height = 180;
      c.fillStyle = "#fff";
      c.fillRect(0, 0, 640, 180);
      c.drawImage(
        img,
        (640 - img.width * sc) / 2,
        (180 - img.height * sc) / 2,
        img.width * sc,
        img.height * sc,
      );
      if (await applySignature("mine", cv.toDataURL("image/png")))
        $("padBox").hidden = true;
    };
    img.src = ev.target.result;
  };
  rd.readAsDataURL(f);
};
$("mySigClear").onclick = async () => {
  if (
    confirm(
      "Remove your saved signature? Signatures already placed on reports stay there.",
    )
  )
    await applySignature("mine", "");
};
$("myNameSave").onclick = async () => {
  const nm = $("myName").value.trim();
  if (!nm) {
    say("smsg", "Type your full name first.");
    return;
  }
  const { error } = await sb.rpc("set_my_name", { p_name: nm });
  if (error) say("smsg", error.message);
  else {
    myName = nm;
    say("smsg", "Name saved. It will appear under your signature.", true);
  }
};
$("scomp").onclick = async () => {
  const st = ALL.find((s) => s.id === $("skid").value);
  if (!st) {
    say("smsg", "Pick a student in the class first.");
    return;
  }
  const { error } = await sb.rpc("compute_class", {
    p_class: st.class,
    p_term: $("sterm").value,
    p_session: $("ssess").value.trim(),
  });
  say(
    "smsg",
    error
      ? error.message
      : "Positions and class average updated for " + st.class + ".",
    !error,
  );
  loadStaff();
};
$("sprint").onclick = async () => {
  const st = ALL.find((s) => s.id === $("skid").value);
  if (!st) return;
  const { m, r } = await load(st.id, $("sterm").value, $("ssess").value.trim());
  sheet(st, m || {}, r, $("sterm").value, $("ssess").value);
  window.print();
};
const tabs = (t) => {
  $("enter").hidden = t !== 1;
  $("admin").hidden = t !== 2;
  $("xl").hidden = t !== 3;
};
$("t1").onclick = () => tabs(1);
$("t2").onclick = () => tabs(2);
$("t3").onclick = () => tabs(3);
$("aadd").onclick = async () => {
  const { error } = await sb
    .from("students")
    .insert({
      admission_no: $("aadm").value.trim(),
      name: $("anm").value.trim(),
      class: $("acls").value.trim(),
    });
  say("smsg", error ? error.message : "Student added.", !error);
  if (!error) {
    $("aadm").value = $("anm").value = "";
    init();
  }
};
const readSheet = (f) =>
  new Promise((res, rej) => {
    if (typeof XLSX === "undefined") {
      rej(
        new Error(
          "The Excel library did not load. Check the internet connection and refresh.",
        ),
      );
      return;
    }
    const r = new FileReader();
    r.onerror = () => rej(new Error("Could not read the file"));
    r.onload = (e) => {
      try {
        const wb = XLSX.read(e.target.result, { type: "array" });
        res(
          XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "" }),
        );
      } catch (x) {
        rej(x);
      }
    };
    r.readAsArrayBuffer(f);
  });
const pick = (row, names) => {
  for (const k of Object.keys(row)) {
    if (names.includes(k.toLowerCase().replace(/[^a-z]/g, "")))
      return String(row[k]).trim();
  }
  return "";
};
const ADM = [
    "admissionno",
    "admissionnumber",
    "admno",
    "admission",
    "regno",
    "studentid",
  ],
  NM = ["name", "studentname", "fullname"],
  CL = ["class"],
  CA = ["ca", "test", "catest", "testscore", "cascore", "continuousassessment"],
  EX = ["exam", "examscore", "examination"];
function dl(name, aoa) {
  if (typeof XLSX === "undefined") {
    say("smsg", "The Excel library did not load. Refresh the page.");
    return;
  }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), "Sheet1");
  XLSX.writeFile(wb, name);
}
$("stpl").onclick = () =>
  dl("students_template.xlsx", [
    ["Admission No", "Name", "Class"],
    ["2026/001", "Ade Bola", "JSS 1"],
  ]);
$("sup").onclick = async () => {
  const f = $("sfile").files[0];
  if (!f) {
    say("smsg", "Choose an Excel file first.");
    return;
  }
  try {
    const m = new Map();
    (await readSheet(f)).forEach((r) => {
      const a = pick(r, ADM),
        n = pick(r, NM),
        c = pick(r, CL);
      if (a && n && c) m.set(a, { admission_no: a, name: n, class: c });
    });
    const rows = [...m.values()];
    if (!rows.length) {
      say(
        "smsg",
        "No valid rows found. The file needs the columns: Admission No, Name, Class.",
      );
      return;
    }
    const { saved, skipped } = await upsertRows(
      "students",
      rows,
      "admission_no",
      (r) => r.admission_no + " (added by another teacher)",
    );
    say(
      "smsg",
      saved +
        " students saved." +
        (skipped.length
          ? " Skipped " +
            skipped.length +
            ": " +
            skipped.slice(0, 8).join("; ") +
            (skipped.length > 8 ? "..." : "") +
            " — only the teacher who added them, or an admin, can change those."
          : ""),
      !skipped.length,
    );
    $("sfile").value = "";
    init();
  } catch (e) {
    say("smsg", "Could not read that file: " + e.message);
  }
};
const cls = (k) => {
  const h = k
    .replace(/\(.*?\)/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  if (/exam/.test(h)) return "ex";
  if (/(1st|first|ca1|test1)/.test(h)) return "ca1";
  if (/(2nd|second|ca2|test2)/.test(h)) return "ca2";
  return "";
};
const scol = (r) => {
  const o = { ca1: "", ca2: "", ex: "" };
  Object.keys(r).forEach((k) => {
    const t = cls(k);
    if (t) o[t] = String(r[k]).trim();
  });
  return o;
};
const rng = (v) => {
  const a = [v.ca1, v.ca2, v.ex].map((x) => (x === "" ? 0 : Number(x)));
  return a.some(isNaN) ||
    a[0] < 0 ||
    a[0] > 20 ||
    a[1] < 0 ||
    a[1] > 10 ||
    a[2] < 0 ||
    a[2] > 70
    ? null
    : a;
};
const blank = (v) => v.ca1 === "" && v.ca2 === "" && v.ex === "";
const LIM = "(1st CA max 20, 2nd CA max 10, Exam max 70)";
$("xtpl").onclick = () => {
  const c = $("xcls").value,
    st = ALL.filter((s) => s.class === c);
  if (!st.length) {
    say("xmsg", "No students in that class yet. Upload students first.");
    return;
  }
  dl(
    "scores_" +
      c.replace(/\W+/g, "_") +
      "_" +
      ($("xsub").value.trim().replace(/\W+/g, "_") || "subject") +
      ".xlsx",
    [
      ["Admission No", "Name", "1st CA (20)", "2nd CA (10)", "Exam (70)"],
      ...st.map((s) => [s.admission_no, s.name, "", "", ""]),
    ],
  );
};
$("xup").onclick = async () => {
  const f = $("xfile").files[0],
    subject = $("xsub").value.trim(),
    session = $("xsess").value.trim(),
    term = $("xterm").value;
  if (!f || !subject || !session) {
    say(
      "xmsg",
      "Pick the subject and session, and choose the filled Excel file.",
    );
    return;
  }
  try {
    const by = Object.fromEntries(ALL.map((s) => [s.admission_no, s.id])),
      out = new Map(),
      bad = [];
    (await readSheet(f)).forEach((r) => {
      const a = pick(r, ADM);
      if (!a) return;
      const v = scol(r);
      if (blank(v)) return;
      if (!by[a]) {
        bad.push(a + " (student not found)");
        return;
      }
      const z = rng(v);
      if (!z) {
        bad.push(a + " (score out of range)");
        return;
      }
      out.set(a, {
        student_id: by[a],
        term,
        session,
        subject,
        ca1: z[0],
        ca2: z[1],
        exam: z[2],
      });
    });
    const rows = [...out.values()];
    if (!rows.length) {
      say(
        "xmsg",
        "No scores found. Columns needed: Admission No, 1st CA, 2nd CA, Exam." +
          (bad.length ? " Skipped: " + bad.slice(0, 5).join("; ") : ""),
      );
      return;
    }
    const admOf = Object.fromEntries(ALL.map((s) => [s.id, s.admission_no]));
    const { saved, skipped } = await upsertRows(
      "results",
      rows,
      "student_id,term,session,subject",
      (r) => (admOf[r.student_id] || "?") + " (uploaded by another teacher)",
    );
    bad.push(...skipped);
    say(
      "xmsg",
      saved +
        " scores saved for " +
        subject +
        "." +
        (bad.length
          ? " Skipped " +
            bad.length +
            " " +
            LIM +
            ": " +
            bad.slice(0, 8).join("; ") +
            (bad.length > 8 ? "..." : "")
          : ""),
      !bad.length,
    );
    $("xfile").value = "";
  } catch (e) {
    say("xmsg", "Could not read that file: " + e.message);
  }
};
const SUBRE =
  /^(.+?)[\s_\-:.]*(1st\s*(?:ca|test)|first\s*(?:ca|test)|2nd\s*(?:ca|test)|second\s*(?:ca|test)|(?:ca|test)\s*[12]|exam(?:ination)?)$/i;
const kind = (t) => {
  t = t.toLowerCase().replace(/\s/g, "");
  return /^(1st|first)/.test(t) || /1$/.test(t)
    ? "ca1"
    : /^(2nd|second)/.test(t) || /2$/.test(t)
      ? "ca2"
      : "ex";
};
$("xtpl2").onclick = () => {
  const c = $("xcls").value,
    st = ALL.filter((s) => s.class === c);
  if (!st.length) {
    say("xmsg", "No students in that class yet. Upload students first.");
    return;
  }
  const head = ["Admission No", "Name"];
  SUBJ.forEach((j) => head.push(j + " 1st CA", j + " 2nd CA", j + " Exam"));
  dl("scores_all_subjects_" + c.replace(/\W+/g, "_") + ".xlsx", [
    head,
    ...st.map((x) => [x.admission_no, x.name]),
  ]);
};
$("xup2").onclick = async () => {
  const f = $("xfile2").files[0],
    session = $("xsess").value.trim(),
    term = $("xterm").value;
  if (!f || !session) {
    say("xmsg", "Choose the combined Excel file and fill in the session.");
    return;
  }
  try {
    const by = Object.fromEntries(ALL.map((x) => [x.admission_no, x.id])),
      out = new Map(),
      bad = [],
      subs = new Set();
    (await readSheet(f)).forEach((r) => {
      const a = pick(r, ADM);
      if (!a) return;
      if (!by[a]) {
        bad.push(a + " (student not found)");
        return;
      }
      const items = {},
        sj = pick(r, ["subject", "subjects"]);
      if (sj) items[sj] = scol(r);
      else
        Object.keys(r).forEach((k) => {
          const m = SUBRE.exec(k.replace(/\(.*?\)/g, "").trim());
          if (!m) return;
          const key = m[1].trim();
          (items[key] = items[key] || { ca1: "", ca2: "", ex: "" })[
            kind(m[2])
          ] = String(r[k]).trim();
        });
      for (const [sub, v] of Object.entries(items)) {
        if (blank(v)) continue;
        const z = rng(v);
        if (!z) {
          bad.push(a + " - " + sub + " (score out of range)");
          continue;
        }
        subs.add(sub);
        out.set(a + "|" + sub, {
          student_id: by[a],
          term,
          session,
          subject: sub,
          ca1: z[0],
          ca2: z[1],
          exam: z[2],
        });
      }
    });
    const rows = [...out.values()];
    if (!rows.length) {
      say(
        "xmsg",
        "No scores found. Check the column names, for example 'Mathematics 1st CA', 'Mathematics 2nd CA' and 'Mathematics Exam'." +
          (bad.length ? " Skipped: " + bad.slice(0, 5).join("; ") : ""),
      );
      return;
    }
    const admOf2 = Object.fromEntries(ALL.map((x) => [x.id, x.admission_no]));
    const { saved, skipped } = await upsertRows(
      "results",
      rows,
      "student_id,term,session,subject",
      (r) =>
        (admOf2[r.student_id] || "?") +
        " - " +
        r.subject +
        " (uploaded by another teacher)",
    );
    bad.push(...skipped);
    say(
      "xmsg",
      saved +
        " scores saved across " +
        subs.size +
        " subjects (" +
        [...subs].join(", ") +
        ")." +
        (bad.length
          ? " Skipped " +
            bad.length +
            " " +
            LIM +
            ": " +
            bad.slice(0, 8).join("; ") +
            (bad.length > 8 ? "..." : "")
          : ""),
      !bad.length,
    );
    $("xfile2").value = "";
  } catch (e) {
    say("xmsg", "Could not read that file: " + e.message);
  }
};
$("xcomp").onclick = async () => {
  const { error } = await sb.rpc("compute_class", {
    p_class: $("xcls").value,
    p_term: $("xterm").value,
    p_session: $("xsess").value.trim(),
  });
  say(
    "xmsg",
    error
      ? error.message
      : "Positions and class average updated for " + $("xcls").value + ".",
    !error,
  );
};
$("xpub").onclick = async () => {
  const ids = ALL.filter((s) => s.class === $("xcls").value).map((s) => s.id);
  if (!ids.length) return;
  if (
    !confirm(
      "Publish " +
        $("xcls").value +
        " reports for " +
        $("xterm").value +
        "? Parents will be able to see them.",
    )
  )
    return;
  const { data, error } = await sb
    .from("report_meta")
    .update({ published: true })
    .in("student_id", ids)
    .eq("term", $("xterm").value)
    .eq("session", $("xsess").value.trim())
    .select("student_id");
  const n = (data || []).length;
  say(
    "xmsg",
    error
      ? error.message
      : n +
          " of " +
          ids.length +
          " reports published." +
          (n ? "" : " Work out positions first, so the reports exist.") +
          (n && n < ids.length
            ? " The rest belong to another teacher (or don't exist yet) — that teacher or an admin can publish them."
            : ""),
    !error && n > 0,
  );
};
$("bgo").onclick = async () => {
  const rows = $("bulk")
    .value.split("\n")
    .map((l) => l.split(",").map((x) => x.trim()))
    .filter((a) => a.length >= 3 && a[0])
    .map((a) => ({
      admission_no: a[0],
      name: a[1],
      class: a.slice(2).join(", "),
    }));
  if (!rows.length) {
    say("smsg", "Nothing to add. Use: admission number, name, class");
    return;
  }
  const { saved, skipped } = await upsertRows(
    "students",
    rows,
    "admission_no",
    (r) => r.admission_no + " (added by another teacher)",
  );
  say(
    "smsg",
    saved +
      " students saved." +
      (skipped.length
        ? " Skipped " + skipped.length + ": " + skipped.slice(0, 8).join("; ")
        : ""),
    !skipped.length,
  );
  if (saved) {
    $("bulk").value = "";
    init();
  }
};
async function showCodes() {
  const ids = ALL.filter((s) => s.class === $("kcls").value.trim());
  if (!ids.length) {
    say("smsg", "No students in that class.");
    return;
  }
  const { data, error } = await sb
    .from("student_codes")
    .select("student_id,code")
    .in(
      "student_id",
      ids.map((s) => s.id),
    );
  if (error) {
    say(
      "smsg",
      error.message +
        " (Have you run database/2_schema_update.sql and 6_access_code_generation.sql in Supabase?)",
    );
    return;
  }
  const m = Object.fromEntries((data || []).map((x) => [x.student_id, x.code]));
  $("codes").innerHTML =
    '<div class="sc"><table><thead><tr><th class="l">Name</th><th>Admission No</th><th>Access code</th><th></th></tr></thead><tbody>' +
    ids
      .map(
        (s) =>
          `<tr><td class="l">${esc(s.name)}</td><td>${esc(s.admission_no)}</td><td><b>${esc(m[s.id] || "-")}</b></td><td><button class="g" data-regen="${s.id}" data-label="${esc(s.name)} (${esc(s.admission_no)})">Regenerate</button></td></tr>`,
      )
      .join("") +
    '</tbody></table></div><div class="bar"><button class="g" onclick="document.body.className=\'pc\';window.print();document.body.className=\'\'">Print</button></div>';
  $("codes").querySelectorAll("[data-regen]").forEach((b) =>
    b.addEventListener("click", async () => {
      if (
        !confirm(
          "Generate a NEW access code for " +
            b.dataset.label +
            "? The old code will stop working straight away. Only do this if the code was lost.",
        )
      )
        return;
      const { data: code, error: e2 } = await sb.rpc(
        "admin_regenerate_code",
        { p_student: b.dataset.regen },
      );
      if (e2) say("smsg", e2.message);
      else {
        say(
          "smsg",
          "New access code for " + b.dataset.label + ": " + code,
          true,
        );
        showCodes();
      }
    }),
  );
}
$("kgo").onclick = showCodes;
$("kgen").onclick = async () => {
  const c = $("kcls").value.trim();
  if (!c) {
    say("smsg", "Type the class first (for example JSS 1).");
    return;
  }
  const { data, error } = await sb.rpc("admin_generate_codes", {
    p_class: c,
  });
  if (error) say("smsg", error.message);
  else {
    say(
      "smsg",
      data
        ? data + " new access code(s) generated for " + c + "."
        : "Every student in " +
            c +
            " already has an access code — nothing to generate.",
      true,
    );
    showCodes();
  }
};
let USERS = [];
async function renderUsers() {
  const box = $("userTable");
  if (!box || role !== "admin") return;
  const { data, error } = await sb.rpc("admin_user_list");
  if (error) {
    box.innerHTML = `<p class="msg">Could not load the user list: ${esc(error.message)} Have you run database/5_admin_user_management.sql in Supabase &gt; SQL Editor?</p>`;
    return;
  }
  USERS = data || [];
  drawUsers();
}
async function removeUserProfile(id) {
  const u = USERS.find((x) => x.id === id);
  const { error } = await sb.rpc("admin_remove_user_profile", { p_id: id });
  if (error) say("smsg", error.message);
  else {
    say(
      "smsg",
      "Role removed for " +
        (u?.email || id) +
        ". They keep their login but have no role now.",
      true,
    );
    renderUsers();
  }
}
function drawUsers() {
  const box = $("userTable");
  if (!box) return;
  if (!USERS.length) {
    box.innerHTML =
      '<p style="font-size:.85rem;color:var(--mut)">No user accounts yet. People create their own account with "Create account" on the sign-in page, then they appear here.</p>';
    return;
  }
  const q = ($("uFind").value || "").toLowerCase(),
    f = $("uRoleFilter").value;
  const rows = USERS.filter(
    (u) =>
      (!f || (f === "none" ? !u.role : u.role === f)) &&
      (!q ||
        (u.email || "").toLowerCase().includes(q) ||
        (u.full_name || "").toLowerCase().includes(q)),
  );
  const opts = (cur) =>
    ["", "admin", "teacher", "principal", "parent"]
      .map(
        (r) =>
          `<option value="${r}"${r === (cur || "") ? " selected" : ""}>${r || "No role yet"}</option>`,
      )
      .join("");
  box.innerHTML = rows.length
    ? `<div class="sc"><table><thead><tr><th class="l">Email</th><th class="l">Name (shown on reports)</th><th>Role</th><th class="l">Linked children</th><th></th></tr></thead><tbody>${rows
        .map((u) => {
          const self = u.id === me;
          return `<tr><td class="l">${esc(u.email || "-")}${self ? ' <span class="owner">(you)</span>' : ""}<div style="font-size:.75rem;color:var(--mut)">Joined ${esc((u.created_at || "").slice(0, 10) || "-")}${u.last_sign_in_at ? " · last sign-in " + esc(u.last_sign_in_at.slice(0, 10)) : ""}</div></td>
  <td class="l"><input data-name="${u.id}" value="${esc(u.full_name || "")}" placeholder="Full name" style="min-width:150px"${self ? " disabled" : ""}></td>
  <td><select data-role="${u.id}"${self ? " disabled" : ""}>${opts(u.role)}</select></td>
  <td class="l">${u.role === "parent" ? esc(u.children || "No children linked") : "—"}</td>
  <td style="white-space:nowrap">${u.role ? `<button class="g" data-save="${u.id}"${self ? " disabled" : ""}>Save name</button> <button class="g" data-remove="${u.id}"${self ? " disabled" : ""}>Remove role</button>` : ""}${u.role === "parent" ? ` <button class="g" data-links="${u.id}">Children</button>` : ""}</td></tr><tr data-linkrow="${u.id}" hidden><td colspan="5"></td></tr>`;
        })
        .join(
          "",
        )}</tbody></table></div><p style="font-size:.85rem;color:var(--mut)">${rows.length} user(s) shown of ${USERS.length}.</p>`
    : '<p style="font-size:.85rem;color:var(--mut)">No users match that search/filter.</p>';
  box.querySelectorAll("[data-role]").forEach(
    (sel) =>
      (sel.onchange = async () => {
        const id = sel.dataset.role,
          u = USERS.find((x) => x.id === id),
          v = sel.value;
        if (v === (u?.role || "")) return;
        if (!v) {
          if (
            !confirm(
              "Remove " +
                (u?.email || "this user") +
                "'s role? They keep their login but cannot use the portal until a role is given again.",
            )
          ) {
            drawUsers();
            return;
          }
          removeUserProfile(id);
          return;
        }
        if (
          u?.role === "admin" &&
          !confirm("Change " + u.email + " from admin to " + v + "?")
        ) {
          drawUsers();
          return;
        }
        const { error } = await sb.rpc("admin_set_role_by_id", {
          p_id: id,
          p_role: v,
        });
        if (error) {
          say("smsg", error.message);
          drawUsers();
        } else {
          if (PEOPLE[id]) PEOPLE[id].role = v;
          say("smsg", (u?.email || "User") + " is now " + v + ".", true);
          renderUsers();
        }
      }),
  );
  box.querySelectorAll("[data-save]").forEach(
    (b) =>
      (b.onclick = async () => {
        const inp = box.querySelector(`[data-name="${b.dataset.save}"]`);
        const { error } = await sb.rpc("admin_set_user_name", {
          p_id: b.dataset.save,
          p_name: inp.value,
        });
        if (error) say("smsg", error.message);
        else {
          if (PEOPLE[b.dataset.save])
            PEOPLE[b.dataset.save].full_name = inp.value.trim() || null;
          say("smsg", "Name saved.", true);
          renderUsers();
        }
      }),
  );
  box.querySelectorAll("[data-remove]").forEach(
    (b) =>
      (b.onclick = () => {
        const u = USERS.find((x) => x.id === b.dataset.remove);
        if (
          confirm(
            "Remove " +
              (u?.email || "this user") +
              "'s role and profile? They keep their login but cannot use the portal until a role is given again.",
          )
        )
          removeUserProfile(b.dataset.remove);
      }),
  );
  box.querySelectorAll("[data-links]").forEach(
    (b) =>
      (b.onclick = async () => {
        const tr = box.querySelector(`[data-linkrow="${b.dataset.links}"]`);
        if (!tr) return;
        if (!tr.hidden) {
          tr.hidden = true;
          return;
        }
        const { data, error } = await sb.rpc("admin_parent_links", {
          p_parent: b.dataset.links,
        });
        if (error) {
          say("smsg", error.message);
          return;
        }
        const cell = tr.firstElementChild;
        cell.innerHTML = (data || []).length
          ? data
              .map(
                (s) =>
                  `${esc(s.name)} (${esc(s.admission_no)}) — ${esc(s.class)} <button class="g" data-unlink="${b.dataset.links}:${s.id}">Unlink</button>`,
              )
              .join("<br>")
          : "No children linked.";
        cell.querySelectorAll("[data-unlink]").forEach(
          (x) =>
            (x.onclick = async () => {
              const [p, s2] = x.dataset.unlink.split(":");
              if (
                !confirm(
                  "Unlink this child from the parent? The parent will no longer see this child's reports.",
                )
              )
                return;
              const { error: e2 } = await sb.rpc("admin_unlink_parent", {
                p_parent: p,
                p_student: s2,
              });
              if (e2) say("smsg", e2.message);
              else {
                say("smsg", "Child unlinked.", true);
                renderUsers();
              }
            }),
        );
        tr.hidden = false;
      }),
  );
}
$("uFind")?.addEventListener("input", drawUsers);
$("uRoleFilter")?.addEventListener("change", drawUsers);
$("uRefresh")?.addEventListener("click", renderUsers);
$("llink").onclick = async () => {
  const { error } = await sb.rpc("link_parent", {
    p_email: $("lem").value.trim(),
    p_adm: $("ladm").value.trim(),
  });
  say("smsg", error ? error.message : "Parent linked to child.", !error);
};
const bootErr = boot();
if (bootErr) {
  $("auth").hidden = false;
  say("amsg", bootErr);
} else init();
