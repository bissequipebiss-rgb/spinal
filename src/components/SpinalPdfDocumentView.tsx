import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Copy,
  Check,
  FileSearch,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  CalendarClock,
  FileText,
  Sparkles,
} from 'lucide-react';
import {
  SpinalContract,
  SpinalClient,
  SpinalContractItem,
  SpinalDocumentPage,
  formatarBrlAnual,
  localizarTrechoNoDocumento,
} from '../engine/spinalSearchEngine';

interface SpinalPdfDocumentViewProps {
  contrato: SpinalContract;
  cliente: SpinalClient;
  initialTrecho?: string | null;
  onClose: () => void;
  onNavigateToReadingReview?: () => void;
}

/**
 * Renderiza uma página de contrato jurídico em <canvas> com resolução devicePixelRatio (até 900px),
 * grifando as cláusulas com pendência e destacando o trecho ativo localizado por "Ver no documento".
 */
const PdfPageCanvas: React.FC<{
  page: SpinalDocumentPage;
  contractId: string;
  activeClauseNumber?: string;
  activeTrecho?: string | null;
  canvasRef?: (el: HTMLCanvasElement | null) => void;
}> = ({ page, contractId, activeClauseNumber, activeTrecho, canvasRef }) => {
  const internalRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = internalRef.current;
    if (!canvas) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const logicalWidth = 860;
    const logicalHeight = 640;

    canvas.width = logicalWidth * dpr;
    canvas.height = logicalHeight * dpr;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.scale(dpr, dpr);

    // Fundo da folha de papel jurídico
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, logicalWidth, logicalHeight);

    // Moldura sutil da folha
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1;
    ctx.strokeRect(16, 16, logicalWidth - 32, logicalHeight - 32);

    // Cabeçalho timbrado Lins & Moraes
    ctx.fillStyle = '#0A192F';
    ctx.fillRect(16, 16, logicalWidth - 32, 54);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 13px Inter, system-ui, sans-serif';
    ctx.fillText('LINS & MORAES ADVOGADOS · MESA DE REVISÃO SPINAL', 36, 40);

    ctx.fillStyle = '#93C5FD';
    ctx.font = '11px JetBrains Mono, monospace';
    ctx.fillText(
      `ARQUIVO: contratos/${contractId}.pdf   |   PÁGINA ${page.numeroPagina}`,
      36,
      58
    );

    // Título da página do instrumento
    ctx.fillStyle = '#0A192F';
    ctx.font = 'bold 14px Georgia, serif';
    ctx.fillText(page.cabecalho, 36, 102);

    ctx.strokeStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.moveTo(36, 114);
    ctx.lineTo(logicalWidth - 36, 114);
    ctx.stroke();

    let cursorY = 142;

    const wrapText = (text: string, maxWidth: number): string[] => {
      const words = text.split(' ');
      const lines: string[] = [];
      let current = '';
      for (const word of words) {
        const testLine = current ? `${current} ${word}` : word;
        if (ctx.measureText(testLine).width > maxWidth && current) {
          lines.push(current);
          current = word;
        } else {
          current = testLine;
        }
      }
      if (current) lines.push(current);
      return lines;
    };

    for (const clausula of page.clausulas) {
      const isFocused = activeClauseNumber === clausula.numero;
      const tipo = clausula.destaqueTipo;

      // Calcula linhas do texto da cláusula
      ctx.font = '13px Georgia, serif';
      const lines = wrapText(clausula.texto, logicalWidth - 110);
      const boxHeight = 36 + lines.length * 21 + 16;

      // Se a cláusula tem anotação ou está focada por "Ver no documento", desenha o fundo grifado no PDF
      if (tipo || isFocused) {
        if (tipo === 'invalida' || tipo === 'ausente') {
          ctx.fillStyle = isFocused ? '#FFE4E6' : '#FFF1F2';
          ctx.strokeStyle = isFocused ? '#E11D48' : '#FDA4AF';
        } else if (tipo === 'atencao') {
          ctx.fillStyle = isFocused ? '#FEF3C7' : '#FFFBEB';
          ctx.strokeStyle = isFocused ? '#D97706' : '#FCD34D';
        } else {
          ctx.fillStyle = isFocused ? '#D1FAE5' : '#ECFDF5';
          ctx.strokeStyle = isFocused ? '#059669' : '#6EE7B7';
        }

        ctx.lineWidth = isFocused ? 2.5 : 1.2;
        ctx.beginPath();
        ctx.roundRect(32, cursorY - 18, logicalWidth - 64, boxHeight, 10);
        ctx.fill();
        ctx.stroke();

        // Selo de anotação na margem direita do PDF
        const badgeLabel = isFocused
          ? '★ TRECHO LOCALIZADO NO DOCUMENTO'
          : tipo === 'invalida'
          ? 'CLÁUSULA NÃO VÁLIDA'
          : tipo === 'ausente'
          ? 'LACUNA / AUSENTE'
          : tipo === 'atencao'
          ? 'PONTO DE ATENÇÃO'
          : 'COBERTA POR EXCEÇÃO';

        ctx.fillStyle =
          tipo === 'invalida' || tipo === 'ausente'
            ? '#E11D48'
            : tipo === 'atencao'
            ? '#D97706'
            : '#059669';

        const tagWidth = ctx.measureText(badgeLabel).width + 20;
        ctx.beginPath();
        ctx.roundRect(logicalWidth - 46 - tagWidth, cursorY - 10, tagWidth, 20, 10);
        ctx.fill();

        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 10px Inter, system-ui, sans-serif';
        ctx.fillText(badgeLabel, logicalWidth - 36 - tagWidth, cursorY + 4);
      }

      // Título da Cláusula
      ctx.fillStyle = '#0A192F';
      ctx.font = 'bold 13px Inter, system-ui, sans-serif';
      ctx.fillText(`Cláusula ${clausula.numero} — ${clausula.titulo}`, 46, cursorY + 4);

      cursorY += 26;

      // Corpo do texto da Cláusula com grifo amarelo/coral sobre o trecho exato
      ctx.font = '13px Georgia, serif';
      for (const line of lines) {
        const shouldHighlightLine =
          isFocused &&
          activeTrecho &&
          line
            .toLowerCase()
            .includes(activeTrecho.toLowerCase().slice(0, Math.min(18, activeTrecho.length)));

        if (shouldHighlightLine) {
          const lineW = ctx.measureText(line).width;
          ctx.fillStyle = '#FDE047';
          ctx.fillRect(44, cursorY - 13, lineW + 6, 18);
        }

        ctx.fillStyle = '#1E293B';
        ctx.fillText(line, 46, cursorY);
        cursorY += 21;
      }

      cursorY += 24;
    }

    // Rodapé do PDF
    ctx.fillStyle = '#64748B';
    ctx.font = '11px Inter, system-ui, sans-serif';
    ctx.fillText(
      `Documento simulado em Canvas (pdf.js compatível) · Lins & Moraes Advogados · Hackathon BLIS II`,
      36,
      logicalHeight - 28
    );
  }, [page, contractId, activeClauseNumber, activeTrecho]);

  return (
    <canvas
      ref={(el) => {
        internalRef.current = el;
        if (canvasRef) canvasRef(el);
      }}
      data-testid={`pdf-canvas-page-${page.numeroPagina}`}
      className="w-full max-w-[900px] h-auto rounded-2xl border border-[#CBD5E1] bg-white shadow-sm"
    />
  );
};

export const SpinalPdfDocumentView: React.FC<SpinalPdfDocumentViewProps> = ({
  contrato,
  cliente,
  initialTrecho,
  onClose,
  onNavigateToReadingReview,
}) => {
  const [activeTrecho, setActiveTrecho] = useState<string | null>(
    initialTrecho || contrato.itens[0]?.trecho || null
  );
  const [copiedClause, setCopiedClause] = useState<string | null>(null);
  const [locatorFeedback, setLocatorFeedback] = useState<string | null>(null);

  const pageCanvasRefs = useRef<Record<number, HTMLCanvasElement | null>>({});

  const localizacao = activeTrecho
    ? localizarTrechoNoDocumento(contrato.paginas, activeTrecho)
    : { encontrado: false, numeroPagina: 1, chaveNormalizada28: '' };

  const handleVerNoDocumento = (item: SpinalContractItem) => {
    setActiveTrecho(item.trecho);
    const loc = localizarTrechoNoDocumento(contrato.paginas, item.trecho);
    if (loc.encontrado) {
      setLocatorFeedback(
        `Trecho localizado na Página ${loc.numeroPagina}, Cláusula ${loc.clausulaNumero} (chave: "${loc.chaveNormalizada28.slice(0, 20)}…")`
      );
      const targetCanvas = pageCanvasRefs.current[loc.numeroPagina];
      if (targetCanvas && typeof targetCanvas.scrollIntoView === 'function') {
        targetCanvas.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    } else {
      setLocatorFeedback(`Marcando cláusula ${item.clausula} na Página 1`);
    }
  };

  const handleCopiarSugestao = async (item: SpinalContractItem) => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(item.alterar);
      } else {
        const temp = document.createElement('textarea');
        temp.value = item.alterar;
        document.body.appendChild(temp);
        temp.select();
        document.execCommand('copy');
        document.body.removeChild(temp);
      }
      setCopiedClause(item.clausula);
      setTimeout(() => setCopiedClause(null), 2500);
    } catch {
      setCopiedClause(item.clausula);
    }
  };

  const getBadgeConfig = (tipo: SpinalContractItem['tipo']) => {
    switch (tipo) {
      case 'invalida':
        return {
          label: 'Cláusula Não Válida',
          pillClass: 'bg-[#E11D48] text-white',
          cardBorder: 'border-[#FDA4AF] bg-[#FFF1F2]/50',
          icon: <AlertCircle className="w-3.5 h-3.5" />,
        };
      case 'ausente':
        return {
          label: 'Cláusula Ausente',
          pillClass: 'bg-[#BE123C] text-white',
          cardBorder: 'border-[#FDA4AF] bg-[#FFF1F2]/35',
          icon: <AlertCircle className="w-3.5 h-3.5" />,
        };
      case 'atencao':
        return {
          label: 'Ponto de Atenção & Prazo',
          pillClass: 'bg-[#D97706] text-white',
          cardBorder: 'border-[#FCD34D] bg-[#FFFBEB]/60',
          icon: <AlertTriangle className="w-3.5 h-3.5" />,
        };
      case 'coberta':
        return {
          label: 'Válida por Exceção',
          pillClass: 'bg-[#059669] text-white',
          cardBorder: 'border-[#6EE7B7] bg-[#ECFDF5]/60',
          icon: <CheckCircle2 className="w-3.5 h-3.5" />,
        };
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Bar of the Document Route (#c-ID) */}
      <div className="bg-white rounded-2xl border border-[#CBD5E1] p-5 flex flex-wrap items-center justify-between gap-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-full bg-[#0A192F] hover:bg-[#1E3A8A] text-white text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Voltar para a Mesa de Revisão</span>
          </button>

          <div className="flex flex-wrap items-center gap-2">
            <span className="px-3 py-1 rounded-full bg-[#EFF6FF] border border-[#BFDBFE] text-xs font-mono font-bold text-[#1E3A8A]">
              #{contrato.id}
            </span>
            <h1 className="text-lg font-editorial font-semibold text-[#0A192F]">
              {cliente.nome} — {contrato.fornecedor}
            </h1>
            <span className="px-3 py-1 rounded-full bg-[#F1F5F9] text-xs font-medium text-[#334155]">
              {contrato.categoria} · {formatarBrlAnual(contrato.valor_anual)}
            </span>
          </div>
        </div>

        {/* Strong Deadline Pill */}
        <div className="flex items-center gap-2">
          <span
            className={`px-3.5 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 ${
              contrato.dias_para_vencer <= 10
                ? 'bg-[#E11D48] text-white'
                : 'bg-[#FFFBEB] text-[#B45309] border border-[#FCD34D]'
            }`}
          >
            <CalendarClock className="w-3.5 h-3.5" />
            <span>{contrato.prazo_revisao}</span>
          </span>
        </div>
      </div>

      {/* Two-Column Document Layout (stacks below 900px) */}
      <div className="grid grid-cols-1 min-[900px]:grid-cols-12 gap-6 items-start">
        {/* Left Column (5 cols): Pendências, Sugestões de Alteração e Confiança da Leitura */}
        <div className="min-[900px]:col-span-5 space-y-4">
          <div className="bg-white rounded-2xl border border-[#CBD5E1] p-5 space-y-4 shadow-xs">
            <div className="flex items-center justify-between gap-3 border-b border-[#E2E8F0] pb-3">
              <div>
                <h2 className="text-base font-editorial font-semibold text-[#0A192F]">
                  Pontos do Contrato ({contrato.itens.length})
                </h2>
                <p className="text-xs text-[#475569]">
                  Clique em "Ver no documento" para localizar o trecho no PDF ao lado
                </p>
              </div>
              <span className="px-3 py-1 rounded-full bg-[#FFF1F2] text-[#E11D48] border border-[#FDA4AF] text-xs font-bold tabular-nums whitespace-nowrap shrink-0">
                {contrato.itens.filter((i) => i.tipo === 'invalida' || i.tipo === 'ausente').length}{' '}
                pendência(s)
              </span>
            </div>

            <div className="space-y-4">
              {contrato.itens.map((item, idx) => {
                const badge = getBadgeConfig(item.tipo);
                const needsReadingCheck = item.leitura < 0.8;
                const isSelected = activeTrecho === item.trecho;

                return (
                  <div
                    key={`${item.clausula}_${idx}`}
                    className={`rounded-2xl border p-4 space-y-3 transition-all ${
                      badge.cardBorder
                    } ${isSelected ? 'ring-2 ring-[#1E3A8A]' : ''}`}
                  >
                    {/* Pill Row */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-3 py-1 rounded-full text-[11px] font-bold flex items-center gap-1.5 ${badge.pillClass}`}
                        >
                          {badge.icon}
                          <span>{badge.label}</span>
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full bg-white border border-[#CBD5E1] text-[11px] font-semibold text-[#0A192F]">
                          Playbook {item.posicao} · Cláusula {item.clausula}
                        </span>
                      </div>

                      {/* Confiança da leitura do PDF (< 0.8 mostra "conferir") */}
                      {needsReadingCheck ? (
                        <button
                          type="button"
                          onClick={onNavigateToReadingReview}
                          className="px-3 py-0.5 rounded-full bg-[#4F46E5] text-white text-[11px] font-bold hover:bg-[#4338CA] transition-colors cursor-pointer"
                          title="Confiança da extração abaixo de 80% — clique para conferir"
                        >
                          conferir leitura ({Math.round(item.leitura * 100)}%)
                        </button>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full bg-white/80 border border-[#CBD5E1] text-[11px] text-[#475569] tabular-nums">
                          leitura {Math.round(item.leitura * 100)}% segura
                        </span>
                      )}
                    </div>

                    <div>
                      <div className="text-sm font-semibold text-[#0A192F]">{item.tema}</div>
                      <p className="mt-1 text-xs text-[#1E293B] leading-relaxed">
                        <strong>Problema:</strong> {item.problema}
                      </p>
                    </div>

                    {/* Sugestão de alteração */}
                    <div className="p-3 rounded-xl bg-white border border-[#CBD5E1] space-y-1">
                      <div className="text-[10px] font-bold uppercase text-[#1E3A8A]">
                        Sugestão de Alteração Pronta para Copiar
                      </div>
                      <p className="text-xs text-[#0F172A] leading-relaxed font-medium">
                        {item.alterar}
                      </p>
                    </div>

                    {/* Chance de aprovação de exceção (linguagem limpa para leigos) */}
                    {item.chance && (
                      <div className="p-3 rounded-xl bg-[#EFF6FF] border border-[#BFDBFE] space-y-1.5">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-[#1E3A8A] flex items-center gap-1">
                            <Sparkles className="w-3 h-3" />
                            <span>Tendência de aprovação de exceção:</span>
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full bg-[#1E3A8A] text-white font-bold tabular-nums">
                            {Math.round(item.chance.media * 100)}%
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-[#DBEAFE] overflow-hidden">
                          <div
                            className="h-1.5 rounded-full bg-[#1E3A8A]"
                            style={{ width: `${Math.round(item.chance.media * 100)}%` }}
                          />
                        </div>
                        <div className="text-[11px] text-[#334155]">
                          Faixa esperada de {Math.round(item.chance.lo * 100)}% a{' '}
                          {Math.round(item.chance.hi * 100)}% (com base em {item.chance.n_grupo}{' '}
                          decisões semelhantes do escritório)
                        </div>
                      </div>
                    )}

                    {/* Prazo associado ao item */}
                    {item.prazo_nota && (
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#B45309]">
                        <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                        <span>Prazo: {item.prazo_nota}</span>
                      </div>
                    )}

                    {/* Botões de ação */}
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleVerNoDocumento(item)}
                        className="px-3.5 py-1.5 rounded-full bg-[#0A192F] hover:bg-[#1E3A8A] text-white text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <FileSearch className="w-3.5 h-3.5" />
                        <span>Ver no documento</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleCopiarSugestao(item)}
                        className="px-3.5 py-1.5 rounded-full bg-white hover:bg-[#F1F5F9] text-[#0A192F] border border-[#CBD5E1] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        {copiedClause === item.clausula ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#059669]" />
                            <span className="text-[#059669]">Sugestão copiada!</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copiar sugestão</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Column (7 cols): PDF Anotado Renderizado em <canvas> */}
        <div className="min-[900px]:col-span-7 space-y-4">
          <div className="bg-white rounded-2xl border border-[#CBD5E1] p-4 flex flex-wrap items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#0A192F]">
              <FileText className="w-4 h-4 text-[#1E3A8A]" />
              <span>Visor de PDF Anotado ({contrato.pdf})</span>
              <span className="px-2.5 py-0.5 rounded-full bg-[#EFF6FF] text-[#1E3A8A] text-[11px]">
                {contrato.paginas.length}{' '}
                {contrato.paginas.length === 1 ? 'página' : 'páginas'}
              </span>
            </div>

            {locatorFeedback ? (
              <span className="px-3 py-1 rounded-full bg-[#ECFDF5] border border-[#6EE7B7] text-xs font-semibold text-[#047857]">
                ✓ {locatorFeedback}
              </span>
            ) : (
              <span className="text-xs text-[#475569]">
                Trecho destacado na Página {localizacao.numeroPagina}
              </span>
            )}
          </div>

          <div className="space-y-6">
            {contrato.paginas.map((pag) => (
              <PdfPageCanvas
                key={pag.numeroPagina}
                page={pag}
                contractId={contrato.id}
                activeClauseNumber={localizacao.clausulaNumero}
                activeTrecho={activeTrecho}
                canvasRef={(el) => {
                  pageCanvasRefs.current[pag.numeroPagina] = el;
                }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
