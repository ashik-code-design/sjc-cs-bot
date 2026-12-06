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
    const docs = chunks.map(c => tokenize(c.title + " " + c.text.replace(/Qualifications:[^.]*\./, "").replace(/\([^)]*\)/g, "") + " " + (c.keywords || "")));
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
  function staffLists(index, q) {
    const s1 = index.chunks.find(c => c.id === "staff"), s2 = index.chunks.find(c => c.id === "staff2");
    const want2 = /\b(shift\s*(2|ii|two)|second\s+shift)\b/i.test(q), want1 = /\b(shift\s*(1|i|one)|first\s+shift)\b/i.test(q);
    const lists = want2 && !want1 ? [s2] : want1 && !want2 ? [s1] : [s1, s2];
    return lists.filter(Boolean);
  }
  function answer(index, q) {
    const hits = index.search(q).filter(h => h.score >= THRESHOLD);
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
    const isList = c => c.id === "staff" || c.id === "staff2";
    const people = keep.filter(h => h.chunk.id.startsWith("staff-")).length;
    if (isList(hits[0].chunk) || people > 1) {
      const L = staffLists(index, q);
      if (L.length) keep = L.map(c => ({ chunk: c, score: hits[0].score }));
    } else if (people === 1) {
      keep = keep.filter(h => !isList(h.chunk));
    }
    return { inScope: true, text: keep.map(h => h.chunk.text).join("\n\n"), sources: keep.map(h => h.chunk.title) };
  }
  const api = { tokenize, build, answer, THRESHOLD };
  if (typeof module !== "undefined") module.exports = api; else root.CSBot = api;
})(this);