import { readFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { formaComparavel } from "@apoios/core";
import { dataDoPdf, textoDoPdf } from "./pdf.ts";

/**
 * A PDF built here, rather than captured.
 *
 * The real fixture below proves the reader works on a document nobody here
 * wrote. This one proves the operator semantics, which a captured file cannot:
 * the producer that made it happens never to use a `TJ` kerning gap or an octal
 * escape, so a test that only read that file would leave both branches unproven.
 */
function pdfComStream(conteudo: string): Uint8Array {
  const comprimido = deflateSync(Buffer.from(conteudo, "latin1"));
  const cabecalho = Buffer.from(
    "%PDF-1.7\n1 0 obj\n<< /Length " +
      String(comprimido.length) +
      " /Filter /FlateDecode >>\nstream\n",
    "latin1",
  );
  const cauda = Buffer.from("\nendstream\nendobj\n%%EOF\n", "latin1");
  return Buffer.concat([cabecalho, comprimido, cauda]);
}

describe("textoDoPdf", () => {
  it("lê o texto de dentro de um stream comprimido", () => {
    const pdf = pdfComStream("BT /F1 12 Tf (Candidaturas abertas) Tj ET");
    expect(textoDoPdf(pdf)).toBe("Candidaturas abertas");
  });

  it("junta os pedaços de um array TJ sem os separar", () => {
    // É assim que um PDF real guarda uma palavra: cortada em literais, com o
    // ajuste de espacejamento pelo meio. Separá-los por espaços — o que o leitor
    // anterior fazia — desfaz todas as palavras do documento.
    const pdf = pdfComStream("BT [(O)-5(s) 8( F)1(u)1(n)1(d)2(o)8(s)] TJ ET");
    expect(textoDoPdf(pdf)).toBe("Os Fundos");
  });

  it("trata um recuo grande dentro do array como espaço", () => {
    const pdf = pdfComStream("BT [(Aviso)-350(aberto)] TJ ET");
    expect(textoDoPdf(pdf)).toBe("Aviso aberto");
  });

  it("descodifica o octal, que é onde vivem os acentos", () => {
    // \347 = ç, \343 = ã, \355 = í.
    const pdf = pdfComStream("BT (Altera\\347\\343o do aviso eleg\\355vel) Tj ET");
    expect(textoDoPdf(pdf)).toBe("Alteração do aviso elegível");
  });

  it("descodifica os parênteses escapados sem se perder a contar", () => {
    const pdf = pdfComStream("BT (a al\\355nea a\\051 do artigo) Tj ET");
    expect(textoDoPdf(pdf)).toBe("a alínea a) do artigo");
  });

  it("separa o que foi impresso em linhas diferentes", () => {
    // y diferente (700, 680): linha nova, logo espaço.
    const pdf = pdfComStream(
      "BT 1 0 0 1 50 700 Tm (Prazo) Tj 1 0 0 1 50 680 Tm (30 dias) Tj ET",
    );
    expect(textoDoPdf(pdf)).toBe("Prazo 30 dias");
  });

  it("NÃO separa o que foi posicionado na mesma linha", () => {
    // O defeito que custou 123 de 123 extracções as suas provas. Um aviso a
    // sério traz um `Tm` por cada `TJ` — 82 de cada na fixture do PT2030 —
    // porque o gerador posiciona cada pedaço ao x exacto. Com um espaço por
    // cada `Tm`, um código partido em pedaços saía partido.
    const pdf = pdfComStream(
      "BT 1 0 0 1 50 700 Tm (LISBOA2030) Tj 1 0 0 1 90 700 Tm (-2023-1) Tj " +
        "1 0 0 1 130 700 Tm (2) Tj ET",
    );
    expect(textoDoPdf(pdf)).toBe("LISBOA2030-2023-12");
  });

  it("não separa quando o `Td` anda na horizontal, só quando muda de linha", () => {
    // `Td tx ty` é relativo: `ty` é um delta, e só um delta não-nulo é linha
    // nova. Ler o `ty` como um y absoluto foi um erro do primeiro rascunho
    // desta correcção.
    const mesmaLinha = pdfComStream(
      "BT 50 700 Td (29/) Tj 20 0 Td (12/2023) Tj ET",
    );
    expect(textoDoPdf(mesmaLinha)).toBe("29/12/2023");

    const linhaNova = pdfComStream(
      "BT 50 700 Td (Prazo) Tj 0 -20 Td (30 dias) Tj ET",
    );
    expect(textoDoPdf(linhaNova)).toBe("Prazo 30 dias");
  });

  it("confia nos espaços que o documento escreve, em vez de os inventar", () => {
    // Os espaços verdadeiros vêm explícitos nos literais: `(s)7( )6(Fundos)`.
    // Inferir mais do que a mudança de linha é inventar.
    const pdf = pdfComStream("BT [(de)-5( )6(si)] TJ ET");
    expect(textoDoPdf(pdf)).toBe("de si");
  });

  it("ignora os operandos dos operadores que não são de texto", () => {
    // `/GS0 gs` e o `re`/`W n` do recorte aparecem entre o texto em qualquer
    // documento real. Nada disso é texto.
    const pdf = pdfComStream(
      "q 49.32 23.52 198.24 14.76 re W n /GS0 gs BT (Elegível) Tj ET Q",
    );
    expect(textoDoPdf(pdf)).toBe("Elegível");
  });

  it("devolve vazio sem bytes, que é uma resposta e não um erro", () => {
    expect(textoDoPdf(null)).toBe("");
    expect(textoDoPdf(new Uint8Array())).toBe("");
  });

  it("devolve vazio para um PDF sem camada de texto", () => {
    // Um aviso digitalizado. A consequência honesta é a fila de revisão.
    expect(textoDoPdf(pdfComStream("q 1 0 0 1 0 0 cm /Im0 Do Q"))).toBe("");
  });
});

const AVISO_REAL = new URL(
  "../sources/comum/fixtures-permanentes/pt2030-aviso-lisboa2030-2023-12-alteracao.pdf",
  import.meta.url,
);

describe("textoDoPdf, contra um aviso a sério", () => {
  const bytes = readFileSync(AVISO_REAL);
  const texto = textoDoPdf(bytes);

  it("lê português, e não o binário comprimido que o leitor anterior lia", () => {
    // O leitor anterior devolvia 170 960 caracteres para o aviso grande desta
    // mesma fonte, e não continha uma única palavra portuguesa: raspava
    // parênteses de dentro dos streams comprimidos. É este o caso que motiva o
    // módulo, por isso está aqui escrito como asserção e não como comentário.
    expect(texto).toContain("ALTERAÇÃO DO AVISO");
    expect(texto).toContain("Período de candidaturas");
    expect(texto).toContain("Comissão Diretiva");
  });

  it("dá texto que serve para verificar uma citação", () => {
    // O portão compara com `formaComparavel`. Um texto que não sobrevive a essa
    // comparação não serve para nada, por muito legível que pareça.
    const citacao = "A Comissão Diretiva deliberou proceder à alteração do aviso";
    expect(formaComparavel(texto)).toContain(formaComparavel(citacao));
  });

  it("não parte um código nem uma data, que é onde as provas morriam", () => {
    // A asserção acima passava enquanto a coisa real falhava 123 de 123, porque
    // a citação escolhida era prosa: só palavras, sem dígitos, sem hífenes, sem
    // barras. O gerador parte as corridas nos limites das palavras, por isso na
    // prosa o defeito era invisível. Ele vivia exactamente nos campos que o
    // portão precisa — a referência e os prazos — onde o código saía
    // `LISBOA2030 - 2023 - 1 2` e a data `29 / 12 /2023`.
    expect(texto).toContain("LISBOA2030-2023-12");
    expect(texto).toContain("29/12/2023");
    expect(texto).toContain("ensino pré-escolar");
  });

  it("não cola palavras umas às outras ao deixar de inventar espaços", () => {
    // O outro lado do risco: confiar nos espaços do documento não pode
    // significar texto sem espaços nenhuns.
    expect(texto.match(/[A-Za-zÀ-ÿ]{25,}/g)).toBeNull();
  });
});

const BLOB_INEXISTENTE = new URL(
  "../sources/comum/fixtures-permanentes/pt2030-download-blob-inexistente-200.xml",
  import.meta.url,
);

describe("textoDoPdf, contra a resposta que finge ser um documento", () => {
  it("não inventa texto a partir de um erro servido com HTTP 200", () => {
    // O PT2030 lista um documento cujo blob não existe, e o Azure responde 200
    // com 215 bytes de XML. Não é um caso hipotético: é o
    // `NORTE2030-2024-80 … _Rep_março2025.pdf`, e repete-se em três tentativas.
    // O que importa aqui é que o leitor devolve vazio em vez de raspar palavras
    // da mensagem de erro — `BlobNotFound`, `RequestId` — e as dar por texto do
    // aviso. Detectar a resposta é trabalho da fase de detalhe, não deste módulo.
    expect(textoDoPdf(readFileSync(BLOB_INEXISTENTE))).toBe("");
    expect(dataDoPdf(readFileSync(BLOB_INEXISTENTE))).toBeNull();
  });
});

describe("dataDoPdf", () => {
  it("lê a data de dentro do object stream comprimido", () => {
    // O dicionário Info de um PDF moderno não está em texto claro. Procurar só
    // nos bytes crus não encontra nada — é o que uma primeira medição deste
    // repositório concluiu, erradamente, para 67 documentos.
    expect(dataDoPdf(readFileSync(AVISO_REAL))).toBe("2025-07-08T16:52:14");
  });

  it("prefere ModDate a CreationDate", () => {
    // Uma republicação feita a partir do mesmo Word mantém a data de criação e
    // ganha data de modificação. É a segunda que ordena as versões.
    const pdf = pdfComStream(
      "<< /CreationDate (D:20240229215930+00'00') /ModDate (D:20250415160557+01'00') >>",
    );
    expect(dataDoPdf(pdf)).toBe("2025-04-15T16:05:57");
  });

  it("aceita uma data curta, sem hora", () => {
    expect(dataDoPdf(pdfComStream("<< /ModDate (D:20260717) >>"))).toBe(
      "2026-07-17T00:00:00",
    );
  });

  it("devolve null quando não há data, em vez de inventar uma", () => {
    expect(dataDoPdf(pdfComStream("BT (sem metadados) Tj ET"))).toBeNull();
    expect(dataDoPdf(null)).toBeNull();
  });
});

const AVISO_FONTE_SUBCONJUNTO = new URL(
  "../sources/comum/fixtures-permanentes/pt2030-aviso-alt2030-2026-36-fonte-subconjunto.pdf",
  import.meta.url,
);

/**
 * Um aviso cujas fontes nao declaram codificacao nenhuma.
 *
 * Os avisos do Portugal 2030 vem em duas especies, e isso decide se o texto se le.
 * As fontes que declaram `/WinAnsiEncoding` escrevem um byte por caracter e esse
 * byte **e** o caracter. As outras sao subconjuntos embutidos: o byte e um indice
 * de glifo dentro da propria fonte, e so o CMap `/ToUnicode` diz o que significa.
 *
 * Esta fixture e da segunda especie, e antes do CMap saia com **71,5% de
 * caracteres de controlo e zero provas encontradas** — o modelo lia o PDF nativo e
 * citava certo, o verificador lia lixo, e as tres citacoes falhavam. Medido nos 123
 * documentos do primeiro lote: 86 tem `/WinAnsiEncoding`, 37 nao, e desses 19 tem
 * CMap. Esta e uma delas.
 */
describe("textoDoPdf, contra um aviso de fonte embutida", () => {
  const bytes = new Uint8Array(readFileSync(AVISO_FONTE_SUBCONJUNTO));
  const texto = textoDoPdf(bytes);

  it("le portugues onde antes saiam caracteres de controlo", () => {
    const controlo = (
      texto.match(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g) ?? []
    ).length;
    expect(controlo).toBe(0);
    expect(texto).toContain("Aviso para apresenta");
    expect(texto).toContain("Fundos Europeus");
  });

  it("devolve as tres provas que o portao tinha rejeitado", () => {
    // As citacoes exactas que o modelo produziu e que ficaram gravadas em
    // `evidencia_falhou` para esta extraccao. Sao o teste: se voltarem a falhar,
    // as provas voltam a cair para `baixa` e o portao fecha sobre extraccoes boas.
    expect(texto).toContain("Código do aviso ALT2030-2026-36");
    expect(texto).toContain("Abertura 12-08-2026");
    expect(texto).toContain(
      "O período de apresentação de candidaturas inicia-se no dia 12/08/2026",
    );
  });

  it("nao parte os codigos nem as datas", () => {
    // O defeito dos espacos, no mesmo documento: um `Tm` por cada `TJ` partia
    // `ALT2030-2026-36` em pedacos.
    expect(texto).toContain("ALT2030-2026-36");
    expect(texto).toContain("12/08/2026");
  });

  it("le um documento grande depressa", () => {
    // O varrimento dos objectos usa `indexOf` e nao um `[\s\S]*?`: com o regex
    // lazy um ficheiro sem `endobj` levava 3,2 s em 0,9 MB e crescia com o
    // quadrado. Este tem 0,34 MB e le-se em dezenas de milissegundos.
    const t0 = Date.now();
    textoDoPdf(bytes);
    expect(Date.now() - t0).toBeLessThan(2_000);
  });

  it("um ficheiro com aberturas sem `endobj` nao prende o leitor", () => {
    // O pior caso do varrimento, como regressao: antes eram 3,2 s por 0,9 MB.
    const patologico = new TextEncoder().encode(
      "%PDF-1.7\n" + "123 0 obj <</A 1>> ".repeat(40_000),
    );
    const t0 = Date.now();
    textoDoPdf(patologico);
    expect(Date.now() - t0).toBeLessThan(1_000);
  });
});
