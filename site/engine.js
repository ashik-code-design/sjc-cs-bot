(function (root) {
  const STOP = new Set("a an the is are was were of in on at to for and or with about me tell what who which how do does did can you your please give list show any there their his her it this that from by i".split(" "));
  const SYN = {placed:"placement",placements:"placement",job:"placement",jobs:"placement",company:"placement",companies:"placement",hired:"placement",recruiters:"placement",
    alumni:"alumnus",alumnae:"alumnus",alumnus:"alumnus",graduate:"alumnus",graduates:"alumnus",
    email:"contact",mail:"contact",phone:"contact",call:"contact",number:"contact",address:"contact",location:"contact",reach:"contact",
    cse:"computer",hod:"head",
    teacher:"faculty",teachers:"faculty",professor:"faculty",professors:"faculty",lecturer:"faculty",staff:"faculty",members:"faculty"};
  const stem = w => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) ? w.slice(0, -1) : w;
  function tokenize(s) {
    return (s.toLowerCase().match(/[a-z0-9]+/g) || []).filter(w => !STOP.has(w)).map(w => stem(SYN[w] || w));
  }
  function build(chunks) {
    const docs = chunks.map(c => tokenize(c.title + " " + c.text + " " + (c.keywords || "")));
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
  function answer(index, q) {
    const hits = index.search(q).filter(h => h.score >= THRESHOLD);
    if (!hits.length && tokenize(q).includes("faculty")) {
      const all = index.chunks.find(c => c.id === "staff");
      if (all) return { inScope: true, text: all.text, sources: [all.title] };
    }
    if (!hits.length) return { inScope: false, text: "I can only answer questions about the Department of Computer Science, St. Joseph's College (Autonomous). Try asking about staff, the HOD, alumni, placements or contact details.", sources: [] };
    let keep = hits.filter(h => h.score >= hits[0].score * 0.6);
    if (keep.filter(h => h.chunk.id.startsWith("staff-")).length > 1) {
      const all = index.chunks.find(c => c.id === "staff");
      if (all) keep = [{ chunk: all, score: hits[0].score }];
    }
    return { inScope: true, text: keep.map(h => h.chunk.text).join("\n\n"), sources: keep.map(h => h.chunk.title) };
  }
  const api = { tokenize, build, answer, THRESHOLD };
  if (typeof module !== "undefined") module.exports = api; else root.CSBot = api;
})(this);