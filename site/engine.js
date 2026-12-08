(function (root) {
  const STOP = new Set("a an the is are was were of in on at to for and or with about me tell what who which how do does did can you your please give list show any there their his her it this that from by i department offer offers offered".split(" "));
  const SYN = {placed:"placement",placements:"placement",job:"placement",jobs:"placement",company:"placement",companies:"placement",hired:"placement",recruiters:"placement",
    alumni:"alumnus",alumnae:"alumnus",alumnus:"alumnus",graduate:"alumnus",graduates:"alumnus",
    email:"contact",mail:"contact",phone:"contact",call:"contact",number:"contact",address:"contact",location:"contact",reach:"contact",
    cse:"computer",hod:"head",
    program:"programme",programs:"programme",course:"programme",courses:"programme",degree:"programme",degrees:"programme",
    started:"established",begin:"established",began:"established",founded:"established",year:"established",
    teacher:"faculty",teachers:"faculty",professor:"faculty",professors:"faculty",lecturer:"faculty",staff:"faculty",members:"faculty"};
  const stem = w => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) ? w.slice(0, -1) : w;
  function tokenize(s) {
    return (s.toLowerCase().match(/[a-z0-9]+/g) || []).filter(w => !STOP.has(w)).map(w => stem(SYN[w] || w));
  }
  function build(chunks) {
    const docs = chunks.map(c => tokenize(c.title + " " + c.text.replace(/Qualifications:[^.]*\./, "").replace(/Registration:[^\n]*/, "").replace(/\([^)]*\)/g, "") + " " + (c.keywords || "")));
    const df = {};
    docs.forEach(d => new Set(d).forEach(t => df[t] = (df[t] || 0) + 1));
    const N = docs.length, idf = t => Math.log(1 + N / (df[t] || 0.5));
    const vec = toks => { const v = {}; toks.forEach(t => v[t] = (v[t] || 0) + 1); for (const t in v) v[t] *= idf(t); return v; };
    const norm = v => Math.sqrt(Object.values(v).reduce((a, x) => a + x * x, 0)) || 1;
    const dv = docs.map(vec), dn = dv.map(norm);
    return { chunks, search(q, k = 3) {
      const qv = vec(tokenize(q).filter(t => df[t])), qn = norm(qv);
      return chunks.map((c, i) => {
        let dot = 0; for (const t in qv) if (dv[i][t]) dot += qv[t] * dv[i][t];
        return { chunk: c, score: dot / (qn * dn[i]) };
      }).sort((a, b) => b.score - a.score).slice(0, k);
    }};
  }
  const THRESHOLD = 0.12;
  // Returns the chunks (with the given id prefix) that the question names specifically,
  // i.e. it uses a word that appears in only one chunk of that group (bsc, mca, 2002 ...).
  function pickByUnique(index, q, prefix) {
    const group = index.chunks.filter(c => c.id.startsWith(prefix));
    const sets = group.map(c => new Set(tokenize(c.title + " " + c.text + " " + (c.keywords || ""))));
    const qt = new Set(tokenize(q));
    return group.filter((c, i) => [...qt].some(t => sets[i].has(t) && sets.filter(x => x.has(t)).length === 1));
  }
  // Programme Specific Outcomes: "PSO 3 of MCA", "outcomes of BSc", "programme specific outcomes".
  function psoAnswer(index, q) {
    if (!/\bpsos?\b|programme specific outcome|program specific outcome|programme outcome|program outcome/i.test(q)) return null;
    const bsc = /\b(bsc|b\.?\s?sc|bachelor\w*|undergraduate|ug)\b/i.test(q);
    const mca = /\b(mca|master\w*|postgraduate|pg)\b/i.test(q);
    const ids = [];
    if (bsc || !mca) ids.push("pso-bsc");
    if (mca || !bsc) ids.push("pso-mca");
    const chunks = ids.map(id => index.chunks.find(c => c.id === id)).filter(Boolean);
    if (!chunks.length) return null;
    const m = q.match(/\bpsos?\s*-?\s*(\d)\b/i);
    if (m) {
      const out = chunks.map(c => {
        const line = c.text.split("\n").find(l => l.startsWith("PSO " + m[1] + ":"));
        return line ? c.title.replace("PSO: ", "") + " - " + line : null;
      }).filter(Boolean);
      if (out.length) return { inScope: true, text: out.join("\n\n"), sources: chunks.map(c => c.title) };
    }
    return { inScope: true, text: chunks.map(c => c.text).join("\n\n"), sources: chunks.map(c => c.title) };
  }
  // Ph.D awarded records: "scholars of Arockiam", "Ph.D awarded in 2017", "thesis of Cecil Donald", "how many Ph.D awarded".
  const PHD_RE = /\b(scholars?|thesis|theses|dissertation|doctoral|awarded|completed|guided|supervis\w+|registration|guide\s+(of|for))\b/i;
  const PHD_GENERIC = new Set("phd ph d thesis theses scholar scholars awarded award awards degree degrees doctoral guide guides guided supervisor supervisors supervised under completed list all any who which how many number total count title titles registration details department computer science dr mr mrs ms fr rev sj done record records".split(" "));
  function phdAnswer(index, q) {
    if (!PHD_RE.test(q) || (/\bawards?\b/i.test(q) && !/ph\.?\s?d/i.test(q))) return null;
    const recs = index.chunks.filter(c => c.id.startsWith("phdrec-"));
    const overview = index.chunks.find(c => c.id === "phdawarded");
    if (!recs.length) return null;
    const parsed = recs.map(c => {
      const f = {};
      c.text.split("\n").forEach(l => { const m = l.match(/^([^:]+):\s*(.*)$/); if (m) f[m[1]] = m[2]; });
      return { c, f, set: new Set(tokenize(Object.values(f).join(" "))) };
    });
    const raw = (q.toLowerCase().match(/[a-z0-9]+/g) || []).filter(w => !STOP.has(w) && !PHD_GENERIC.has(w));
    const qt = [...new Set(raw.map(w => stem(SYN[w] || w)))];
    if (!qt.length) return overview ? { inScope: true, text: overview.text, sources: [overview.title] } : null;
    const scored = parsed.map(p => ({ p, m: qt.filter(t => p.set.has(t)).length }));
    const best = Math.max(0, ...scored.map(x => x.m));
    if (!best || best < Math.ceil(qt.length / 2)) return { inScope: true, text: "I could not find a matching Ph.D record.", sources: [] };
    const pick = scored.filter(x => x.m === best).map(x => x.p);
    if (pick.length === 1) return { inScope: true, text: pick[0].c.text, sources: [pick[0].c.title] };
    const wantThesis = /\b(thesis|theses|title|titles|topic|topics)\b/i.test(q);
    const lines = pick.map((p, i) => `${i + 1}. ${p.f.Scholar} - Guide: ${p.f.Guide} - ${p.f["Year of award"]}` + (wantThesis ? `\n   Thesis: ${p.f.Thesis}` : ""));
    return { inScope: true, text: `Matching Ph.D records (${pick.length}):\n` + lines.join("\n"), sources: ["Ph.D awarded records"] };
  }
  // Alumni/ae list: "Who are the alumni?", "1995-1998 batch alumni", "Where does Mr. Raja Selvaraj work?"
  const ALUMNI_GENERIC = new Set("alumni alumnae alumnus alumnuses who list all any which batch batches name names distinguished department computer science of from".split(" "));
  function alumniAnswer(index, q) {
    const list = index.chunks.find(c => c.id === "alumni");
    const dist = index.chunks.find(c => c.id === "alumni-distinguished");
    if (!list) return null;
    const raw = (q.toLowerCase().match(/[a-z0-9]+/g) || []).filter(w => !STOP.has(w) && !ALUMNI_GENERIC.has(w));
    const qt = [...new Set(raw.map(w => stem(SYN[w] || w)))];
    if (!qt.length) {
      if (!/\balumn\w*\b/i.test(q)) return null;
      const c = /\bdistinguished\b/i.test(q) && dist ? dist : list;
      return { inScope: true, text: c.text, sources: [c.title] };
    }
    const lines = list.text.split("\n").slice(1).map(l => l.replace(/^\d+\.\s*/, ""));
    const scored = lines.map(l => { const st = new Set(tokenize(l)); return { l, m: qt.filter(t => st.has(t)).length }; });
    const best = Math.max(0, ...scored.map(x => x.m));
    if (!best || best < Math.ceil(qt.length / 2)) return null;
    const pick = scored.filter(x => x.m === best).slice(0, 15);
    return { inScope: true, text: "Alumni/ae matching your question:\n" + pick.map(x => "- " + x.l).join("\n"), sources: [list.title] };
  }
  const AWARD_GENERIC = new Set("dr ms mr rev sj award awards received receive receives got get won win awarded given list all any who which staff faculty members member names name people persons person".split(" "));
  const NAMEPAD = new Set(["dr", "ms", "rev", "sj", "mr", "award"]);
  // Line-level search over the "awards-*" chunks (one per person).
  function awardAnswer(index, q, force) {
    const people = index.chunks.filter(c => c.id.startsWith("awards-"));
    const overview = index.chunks.find(c => c.id === "awards");
    if (!people.length) return null;
    const lines = people.map(c => c.text.split("\n").slice(1).map(l => l.replace(/^\d+\.\s*/, "")));
    const lineSets = lines.map(ls => ls.map(l => new Set(tokenize(l))));
    const raw = (q.toLowerCase().match(/[a-z0-9]+/g) || []).filter(w => !STOP.has(w) && !AWARD_GENERIC.has(w));
    const qt = [...new Set(raw.map(w => stem(SYN[w] || w)))];
    const lineDf = {};
    lineSets.forEach(ps => { const seen = new Set(); ps.forEach(st => st.forEach(t => seen.add(t))); seen.forEach(t => lineDf[t] = (lineDf[t] || 0) + 1); });
    const nameToks = people.map(c => new Set(tokenize(c.title).filter(t => t.length > 2 && !NAMEPAD.has(t))));
    const nameHits = nameToks.map(ns => qt.filter(t => ns.has(t) && (lineDf[t] || 0) < 2).length);
    const maxName = Math.max(...nameHits);
    const none = { inScope: true, text: "I could not find that in the faculty award records.", sources: [] };
    let idxs = people.map((_, i) => i);
    let content = qt;
    if (maxName > 0) {
      idxs = idxs.filter(i => nameHits[i] === maxName);
      content = qt.filter(t => !idxs.some(i => nameToks[i].has(t)));
    }
    if (!content.length) {
      if (maxName > 0) return { inScope: true, text: idxs.map(i => people[i].text).join("\n\n"), sources: idxs.map(i => people[i].title) };
      return overview ? { inScope: true, text: overview.text, sources: [overview.title] } : null;
    }
    const scored = [];
    idxs.forEach(i => lines[i].forEach((l, j) => {
      const m = content.filter(t => lineSets[i][j].has(t)).length;
      if (m) scored.push({ i, l, m });
    }));
    const best = Math.max(0, ...scored.map(x => x.m));
    if (!best || best < Math.ceil(content.length / 2)) {
      if (maxName > 0) return { inScope: true, text: idxs.map(i => people[i].text).join("\n\n"), sources: idxs.map(i => people[i].title) };
      return force ? none : null;
    }
    const pick = scored.filter(x => x.m === best);
    const shown = pick.slice(0, 15).map(x => `- ${people[x.i].title.replace(/^Awards: /, "")}: ${x.l}`);
    if (pick.length > 15) shown.push(`...and ${pick.length - 15} more.`);
    return { inScope: true, text: "Matching award records:\n" + shown.join("\n"), sources: ["Faculty award records"] };
  }
  function staffLists(index, q) {
    const s1 = index.chunks.find(c => c.id === "staff"), s2 = index.chunks.find(c => c.id === "staff2");
    const want2 = /\b(shift\s*(2|ii|two)|second\s+shift)\b/i.test(q), want1 = /\b(shift\s*(1|i|one)|first\s+shift)\b/i.test(q);
    const lists = want2 && !want1 ? [s2] : want1 && !want2 ? [s1] : [s1, s2];
    return lists.filter(Boolean);
  }
  function answer(index, q) {
    let hits = index.search(q).filter(h => h.score >= THRESHOLD);
    const psoRes = psoAnswer(index, q);
    if (psoRes) return psoRes;
    const phdRes = phdAnswer(index, q);
    if (phdRes) return phdRes;
    const qHasAward = tokenize(q).includes("award");
    if (qHasAward || (hits.length && hits[0].chunk.id.startsWith("awards"))) {
      const r = awardAnswer(index, q, qHasAward);
      if (r) return r;
      hits = hits.filter(h => !h.chunk.id.startsWith("awards"));
    }
    if (tokenize(q).includes("alumnus") || !hits.length || hits[0].chunk.id.startsWith("alumni")) {
      const r = alumniAnswer(index, q);
      if (r) return r;
    }
    if (!hits.length && tokenize(q).includes("programme")) {
      const pl = index.chunks.find(c => c.id === "programmes");
      if (pl) return { inScope: true, text: pl.text, sources: [pl.title] };
    }
    if (!hits.length && tokenize(q).includes("faculty")) {
      const L = staffLists(index, q);
      if (L.length) return { inScope: true, text: L.map(c => c.text).join("\n\n"), sources: L.map(c => c.title) };
    }
    if (!hits.length && /\b(department|about|overview|introduc\w*)\b/i.test(q)) {
      const ov = index.chunks.find(c => c.id === "overview");
      if (ov) return { inScope: true, text: ov.text, sources: [ov.title] };
    }
    if (!hits.length) return { inScope: false, text: "I can only answer questions about the Department of Computer Science, St. Joseph's College (Autonomous). Try asking about staff, the HOD, alumni, placements or contact details.", sources: [] };
    let keep = hits.filter(h => h.score >= hits[0].score * 0.6);
    const guideList = index.chunks.find(c => c.id === "phdguides");
    if (guideList && tokenize(q).includes("guide")) {
      if (hits[0].chunk.id.startsWith("staff-")) return { inScope: true, text: hits[0].chunk.text, sources: [hits[0].chunk.title] };
      return { inScope: true, text: guideList.text, sources: [guideList.title] };
    }
    const top = hits[0].chunk.id;
    if (top === "programmes" || top.startsWith("prog-")) {
      const sel = pickByUnique(index, q, "prog-");
      const pl = index.chunks.find(c => c.id === "programmes");
      if (sel.length) return { inScope: true, text: sel.map(c => c.text).join("\n\n"), sources: sel.map(c => c.title) };
      if (pl) return { inScope: true, text: pl.text, sources: [pl.title] };
    }
    const adminList = index.chunks.find(c => c.id === "administrators");
    const adminCount = keep.filter(h => h.chunk.id.startsWith("admin-")).length;
    if (adminList && (top === "administrators" || adminCount > 1)) {
      return { inScope: true, text: adminList.text, sources: [adminList.title] };
    }
    if (top.startsWith("admin-")) return { inScope: true, text: hits[0].chunk.text, sources: [hits[0].chunk.title] };
    const isList = c => c.id === "staff" || c.id === "staff2";
    const people = keep.filter(h => h.chunk.id.startsWith("staff-")).length;
    if (isList(hits[0].chunk) || people > 1) {
      const L = staffLists(index, q);
      if (L.length) keep = L.map(c => ({ chunk: c, score: hits[0].score }));
    } else if (people === 1) {
      keep = keep.filter(h => !isList(h.chunk));
    }
    if (top.startsWith("staff-")) keep = keep.filter(h => !/^(admin|awards|phdrec)-/.test(h.chunk.id));
    return { inScope: true, text: keep.map(h => h.chunk.text).join("\n\n"), sources: keep.map(h => h.chunk.title) };
  }
  const api = { tokenize, build, answer, THRESHOLD };
  if (typeof module !== "undefined") module.exports = api; else root.CSBot = api;
})(this);