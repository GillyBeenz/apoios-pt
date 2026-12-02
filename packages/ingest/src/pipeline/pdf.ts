/**
 * Reading a PDF's text layer, without a parser and without the network.
 *
 * The pipeline needs two things out of a PDF, and only two. The text, so an
 * evidence quote can be checked against the document the model read; and the
 * production date, so several versions of the same aviso can be put in order.
 * Neither needs a full parser, and a full parser is a dependency this package
 * does not have.
 *
 * What it replaces mattered more than what it adds. The previous reader scraped
 * `(...)` literals straight out of the raw bytes. In a modern PDF every content
 * stream is `FlateDecode`d, so what it scraped were parentheses that happen to
 * occur inside compressed binary — on a real Portugal 2030 aviso it returned
 * 170 960 characters, of which not one was a Portuguese word. Verification runs
 * against that string, so every quote the model produced would have failed, every
 * field would have been forced to `baixa`, and the notice would have landed in the
 * review queue having cost a paid model call. The same document read here yields
 * 49 642 characters of the actual notice.
 */

import { inflateSync } from "node:zlib";

const ESCAPES: Readonly<Record<string, string>> = {
  n: "\n",
  r: "\r",
  t: "\t",
  b: "\b",
  f: "\f",
};

/** `\(`, `\\`, `\n` and the octal `\351` that carries every accented letter. */
function descodificarLiteral(s: string): string {
  if (!s.includes("\\")) return s;
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!;
    if (c !== "\\") {
      out += c;
      continue;
    }
    const p = s[++i];
    if (p === undefined) break;
    if (p >= "0" && p <= "7") {
      let oct = p;
      while (oct.length < 3) {
        const seguinte = s[i + 1];
        if (seguinte === undefined || seguinte < "0" || seguinte > "7") break;
        oct += s[++i];
      }
      out += String.fromCharCode(parseInt(oct, 8));
    } else if (ESCAPES[p] !== undefined) {
      out += ESCAPES[p];
    } else if (p !== "\n") {
      out += p;
    }
  }
  return out;
}

/**
 * Every stream in the file, inflated where it inflates.
 *
 * Deliberately not driven by the cross-reference table: a damaged or
 * linearised xref is common enough in documents published by hand, and the
 * point here is to get at the text, not to be a conforming reader. Streams that
 * are not Flate — JPEGs, fonts, signatures — throw and are dropped.
 */
function streamsInflados(bytes: Uint8Array): string[] {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const s = b.toString("latin1");
  const partes: string[] = [];
  let i = 0;
  for (;;) {
    const j = s.indexOf("stream", i);
    if (j === -1) break;
    let k = j + 6;
    if (s[k] === "\r") k++;
    if (s[k] === "\n") k++;
    const fim = s.indexOf("endstream", k);
    if (fim === -1) break;
    try {
      partes.push(inflateSync(b.subarray(k, fim)).toString("latin1"));
    } catch {
      // Not a Flate stream, or truncated. Either way there is no text in it.
    }
    i = fim + 9;
  }
  return partes;
}

/**
 * Uma fonte, reduzida ao que decifrar texto precisa dela.
 *
 * Um PDF do Portugal 2030 traz duas espécies de fonte, e isso decide tudo. As que
 * declaram `/WinAnsiEncoding` escrevem um byte por carácter e esse byte **é** o
 * carácter: lêem-se como latin-1 e sempre se leram. As outras são subconjuntos
 * embutidos sem codificação declarada — o byte é um índice de glifo dentro da
 * própria fonte, e sem o CMap `/ToUnicode` não quer dizer nada.
 *
 * Medido nos 123 documentos do primeiro lote: **86 têm `/WinAnsiEncoding` e leem-se
 * bem; 37 não têm**, e desses 19 trazem CMap. É esse o que isto decifra. Os 18 que
 * não têm nem uma coisa nem outra não se resolvem aqui.
 */
interface FonteDoTexto {
  /** 1 para as fontes simples, 2 para as `Type0`/`Identity`. */
  readonly bytesPorCodigo: 1 | 2;
  readonly mapa: ReadonlyMap<number, string>;
}

/**
 * Os objectos soltos do ficheiro: `N 0 obj … endobj`.
 *
 * O fim de cada objecto procura-se com `indexOf` e nao com um `[\s\S]*?` dentro
 * do regex, e a diferenca nao e de estilo. Com o regex lazy, um ficheiro que traga
 * `N 0 obj` sem o `endobj` correspondente faz o motor varrer ate ao fim por cada
 * abertura: medido, 3,2 segundos em 0,9 MB, e cresce com o quadrado — o maior
 * snapshot guardado tem 4,17 MB, o que davam uns sessenta segundos a ler um
 * documento. O `lastIndex` salta para depois do `endobj` para nao reler o
 * interior, e o varrimento todo fica linear: os avisos reais leem-se em 31 a 55 ms.
 *
 * Nao e cautela abstracta. Este leitor ja teve um regex com quantificadores
 * encaixados que levava mais de 110 segundos num stream de 25 KB.
 */
function objectosSoltos(t: string): Map<number, string> {
  const out = new Map<number, string>();
  const re = /(?<![0-9])(\d+)\s+0\s+obj/g;
  for (let m = re.exec(t); m !== null; m = re.exec(t)) {
    const inicio = m.index + m[0].length;
    const fim = t.indexOf("endobj", inicio);
    // Um objecto sem `endobj` e um ficheiro truncado: nao ha corpo em que confiar.
    if (fim === -1) break;
    out.set(Number(m[1]), t.slice(inicio, fim));
    re.lastIndex = fim;
  }
  return out;
}

/** O stream de um objecto, inflado. `null` quando não tem, ou não infla. */
function streamDoObjecto(corpo: string, bytes: Uint8Array): string | null {
  const i = corpo.indexOf("stream");
  if (i === -1) return null;
  let ini = i + "stream".length;
  if (corpo.charCodeAt(ini) === 13) ini++;
  if (corpo.charCodeAt(ini) === 10) ini++;
  const fim = corpo.indexOf("endstream", ini);
  if (fim === -1) return null;
  // O corpo é a fatia latin-1 do ficheiro, por isso cada carácter é um byte e a
  // reconstrução para `Buffer` é exacta.
  const cru = Buffer.from(corpo.slice(ini, fim), "latin1");
  try {
    return inflateSync(cru).toString("latin1");
  } catch {
    return null;
  }
}

/** Os pares código → texto de um CMap `/ToUnicode`. */
function lerCMap(cmap: string): FonteDoTexto | null {
  const mapa = new Map<number, string>();

  const deHex = (h: string): string => {
    // Um valor de `bfchar` pode trazer vários UTF-16BE seguidos — uma ligadura
    // escreve-se com dois.
    let fora = "";
    for (let i = 0; i + 3 < h.length + 1; i += 4) {
      const u = parseInt(h.slice(i, i + 4), 16);
      if (Number.isFinite(u) && u !== 0) fora += String.fromCharCode(u);
    }
    return fora;
  };

  let largura: 1 | 2 | null = null;
  const faixas = /begincodespacerange([\s\S]*?)endcodespacerange/g;
  for (let m = faixas.exec(cmap); m !== null; m = faixas.exec(cmap)) {
    const primeiro = /<([0-9A-Fa-f]+)>/.exec(m[1]!);
    if (primeiro) largura = primeiro[1]!.length <= 2 ? 1 : 2;
  }

  const chars = /beginbfchar([\s\S]*?)endbfchar/g;
  for (let m = chars.exec(cmap); m !== null; m = chars.exec(cmap)) {
    const par = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
    for (let q = par.exec(m[1]!); q !== null; q = par.exec(m[1]!)) {
      if (largura === null) largura = q[1]!.length <= 2 ? 1 : 2;
      mapa.set(parseInt(q[1]!, 16), deHex(q[2]!));
    }
  }

  const faixasBf = /beginbfrange([\s\S]*?)endbfrange/g;
  for (let m = faixasBf.exec(cmap); m !== null; m = faixasBf.exec(cmap)) {
    const trio = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
    for (let q = trio.exec(m[1]!); q !== null; q = trio.exec(m[1]!)) {
      const a = parseInt(q[1]!, 16);
      const z = parseInt(q[2]!, 16);
      const u = parseInt(q[3]!, 16);
      // Uma faixa absurda é um CMap que não se entendeu, e enchê-la gastava
      // memória sem dar texto nenhum.
      if (!Number.isFinite(a) || !Number.isFinite(z) || z < a || z - a > 65_535) {
        continue;
      }
      if (largura === null) largura = q[1]!.length <= 2 ? 1 : 2;
      for (let k = a; k <= z; k++) mapa.set(k, String.fromCharCode(u + (k - a)));
    }
  }

  if (mapa.size === 0) return null;
  return { bytesPorCodigo: largura ?? 1, mapa };
}

/** Nome do recurso (`F1`) → fonte, para uma página. */
function fontesDaPagina(
  corpoDaPagina: string,
  objs: ReadonlyMap<number, string>,
  bytes: Uint8Array,
): Map<string, FonteDoTexto> {
  const fora = new Map<string, FonteDoTexto>();

  // `/Font` escreve-se das duas maneiras, e os dois avisos que isto existe para
  // ler usam uma cada: inline (`/Font<</F1 5 0 R>>`) num, por referencia
  // (`/Font 21 0 R`) no outro. Tratar so a inline foi o primeiro rascunho desta
  // funcao, e nao decifrou um unico dos documentos quebrados.
  const inline = /\/Font\s*<<([\s\S]*?)>>/.exec(corpoDaPagina);
  const indirecto = /\/Font\s+(\d+)\s+0\s+R/.exec(corpoDaPagina);
  const dicionario =
    inline?.[1] ??
    (indirecto ? objs.get(Number(indirecto[1])) : undefined) ??
    null;
  if (dicionario === null) return fora;

  const nomes = /\/([A-Za-z0-9]+)\s+(\d+)\s+0\s+R/g;
  for (let m = nomes.exec(dicionario); m !== null; m = nomes.exec(dicionario)) {
    const corpoDaFonte = objs.get(Number(m[2]));
    if (corpoDaFonte === undefined) continue;
    const ref = /\/ToUnicode\s+(\d+)\s+0\s+R/.exec(corpoDaFonte);
    // Sem CMap a fonte lê-se como sempre se leu, byte a byte. É o caso dos 86
    // documentos que já funcionavam, e é por isso que eles não mudam.
    if (!ref) continue;
    const alvo = objs.get(Number(ref[1]));
    if (alvo === undefined) continue;
    const cmap = streamDoObjecto(alvo, bytes);
    if (cmap === null) continue;
    const fonte = lerCMap(cmap);
    if (fonte !== null) fora.set(m[1]!, fonte);
  }
  return fora;
}

/** As páginas, cada uma com as suas fontes e o seu stream de conteúdo. */
function paginas(
  t: string,
  objs: ReadonlyMap<number, string>,
  bytes: Uint8Array,
): { conteudo: string; fontes: Map<string, FonteDoTexto> }[] {
  const fora: { conteudo: string; fontes: Map<string, FonteDoTexto> }[] = [];
  for (const corpo of objs.values()) {
    if (!/\/Type\s*\/Page[^s]/.test(corpo)) continue;
    const refs = [...corpo.matchAll(/\/Contents\s+(\d+)\s+0\s+R/g)].map((m) =>
      Number(m[1]),
    );
    if (refs.length === 0) continue;
    const fontes = fontesDaPagina(corpo, objs, bytes);
    for (const r of refs) {
      const alvo = objs.get(r);
      if (alvo === undefined) continue;
      const conteudo = streamDoObjecto(alvo, bytes);
      if (conteudo !== null) fora.push({ conteudo, fontes });
    }
  }
  return fora;
}

/**
 * Um literal passado pela fonte corrente.
 *
 * Um código que o CMap não descreve não dá carácter nenhum, de propósito. É um
 * glifo que não se sabe nomear, e pôr um carácter de controlo no lugar dele era
 * pior do que deixar o espaço vazio: a verificação das provas compara texto, e uma
 * falha honesta falha só naquele campo, enquanto um byte de controlo estraga
 * também as palavras ao lado.
 */
function pelaFonte(cru: string, fonte: FonteDoTexto | undefined): string {
  if (fonte === undefined) return cru;
  let fora = "";
  const passo = fonte.bytesPorCodigo;
  for (let i = 0; i + passo <= cru.length; i += passo) {
    const codigo =
      passo === 1
        ? cru.charCodeAt(i)
        : (cru.charCodeAt(i) << 8) | cru.charCodeAt(i + 1);
    fora += fonte.mapa.get(codigo) ?? "";
  }
  return fora;
}

/**
 * A kerning adjustment more negative than this counts as a space.
 *
 * Inside a `TJ` array the numbers are thousandths of an em, moved *backwards*,
 * and a word gap is the only reason to move that far. The threshold is a
 * judgement, not a rule from the spec: too low and every letter pair becomes a
 * word boundary, too high and words run together. Verification normalises
 * whitespace before comparing, so erring towards more spaces is the cheap side.
 */
const RECUO_QUE_VALE_ESPACO = -120;

/**
 * Text out of one content stream.
 *
 * Hand-written scanner rather than a regular expression: the shape being matched
 * is `[(a) -5 (b)] TJ`, and a regex for it needs nested quantifiers, which on a
 * 25 KB stream backtracks for minutes.
 *
 * The join matters as much as the scan. A `TJ` array holds one document word cut
 * into a dozen literals with kerning between them — `[(O)-5(s)8( F)1(u)...]` is
 * "Os Fu…". Joining those with a space, which the previous reader did, shreds
 * every word in the document into letters.
 */
function textoDoStream(
  t: string,
  fontes: ReadonlyMap<string, FonteDoTexto> = new Map(),
): string {
  const saida: string[] = [];
  let ultimo = "";
  const emitir = (s: string): void => {
    if (s.length === 0) return;
    saida.push(s);
    ultimo = s[s.length - 1]!;
  };
  const espaco = (): void => {
    if (ultimo !== "" && ultimo !== " " && ultimo !== "\n") emitir(" ");
  };

  let pendentes: string[] = [];
  // Operands pile up before their operator in PostScript order, so the scanner
  // has to keep them to read `Tm`'s `e f` and `Td`'s `tx ty`.
  let operandos: number[] = [];
  // `/F1 6 Tf` escolhe a fonte, e sem saber qual e nao se decifra um subconjunto
  // embutido: o mesmo byte e uma letra numa fonte e outra coisa na seguinte. Os
  // CMaps do mesmo documento contradizem-se em 123 e 180 codigos em dois dos
  // avisos medidos, por isso um mapa unico por documento estaria errado.
  let ultimoNome = "";
  let fonteCorrente: FonteDoTexto | undefined = undefined;
  let linhaAnterior: number | null = null;
  let i = 0;
  const n = t.length;

  while (i < n) {
    const c = t.charCodeAt(i);

    if (c === 47 /* / */) {
      // Um nome de recurso. Guarda-se porque o `Tf` vem depois dele, e nao se
      // limpa `pendentes`: um operando nao termina texto nenhum.
      let j = i + 1;
      while (j < n) {
        const d = t.charCodeAt(j);
        const eNome =
          (d >= 65 && d <= 90) ||
          (d >= 97 && d <= 122) ||
          (d >= 48 && d <= 57) ||
          d === 43 ||
          d === 45 ||
          d === 46 ||
          d === 95;
        if (!eNome) break;
        j++;
      }
      ultimoNome = t.slice(i + 1, j);
      i = j;
      continue;
    }

    if (c === 40 /* ( */) {
      let j = i + 1;
      let prof = 1;
      const ini = j;
      while (j < n) {
        const d = t.charCodeAt(j);
        if (d === 92 /* \ */) {
          j += 2;
          continue;
        }
        if (d === 40) prof++;
        else if (d === 41 /* ) */ && --prof === 0) break;
        j++;
      }
      pendentes.push(
        pelaFonte(descodificarLiteral(t.slice(ini, j)), fonteCorrente),
      );
      i = j + 1;
      continue;
    }

    if ((c >= 48 && c <= 57) || c === 45 /* - */ || c === 46 /* . */) {
      let j = i;
      while (j < n) {
        const d = t.charCodeAt(j);
        if ((d >= 48 && d <= 57) || d === 45 || d === 46) j++;
        else break;
      }
      const valor = Number(t.slice(i, j));
      if (pendentes.length > 0 && valor < RECUO_QUE_VALE_ESPACO) {
        pendentes.push(" ");
      }
      if (Number.isFinite(valor)) operandos.push(valor);
      i = j;
      continue;
    }

    if (
      (c >= 65 && c <= 90) ||
      (c >= 97 && c <= 122) ||
      c === 42 /* * */ ||
      c === 39 /* ' */ ||
      c === 34 /* " */
    ) {
      let j = i;
      while (j < n) {
        const d = t.charCodeAt(j);
        if (
          (d >= 65 && d <= 90) ||
          (d >= 97 && d <= 122) ||
          (d >= 48 && d <= 57) ||
          d === 42 ||
          d === 39 ||
          d === 34
        ) {
          j++;
        } else break;
      }
      const op = t.slice(i, j);
      if (op === "Tf") {
        fonteCorrente = fontes.get(ultimoNome);
        pendentes = [];
        operandos = [];
      } else if (op === "Tj" || op === "TJ") {
        emitir(pendentes.join(""));
        pendentes = [];
        operandos = [];
      } else if (op === "'" || op === '"') {
        // Both move to the next line before showing the string.
        espaco();
        emitir(pendentes.join(""));
        pendentes = [];
      } else if (op === "Tm" || op === "Td" || op === "TD") {
        // A pen move is only a word break when it changes LINE.
        //
        // This branch used to emit a space for every `Td`/`Tm`/`ET`, on the
        // reasoning that "the pen moved without printing: a line or a cell
        // boundary". A line break is one reason the pen moves; it is not the
        // only one, and treating it as the only one cost 123 of 123 extractions
        // their evidence. Real avisos are laid out with one `Tm` per `TJ` — 82
        // of each in the PT2030 fixture — because the generator positions every
        // run exactly. So the old rule fired between every pair of runs, and
        // wherever a run was split mid-token it split the token:
        // `LISBOA2030-2023-12` came out as `LISBOA2030 - 2023 - 1 2` and
        // `29/12/2023` as `29 / 12 /2023`. The model reads those correctly and
        // quotes them whole, so every quote containing a reference or a date
        // failed the verbatim check — and `verificarProvas` failing is a field
        // forced to `baixa`, which is the alert gate shut.
        //
        // Intra-line spaces need no inferring: the generator writes them as
        // literal space characters inside the array — `(s)7( )6(Fundos)` is
        // "s Fundos". Trusting those and inferring only the line break is why
        // this reads the document instead of shredding it.
        // `Tm a b c d e f` sets the matrix outright, so `f` is an absolute y.
        // `Td tx ty` / `TD` move *relative* to the start of the current line, so
        // `ty` is a delta and a non-zero one is itself the line change — there
        // is no absolute y to compare. Reading `ty` as an absolute coordinate
        // was a bug in the first draft of this fix.
        if (op === "Tm") {
          const y = operandos.length >= 6 ? operandos[operandos.length - 1] : undefined;
          if (y === undefined || y !== linhaAnterior) espaco();
          if (y !== undefined) linhaAnterior = y;
        } else {
          const ty = operandos.length >= 2 ? operandos[operandos.length - 1] : undefined;
          if (ty === undefined || ty !== 0) {
            espaco();
            // The absolute line is no longer known from here on.
            if (linhaAnterior !== null && ty !== undefined) linhaAnterior += ty;
            else linhaAnterior = null;
          }
        }
        pendentes = [];
        operandos = [];
      } else if (op === "T*") {
        // Explicitly the next line, no operands to read.
        espaco();
        linhaAnterior = null;
        pendentes = [];
        operandos = [];
      } else if (op === "ET") {
        // End of a text object. Not a line break on its own: avisos wrap every
        // single run in its own `BT`…`ET`, so spacing here was the same defect.
        pendentes = [];
        operandos = [];
      } else {
        // Any other operator consumed its operands; they are not text.
        pendentes = [];
        operandos = [];
      }
      i = j;
      continue;
    }

    i++;
  }

  return saida.join("");
}

/**
 * The document's text, or `""` when there is none to be had.
 *
 * An empty result is a real answer and not an error: a scanned aviso has no text
 * layer at all, and the honest consequence is that its evidence cannot be
 * verified and the extraction goes to review.
 */
export function textoDoPdf(bytes: Uint8Array | null): string {
  if (!bytes || bytes.length === 0) return "";

  const limpar = (partes: readonly string[]): string =>
    partes.join(" ").replace(/\s+/g, " ").trim();

  // Primeiro pelas paginas, porque e a unica forma de saber que fonte decifra que
  // byte: a pagina diz quais sao os seus recursos e qual e o seu stream. Sem essa
  // ligacao so ha o ficheiro todo de uma vez, e os CMaps de um mesmo aviso
  // contradizem-se — 123 e 180 codigos em dois dos medidos.
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const objs = objectosSoltos(b.toString("latin1"));
  const paginasDoFicheiro = paginas(b.toString("latin1"), objs, bytes);
  if (paginasDoFicheiro.length > 0) {
    const texto = limpar(
      paginasDoFicheiro
        .filter((pg) => pg.conteudo.includes("TJ") || pg.conteudo.includes("Tj"))
        .map((pg) => textoDoStream(pg.conteudo, pg.fontes)),
    );
    if (texto.length > 0) return texto;
  }

  // Um PDF cujas paginas nao se encontram — objectos dentro de um `ObjStm`, um
  // xref que nao se segue sem parser — continua a ser lido como antes: todos os
  // streams de uma vez, byte a byte. Da o texto certo para as 86 fontes com
  // `/WinAnsiEncoding` dos 123 avisos medidos, que e onde esta a maioria.
  return limpar(
    streamsInflados(bytes)
      .filter((pg) => pg.includes("TJ") || pg.includes("Tj"))
      .map((pg) => textoDoStream(pg)),
  );
}

const CAMPOS_DE_DATA = ["ModDate", "CreationDate"] as const;

/**
 * When the file was produced, as `YYYY-MM-DDTHH:MM:SS`, or `null`.
 *
 * `ModDate` first, `CreationDate` as fallback: a notice republished from the same
 * Word document keeps its creation date and gets a new modification date.
 *
 * This is the producer's clock, not a signature, and it says when the *file* was
 * made — not when the aviso was signed. Of 52 documents on 12 Portugal 2030
 * notices, three carried a digital signature and all 52 carried this date. It is
 * the only witness there is, which is a reason to use it and also a reason to
 * write down what it is not.
 *
 * The offset in the PDF (`+01'00'`) is dropped rather than applied. Turning it
 * into UTC would be arithmetic on a field these producers fill inconsistently —
 * the same publisher writes `Z`, `+00'00'` and `+01'00'` — and the only use for
 * this value is ordering versions of one notice, which are produced in one place.
 */
export function dataDoPdf(bytes: Uint8Array | null): string | null {
  if (!bytes || bytes.length === 0) return null;
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // The Info dictionary usually lives inside a compressed object stream, so the
  // raw bytes are searched first and the inflated ones after.
  const fontes = [b.toString("latin1"), ...streamsInflados(bytes)];
  for (const campo of CAMPOS_DE_DATA) {
    const re = new RegExp(`\\/${campo}\\s*\\(D:(\\d{8,14})`);
    for (const fonte of fontes) {
      const m = re.exec(fonte);
      if (m === null) continue;
      const d = m[1]!.padEnd(14, "0");
      return (
        `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` +
        `T${d.slice(8, 10)}:${d.slice(10, 12)}:${d.slice(12, 14)}`
      );
    }
  }
  return null;
}
