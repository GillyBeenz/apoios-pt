/**
 * What a model call costs, in US dollars.
 *
 * `fund_extractions.custo_usd` has existed since migration 0001 and nothing ever
 * wrote to it. The column was not the hard part: the price table was missing, and
 * so was one of the four token counts it needs.
 *
 * Prices are per million tokens, from Anthropic's published rates. They are pinned
 * per model id rather than assumed, because a model swap that silently keeps the
 * old prices produces a cost figure that looks right and is wrong — worse than the
 * null it replaces.
 */
export interface PrecoModelo {
  /** Uncached input. */
  readonly entradaPorMTok: number;
  readonly saidaPorMTok: number;
  /** Writing the cached prefix: 1.25x uncached input. */
  readonly cacheEscritaPorMTok: number;
  /** Reading it back: 0.1x uncached input. This is where the saving lives. */
  readonly cacheLeituraPorMTok: number;
}

export const PRECOS: Readonly<Record<string, PrecoModelo>> = {
  "claude-opus-5": {
    entradaPorMTok: 5,
    saidaPorMTok: 25,
    cacheEscritaPorMTok: 6.25,
    cacheLeituraPorMTok: 0.5,
  },
};

export interface ContagemTokens {
  /** Uncached input only. The API reports cache reads separately, not inside this. */
  readonly tokensEntrada: number;
  readonly tokensSaida: number;
  readonly tokensCacheLidos: number;
  readonly tokensCacheEscritos: number;
}

/**
 * Cost of one call, or `null` for a model with no pinned price.
 *
 * Null rather than zero, and null rather than a guess. A zero would sum silently
 * into a total that understates the bill; a guessed price would be worse still. A
 * null says "not priced here", which is a thing you can go and fix.
 */
export function custoDaChamada(
  modelo: string,
  t: ContagemTokens,
): number | null {
  const p = PRECOS[modelo];
  if (!p) return null;

  const usd =
    (t.tokensEntrada * p.entradaPorMTok +
      t.tokensSaida * p.saidaPorMTok +
      t.tokensCacheLidos * p.cacheLeituraPorMTok +
      t.tokensCacheEscritos * p.cacheEscritaPorMTok) /
    1_000_000;

  // `numeric(10, 6)` in the schema. Rounding here keeps the stored value and the
  // value we computed identical, instead of letting Postgres round differently.
  return Math.round(usd * 1_000_000) / 1_000_000;
}

/**
 * Tokens de entrada que um documento deste tamanho em bytes provavelmente gasta.
 *
 * Medido sobre as 123 chamadas do primeiro lote do `pt2030-avisos-listagem`,
 * ligadas ao snapshot de onde saíram: média 0,1101 tokens por byte, p90 0,1768,
 * mínimo 0,0440, máximo 0,2520.
 *
 * **É o p90 e não a média, de propósito.** Um tecto que falha é um tecto que
 * gasta dinheiro de outra pessoa, por isso erra por cima. Aplicada ao lote que
 * deu origem a esta medição, a estimativa pessimista dá $50,66 contra os $29,04
 * que ele custou: 1,7× de margem, do lado certo.
 *
 * E erra por cima também porque o sinal é fraco: a correlação entre bytes e
 * tokens de entrada é de **0,486**, não de 0,95. Num PDF o custo vem do número de
 * páginas e de serem ou não enviadas como imagem, não do tamanho do ficheiro —
 * uma imagem embutida engorda os bytes sem gastar tokens, e um documento denso de
 * texto faz o contrário. Quem quiser um número melhor mede a sua fonte e passa
 * `--custo-esperado-usd`; o que não se pode é fingir que um palpite é uma medição,
 * que foi exactamente como um tecto de $11,50 autorizou $29,04.
 */
export const TOKENS_ENTRADA_POR_BYTE = 0.1768;

/**
 * Tokens de saída por chamada. Medidos na mesma amostra: média 3 225, p90 3 903,
 * máximo 4 944. Arredondado para cima do p90, pela mesma razão — e importa mais
 * do que parece, porque a saída custa cinco vezes o preço da entrada por token.
 */
export const TOKENS_SAIDA_ESTIMADOS = 4_000;

/**
 * O que uma chamada sobre este documento deve custar, no pior caso plausível.
 *
 * `null` quando o modelo não tem preço fixado — e aí quem chama não tem como
 * respeitar um tecto, por isso não submete nada. Em dúvida, não passa.
 */
export function custoEstimadoDeDocumento(
  modelo: string,
  bytesDoDocumento: number,
  desconto = 1,
): number | null {
  const p = PRECOS[modelo];
  if (!p) return null;

  const usd =
    (bytesDoDocumento * TOKENS_ENTRADA_POR_BYTE * p.entradaPorMTok +
      TOKENS_SAIDA_ESTIMADOS * p.saidaPorMTok) /
    1_000_000;

  return usd * desconto;
}
