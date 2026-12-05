import type {
  PlaybookPosicaoId,
  SpinalClient,
  SpinalContract,
  SpinalContractItem,
  SpinalDocumentPage,
  SpinalItemTipo,
} from './spinalSearchEngine';

/** Texto extraído de um PDF de contrato, página por página. */
export interface ContractSource {
  fileName: string;
  pages: string[];
  pdfUrl?: string;
}

export interface ParsedClause {
  numero: string;
  secao: string;
  texto: string;
  pagina: number;
  paginaFim: number;
}

export interface ParsedContract {
  id?: string;
  titulo: string;
  contratante?: string;
  contratanteSede?: string;
  contratada?: string;
  contratadaSede?: string;
  vigenciaInicio?: string;
  vigenciaFim?: string;
  avisoPrevioDias?: number;
  valorAnual?: number;
  clausulas: ParsedClause[];
}

export interface AnalyzedContract {
  contrato: SpinalContract;
  cliente: SpinalClient;
}

const SECTION_RE = /^CL[ÁA]USULA\s+[^–-]+[–-]\s*(.+)$/i;
const CLAUSE_RE = /^(\d{1,2}\.\d{1,2})\s+(.*)$/;
const END_RE = /^(ANEXO\b|[A-ZÀ-Ú][\p{L} ]+,\s*\d{2}\/\d{2}\/\d{4}\.?$)/u;

export function normalizeExtractedText(text: string): string {
  return text.replace(/\uFB01/g, 'fi').replace(/\uFB02/g, 'fl').replace(/\r/g, '').replace(/[ \t]+/g, ' ');
}

const stripAccents = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

function appendLine(base: string, line: string): string {
  if (!base) return line;
  return base.endsWith('-') ? base + line : `${base} ${line}`;
}

function sentenceCase(text: string): string {
  const lower = text
    .split(' ')
    .map((w) => (w.length > 1 && w === w.toUpperCase() && /\p{L}/u.test(w) ? w.toLowerCase() : w))
    .join(' ');
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function parseBrl(value: string): number {
  return Number(value.replace(/\./g, '').replace(',', '.'));
}

function parseDate(ddmmyyyy: string): Date {
  const [d, m, y] = ddmmyyyy.split('/').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function parseContract(source: ContractSource): ParsedContract {
  const preamble: string[] = [];
  const clausulas: ParsedClause[] = [];
  let secao = '';
  let current: ParsedClause | null = null;
  let ended = false;

  source.pages.forEach((raw, idx) => {
    const pagina = idx + 1;
    for (const rawLine of normalizeExtractedText(raw).split('\n')) {
      const line = rawLine.trim();
      if (!line || /^DOCUMENTO FICT[ÍI]CIO/i.test(line)) continue;
      if (ended) continue;
      const section = line.match(SECTION_RE);
      if (section) {
        secao = section[1].trim();
        current = null;
        continue;
      }
      const clause = line.match(CLAUSE_RE);
      if (clause) {
        current = { numero: clause[1], secao, texto: clause[2], pagina, paginaFim: pagina };
        clausulas.push(current);
        continue;
      }
      if (END_RE.test(line) && clausulas.length > 0) {
        ended = true;
        current = null;
        continue;
      }
      if (current) {
        current.texto = appendLine(current.texto, line);
        current.paginaFim = pagina;
      } else if (clausulas.length === 0) {
        preamble.push(line);
      }
    }
  });

  const preambleText = preamble.reduce(appendLine, '');
  const idMatch = preambleText.match(/\bContrato\s+([A-Z]\d+)\b/);
  const titleLines: string[] = [];
  for (const l of preamble) {
    if (/^Contrato\s+[A-Z]\d+$/.test(l) || /^CONTRATANTE:/.test(l)) break;
    titleLines.push(l);
  }
  const all = clausulas.map((c) => c.texto).join(' ');
  const vig = all.match(/vigorará de (\d{2}\/\d{2}\/\d{4}) a (\d{2}\/\d{2}\/\d{4})/);
  const aviso = all.match(/aviso prévio de (\d+)/);
  const mensal = all.match(/R\$\s*([\d.]+,\d{2})\s*mensais/);
  const anual = all.match(/valor anual estimado[^R]*R\$\s*([\d.]+,\d{2})/);

  return {
    id: idMatch?.[1],
    titulo: titleLines.join(' ').trim() || source.fileName.replace(/\.pdf$/i, ''),
    contratante: preambleText.match(/CONTRATANTE:\s*(.+?),/)?.[1].trim(),
    contratanteSede: preambleText.match(/CONTRATANTE:.*?sede em ([^,]+),/)?.[1].trim(),
    contratada: preambleText.match(/CONTRATADA:\s*(.+?),/)?.[1].trim(),
    contratadaSede: preambleText.match(/CONTRATADA:.*?sede em ([^,]+),/)?.[1].trim(),
    vigenciaInicio: vig?.[1],
    vigenciaFim: vig?.[2],
    avisoPrevioDias: aviso ? Number(aviso[1]) : undefined,
    valorAnual: mensal ? parseBrl(mensal[1]) * 12 : anual ? parseBrl(anual[1]) : undefined,
    clausulas,
  };
}

const norm = (s: string) => stripAccents(s).toLowerCase();

function from(texto: string, marker: string): string {
  const i = norm(texto).indexOf(norm(marker));
  return (i >= 0 ? texto.slice(i) : texto).replace(/\.$/, '').trim();
}

function confidence(c: ParsedClause, parsed: boolean): number {
  if (c.pagina !== c.paginaFim) return 0.76;
  return parsed ? 0.97 : 0.88;
}

/** Aplica as posições do playbook (P1–P6) às cláusulas extraídas. */
export function reviewClauses(parsed: ParsedContract, clienteSede?: string): SpinalContractItem[] {
  const items: SpinalContractItem[] = [];
  const cl = parsed.clausulas;
  const find = (pred: (c: ParsedClause) => boolean) => cl.find(pred);
  const push = (
    tipo: SpinalItemTipo,
    posicao: PlaybookPosicaoId,
    tema: string,
    c: ParsedClause | undefined,
    problema: string,
    alterar: string,
    trecho: string,
    leitura: number,
    clausula?: string
  ) =>
    items.push({ tipo, posicao, tema, clausula: clausula ?? c!.numero, problema, alterar, trecho, leitura });

  // P2 — Juros e correção monetária (Lei 14.905/2024)
  const mora = find((c) => /juros de mora/i.test(c.texto));
  if (mora) {
    const juros = mora.texto.match(/juros de mora de ([\d,]+)%/i);
    const indice = mora.texto.match(/correção monetária pelo ([A-Z][A-Z-]+)/)?.[1];
    const multa = mora.texto.match(/multa moratória de ([\d,]+)%/i)?.[1] ?? '2';
    const jurosPct = juros ? Number(juros[1].replace(',', '.')) : undefined;
    const alterar = `Cláusula ${mora.numero} — O atraso no pagamento sujeitará a parte inadimplente a multa moratória de ${multa}%, juros de mora pela taxa legal (Selic deduzida do IPCA, art. 406 do Código Civil) e correção monetária pelo IPCA (art. 389, parágrafo único, do Código Civil), calculados pro rata die.`;
    const trecho = from(mora.texto, 'juros de mora');
    const leitura = confidence(mora, !!(juros && indice));
    if (indice && indice !== 'IPCA') {
      push(
        'invalida',
        'P2',
        'Juros de mora e correção',
        mora,
        `Correção pelo ${indice}${jurosPct ? ` e juros fixos de ${juros![1]}% ao mês` : ''} divergem do padrão da Lei 14.905/2024 adotado no playbook: correção pelo IPCA e juros pela taxa legal (Selic deduzida do IPCA).${jurosPct && jurosPct > 1 ? ` Os juros também passam do teto de 1% ao mês do playbook.` : ''}`,
        alterar,
        trecho,
        leitura
      );
    } else if (jurosPct !== undefined) {
      push(
        'atencao',
        'P2',
        'Juros de mora e correção',
        mora,
        `A correção pelo IPCA já segue a Lei 14.905/2024, mas os juros fixos de ${juros![1]}% ao mês diferem da taxa legal (Selic deduzida do IPCA) prevista no playbook.`,
        alterar,
        trecho,
        leitura
      );
    }
  }

  // P3 — Tributos e transição para CBS/IBS (LC 214/2025)
  const tributos = find((c) => /tributos/i.test(c.texto) && /preço/i.test(c.texto));
  const alterarTributos = (n: string) =>
    `Cláusula ${n} — O preço é composto pelo valor líquido acrescido dos tributos incidentes. Na substituição de PIS, COFINS, ICMS e ISS pela CBS e pelo IBS (EC 132/2023 e LC 214/2025), o preço será recalculado a cada etapa da transição (2026–2033) para refletir a variação da carga tributária, mediante memória de cálculo apresentada pela parte interessada.`;
  if (tributos) {
    if (/\b(CBS|IBS)\b/.test(tributos.texto)) {
      if (/renegocia/i.test(tributos.texto) && !/revisão do preço caso|recalcul/i.test(tributos.texto)) {
        push(
          'atencao',
          'P3',
          'Tributos e transição CBS/IBS',
          tributos,
          'Prevê apenas renegociação de boa-fé na transição para CBS e IBS, sem o critério objetivo de reequilíbrio de preço exigido pelo playbook.',
          alterarTributos(tributos.numero),
          from(tributos.texto, 'Na hipótese'),
          confidence(tributos, true)
        );
      }
    } else if (/não cabendo sua revisão|sem direito a revisão/i.test(tributos.texto)) {
      push(
        'invalida',
        'P3',
        'Tributos e transição CBS/IBS',
        tributos,
        'O preço inclui os tributos atuais e proíbe revisão por mudança na legislação tributária, sem prever a substituição desses tributos pela CBS e pelo IBS (LC 214/2025).',
        alterarTributos(tributos.numero),
        from(tributos.texto, 'não cabendo'),
        confidence(tributos, true)
      );
    } else {
      push(
        'ausente',
        'P3',
        'Tributos e transição CBS/IBS',
        tributos,
        'Não há regra de reequilíbrio de preço para a substituição dos tributos atuais pela CBS e pelo IBS (LC 214/2025).',
        alterarTributos(`${tributos.numero.split('.')[0]}.${Number(tributos.numero.split('.')[1]) + 1}`),
        tributos.texto.slice(0, 60),
        confidence(tributos, false),
        `${tributos.numero.split('.')[0]}.${Number(tributos.numero.split('.')[1]) + 1} (Ausente)`
      );
    }
  }

  // P4 — Incidentes com dados pessoais (Resolução CD/ANPD nº 15/2024)
  const incidente = find((c) => /incidente de segurança/i.test(c.texto) && /dados pessoais/i.test(c.texto));
  if (incidente) {
    const prazo = incidente.texto.match(/em até (\d+) \(([^)]*)\) (horas|dias úteis|dias)/i);
    if (prazo) {
      const n = Number(prazo[1]);
      const horas = /hora/i.test(prazo[3]) ? n : n * 24;
      if (horas > 48) {
        push(
          'invalida',
          'P4',
          'Comunicação de incidente de dados',
          incidente,
          `O prazo de ${n} ${prazo[3]} para comunicar incidentes com dados pessoais impede a CONTRATANTE, como controladora, de avisar a ANPD em 3 dias úteis (Resolução CD/ANPD nº 15/2024). O playbook exige até 48 horas.`,
          `Cláusula ${incidente.numero} — A CONTRATADA comunicará à CONTRATANTE qualquer incidente de segurança envolvendo dados pessoais em até 48 (quarenta e oito) horas contadas da ciência, com as informações necessárias para a comunicação à ANPD e aos titulares.`,
          from(incidente.texto, 'qualquer incidente'),
          confidence(incidente, true)
        );
      }
    }
  } else {
    const objeto = cl.find((c) => c.numero === '1.1')?.texto ?? '';
    if (/software|sistema|dados|monitoramento|tecnologia|nuvem/i.test(objeto)) {
      const ultima = cl[cl.length - 1];
      push(
        'ausente',
        'P4',
        'Proteção de dados pessoais',
        ultima,
        'O objeto envolve sistemas ou dados da CONTRATANTE, mas o contrato não define o papel de operadora nem o prazo para comunicar incidentes (Lei 13.709/2018 e Resolução CD/ANPD nº 15/2024).',
        'Incluir cláusula de proteção de dados: a CONTRATADA atua como operadora, trata os dados só para executar o contrato e comunica incidentes em até 48 horas da ciência.',
        objeto.slice(0, 60),
        0.9,
        'LGPD (Ausente)'
      );
    }
  }

  // P1 — Limite de responsabilidade e prazo para reclamar
  const limite = find((c) => /responsabilidade (total )?da CONTRATADA/i.test(c.texto) && /limitada/i.test(c.texto));
  if (limite) {
    const meses = limite.texto.match(/nos (\d+) \([^)]*\) meses/);
    const m = meses ? Number(meses[1]) : /um ano de faturamento/i.test(limite.texto) ? 12 : undefined;
    if (m !== undefined && m < 12) {
      push(
        'invalida',
        'P1',
        'Limite de responsabilidade',
        limite,
        `O limite de responsabilidade equivale a ${m} meses de pagamentos, abaixo do mínimo de 12 meses de faturamento previsto no playbook.`,
        `Cláusula ${limite.numero} — A responsabilidade total da CONTRATADA por perdas e danos decorrentes deste Contrato fica limitada ao valor efetivamente pago pela CONTRATANTE nos 12 (doze) meses anteriores ao evento que der causa à reclamação.`,
        from(limite.texto, 'fica limitada'),
        confidence(limite, true)
      );
    }
  }
  const reclamar = find((c) => /direito de reclamar/i.test(c.texto) && /meses/i.test(c.texto));
  if (reclamar) {
    const meses = reclamar.texto.match(/prazo de (\d+) \([^)]*\) meses/)?.[1];
    push(
      'invalida',
      'P1',
      'Prazo para reclamar perdas e danos',
      reclamar,
      `Reduz para ${meses ?? 'poucos'} meses o prazo para reclamar perdas e danos. Prazos de prescrição não podem ser alterados por acordo (art. 192 do Código Civil); a reparação civil prescreve em 3 anos (art. 206, § 3º, V).`,
      `Excluir a cláusula ${reclamar.numero}, mantendo os prazos de prescrição previstos em lei.`,
      from(reclamar.texto, 'O direito de reclamar'),
      confidence(reclamar, !!meses)
    );
  }

  // P5 — Foro
  const foro = find((c) => /foro/i.test(c.texto) && /comarca/i.test(c.texto));
  const arbitragem = cl.some((c) => /arbitragem/i.test(c.texto));
  if (foro && !arbitragem) {
    const comarca = foro.texto.match(/Comarca de ([^,.]+)/)?.[1].trim();
    const sedeCidade = clienteSede?.trim();
    if (comarca && sedeCidade && norm(comarca.split('/')[0]) !== norm(sedeCidade.split('/')[0])) {
      push(
        'atencao',
        'P5',
        'Foro de eleição',
        foro,
        `O foro eleito é ${comarca}, domicílio da CONTRATADA. O playbook pede o foro do domicílio da CONTRATANTE (${sedeCidade}). A eleição continua válida pelo art. 63 do CPC (Lei 14.879/2024), porque tem vínculo com o domicílio de uma das partes.`,
        `Cláusula ${foro.numero} — Fica eleito o foro da Comarca de ${sedeCidade}, domicílio da CONTRATANTE, com renúncia a qualquer outro, por mais privilegiado que seja.`,
        from(foro.texto, 'Fica eleito'),
        confidence(foro, true)
      );
    }
  }

  // P6 — Assinatura
  const assinatura = find((c) => /assinad/i.test(c.texto) && /(vias físicas|testemunhas|firma reconhecida)/i.test(c.texto));
  if (assinatura && !/eletronicamente/i.test(assinatura.texto)) {
    push(
      'atencao',
      'P6',
      'Forma de assinatura',
      assinatura,
      'Exige vias físicas, duas testemunhas e firma reconhecida, fora do padrão de assinatura eletrônica do playbook. Com assinatura eletrônica conferida por provedor, o contrato é título executivo sem testemunhas (art. 784, § 4º, do CPC, incluído pela Lei 14.620/2023).',
      `Cláusula ${assinatura.numero} — Este Contrato é assinado eletronicamente por meio de provedor de assinatura (MP 2.200-2/2001 e Lei 14.063/2020), dispensada a assinatura de testemunhas (art. 784, § 4º, do CPC).`,
      from(assinatura.texto, 'será assinado'),
      confidence(assinatura, true)
    );
  }

  const ordem: Record<SpinalItemTipo, number> = { invalida: 0, ausente: 1, atencao: 2, coberta: 3 };
  return items.sort((a, b) => ordem[a.tipo] - ordem[b.tipo]);
}

function clientFrom(parsed: ParsedContract): SpinalClient {
  const nome = (parsed.contratante ?? 'Cliente').replace(/\s+(S\.?A\.?|Ltda\.?|EIRELI|ME)$/i, '').trim();
  const id = stripAccents(nome.split(' ')[0]).toUpperCase();
  return { id, nome, domicilio: parsed.contratanteSede ?? '' };
}

function nicknameFrom(name: string): string {
  const words = stripAccents(name).toLowerCase().split(/\s+/);
  return words[0].length <= 4 && words[1] ? `${words[0]} ${words[1]}` : words[0];
}

export function analyzeContract(source: ContractSource, hojeIso: string, fallbackId?: string): AnalyzedContract {
  const parsed = parseContract(source);
  const cliente = clientFrom(parsed);
  const itens = reviewClauses(parsed, parsed.contratanteSede);

  const hoje = new Date(`${hojeIso}T00:00:00Z`);
  const dias = parsed.vigenciaFim
    ? Math.round((parseDate(parsed.vigenciaFim).getTime() - hoje.getTime()) / 86400000)
    : 999;
  const aviso = parsed.avisoPrevioDias ?? 0;
  const prazo_revisao = !parsed.vigenciaFim
    ? 'Vigência não identificada'
    : dias < 0
    ? `Vigência encerrada em ${parsed.vigenciaFim}`
    : `Vigência até ${parsed.vigenciaFim} (${dias} dias)${aviso ? ` · aviso prévio de ${aviso} dias` : ''}`;

  const destaques = new Map(itens.map((i) => [i.clausula, i.tipo]));
  const totalPaginas = source.pages.length;
  const tituloCurto = parsed.titulo.replace(/\s*\(.*\)\s*$/, '');
  const paginas: SpinalDocumentPage[] = Array.from({ length: totalPaginas }, (_, i) => ({
    numeroPagina: i + 1,
    cabecalho:
      i === 0
        ? `${parsed.titulo.toUpperCase()} · CONTRATO ${parsed.id ?? ''}`.trim()
        : `${tituloCurto.toUpperCase()} · PÁGINA ${i + 1} DE ${totalPaginas}`,
    clausulas: parsed.clausulas
      .filter((c) => c.pagina === i + 1)
      .map((c) => ({
        numero: c.numero,
        titulo: sentenceCase(c.secao.replace(/^(DOS?|DAS?)\s+/i, (m) => m)),
        texto: c.texto,
        destaqueTipo: destaques.get(c.numero),
      })),
  }));

  const hasPendencia = itens.some((i) => i.tipo === 'invalida' || i.tipo === 'ausente');
  const contrato: SpinalContract = {
    id: parsed.id ?? fallbackId ?? 'U1',
    cliente: cliente.id,
    fornecedor: parsed.contratada ?? 'Contratada não identificada',
    apelido: parsed.contratada ? nicknameFrom(parsed.contratada) : '',
    categoria: sentenceCase(parsed.titulo.replace(/^CONTRATO DE\s+/i, '')),
    valor_anual: parsed.valorAnual ?? 0,
    status: hasPendencia ? 'invalida' : itens.length > 0 ? 'atencao' : 'ok',
    pdf: source.fileName,
    pdfUrl: source.pdfUrl,
    prazo_revisao,
    dias_para_vencer: dias,
    itens,
    paginas,
  };
  return { contrato, cliente };
}
