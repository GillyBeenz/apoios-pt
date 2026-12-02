export interface MetricasFonte {
  readonly sourceId: string;
  readonly httpStatus: number;
  readonly bytes: number;
  readonly duracaoMs: number;
  readonly candidatos: number;
  /**
   * Candidates the per-run cap refused to look at.
   *
   * Always zero in a healthy run. Anything else means the listing outgrew
   * `maxDetalhes` and documents were dropped without being fetched — which is
   * indistinguishable, downstream, from a document that was checked and found
   * unchanged. That ambiguity is what hid the loss of every household scheme.
   */
  readonly candidatosIgnorados: number;
  readonly candidatosComData: number;
  readonly extraccoesOk: number;
  readonly extraccoesRevisao: number;
  /** Model calls that returned nothing usable — a failed request, not a judgement. */
  readonly extraccoesFalhadas: number;
  /** Distinct error messages behind those failures, for the log. */
  readonly errosExtraccao: readonly string[];
  readonly provasFalhadas: number;
  readonly tokensCacheLidos: number;
  readonly chamadasModelo: number;
  /** US dollars spent on model calls in this run. */
  readonly custoUsd: number;
  /**
   * O tecto que esta fonte recebeu, quando recebeu algum.
   *
   * Está aqui só para se poder comparar com o `custoUsd` e dizer em voz alta
   * quando foi passado. Sem isto, um tecto excedido era invisível: era
   * exactamente o que acontecia num lote, onde o corte é feito sobre uma
   * estimativa e um gasto a dobrar do orçamento saía num resumo verde.
   */
  readonly tectoCustoUsd?: number;
  /**
   * Documents the cost ceiling refused to send to the model.
   *
   * Zero when there is no ceiling, and zero in a run that fitted inside one.
   * Anything else means the run stopped short of the work it had to do — the
   * documents are not lost (their snapshots stay unprocessed and the next run
   * retries them), but the catalogue is a night behind on exactly that many.
   */
  readonly extraccoesAdiadasPorTecto: number;
  /**
   * Candidates declared `pdf` whose bytes were not a PDF.
   *
   * Normally zero. The PT2030 listing announces documents whose blob is gone and
   * Azure answers HTTP 200 with an XML error, so this counts the documents the
   * run refused to send to the model. A number that climbs is the listing rotting,
   * not the pipeline.
   */
  readonly documentosQueNaoSaoPdf: number;
  /**
   * Documents that passed both gates and therefore need a model call.
   *
   * Counted before the dry-run branch, so `--dry-run` answers the one question
   * asked of it: how many documents would the real run pay for. In a real run it
   * equals `chamadasModelo` plus whatever the cost ceiling deferred.
   */
  readonly documentosMudados: number;
  readonly erro: string | null;
}

export interface Alarme {
  readonly regra: string;
  readonly gravidade: "aviso" | "critico";
  readonly mensagem: string;
}

export interface HistoricoFonte {
  /** Candidate counts from the last few successful runs, newest first. */
  readonly candidatosRecentes: readonly number[];
  readonly falhasConsecutivas: number;
  readonly horasDesdeMudancaConteudo: number | null;
}

function mediana(valores: readonly number[]): number {
  if (valores.length === 0) return 0;
  const ordenados = [...valores].sort((a, b) => a - b);
  const meio = Math.floor(ordenados.length / 2);
  return ordenados.length % 2 === 0
    ? ((ordenados[meio - 1] ?? 0) + (ordenados[meio] ?? 0)) / 2
    : (ordenados[meio] ?? 0);
}

/**
 * Detect a scraper that has broken without failing.
 *
 * The dangerous failure here is not an exception — that is loud and obvious. It is
 * a site redesign that leaves `extrair()` returning zero rows while the run reports
 * success, so nobody is told about any funding for six weeks and nothing anywhere
 * looks wrong. Every rule below exists to make that state noisy.
 */
export function avaliarSaude(
  m: MetricasFonte,
  historico: HistoricoFonte,
  candidatosMin: number,
  cadenciaHoras: number,
): Alarme[] {
  const alarmes: Alarme[] = [];
  const base = mediana(historico.candidatosRecentes);

  if (m.erro !== null && historico.falhasConsecutivas >= 1) {
    alarmes.push({
      regra: "falhas_consecutivas",
      gravidade: "critico",
      mensagem: `${m.sourceId}: ${historico.falhasConsecutivas + 1} execuções seguidas com erro (${m.erro}).`,
    });
  }

  if (m.erro === null) {
    // The classic silent break.
    if (m.candidatos === 0 && base > 0) {
      alarmes.push({
        regra: "zero_candidatos",
        gravidade: "critico",
        mensagem: `${m.sourceId}: 0 candidatos, mediana recente ${base}. Selector provavelmente partido.`,
      });
    } else if (m.candidatos < candidatosMin) {
      alarmes.push({
        regra: "abaixo_do_minimo",
        gravidade: "critico",
        mensagem: `${m.sourceId}: ${m.candidatos} candidatos, mínimo esperado ${candidatosMin}.`,
      });
    } else if (base > 0 && m.candidatos < base * 0.4) {
      alarmes.push({
        regra: "queda_de_candidatos",
        gravidade: "aviso",
        mensagem: `${m.sourceId}: ${m.candidatos} candidatos vs mediana ${base}. Selector parcialmente partido?`,
      });
    }

    // The listing still parses but every entry lost its date — a distinct break
    // that a raw candidate count would hide completely.
    if (m.candidatos > 0 && m.candidatosComData === 0) {
      alarmes.push({
        regra: "sem_datas",
        gravidade: "aviso",
        mensagem: `${m.sourceId}: ${m.candidatos} candidatos mas nenhum com data reconhecível.`,
      });
    }
  }

  // A page frozen for weeks is either genuinely dormant or, more often, a cached
  // error page that hashes stably. Both deserve a look.
  if (
    historico.horasDesdeMudancaConteudo !== null &&
    historico.horasDesdeMudancaConteudo > cadenciaHoras * 21
  ) {
    alarmes.push({
      regra: "conteudo_congelado",
      gravidade: "aviso",
      mensagem: `${m.sourceId}: sem alteração de conteúdo há ${Math.round(historico.horasDesdeMudancaConteudo)}h.`,
    });
  }

  // O tecto de custo travou a corrida.
  //
  // Nunca é silencioso, e é de propósito. Um tecto que se atinge todas as noites
  // não está a proteger orçamento nenhum — está a esconder que a fonte cresceu
  // acima do que se orçamentou, e o catálogo fica permanentemente atrasado em
  // relação ao que existe. Aviso e não crítico: nenhum documento se perdeu, e a
  // corrida seguinte volta a tentá-los.
  if (m.extraccoesAdiadasPorTecto > 0) {
    alarmes.push({
      regra: "tecto_de_custo_atingido",
      gravidade: "aviso",
      mensagem:
        `${m.sourceId}: tecto de custo atingido com $${m.custoUsd.toFixed(2)} ` +
        `em ${m.chamadasModelo} chamadas. ${m.extraccoesAdiadasPorTecto} ` +
        `documentos ficaram por extrair e serão tentados na corrida seguinte.`,
    });
  }

  // O tecto foi passado. Só um lote consegue fazer isto.
  //
  // No caminho normal o tecto é conferido entre chamadas, contra o que já se
  // gastou, e o máximo que passa é uma chamada. Num lote os pedidos vão todos de
  // uma vez e o corte é feito antes, sobre uma estimativa — se ela estiver baixa,
  // gasta-se acima do orçamento e **não havia nada que o dissesse**. Foi assim
  // que um tecto de $11,50 autorizou $29,04 e o resumo não se queixou.
  //
  // Crítico, e não aviso: o tecto é a promessa de quem paga, e passá-la é a única
  // coisa aqui que não se desfaz na corrida seguinte. A margem de 1% existe para
  // não gritar por arredondamento.
  if (m.tectoCustoUsd !== undefined && m.custoUsd > m.tectoCustoUsd * 1.01) {
    alarmes.push({
      regra: "custo_acima_do_tecto",
      gravidade: "critico",
      mensagem:
        `${m.sourceId}: gastou $${m.custoUsd.toFixed(2)} com um tecto de ` +
        `$${m.tectoCustoUsd.toFixed(2)} — ${(m.custoUsd / m.tectoCustoUsd).toFixed(1)}x ` +
        `o orcamento, em ${m.chamadasModelo} chamadas. A estimativa que dimensionou ` +
        `o lote estava baixa: mede esta fonte e passa --custo-esperado-usd.`,
    });
  }

  // A failed call is not a cautious extraction, and counting it as one is how a
  // run in which *every* paid call failed came back green. The model was called
  // 34 times, nothing was written, and the only trace was a review-rate warning
  // that reads like the notices were simply hard to parse.
  if (m.extraccoesFalhadas > 0) {
    const todas = m.extraccoesFalhadas === m.chamadasModelo;
    alarmes.push({
      regra: "extraccoes_falhadas",
      // All of them failing is never a content problem: the pipeline is broken or
      // the API is refusing the request, and the run must not exit 0.
      gravidade: todas ? "critico" : "aviso",
      mensagem:
        `${m.sourceId}: ${m.extraccoesFalhadas}/${m.chamadasModelo} chamadas ao ` +
        `modelo sem resultado utilizável` +
        (m.errosExtraccao.length > 0
          ? `: ${m.errosExtraccao.join("; ")}`
          : "."),
    });
  }

  const totalExtraccoes = m.extraccoesOk + m.extraccoesRevisao;
  if (totalExtraccoes > 0) {
    if (m.extraccoesRevisao / totalExtraccoes > 0.4) {
      alarmes.push({
        regra: "muitas_revisoes",
        gravidade: "aviso",
        mensagem: `${m.sourceId}: ${m.extraccoesRevisao}/${totalExtraccoes} extrações por rever. Formato mudou?`,
      });
    }
    if (m.provasFalhadas / totalExtraccoes > 0.2) {
      alarmes.push({
        regra: "provas_falhadas",
        gravidade: "critico",
        mensagem: `${m.sourceId}: ${m.provasFalhadas}/${totalExtraccoes} extrações com citações inexistentes.`,
      });
    }
  }

  // Zero cache reads across a run of several documents means the cached prefix is
  // being invalidated and the bill is roughly ten times what it should be.
  if (m.chamadasModelo > 1 && m.tokensCacheLidos === 0) {
    alarmes.push({
      regra: "cache_nao_lida",
      gravidade: "aviso",
      mensagem: `${m.sourceId}: ${m.chamadasModelo} chamadas ao modelo e 0 tokens lidos da cache.`,
    });
  }

  return alarmes;
}
