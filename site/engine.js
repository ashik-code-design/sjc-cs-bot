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
  // Course pattern: "MCA semester 1 courses", "credits of Operating Systems", "25UCS43CC07", "electives in semester 5".
  const COURSE_RE = /\b(semesters?|sems?|syllabus|credits?|curriculum|pattern|subjects?|courses?|electives?|practicals?|core\s+course|course\s+code)\b|\b\d{2}[a-z]{2,4}\d{1,2}[a-z]{0,2}\d{0,2}\b/i;
  const COURSE_GENERIC = new Set("semester semesters sem sems course courses subject subjects list all any who which what show give details detail credit credits hour hours code codes programme program pattern curriculum syllabus bsc mca b sc bachelor master undergraduate postgraduate ug pg total first second third fourth fifth sixth 1st 2nd 3rd 4th 5th 6th has have".split(" "));
  const ORD = { first: 1, "1st": 1, second: 2, "2nd": 2, third: 3, "3rd": 3, fourth: 4, "4th": 4, fifth: 5, "5th": 5, sixth: 6, "6th": 6 };
  function courseAnswer(index, q) {
    const bsc = /\b(bsc|b\.?\s?sc|bachelor\w*|undergraduate|ug)\b/i.test(q);
    const mca = /\b(mca|master\w*|postgraduate|pg)\b/i.test(q);
    const progs = (bsc && !mca) ? ["bsc"] : (mca && !bsc) ? ["mca"] : ["bsc", "mca"];
    let sem = null, m;
    if ((m = q.match(/\b(?:semester|sem)\s*-?\s*(\d)\b/i))) sem = +m[1];
    else if ((m = q.match(/\b(first|second|third|fourth|fifth|sixth|[1-6](?:st|nd|rd|th))\s+(?:semester|sem)\b/i))) sem = ORD[m[1].toLowerCase()];
    const overview = index.chunks.find(c => c.id === "course-overview");
    let chunks = index.chunks.filter(c => /^course-(bsc|mca)-(\d|v)$/.test(c.id) && progs.includes(c.id.split("-")[1]));
    if (sem) chunks = chunks.filter(c => c.id.endsWith("-" + sem));
    if (!chunks.length) return null;
    const raw = (q.toLowerCase().match(/[a-z0-9]+/g) || []).filter(w => !STOP.has(w) && !COURSE_GENERIC.has(w) && !(sem && w === String(sem)));
    const qt = [...new Set(raw.map(w => stem(SYN[w] || w)))];
    if (!qt.length) {
      if (sem) return { inScope: true, text: chunks.map(c => c.text).join("\n\n"), sources: chunks.map(c => c.title) };
      if (!overview || !/pattern|syllabus|curriculum|credit|total|semesters?|overview/i.test(q)) return null;
      const blocks = overview.text.split("\n\n");
      const text = progs.length === 1 ? blocks[0] + "\n\n" + blocks[progs[0] === "bsc" ? 1 : 2] : overview.text;
      return { inScope: true, text, sources: [overview.title] };
    }
    const scored = [];
    chunks.forEach(c => {
      const label = c.id.startsWith("course-bsc") ? "B.Sc." : "MCA";
      const semLabel = c.id.endsWith("-v") ? "Part V" : "Sem " + c.id.split("-")[2];
      c.text.split("\n").slice(1).forEach(l => {
        const line = l.replace(/^\d+\.\s*/, "");
        const st = new Set(tokenize(line));
        const mm = qt.filter(t => st.has(t)).length;
        if (mm) scored.push({ line: `[${label} ${semLabel}] ${line}`, mm });
      });
    });
    const best = Math.max(0, ...scored.map(x => x.mm));
    if (!best || best < Math.ceil(qt.length / 2)) return null;
    const pick = scored.filter(x => x.mm === best);
    const shown = pick.slice(0, 20).map(x => "- " + x.line);
    if (pick.length > 20) shown.push(`...and ${pick.length - 20} more.`);
    return { inScope: true, text: "Matching courses:\n" + shown.join("\n"), sources: ["Course pattern"] };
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
  function baseAnswer(index, q) {
    let hits = index.search(q).filter(h => h.score >= THRESHOLD);
    const psoRes = psoAnswer(index, q);
    if (psoRes) return psoRes;
    const phdRes = phdAnswer(index, q);
    if (phdRes) return phdRes;
    if (COURSE_RE.test(q) || (hits.length && hits[0].chunk.id.startsWith("course-"))) {
      const cr = courseAnswer(index, q);
      if (cr) return cr;
      hits = hits.filter(h => !h.chunk.id.startsWith("course-"));
    }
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
  // ---- Publications + placements-by-year ----
  const PUB_NAMEPAD = new Set(["dr", "ms", "mr", "rev", "sj"]);
  const PUB_RE = /\b(papers?|publications?|published|publish|journals?|articles?|research\s+papers?)\b/i;
  const PUB_GENERIC = new Set("paper papers publication publications published publish journal journals article articles research how many number total count list all any who which what show give of by in from on year years faculty staff department computer science dr ms mr rev sj titles title written wrote author authored details".split(" "));
    const words = q => (q.toLowerCase().match(/[a-z0-9]+/g) || []);

  function parsePubs(index) {
    return index.chunks.filter(c => /^pubs-/.test(c.id)).map(c => {
      const name = c.title.replace(/^Publications:\s*/, "");
      const papers = c.text.split("\n").slice(1).map(l => {
        const m = l.match(/^\d+\.\s(.*?) \| (.*) \| (\d{4})$/);
        return m ? { title: m[1], venue: m[2], year: +m[3] } : null;
      }).filter(Boolean);
      const nameToks = new Set(words(name).filter(w => w.length > 2 && !PUB_NAMEPAD.has(w)).map(stem));
      return { chunk: c, name, papers, nameToks };
    });
  }

  function publicationAnswer(index, q) {
    if (!PUB_RE.test(q)) return null;
    if (/\bawards?\b/i.test(q)) return null;           // "best paper award" -> award logic
    const people = parsePubs(index);
    if (!people.length) return null;
    const overview = index.chunks.find(c => c.id === "publications");
    const years = (q.match(/\b(19|20)\d{2}\b/g) || []).map(Number);
    const countQ = /\b(how many|number of|count|total)\b/i.test(q);

    const qw = [...new Set(words(q).map(stem))];
    // faculty: pick people whose name tokens appear in the question
    const hits = people.map(p => qw.filter(t => p.nameToks.has(t)).length);
    const maxHit = Math.max(0, ...hits);
    let pool = people;
    let nameUsed = new Set();
    if (maxHit > 0) {
      pool = people.filter((p, i) => hits[i] === maxHit);
      pool.forEach(p => qw.forEach(t => p.nameToks.has(t) && nameUsed.add(t)));
    }
    // topic keywords (e.g. "blockchain", "sentiment analysis")
    const kws = qw.filter(t => !PUB_GENERIC.has(t) && !PUB_GENERIC.has(t + "s") && !nameUsed.has(t) && !/^(19|20)\d{2}$/.test(t) && t.length > 1);

    let rows = [];
    pool.forEach(p => p.papers.forEach(x => rows.push({ who: p.name, ...x })));
    if (years.length) rows = rows.filter(r => years.includes(r.year));
    let kwNote = "";
    if (kws.length) {
      const need = Math.ceil(kws.length / 2);
      const f = rows.filter(r => { const st = new Set(tokenize(r.title + " " + r.venue)); return kws.filter(t => st.has(t)).length >= need; });
      rows = f; kwNote = ` on "${kws.join(" ")}"`;
    }
    if (maxHit === 0 && !years.length && !kws.length) {
      return overview ? { inScope: true, text: overview.text, sources: [overview.title] } : null;
    }
    if (!rows.length) return { inScope: true, text: "I could not find matching papers in the faculty publication records.", sources: [] };

    const scope = (maxHit > 0 && pool.length === 1 ? ` by ${pool[0].name}` : "") + (years.length ? ` in ${years.join(", ")}` : "") + kwNote;
    if (countQ) {
      if (maxHit > 0 && pool.length === 1 && !years.length && !kws.length)
        return { inScope: true, text: `${pool[0].name} has ${rows.length} unique papers listed.`, sources: [pool[0].chunk.title] };
      const by = {}; rows.forEach(r => by[r.who] = (by[r.who] || 0) + 1);
      const tbl = Object.entries(by).sort((a, b) => b[1] - a[1]).map(([w, n]) => `- ${w}: ${n}`).join("\n");
      return { inScope: true, text: `${rows.length} unique papers${scope}:\n` + tbl, sources: ["Faculty publications"] };
    }
    rows.sort((a, b) => b.year - a.year);
    const multi = !(maxHit > 0 && pool.length === 1);
    const MAX = 20;
    const shown = rows.slice(0, MAX).map((r, i) => `${i + 1}. ${r.title} - ${r.venue} (${r.year})` + (multi ? ` [${r.who}]` : ""));
    if (rows.length > MAX) shown.push(`...and ${rows.length - MAX} more. Ask with a year or topic to narrow down.`);
    return { inScope: true, text: `Papers${scope} (${rows.length}):\n` + shown.join("\n"), sources: ["Faculty publications"] };
  }

  function placementAnswer(index, q) {
    if (!/\b(placed|placements?|recruit\w*|campus)\b/i.test(q)) return null;
    const c = index.chunks.find(x => x.id === "placements-years");
    if (!c) return null;
    const rows = c.text.split("\n").slice(1).map(l => {
      const m = l.match(/^\d+\.\s(\S+)\s-\s(\d+)$/);
      if (!m) return null;
      const yrs = (m[1].match(/\d{4}/) || [])[0] ? [] : [];
      const a = +m[1].slice(0, 4);
      const set = new Set([a]);
      const end = m[1].match(/^\d{4}-(\d{2})$/);
      if (end) set.add(Math.floor(a / 100) * 100 + +end[1]);
      return { label: m[1], n: +m[2], set };
    }).filter(Boolean);
    const years = (q.match(/\b(19|20)\d{2}\b/g) || []).map(Number);
    const total = rows.reduce((s, r) => s + r.n, 0);
    if (years.length) {
      const pick = rows.filter(r => years.some(y => r.set.has(y)));
      if (!pick.length) return { inScope: true, text: `No placement count is listed for ${years.join(", ")}. Years listed: ${rows.map(r => r.label).join(", ")}.`, sources: [c.title] };
      let text = pick.map(r => `${r.label}: ${r.n}`).join("\n");
      if (years.includes(2024)) {
        const d = index.chunks.find(x => x.id === "placements");
        if (d) text += "\n\n" + d.text;
      }
      return { inScope: true, text: "Placements (count listed on the page):\n" + text, sources: [c.title] };
    }
    if (/\b(how many|total|count|number)\b/i.test(q))
      return { inScope: true, text: `Total across all listed years: ${total}.\n\n` + c.text, sources: [c.title] };
    if (/\b(year|years|yearwise|year-wise|each|by)\b/i.test(q))
      return { inScope: true, text: c.text, sources: [c.title] };
    return null; // fall through to your existing placement answer
  }

  // ---- Retired faculty ----
  function retiredAnswer(index, q) {
    if (!/\b(retired|retire|retirement|former|emeritus|ex-?faculty)\b/i.test(q)) return null;
    const c = index.chunks.find(x => x.id === "retired-faculty");
    if (!c) return null;
    const lines = c.text.split("\n").slice(1).map(l => l.replace(/^\d+\.\s*/, ""));
    const raw = (q.toLowerCase().match(/[a-z0-9]+/g) || []).filter(w => !STOP.has(w) && !RET_GENERIC.has(w));
    const qt = [...new Set(raw.map(w => stem(SYN[w] || w)))];
    if (qt.length) {
      const scored = lines.map(l => { const st = new Set(tokenize(l)); return { l, m: qt.filter(t => st.has(t)).length }; });
      const best = Math.max(0, ...scored.map(x => x.m));
      if (best && best >= Math.ceil(qt.length / 2))
        return { inScope: true, text: "Retired faculty matching your question:\n" + scored.filter(x => x.m === best).map(x => "- " + x.l).join("\n"), sources: [c.title] };
      return { inScope: true, text: "I could not find that in the retired faculty list.\n\n" + c.text, sources: [c.title] };
    }
    return { inScope: true, text: c.text, sources: [c.title] };
  }
  const RET_GENERIC = new Set("retired retire retirement former emeritus ex faculty staff teacher teachers professor professors members member names name list all any who which of the department computer science dr mr ms rev sj is was".split(" "));

  // ---- Books (also book chapters and patents) ----
  const BOOK_RE = /\b(books?|textbooks?|chapters?|manuals?|patents?|authored|author|publishers?)\b/i;
  const BOOK_GENERIC = new Set("book books textbook textbooks chapter chapters manual manuals patent patents author authored publisher publishers publish published publication publications write writes written wrote has have had by of in from on year years faculty staff department computer science dr ms mr rev sj how many number total count list all any who which what show give details title titles".split(" "));
  function parseBooks(index) {
    return index.chunks.filter(c => c.id.startsWith("books-")).map(c => {
      const name = c.title.replace(/^Books:\s*/, "");
      const items = c.text.split("\n").slice(1).map(l => {
        const m = l.match(/^\d+\.\s(.*?) \| (.*) \| (\d{4}|year not listed)$/);
        return m ? { title: m[1], publisher: m[2], year: m[3] === "year not listed" ? null : +m[3] } : null;
      }).filter(Boolean);
      const nameToks = new Set(words(name).filter(w => w.length > 1 && !PUB_NAMEPAD.has(w)).map(stem));
      return { chunk: c, name, items, nameToks };
    });
  }
  function bookAnswer(index, q) {
    if (!BOOK_RE.test(q) || /\bpapers?\b/i.test(q)) return null;
    const people = parseBooks(index);
    if (!people.length) return null;
    const overview = index.chunks.find(c => c.id === "books");
    const years = (q.match(/\b(19|20)\d{2}\b/g) || []).map(Number);
    const countQ = /\b(how many|number of|count|total)\b/i.test(q);
    const qw = [...new Set(words(q).map(stem))];
    const hits = people.map(p => qw.filter(t => p.nameToks.has(t) && t.length > 2).length);
    const maxHit = Math.max(0, ...hits);
    let pool = people, nameUsed = new Set();
    if (maxHit > 0) {
      pool = people.filter((p, i) => hits[i] === maxHit);
      pool.forEach(p => qw.forEach(t => p.nameToks.has(t) && nameUsed.add(t)));
    }
    const kws = qw.filter(t => !STOP.has(t) && !BOOK_GENERIC.has(t) && !BOOK_GENERIC.has(t + "s") && !nameUsed.has(t) && !/^(19|20)\d{2}$/.test(t) && t.length > 1);
    let rows = [];
    pool.forEach(p => p.items.forEach(x => rows.push({ who: p.name, ...x })));
    if (years.length) rows = rows.filter(r => years.includes(r.year));
    let kwNote = "";
    if (kws.length) {
      const need = Math.ceil(kws.length / 2);
      rows = rows.filter(r => { const st = new Set(tokenize(r.title + " " + r.publisher)); return kws.filter(t => st.has(t)).length >= need; });
      kwNote = ` matching "${kws.join(" ")}"`;
    }
    if (maxHit === 0 && !years.length && !kws.length) return overview ? { inScope: true, text: overview.text, sources: [overview.title] } : null;
    if (!rows.length) return { inScope: true, text: "I could not find matching books in the faculty records.", sources: [] };
    const single = maxHit > 0 && pool.length === 1;
    const scope = (single ? ` by ${pool[0].name}` : "") + (years.length ? ` in ${years.join(", ")}` : "") + kwNote;
    if (countQ) {
      if (single && !years.length && !kws.length)
        return { inScope: true, text: `${pool[0].name} has ${rows.length} book entries listed.`, sources: [pool[0].chunk.title] };
      const by = {}; rows.forEach(r => by[r.who] = (by[r.who] || 0) + 1);
      return { inScope: true, text: `${rows.length} book entries${scope}:\n` + Object.entries(by).sort((a, b) => b[1] - a[1]).map(([w, n]) => `- ${w}: ${n}`).join("\n"), sources: ["Faculty books"] };
    }
    rows.sort((a, b) => (b.year || 0) - (a.year || 0));
    const MAX = 20;
    const shown = rows.slice(0, MAX).map((r, i) => `${i + 1}. ${r.title} - ${r.publisher} (${r.year || "year not listed"})` + (single ? "" : ` [${r.who}]`));
    if (rows.length > MAX) shown.push(`...and ${rows.length - MAX} more. Ask with a name, year or topic to narrow down.`);
    return { inScope: true, text: `Books${scope} (${rows.length}):\n` + shown.join("\n"), sources: ["Faculty books"] };
  }
  function answer(index, q) { return retiredAnswer(index, q) || bookAnswer(index, q) || publicationAnswer(index, q) || placementAnswer(index, q) || baseAnswer(index, q); }
  const api = { tokenize, build, answer, THRESHOLD };
  if (typeof module !== "undefined") module.exports = api; else root.CSBot = api;
})(this);