import { analyzeContract, type ContractSource } from './contractAnalyzer';
import { CONTRACT_FIXTURES } from '../data/contractFixtures';

export type SpinalItemTipo = 'invalida' | 'ausente' | 'atencao' | 'coberta';
export type SpinalContractStatus = 'invalida' | 'atencao' | 'ok';
export type PlaybookPosicaoId = 'P1' | 'P2' | 'P3' | 'P4' | 'P5' | 'P6';

export interface SpinalChance {
  rotulo: string;
  media: number;
  lo: number;
  hi: number;
  n_grupo: number;
}

export interface SpinalContractItem {
  tipo: SpinalItemTipo;
  posicao: PlaybookPosicaoId;
  tema: string;
  clausula: string;
  problema: string;
  alterar: string;
  trecho: string;
  leitura: number; // 0..1 (< 0.8 mostra "conferir")
  chance?: SpinalChance;
  prazo_nota?: string;
}

export interface SpinalDocumentPageClause {
  numero: string;
  titulo: string;
  texto: string;
  destaqueTipo?: SpinalItemTipo;
}

export interface SpinalDocumentPage {
  numeroPagina: number;
  cabecalho: string;
  clausulas: SpinalDocumentPageClause[];
}

export interface SpinalContract {
  id: string; // Deve casar com /^[A-Z]\d+$/ (ex.: C001)
  cliente: string; // ID do cliente (ex.: ALFA)
  fornecedor: string;
  apelido: string;
  categoria: string;
  valor_anual: number;
  status: SpinalContractStatus;
  pdf: string;
  pdfUrl?: string;
  prazo_revisao: string;
  dias_para_vencer: number;
  itens: SpinalContractItem[];
  paginas: SpinalDocumentPage[];
}

export interface SpinalClient {
  id: string;
  nome: string;
  domicilio: string;
}

export interface SpinalPlaybookPosicao {
  codigo: PlaybookPosicaoId;
  titulo: string;
  leis: string[];
  suspeita: boolean;
  resumoMudanca?: string;
}

export interface SpinalData {
  escritorio: string;
  hoje: string;
  clientes: SpinalClient[];
  contratos: SpinalContract[];
  posicoes: SpinalPlaybookPosicao[];
}

export const TEMAS_KEYWORDS: Record<PlaybookPosicaoId, string[]> = {
  P1: ['responsabilidade', 'indeniza', 'limite', 'cap', 'dano', 'multa', 'rescis', 'p1'],
  P2: ['juros', 'mora', 'ipca', 'igp-m', 'igpm', 'selic', 'correcao', '14.905', '14905', '406', 'p2'],
  P3: ['tributo', 'imposto', 'retencao', 'ibs', 'cbs', 'reforma', 'fiscal', 'p3'],
  P4: ['dado', 'pessoal', 'pessoais', 'lgpd', 'anpd', 'incidente', 'privacidade', 'suboperador', 'p4'],
  P5: ['foro', 'arbitragem', 'disputa', 'comarca', 'eleicao', 'p5'],
  P6: ['assinatura', 'icp', 'testemunha', 'representa', 'procuracao', 'p6'],
};

const POSICOES: SpinalPlaybookPosicao[] = [
  {
    codigo: 'P1',
    titulo: 'Responsabilidade e multa rescisória',
    leis: ['Código Civil Art. 192, 206 e 412'],
    suspeita: false,
  },
  {
    codigo: 'P2',
    titulo: 'Juros e correção monetária',
    leis: ['Lei 14.905/2024', 'Art. 389 e 406 CC'],
    suspeita: true,
    resumoMudanca:
      'A Lei 14.905/2024 fixou o IPCA como índice legal de correção (art. 389 CC) e a taxa legal de juros como a Selic deduzida do IPCA (art. 406 CC). O playbook adota esse padrão e limita juros convencionais a 1% ao mês.',
  },
  {
    codigo: 'P3',
    titulo: 'Tributos e repasse na Reforma Tributária',
    leis: ['EC 132/2023', 'LC 214/2025 (IBS/CBS)'],
    suspeita: true,
    resumoMudanca:
      'A regulamentação do IBS e da CBS exige cláusula expressa de reequilíbrio de preços na transição tributária 2026–2033.',
  },
  {
    codigo: 'P4',
    titulo: 'Dados pessoais e incidentes (LGPD)',
    leis: ['Lei 13.709/2018', 'Resolução CD/ANPD nº 15/2024'],
    suspeita: false,
  },
  {
    codigo: 'P5',
    titulo: 'Foro e resolução de disputas',
    leis: ['CPC Art. 63 (Lei 14.879/2024)'],
    suspeita: false,
  },
  {
    codigo: 'P6',
    titulo: 'Assinatura digital e poderes de representação',
    leis: ['MP 2.200-2/2001', 'CPC Art. 784, § 4º'],
    suspeita: false,
  },
];

export const HOJE_ISO = '2026-12-05';

/** Monta a base a partir de contratos enviados em PDF (texto já extraído). */
export function buildSpinalData(sources: ContractSource[]): SpinalData {
  const clientes = new Map<string, SpinalClient>();
  const contratos = new Map<string, SpinalContract>();
  sources.forEach((src, i) => {
    const { contrato, cliente } = analyzeContract(src, HOJE_ISO, `U${i + 1}`);
    clientes.set(cliente.id, clientes.get(cliente.id) ?? cliente);
    contratos.set(contrato.id, contrato);
  });
  return {
    escritorio: 'Lins & Moraes Advogados',
    hoje: HOJE_ISO.split('-').reverse().join('/'),
    clientes: [...clientes.values()],
    contratos: [...contratos.values()],
    posicoes: POSICOES,
  };
}

export const SEED_SOURCES: ContractSource[] = CONTRACT_FIXTURES.map((f) => ({
  ...f,
  pdfUrl: `${import.meta.env?.BASE_URL ?? '/'}contratos/${f.fileName}`,
}));

export const SPINAL_DATA: SpinalData = buildSpinalData(SEED_SOURCES);

export interface ContratoFiltrado {
  contrato: SpinalContract;
  clienteObj: SpinalClient;
  itensFiltrados: SpinalContractItem[];
  pendenciasCount: number; // invalida + ausente no contrato
}

export interface BuscaResultado {
  queryOriginal: string;
  clienteDetectado?: SpinalClient;
  contratoDetectado?: SpinalContract;
  temasDetectados: PlaybookPosicaoId[];
  tipoDetectado?: SpinalItemTipo;
  contratos: ContratoFiltrado[];
  totalContratosComPontos: number;
  totalInvalidas: number;
  totalAusentes: number;
  totalAtencao: number;
  totalCobertas: number;
  posicoesSuspeitasNoEscopo: SpinalPlaybookPosicao[];
}

/**
 * Normaliza texto: remove acentos, converte para minúsculas e padroniza espaços.
 */
export function normalizarTexto(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Formata valor anual em Reais corrigindo o caso de borda de valores < R$ 500
 * (nunca exibe "R$ 0 mil/ano").
 */
export function formatarBrlAnual(valor: number): string {
  if (valor <= 0) return 'R$ 0/ano';
  if (valor < 1000) {
    return `R$ ${Math.round(valor).toLocaleString('pt-BR')}/ano`;
  }
  const emMil = Math.round(valor / 1000);
  return `R$ ${emMil.toLocaleString('pt-BR')} mil/ano`;
}

/**
 * Executa a busca determinística local nos contratos por cliente, fornecedor, apelido/id, tema e tipo.
 */
export function buscar(query: string, data: SpinalData = SPINAL_DATA): BuscaResultado {
  const norm = normalizarTexto(query);

  // 1. Detecta contrato pelo id (ex.: C001) ou apelido/fornecedor. Se houver contrato, ele tem prioridade sobre o cliente.
  let contratoDetectado: SpinalContract | undefined;
  for (const c of data.contratos) {
    const idNorm = normalizarTexto(c.id);
    const apelidoNorm = normalizarTexto(c.apelido);
    const fornNorm = normalizarTexto(c.fornecedor);
    const regexId = new RegExp(`\\b${idNorm}\\b`, 'i');
    if (
      (norm && regexId.test(norm)) ||
      (apelidoNorm && norm.includes(apelidoNorm)) ||
      (fornNorm && norm.includes(fornNorm))
    ) {
      contratoDetectado = c;
      break;
    }
  }

  // 2. Detecta cliente pelo primeiro nome ou ID (ex.: "alfa", "beta", "gama", "delta")
  let clienteDetectado: SpinalClient | undefined;
  if (!contratoDetectado) {
    for (const cli of data.clientes) {
      const primeiroNome = normalizarTexto(cli.nome.split(' ')[0]);
      const idCli = normalizarTexto(cli.id);
      if (
        (primeiroNome && norm.includes(primeiroNome)) ||
        (idCli && norm.includes(idCli))
      ) {
        clienteDetectado = cli;
        break;
      }
    }
  } else {
    clienteDetectado = data.clientes.find((c) => c.id === contratoDetectado!.cliente);
  }

  // 3. Detecta temas por palavras-chave de TEMAS_KEYWORDS
  const temasDetectados: PlaybookPosicaoId[] = [];
  (Object.keys(TEMAS_KEYWORDS) as PlaybookPosicaoId[]).forEach((posId) => {
    const keywords = TEMAS_KEYWORDS[posId];
    if (keywords.some((kw) => norm.includes(normalizarTexto(kw)))) {
      temasDetectados.push(posId);
    }
  });

  // 4. Detecta tipo
  let tipoDetectado: SpinalItemTipo | undefined;
  if (
    norm.includes('invalid') ||
    norm.includes('errad') ||
    norm.includes('problema') ||
    norm.includes('nao vale') ||
    norm.includes('nao esta valid')
  ) {
    tipoDetectado = 'invalida';
  } else if (
    norm.includes('ausen') ||
    norm.includes('falta') ||
    norm.includes('omiss')
  ) {
    tipoDetectado = 'ausente';
  } else if (
    norm.includes('exceca') ||
    norm.includes('exceco') ||
    norm.includes('cobert')
  ) {
    tipoDetectado = 'coberta';
  } else if (
    norm.includes('atenca') ||
    norm.includes('prazo') ||
    norm.includes('venc')
  ) {
    tipoDetectado = 'atencao';
  }

  // 5. Filtra contratos no escopo
  const contratosEscopo = data.contratos.filter((c) => {
    if (contratoDetectado) return c.id === contratoDetectado.id;
    if (clienteDetectado) return c.cliente === clienteDetectado.id;
    return true;
  });

  // 6. Filtra itens de cada contrato e ordena pelo número de pendências (invalida + ausente) decrescente
  const contratosFiltrados: ContratoFiltrado[] = [];
  let totalInvalidas = 0;
  let totalAusentes = 0;
  let totalAtencao = 0;
  let totalCobertas = 0;
  const posicoesEncontradas = new Set<PlaybookPosicaoId>();

  for (const c of contratosEscopo) {
    const itensFiltrados = c.itens.filter((item) => {
      const matchTema =
        temasDetectados.length === 0 || temasDetectados.includes(item.posicao);

      let matchTipo = true;
      if (tipoDetectado) {
        // Quando o usuário pergunta "o que não está válido?", incluímos 'invalida' e 'ausente' (as pendências que invalidam a minuta),
        // a menos que tenha pedido especificamente 'ausente'
        if (
          tipoDetectado === 'invalida' &&
          (norm.includes('nao esta valid') || norm.includes('nao vale') || norm.includes('pendencia'))
        ) {
          matchTipo = item.tipo === 'invalida' || item.tipo === 'ausente';
        } else {
          matchTipo = item.tipo === tipoDetectado;
        }
      } else {
        // Sem filtro de tipo, exclui 'coberta', a menos que haja tema específico pesquisado
        matchTipo = item.tipo !== 'coberta' || temasDetectados.length > 0;
      }

      return matchTema && matchTipo;
    });

    const pendenciasCount = c.itens.filter(
      (i) => i.tipo === 'invalida' || i.tipo === 'ausente'
    ).length;

    if (itensFiltrados.length > 0) {
      for (const it of itensFiltrados) {
        posicoesEncontradas.add(it.posicao);
        if (it.tipo === 'invalida') totalInvalidas++;
        if (it.tipo === 'ausente') totalAusentes++;
        if (it.tipo === 'atencao') totalAtencao++;
        if (it.tipo === 'coberta') totalCobertas++;
      }

      const cliObj =
        data.clientes.find((cl) => cl.id === c.cliente) || {
          id: c.cliente,
          nome: c.cliente,
          domicilio: '',
        };

      contratosFiltrados.push({
        contrato: c,
        clienteObj: cliObj,
        itensFiltrados,
        pendenciasCount,
      });
    }
  }

  contratosFiltrados.sort((a, b) => b.pendenciasCount - a.pendenciasCount);

  const posicoesSuspeitasNoEscopo = data.posicoes.filter(
    (p) => p.suspeita && posicoesEncontradas.has(p.codigo)
  );

  return {
    queryOriginal: query,
    clienteDetectado,
    contratoDetectado,
    temasDetectados,
    tipoDetectado,
    contratos: contratosFiltrados,
    totalContratosComPontos: contratosFiltrados.length,
    totalInvalidas,
    totalAusentes,
    totalAtencao,
    totalCobertas,
    posicoesSuspeitasNoEscopo,
  };
}

/**
 * Gera a frase determinística de resumo local (fallback sem IA e cabeçalho de contagem).
 */
export function resumoLocal(resultado: BuscaResultado): string {
  const escopoLabel = resultado.contratoDetectado
    ? `no contrato ${resultado.contratoDetectado.id} (${resultado.contratoDetectado.fornecedor})`
    : resultado.clienteDetectado
    ? `para ${resultado.clienteDetectado.nome}`
    : 'na carteira de Lins & Moraes';

  if (resultado.totalContratosComPontos === 0) {
    return `Nenhuma pendência encontrada ${escopoLabel} para os filtros informados.`;
  }

  const partes: string[] = [];
  if (resultado.totalInvalidas > 0) {
    partes.push(
      `${resultado.totalInvalidas} ${
        resultado.totalInvalidas === 1 ? 'cláusula não válida' : 'cláusulas não válidas'
      }`
    );
  }
  if (resultado.totalAusentes > 0) {
    partes.push(
      `${resultado.totalAusentes} ${
        resultado.totalAusentes === 1 ? 'cláusula ausente' : 'cláusulas ausentes'
      }`
    );
  }
  if (resultado.totalAtencao > 0) {
    partes.push(
      `${resultado.totalAtencao} ${
        resultado.totalAtencao === 1 ? 'ponto de atenção/prazo' : 'pontos de atenção/prazo'
      }`
    );
  }
  if (resultado.totalCobertas > 0) {
    partes.push(
      `${resultado.totalCobertas} ${
        resultado.totalCobertas === 1 ? 'válida por exceção' : 'válidas por exceção'
      }`
    );
  }

  return `Encontramos ${resultado.totalContratosComPontos} ${
    resultado.totalContratosComPontos === 1 ? 'contrato' : 'contratos'
  } com pontos ${escopoLabel}: ${partes.join(', ')}.`;
}

/**
 * Gera a resposta direta (até 6 frases, sem markdown, em português, citando contrato e cláusula,
 * começando pelo que não está válido e avisando quando o playbook precisa de revisão por mudança de lei).
 */
export function gerarRespostaSintese(resultado: BuscaResultado): string {
  if (resultado.totalContratosComPontos === 0) {
    return 'Não foram localizadas cláusulas inválidas, ausentes ou em atenção para essa consulta nos contratos listados. Você pode buscar pelo nome do cliente, pelo fornecedor, pelo código do contrato (ex.: C1) ou por temas como juros, LGPD, foro e tributos.';
  }

  const frases: string[] = [];

  // Frase 1: Começa pelo que não está válido citando contrato e cláusula
  const invalidos: string[] = [];
  const ausentes: string[] = [];
  const atencoes: string[] = [];

  for (const cf of resultado.contratos) {
    for (const item of cf.itensFiltrados) {
      if (item.tipo === 'invalida') {
        invalidos.push(
          `no contrato ${cf.contrato.id} (${cf.clienteObj.nome} / ${cf.contrato.fornecedor}), a cláusula ${item.clausula} sobre ${item.tema.toLowerCase()} não é válida porque ${item.problema.charAt(0).toLowerCase() + item.problema.slice(1)}`
        );
      } else if (item.tipo === 'ausente') {
        ausentes.push(
          `no contrato ${cf.contrato.id} (${cf.contrato.fornecedor}), falta a cláusula ${item.clausula} de ${item.tema.toLowerCase()}`
        );
      } else if (item.tipo === 'atencao') {
        atencoes.push(
          `o contrato ${cf.contrato.id} exige atenção na cláusula ${item.clausula} (${item.problema})`
        );
      }
    }
  }

  if (invalidos.length > 0) {
    frases.push(`Prioridade para o que não está válido: ${invalidos[0]}`);
    if (invalidos.length > 1) {
      frases.push(`Além disso, ${invalidos.slice(1, 3).join('; e ')}`);
    }
  }

  if (ausentes.length > 0 && frases.length < 4) {
    frases.push(`Quanto a omissões contratuais, ${ausentes.slice(0, 2).join('; além disso, ')}.`);
  }

  if (atencoes.length > 0 && frases.length < 5) {
    frases.push(`Sobre prazos e pontos de atenção, ${atencoes[0]}`);
  }

  // Aviso obrigatório de revisão do playbook quando lei mudou
  if (resultado.posicoesSuspeitasNoEscopo.length > 0) {
    const nomesPos = resultado.posicoesSuspeitasNoEscopo
      .map((p) => `${p.codigo} (${p.titulo} — ${p.leis.join(', ')})`)
      .join(' e ');
    frases.push(
      `Atenção ao Playbook: a posição ${nomesPos} precisa de revisão imediata devido à mudança legislativa recente.`
    );
  }

  // Frase final com orientação de alteração
  if (frases.length < 6) {
    frases.push(
      'Abra qualquer contrato abaixo para visualizar o trecho marcado no PDF e copiar a redação substitutiva sugerida.'
    );
  }

  return frases.slice(0, 6).join(' ');
}

/**
 * Localiza o trecho no documento PDF (página por página), removendo espaços e hífens de quebra
 * de linha e comparando os 28 primeiros caracteres normalizados.
 */
export function localizarTrechoNoDocumento(
  paginas: SpinalDocumentPage[],
  trecho: string
): {
  encontrado: boolean;
  numeroPagina: number;
  clausulaNumero?: string;
  chaveNormalizada28: string;
} {
  const limparParaBuscaPdf = (str: string) =>
    normalizarTexto(str)
      .replace(/-\s*\n\s*/g, '') // trata hífens de quebra de linha no PDF
      .replace(/[\s\-\.,;:()\/]+/g, '');

  const chaveNormalizada28 = limparParaBuscaPdf(trecho).slice(0, 28);

  if (!chaveNormalizada28) {
    return { encontrado: false, numeroPagina: 1, chaveNormalizada28: '' };
  }

  for (const pag of paginas) {
    for (const cl of pag.clausulas) {
      const textoClausulaLimpo = limparParaBuscaPdf(cl.texto);
      if (textoClausulaLimpo.includes(chaveNormalizada28)) {
        return {
          encontrado: true,
          numeroPagina: pag.numeroPagina,
          clausulaNumero: cl.numero,
          chaveNormalizada28,
        };
      }
    }
  }

  return {
    encontrado: false,
    numeroPagina: 1,
    chaveNormalizada28,
  };
}
