import React, { useState, useEffect } from 'react';
import {
  Compass,
  Grid,
  BookOpen,
  Mail,
  Shield,
  Zap,
  User,
  ChevronDown,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  SlidersHorizontal,
} from 'lucide-react';
import {
  createInitialGovernanceState,
  GovernanceState,
  RoleId,
  PERSONA_PROFILES,
  ClauseKey,
  AlertCategory,
  CentralEventAction,
  PartnerDecisionType,
  OperationMode,
  evaluateCell,
  EvaluatedCell,
  computeRadarMetrics,
  calculateClopperPearsonUpper95,
  calculateExceptionApprovalChance,
} from './engine/governanceEngine';
import { RadarScreen, RadarDrilldownTab } from './components/RadarScreen';
import { ReadingReviewScreen } from './components/ReadingReviewScreen';
import { MatrixScreen } from './components/MatrixScreen';
import { PlaybookScreen } from './components/PlaybookScreen';
import { ExceptionsScreen } from './components/ExceptionsScreen';
import { GovernanceScreen } from './components/GovernanceScreen';
import { InspectorDrawer } from './components/InspectorDrawer';
import { ContractExcerptModal } from './components/ContractExcerptModal';
import { InvestigativeAgentPanel } from './components/InvestigativeAgentPanel';

type ScreenId =
  | 'RADAR'
  | 'REVISAO_LEITURA'
  | 'MATRIZ'
  | 'PLAYBOOK'
  | 'EXCECOES'
  | 'AGENTE'
  | 'GOVERNANCA';

export default function App() {
  const [state, setState] = useState<GovernanceState>(() => createInitialGovernanceState());
  const [activeScreen, setActiveScreen] = useState<ScreenId>('RADAR');
  const [radarInitialDrilldown, setRadarInitialDrilldown] = useState<RadarDrilldownTab | undefined>(
    undefined
  );

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [activeScreen]);

  // Radar Client filter & expanded contract accordion state
  const [radarClientFilter, setRadarClientFilter] = useState<string | 'ALL'>('ALL');
  const [expandedContractId, setExpandedContractId] = useState<string | null>('CTR_ALPHA');

  // Selected Cell in Reading Review Queue (5x LLM)
  const [selectedReadingCellId, setSelectedReadingCellId] = useState<string | null>(
    'CTR_ALPHA__INCIDENTE_LGPD'
  );

  // Matrix / Right Inspector Drawer state
  const [selectedCellCoord, setSelectedCellCoord] = useState<{
    contractId: string;
    clauseKey: ClauseKey;
  } | null>(null);

  // Deep-Linked Contract Excerpt Viewer Modal state
  const [excerptModalState, setExcerptModalState] = useState<{
    isOpen: boolean;
    contractId: string | null;
    clauseKey: ClauseKey;
  }>({
    isOpen: false,
    contractId: null,
    clauseKey: 'JUROS_MORA',
  });

  // Investigative Agent anchored contract & question state
  const [agentAnchor, setAgentAnchor] = useState<{
    contractId: string;
    question?: string;
  }>({
    contractId: 'CTR_ALPHA',
    question: 'Por que o contrato MSA do Cliente Alpha está bloqueado para assinatura?',
  });

  const [toastMessage, setToastMessage] = useState<{
    title: string;
    detail: string;
    type: 'ALERT' | 'SUCCESS' | 'INFO';
  } | null>(null);

  const activeProfile = PERSONA_PROFILES[state.activeRole];
  const radarMetrics = computeRadarMetrics(state);

  const showToast = (
    title: string,
    detail: string,
    type: 'ALERT' | 'SUCCESS' | 'INFO' = 'INFO'
  ) => {
    setToastMessage({ title, detail, type });
  };

  const formatNowTime = () => {
    const now = new Date();
    return now.toTimeString().split(' ')[0];
  };

  // Navigate to Reading Review Queue (5x LLM)
  const handleNavigateToReadingQueue = (cellId?: string) => {
    setSelectedCellCoord(null);
    if (cellId) {
      setSelectedReadingCellId(cellId);
    }
    setActiveScreen('REVISAO_LEITURA');
  };

  // Confirm 5x LLM Reading in the Gatekeeper Queue -> unlocks deterministic rule
  const handleConfirmReading = (
    cellId: string,
    valorConfirmado: string,
    chosenRunIndex: number | 'MANUAL',
    hasRuleConflictAfterConfirmation: boolean
  ) => {
    setState((prev) => {
      const existing = prev.leituras_clausula[cellId];
      if (!existing) return prev;

      const updatedReadings = {
        ...prev.leituras_clausula,
        [cellId]: {
          ...existing,
          status_leitura: 'confirmado_humano' as const,
          valor_final: valorConfirmado,
          revisado_por: `${activeProfile.name} (${activeProfile.shortRole})`,
          timestamp_confirmacao: `Hoje, ${formatNowTime().slice(0, 5)}`,
          hasRuleConflictAfterConfirmation,
        },
      };

      const updatedCalibrations = prev.calibracoes.map((cal) => {
        if (cal.status !== 'ativa') return cal;
        const nextLabelsCount = cal.rotulos_desde_calibracao + 1;
        return {
          ...cal,
          rotulos_desde_calibracao: nextLabelsCount,
          triggers_ativos: {
            ...cal.triggers_ativos,
            limite_200_rotulos: nextLabelsCount >= 200,
          },
        };
      });

      return {
        ...prev,
        leituras_clausula: updatedReadings,
        calibracoes: updatedCalibrations,
        auditLogs: [
          {
            id: `LOG_${Date.now()}`,
            timestamp: formatNowTime(),
            actor: `${activeProfile.name} (${activeProfile.shortRole})`,
            actorRole: prev.activeRole,
            eventType: 'PORTAO_ESTATISTICO',
            summary: `Leitura confirmada (${
              chosenRunIndex === 'MANUAL' ? 'Edição Manual' : `Execução #${chosenRunIndex}`
            }) para ${cellId} → status_leitura = "confirmado_humano". Regra determinística executada.`,
            ruleReference: 'GATE #G01',
            severity: 'SUCCESS',
          },
          ...prev.auditLogs,
        ],
      };
    });

    showToast(
      'Leitura Confirmada no Portão Estatístico (5x LLM)',
      `status_leitura atualizado para "confirmado_humano". O motor determinístico avaliou a cláusula instantaneamente.`,
      'SUCCESS'
    );
  };

  // Switch operation mode feature flag (simulacao | piloto_sombra | producao)
  const handleChangeOperationMode = (mode: OperationMode) => {
    setState((prev) => ({
      ...prev,
      modo_operacao: mode,
      calibracoes: prev.calibracoes.map((c) =>
        c.status === 'ativa' ? { ...c, origem: mode } : c
      ),
      auditLogs: [
        {
          id: `LOG_${Date.now()}`,
          timestamp: formatNowTime(),
          actor: `${activeProfile.name} (${activeProfile.shortRole})`,
          actorRole: prev.activeRole,
          eventType: 'PORTAO_ESTATISTICO',
          summary:
            mode === 'piloto_sombra'
              ? 'Modo Sombra (piloto_sombra) ativado: 100% das cláusulas não confirmadas exigem revisão humana'
              : `Modo de operação alterado para "${mode}" (aceite automático quando concordância ≥ limite calibrado)`,
          ruleReference: 'FLAG #M01',
          severity: mode === 'piloto_sombra' ? 'WARNING' : 'INFO',
        },
        ...prev.auditLogs,
      ],
    }));

    showToast(
      `Modo de Operação: ${mode.toUpperCase()}`,
      mode === 'piloto_sombra'
        ? 'No Modo Sombra, 100% das extrações não confirmadas passam pela Fila de Revisão 5x.'
        : 'O Portão Estatístico aceita automaticamente leituras com concordância ≥ limite calibrado.',
      'INFO'
    );
  };

  // Record Central Alert Event (`resolvido` | `nao_se_aplica` | `adiado`)
  const handleRegisterCentralEvent = (
    alertId: string,
    category: AlertCategory,
    playbookId: string,
    action: CentralEventAction
  ) => {
    setState((prev) => ({
      ...prev,
      eventos_central: [
        {
          evento_id: `EVT_${Date.now()}`,
          alerta_id: alertId,
          tipo_alerta: category,
          posicao_playbook_id: playbookId,
          acao: action,
          usuario_id: activeProfile.name,
          perfil: prev.activeRole,
          timestamp: `Hoje, ${formatNowTime().slice(0, 5)}`,
        },
        ...prev.eventos_central,
      ],
      auditLogs: [
        {
          id: `LOG_${Date.now()}`,
          timestamp: formatNowTime(),
          actor: `${activeProfile.name} (${activeProfile.shortRole})`,
          actorRole: prev.activeRole,
          eventType: 'EVENTO_CENTRAL',
          summary: `Alerta ${alertId} marcado como [${action.toUpperCase()}] — pesos de priorização recalculados em tempo real`,
          ruleReference: 'PRIO #E01',
          severity: action === 'resolvido' ? 'SUCCESS' : 'INFO',
        },
        ...prev.auditLogs,
      ],
    }));

    showToast(
      `Evento Registrado na Central: ${action.toUpperCase()}`,
      `O peso da posição #${playbookId} e a ordem da fila na Central foram recalculados em tempo real.`,
      'INFO'
    );
  };

  // Atomic Partner Decision on Exception Draft (`aprovar` | `aprovar_com_prazo` | `recusar`)
  const handleDecideExceptionDraft = (
    rascunhoId: string,
    decision: PartnerDecisionType,
    validUntilDate?: string
  ) => {
    const draft = state.rascunhos_excecao.find((r) => r.rascunho_id === rascunhoId);
    if (!draft || !activeProfile.canDecideExceptionDrafts) return;

    const chance = calculateExceptionApprovalChance(state, draft);
    const decisaoId = `DEC_SOCIO_${Date.now().toString().slice(-4)}`;
    const newExcId = `EXC_SOCIO_${Date.now().toString().slice(-3)}`;
    const effectiveValidUntil = validUntilDate || '2026-12-31';
    const [y, m, d] = effectiveValidUntil.split('-');
    const formattedDate = y && m && d ? `${d}/${m}/${y}` : '31/12/2026';

    setState((prev) => {
      const isApproved = decision === 'aprovar' || decision === 'aprovar_com_prazo';

      // 1. Update draft status
      const updatedDrafts = prev.rascunhos_excecao.map((r) =>
        r.rascunho_id === rascunhoId
          ? {
              ...r,
              status:
                decision === 'aprovar'
                  ? ('APROVADO' as const)
                  : decision === 'aprovar_com_prazo'
                  ? ('APROVADO_COM_PRAZO' as const)
                  : ('RECUSADO' as const),
              decisao_vinculada_id: decisaoId,
            }
          : r
      );

      // 2. Append to `decisoes_socio`
      const newDecisionRecord = {
        decisao_id: decisaoId,
        rascunho_id: rascunhoId,
        contrato_id: draft.contrato_id,
        contrato_titulo: draft.contrato_titulo,
        posicao_playbook_id: draft.posicao_playbook_id,
        cliente_id: draft.cliente_id,
        valor_contrato: draft.valor_contrato,
        categoria_fornecedor: draft.categoria_fornecedor,
        decisao: decision,
        data_validade: isApproved ? formattedDate : undefined,
        excecao_criada_id: isApproved ? newExcId : undefined,
        chance_aprovacao_prevista: Number(chance.predictedChance.toFixed(2)),
        socio_id: activeProfile.name,
        timestamp: `15/05/2026 ${formatNowTime().slice(0, 5)}`,
      };

      // 3. If approved, atomically create governed exception in the Vault and bind it to the contract clause
      const updatedExceptions = isApproved
        ? [
            {
              id: newExcId,
              code: `Decisão Sócio #${decisaoId.slice(-4)}`,
              channel: 'DECISAO_SOCIO' as const,
              sender: activeProfile.name,
              senderRole: activeProfile.roleLabel,
              capturedAt: `15/05/2026, ${formatNowTime().slice(0, 5)}`,
              messageQuote: `Exceção aprovada atomicamente pelo Sócio Gestor: "${draft.redacao_solicitada}".`,
              owner: activeProfile.name,
              targetClient: draft.cliente_id,
              targetContractId: draft.contrato_id,
              clauseKey: draft.clause_key,
              playbookId: draft.posicao_playbook_id,
              validUntil: effectiveValidUntil,
              formattedValidUntil: formattedDate,
              daysUntilExpiration: 230,
              exceptionRuleSummary: draft.redacao_solicitada,
              proposedClauseText: draft.redacao_solicitada,
            },
            ...prev.exceptions,
          ]
        : prev.exceptions;

      const updatedContracts = isApproved
        ? prev.contracts.map((c) =>
            c.id === draft.contrato_id
              ? {
                  ...c,
                  clauses: {
                    ...c.clauses,
                    [draft.clause_key]: {
                      ...c.clauses[draft.clause_key],
                      exceptionId: newExcId,
                      otherAlertTrigger: undefined,
                    },
                  },
                }
              : c
          )
        : prev.contracts;

      return {
        ...prev,
        rascunhos_excecao: updatedDrafts,
        decisoes_socio: [newDecisionRecord, ...prev.decisoes_socio],
        exceptions: updatedExceptions,
        contracts: updatedContracts,
        auditLogs: [
          {
            id: `LOG_${Date.now()}`,
            timestamp: formatNowTime(),
            actor: `${activeProfile.name} (SÓCIO)`,
            actorRole: prev.activeRole,
            eventType: 'DECISAO_SOCIO',
            summary: isApproved
              ? `Decisão atômica [${decision.toUpperCase()}] no rascunho ${rascunhoId}: exceção ${newExcId} criada até ${formattedDate} e regra determinística reexecutada`
              : `Rascunho de exceção ${rascunhoId} RECUSADO pelo Sócio Gestor — exigido padrão do Playbook #${draft.posicao_playbook_id}`,
            ruleReference: 'REGRA #R02',
            severity: isApproved ? 'SUCCESS' : 'WARNING',
          },
          ...prev.auditLogs,
        ],
      };
    });

    showToast(
      `Decisão do Sócio Registrada (${decision.toUpperCase()})`,
      decision === 'recusar'
        ? `Pedido recusado e gravado em decisoes_socio para avaliação trimestral.`
        : `Ação atômica concluída: exceção criada no Cofre com validade ${formattedDate} e cláusula revalidada.`,
      decision === 'recusar' ? 'ALERT' : 'SUCCESS'
    );
  };

  // Blind 5% Weekly Sample Audit submission
  const handleSubmitBlindAudit = (auditoriaId: string, blindReviewerValue: string) => {
    setState((prev) => {
      const targetAudit = prev.auditorias_amostrais.find((a) => a.auditoria_id === auditoriaId);
      if (!targetAudit) return prev;

      const isErrorDetected =
        blindReviewerValue.trim().toLowerCase() !==
        targetAudit.valor_aceito_auto.trim().toLowerCase();

      const updatedAudits = prev.auditorias_amostrais.map((a) =>
        a.auditoria_id === auditoriaId
          ? {
              ...a,
              valor_revisor_cego: blindReviewerValue,
              status_auditoria: 'CONCLUIDA' as const,
              erro_detectado: isErrorDetected,
              revisor_id: activeProfile.name,
              timestamp: `Hoje, ${formatNowTime().slice(0, 5)}`,
            }
          : a
      );

      const updatedCalibrations = prev.calibracoes.map((cal) => {
        if (cal.status !== 'ativa') return cal;
        const newN = cal.n_leituras_avaliadas + 1;
        const newK = cal.n_erros + (isErrorDetected ? 1 : 0);
        const newUpper95 = calculateClopperPearsonUpper95(newK, newN);
        const triggerError = isErrorDetected || newUpper95 > cal.meta_erro_maximo;

        return {
          ...cal,
          n_leituras_avaliadas: newN,
          n_erros: newK,
          clopper_pearson_upper_95: Number(newUpper95.toFixed(4)),
          // Automatic Protection: raise agreement threshold from 0.80 -> 1.00 if error detected
          limite_concordancia: triggerError ? 1.0 : cal.limite_concordancia,
          protecao_automatica_ativa: triggerError ? true : cal.protecao_automatica_ativa,
          triggers_ativos: {
            ...cal.triggers_ativos,
            erro_amostral_acima_meta: triggerError,
          },
        };
      });

      return {
        ...prev,
        auditorias_amostrais: updatedAudits,
        calibracoes: updatedCalibrations,
        auditLogs: [
          {
            id: `LOG_${Date.now()}`,
            timestamp: formatNowTime(),
            actor: `${activeProfile.name} (AUDITOR CEGO)`,
            actorRole: prev.activeRole,
            eventType: 'AUDITORIA_AMOSTRAL',
            summary: isErrorDetected
              ? `Erro unânime 5/5 detectado na auditoria cega ${auditoriaId}! Proteção automática acionada: limite_concordancia elevado de 80% para 100%.`
              : `Auditoria amostral cega ${auditoriaId} concluída sem divergência frente ao aceite automático.`,
            ruleReference: 'CLOPPER #CP95',
            severity: isErrorDetected ? 'CRITICAL' : 'SUCCESS',
          },
          ...prev.auditLogs,
        ],
      };
    });

    showToast(
      'Auditoria Amostral Cega Concluída',
      'O valor aceito automaticamente pelo LLM foi revelado e o intervalo Clopper-Pearson (IC 95%) foi atualizado.',
      'INFO'
    );
  };

  // Simulate calibration trigger #1 or #2
  const handleTriggerCalibrationEvent = (
    triggerKey: 'troca_modelo_ou_prompt' | 'novo_tipo_contrato'
  ) => {
    setState((prev) => ({
      ...prev,
      calibracoes: prev.calibracoes.map((c) =>
        c.status === 'ativa'
          ? {
              ...c,
              triggers_ativos: {
                ...c.triggers_ativos,
                [triggerKey]: true,
              },
            }
          : c
      ),
    }));
    showToast(
      'Gatilho de Recalibração Disparado',
      `O monitor de calibração sinalizou o gatilho "${triggerKey}".`,
      'ALERT'
    );
  };

  // Execute Recalibration (creates new active calibration, archives old one, resets triggers)
  const handleRunRecalibration = () => {
    setState((prev) => {
      const nextNum = prev.calibracoes.length + 3;
      const newCalId = `CAL_2026_0${nextNum}_CP95`;
      const newUpper = calculateClopperPearsonUpper95(0, 200);

      const archived = prev.calibracoes.map((c) => ({
        ...c,
        status: 'arquivada' as const,
      }));

      return {
        ...prev,
        calibracoes: [
          {
            calibracao_id: newCalId,
            modelo_id: 'gemini-2.5-pro-legal-ptbr',
            prompt_versao: `v4.${nextNum}-extrator-clausulas`,
            tipo_contrato: 'MSA / SaaS / Fornecimento Global',
            limite_concordancia: 0.8,
            limites_por_posicao: { P01: 0.8, P02: 0.8, P03: 0.8, P04: 0.8 },
            taxa_aceite_auto: 0.91,
            n_leituras_avaliadas: 200,
            n_erros: 0,
            clopper_pearson_upper_95: Number(newUpper.toFixed(4)),
            meta_erro_maximo: 0.05,
            rotulos_desde_calibracao: 0,
            origem: prev.modo_operacao,
            status: 'ativa',
            protecao_automatica_ativa: false,
            triggers_ativos: {
              troca_modelo_ou_prompt: false,
              novo_tipo_contrato: false,
              limite_200_rotulos: false,
              erro_amostral_acima_meta: false,
            },
          },
          ...archived,
        ],
        auditLogs: [
          {
            id: `LOG_${Date.now()}`,
            timestamp: formatNowTime(),
            actor: `${activeProfile.name} (SÓCIO)`,
            actorRole: prev.activeRole,
            eventType: 'RECALIBRACAO',
            summary: `Nova calibração ${newCalId} homologada (k=0, n=200, erro máx ≤ ${(
              newUpper * 100
            ).toFixed(2)}% IC 95%). Limite de concordância restabelecido em 80%.`,
            ruleReference: 'CLOPPER #CP95',
            severity: 'SUCCESS',
          },
          ...prev.auditLogs,
        ],
      };
    });

    showToast(
      'Recalibração Clopper-Pearson Homologada',
      'Nova calibração ativa com 0 erros em 200 leituras (Erro máx ≤ 1,49% IC 95%).',
      'SUCCESS'
    );
  };

  // Open the Deep-Linked Contract Excerpt Viewer at the exact relevant clause
  const handleOpenContractExcerpt = (contractId: string, clauseKey: ClauseKey) => {
    const contract = state.contracts.find((c) => c.id === contractId);
    setExcerptModalState({
      isOpen: true,
      contractId,
      clauseKey,
    });
    if (contract) {
      setState((prev) => ({
        ...prev,
        auditLogs: [
          {
            id: `LOG_${Date.now()}`,
            timestamp: formatNowTime(),
            actor: `${activeProfile.name} (${activeProfile.shortRole})`,
            actorRole: prev.activeRole,
            eventType: 'DEEP_LINK_INSPECAO',
            summary: `Deep-link acionado em ${contract.title} (${contract.versionLabel}) › ${contract.clauses[clauseKey].clauseNumber}`,
            ruleReference: 'UX #DL01',
            severity: 'INFO',
          },
          ...prev.auditLogs,
        ],
      }));
    }
  };

  // Open the Investigative Agent with problem timeline anchored to a contract
  const handleOpenInvestigativeAgent = (contractId: string, presetQuestion?: string) => {
    setSelectedCellCoord(null);
    setAgentAnchor({
      contractId,
      question: presetQuestion,
    });
    setActiveScreen('AGENTE');
  };

  // Switch active persona profile
  const handleSelectRole = (newRole: RoleId) => {
    if (newRole === state.activeRole) return;
    const nextProfile = PERSONA_PROFILES[newRole];

    setRadarClientFilter('ALL');
    setState((prev) => ({
      ...prev,
      activeRole: newRole,
      auditLogs: [
        {
          id: `LOG_${Date.now()}`,
          timestamp: formatNowTime(),
          actor: `${nextProfile.name} (${nextProfile.shortRole})`,
          actorRole: newRole,
          eventType: 'TROCA_PERFIL',
          summary: `Contexto Pré-IA recalibrado para ${nextProfile.scopeLabel}`,
          ruleReference: 'RBAC #R04',
          severity: 'INFO',
        },
        ...prev.auditLogs,
      ],
    }));

    showToast(
      `Perfil Alternado: ${nextProfile.name}`,
      `Escopo de dados e alçadas ajustados para ${nextProfile.roleLabel}.`,
      'INFO'
    );
  };

  // Toggle legislative event simulator (Lei 14.905/2024)
  const handleToggleLei14905 = (nextActive: boolean) => {
    setState((prev) => {
      const updatedPlaybooks = prev.playbookPositions.map((p) =>
        p.id === 'P01' && nextActive
          ? {
              ...p,
              lastReviewDate: '2024-03-01',
              formattedReviewDate: '01/03/2024',
            }
          : p
      );

      return {
        ...prev,
        lei14905Active: nextActive,
        playbookPositions: updatedPlaybooks,
        auditLogs: [
          {
            id: `LOG_${Date.now()}`,
            timestamp: formatNowTime(),
            actor: 'MOTOR_VIGENCIA',
            actorRole: 'SISTEMA',
            eventType: 'ALERTA_CASCATA',
            summary: nextActive
              ? 'Lei 14.905/2024 (01/07/2024) ativada — Playbook #P01 (01/03/2024) marcado como desatualizado em 2 contratos'
              : 'Simulador: Retorno ao Estado A (Art. 406 CC redação anterior) — 0 quebras normativas',
            ruleReference: 'REGRA #R01',
            severity: nextActive ? 'CRITICAL' : 'INFO',
          },
          ...prev.auditLogs,
        ],
      };
    });

    if (nextActive) {
      showToast(
        'Alteração normativa detectada (Lei 14.905/2024)',
        '2 contratos e 1 posição do Playbook (#P01) sinalizados no Radar e na Matriz de Vigência.',
        'ALERT'
      );
    } else {
      showToast(
        'Estado A Restaurado (Antes da Lei 14.905/2024)',
        'Art. 406 CC na redação anterior. Posições de Juros de Mora restabelecidas.',
        'INFO'
      );
    }
  };

  const handleApprovePlaybook = (playbookId: string, cell: EvaluatedCell) => {
    setState((prev) => ({
      ...prev,
      playbookPositions: prev.playbookPositions.map((p) =>
        p.id === playbookId
          ? {
              ...p,
              lastReviewDate: '2026-05-15',
              formattedReviewDate: '15/05/2026',
              standardText: p.updatedProposedText,
            }
          : p
      ),
      auditLogs: [
        {
          id: `LOG_${Date.now()}`,
          timestamp: formatNowTime(),
          actor: `${activeProfile.name} (${activeProfile.shortRole})`,
          actorRole: prev.activeRole,
          eventType: 'APROVACAO_PLAYBOOK',
          summary: `Playbook ${cell.playbookPosition.code} atualizado c/ base na Lei 14.905/2024 — Células revalidadas para VIGENTE`,
          ruleReference: 'REGRA #R01',
          severity: 'SUCCESS',
        },
        ...prev.auditLogs,
      ],
    }));

    showToast(
      `Playbook ${cell.playbookPosition.code} Atualizado e Revalidado`,
      'A data de revisão foi atualizada para 15/05/2026. As células afetadas mudaram de Vermelho para Verde ao vivo.',
      'SUCCESS'
    );
  };

  const handleResetPlaybookDate = (playbookId: string) => {
    setState((prev) => ({
      ...prev,
      playbookPositions: prev.playbookPositions.map((p) =>
        p.id === playbookId
          ? {
              ...p,
              lastReviewDate: '2024-03-01',
              formattedReviewDate: '01/03/2024',
            }
          : p
      ),
    }));
    showToast(
      'Data de Revisão Restaurada (01/03/2024)',
      'Conflito temporal com a Lei 14.905/2024 reativado para demonstração.',
      'ALERT'
    );
  };

  const handleEscalateToPartner = (_playbookId: string, cell: EvaluatedCell) => {
    setState((prev) => ({
      ...prev,
      auditLogs: [
        {
          id: `LOG_${Date.now()}`,
          timestamp: formatNowTime(),
          actor: `${activeProfile.name} (${activeProfile.shortRole})`,
          actorRole: prev.activeRole,
          eventType: 'ACAO_BLOQUEADA',
          summary: `Sem alçada para aprovar Playbook ${cell.playbookPosition.code} (${cell.contractTitle}) — escalado ao Sócio Gestor`,
          ruleReference: 'RBAC #A03',
          severity: 'WARNING',
        },
        ...prev.auditLogs,
      ],
    }));

    showToast(
      'Solicitação Escalada ao Sócio Gestor (Dr. Henrique)',
      `Registro gravado na Trilha de Auditoria. Alçada de aprovação do Playbook ${cell.playbookPosition.code} é exclusiva do Sócio.`,
      'INFO'
    );
  };

  const handleToggleSimulateExpired = (exceptionId: string) => {
    setState((prev) => {
      const target = prev.exceptions.find((e) => e.id === exceptionId);
      const nextExpired = !target?.simulatedExpired;
      return {
        ...prev,
        exceptions: prev.exceptions.map((e) =>
          e.id === exceptionId ? { ...e, simulatedExpired: nextExpired } : e
        ),
        auditLogs: [
          {
            id: `LOG_${Date.now()}`,
            timestamp: formatNowTime(),
            actor: 'MOTOR_VIGENCIA',
            actorRole: 'SISTEMA',
            eventType: 'SIMULACAO_EXCECAO',
            summary: nextExpired
              ? 'Exceção WhatsApp #42 simulada como EXPIRADA — Multa Rescisória do MSA Cliente Alpha bloqueada'
              : 'Validade da Exceção WhatsApp #42 restaurada até 31/12/2026',
            ruleReference: 'REGRA #R02',
            severity: nextExpired ? 'CRITICAL' : 'INFO',
          },
          ...prev.auditLogs,
        ],
      };
    });
  };

  const handleToggleSimulateWrongClient = (exceptionId: string) => {
    setState((prev) => {
      const target = prev.exceptions.find((e) => e.id === exceptionId);
      const nextWrong = !target?.simulatedWrongClient;
      return {
        ...prev,
        exceptions: prev.exceptions.map((e) =>
          e.id === exceptionId ? { ...e, simulatedWrongClient: nextWrong } : e
        ),
        auditLogs: [
          {
            id: `LOG_${Date.now()}`,
            timestamp: formatNowTime(),
            actor: 'MOTOR_VIGENCIA',
            actorRole: 'SISTEMA',
            eventType: 'SIMULACAO_EXCECAO',
            summary: nextWrong
              ? 'Violação de escopo simulada na Exceção #42 (Cliente Gama ≠ Cliente Alpha) — bloqueio imediato'
              : 'Escopo de cliente da Exceção WhatsApp #42 restaurado para Cliente Alpha',
            ruleReference: 'REGRA #R02',
            severity: nextWrong ? 'CRITICAL' : 'INFO',
          },
          ...prev.auditLogs,
        ],
      };
    });
  };

  const handleRequestCommercialException = (contractTitle: string) => {
    setState((prev) => ({
      ...prev,
      auditLogs: [
        {
          id: `LOG_${Date.now()}`,
          timestamp: formatNowTime(),
          actor: `${activeProfile.name} (COMERCIAL)`,
          actorRole: 'COMERCIAL',
          eventType: 'NOVA_EXCECAO',
          summary: `Solicitação comercial de exceção registrada para ${contractTitle} — aguardando análise do Sócio`,
          ruleReference: 'FLUXO #C01',
          severity: 'INFO',
        },
        ...prev.auditLogs,
      ],
    }));

    showToast(
      'Solicitação Comercial Enviada ao Jurídico',
      `O pedido de flexibilização para ${contractTitle} foi registrado para avaliação do Dr. Henrique.`,
      'INFO'
    );
  };

  const currentEvaluatedCell = selectedCellCoord
    ? evaluateCell(state, selectedCellCoord.contractId, selectedCellCoord.clauseKey)
    : null;

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F7FB] text-[#0F172A]">
      {/* Topbar de Governança SPINAL */}
      <header className="sticky top-0 z-30 h-16 bg-[#0A192F] text-white border-b border-[#1E3A8A]/40 px-6 flex items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => {
              if (window.location.hash.startsWith('#c-')) {
                history.pushState('', document.title, window.location.pathname + window.location.search);
                window.dispatchEvent(new HashChangeEvent('hashchange'));
              }
              setActiveScreen('RADAR');
            }}
            className="flex items-center gap-2.5 cursor-pointer group"
          >
            <span className="px-3.5 py-1 rounded-full bg-[#1E3A8A] border border-[#3B82F6]/50 text-lg font-editorial font-bold tracking-wider text-white shadow-xs group-hover:bg-[#1D4ED8] transition-colors">
              SPINAL
            </span>
          </button>
          <span className="hidden sm:inline-block h-5 w-px bg-white/20" aria-hidden="true" />
          <div className="hidden sm:block">
            <div className="text-xs font-semibold text-white">
              Lins &amp; Moraes Advogados · 05/12/2026
            </div>
            <div className="text-[11px] text-[#93C5FD]">
              Mesa de Revisão de Contratos, Prazos &amp; Governança Jurídica
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => handleToggleLei14905(!state.lei14905Active)}
            className={`px-4 py-1.5 rounded-full border text-xs font-semibold flex items-center gap-2 transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              state.lei14905Active
                ? 'bg-[#E11D48] text-white border-[#FDA4AF] hover:bg-[#BE123C] shadow-xs'
                : 'bg-[#0F2942] text-[#E2E8F0] border-[#334155] hover:border-[#93C5FD]'
            }`}
          >
            <Zap className="w-3.5 h-3.5 text-[#FDE047]" />
            <span>
              {state.lei14905Active
                ? 'Nova Lei 14.905/24: Ativa (Alternar)'
                : 'Simular Nova Lei (Lei 14.905/24)'}
            </span>
          </button>

          <div className="relative flex items-center">
            <label htmlFor="persona-select" className="sr-only">
              Selecionar Perfil na Conta
            </label>
            <div className="flex items-center bg-[#0F2942] text-white px-3.5 py-1.5 rounded-full border border-[#3B82F6]/40">
              <User className="w-3.5 h-3.5 text-[#6EE7B7] mr-2 shrink-0" />
              <select
                id="persona-select"
                aria-label="Selecionar Perfil na Conta"
                value={state.activeRole}
                onChange={(e) => handleSelectRole(e.target.value as RoleId)}
                className="bg-[#0F2942] text-white text-xs font-medium pr-5 focus:outline-none cursor-pointer"
              >
                <option value="SOCIO_APROVADOR">
                  Dr. Henrique Nogueira — Sócio Gestor (Aprovador Global)
                </option>
                <option value="ADVOGADO_SENIOR">
                  Dra. Marina Costa — Advogada Sênior (Carteira Alpha/Gama)
                </option>
                <option value="ADVOGADO_JUNIOR">
                  João Tanaka — Associado (Conferência MSA Alpha)
                </option>
                <option value="COMERCIAL">
                  Camila Rocha — Comercial / Solicitante
                </option>
              </select>
              <ChevronDown className="w-3.5 h-3.5 text-white/70 -ml-4 pointer-events-none" />
            </div>
          </div>
        </div>
      </header>

      {/* Main Workspace Container: Fixed Left Sidebar (250px) + Content Area */}
      <div className="flex-1 flex">
        <aside className="w-[250px] shrink-0 bg-white border-r border-[#E2E8F0] flex flex-col justify-between p-4">
          <div className="space-y-6">
            <div>
              <div className="px-3 mb-2.5 text-[11px] font-semibold text-[#64748B] tracking-wider uppercase">
                PAINEL SPINAL
              </div>
              <nav aria-label="Navegação Principal" className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (window.location.hash.startsWith('#c-')) {
                      history.pushState('', document.title, window.location.pathname + window.location.search);
                      window.dispatchEvent(new HashChangeEvent('hashchange'));
                    }
                    setActiveScreen('RADAR');
                  }}
                  className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-medium flex items-center justify-between transition-all cursor-pointer ${
                    activeScreen === 'RADAR'
                      ? 'bg-[#0A192F] text-white font-semibold shadow-xs'
                      : 'text-[#1E293B] hover:bg-[#EFF6FF] hover:text-[#1E3A8A]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Compass className="w-4 h-4" />
                    <span>Mesa de Revisão</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-[#E11D48] text-white text-[10px] font-bold tabular-nums">
                    5
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveScreen('REVISAO_LEITURA')}
                  className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-medium flex items-center justify-between transition-all cursor-pointer ${
                    activeScreen === 'REVISAO_LEITURA'
                      ? 'bg-[#0A192F] text-white font-semibold shadow-xs'
                      : 'text-[#1E293B] hover:bg-[#EFF6FF] hover:text-[#1E3A8A]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <SlidersHorizontal className="w-4 h-4" />
                    <span>Conferência de Leitura</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-[#4F46E5] text-white text-[10px] font-bold tabular-nums">
                    {radarMetrics.pendingReadingReviewCount}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveScreen('MATRIZ')}
                  className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-medium flex items-center justify-between transition-all cursor-pointer ${
                    activeScreen === 'MATRIZ'
                      ? 'bg-[#0A192F] text-white font-semibold shadow-xs'
                      : 'text-[#1E293B] hover:bg-[#EFF6FF] hover:text-[#1E3A8A]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Grid className="w-4 h-4" />
                    <span>Matriz Viva</span>
                  </span>
                  {radarMetrics.quebradoCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-[#E11D48] text-white text-[10px] font-bold tabular-nums">
                      {radarMetrics.quebradoCount}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setActiveScreen('AGENTE')}
                  className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-medium flex items-center justify-between transition-all cursor-pointer ${
                    activeScreen === 'AGENTE'
                      ? 'bg-[#0A192F] text-white font-semibold shadow-xs'
                      : 'text-[#1E293B] hover:bg-[#EFF6FF] hover:text-[#1E3A8A]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Sparkles className="w-4 h-4" />
                    <span>Assistente &amp; Timeline</span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveScreen('PLAYBOOK')}
                  className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-medium flex items-center justify-between transition-all cursor-pointer ${
                    activeScreen === 'PLAYBOOK'
                      ? 'bg-[#0A192F] text-white font-semibold shadow-xs'
                      : 'text-[#1E293B] hover:bg-[#EFF6FF] hover:text-[#1E3A8A]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <BookOpen className="w-4 h-4" />
                    <span>Playbook &amp; Leis</span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveScreen('EXCECOES')}
                  className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-medium flex items-center justify-between transition-all cursor-pointer ${
                    activeScreen === 'EXCECOES'
                      ? 'bg-[#0A192F] text-white font-semibold shadow-xs'
                      : 'text-[#1E293B] hover:bg-[#EFF6FF] hover:text-[#1E3A8A]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Mail className="w-4 h-4" />
                    <span>Cofre de Exceções</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-[#D97706] text-white text-[10px] font-bold tabular-nums">
                    {radarMetrics.excecaoCount}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveScreen('GOVERNANCA')}
                  className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-medium flex items-center justify-between transition-all cursor-pointer ${
                    activeScreen === 'GOVERNANCA'
                      ? 'bg-[#0A192F] text-white font-semibold shadow-xs'
                      : 'text-[#1E293B] hover:bg-[#EFF6FF] hover:text-[#1E3A8A]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Shield className="w-4 h-4" />
                    <span>Qualidade &amp; Auditoria</span>
                  </span>
                </button>
              </nav>
            </div>

            <div className="p-4 rounded-2xl bg-[#EFF6FF] border border-[#BFDBFE] space-y-2">
              <div className="inline-block px-2.5 py-0.5 rounded-full bg-[#1E3A8A] text-white text-[10px] font-semibold">
                PERFIL ATIVO
              </div>
              <div className="text-xs font-editorial font-semibold text-[#0A192F]">
                {activeProfile.name}
              </div>
              <div className="text-[11px] text-[#334155]">
                {activeProfile.roleLabel}
              </div>
              <div className="pt-2 border-t border-[#BFDBFE] text-[11px] font-medium text-[#1E3A8A]">
                Carteira:{' '}
                {activeProfile.allowedClients.includes('*')
                  ? 'Todas (Global)'
                  : activeProfile.allowedClients.join(', ')}
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-[#E2E8F0] px-2 space-y-2 text-[11px] text-[#475569]">
            <div className="text-[#0A192F] font-semibold">RESUMO DE SEGURANÇA</div>
            <div className="flex items-center justify-between">
              <span>Modo de Revisão:</span>
              <span className="px-2 py-0.5 rounded-full bg-[#EFF6FF] text-[#1E3A8A] font-semibold">
                {state.modo_operacao === 'piloto_sombra'
                  ? '100% Humano'
                  : state.modo_operacao === 'producao'
                  ? 'Automático Seguro'
                  : 'Teste Guiado'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Precisão da IA:</span>
              <span className="px-2 py-0.5 rounded-full bg-[#ECFDF5] text-[#047857] font-semibold">
                98,5% Verificada
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Lei 14.905/2024:</span>
              <span
                className={`px-2 py-0.5 rounded-full font-semibold ${
                  state.lei14905Active
                    ? 'bg-[#FFF1F2] text-[#E11D48]'
                    : 'bg-[#ECFDF5] text-[#047857]'
                }`}
              >
                {state.lei14905Active ? 'Em Vigor' : 'Texto Antigo'}
              </span>
            </div>
          </div>
        </aside>

        {/* Main Content Viewport */}
        <main className="flex-1 p-6 md:p-8 overflow-y-auto max-w-[1360px]">
          {toastMessage && (
            <div
              role="status"
              className={`mb-6 p-4 rounded-2xl border flex items-center justify-between gap-4 shadow-sm ${
                toastMessage.type === 'ALERT'
                  ? 'bg-[#FFF1F2] border-[#FDA4AF] text-[#9F1239]'
                  : toastMessage.type === 'SUCCESS'
                  ? 'bg-[#ECFDF5] border-[#6EE7B7] text-[#065F46]'
                  : 'bg-[#EFF6FF] border-[#BFDBFE] text-[#1E3A8A]'
              }`}
            >
              <div className="flex items-center gap-3">
                {toastMessage.type === 'ALERT' ? (
                  <AlertCircle className="w-4 h-4 shrink-0 text-[#E11D48]" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-[#10B981]" />
                )}
                <div className="text-xs">
                  <span className="font-semibold">{toastMessage.title}</span>
                  <span className="mx-2">·</span>
                  <span>{toastMessage.detail}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setToastMessage(null)}
                className="px-3 py-1 rounded-full bg-white/80 hover:bg-white text-xs font-semibold shrink-0 cursor-pointer"
              >
                Fechar
              </button>
            </div>
          )}

          {activeScreen === 'RADAR' && (
            <RadarScreen
              state={state}
              selectedClientFilter={radarClientFilter}
              expandedContractId={expandedContractId}
              initialDrilldown={radarInitialDrilldown}
              onSelectClientFilter={setRadarClientFilter}
              onToggleExpandContract={(contractId) =>
                setExpandedContractId((prev) => (prev === contractId ? null : contractId))
              }
              onNavigateToMatrix={() => setActiveScreen('MATRIZ')}
              onNavigateToReadingQueue={handleNavigateToReadingQueue}
              onOpenContractExcerpt={handleOpenContractExcerpt}
              onOpenInvestigativeAgent={handleOpenInvestigativeAgent}
              onNavigateToPlaybook={() => setActiveScreen('PLAYBOOK')}
              onNavigateToException={() => setActiveScreen('EXCECOES')}
              onRequestCommercialException={handleRequestCommercialException}
              onChangeOperationMode={handleChangeOperationMode}
              onRegisterCentralEvent={handleRegisterCentralEvent}
              onDecideExceptionDraft={handleDecideExceptionDraft}
            />
          )}

          {activeScreen === 'REVISAO_LEITURA' && (
            <ReadingReviewScreen
              state={state}
              selectedCellId={selectedReadingCellId}
              onSelectCellId={setSelectedReadingCellId}
              onConfirmReading={handleConfirmReading}
              onOpenExcerptModal={handleOpenContractExcerpt}
              onNavigateToRadarAlert={() => {
                setRadarInitialDrilldown('ALERTAS_REVISAO');
                setActiveScreen('RADAR');
              }}
            />
          )}

          {activeScreen === 'MATRIZ' && (
            <MatrixScreen
              state={state}
              selectedCellKey={selectedCellCoord}
              onSelectCell={(cell) =>
                setSelectedCellCoord({
                  contractId: cell.contractId,
                  clauseKey: cell.clauseKey,
                })
              }
            />
          )}

          {activeScreen === 'AGENTE' && (
            <InvestigativeAgentPanel
              state={state}
              initialContractId={agentAnchor.contractId}
              initialQuestion={agentAnchor.question}
              onNavigateToRadar={(clientFilter) => {
                if (clientFilter) setRadarClientFilter(clientFilter);
                setActiveScreen('RADAR');
              }}
              onOpenContractExcerpt={handleOpenContractExcerpt}
              onNavigateToPlaybook={() => setActiveScreen('PLAYBOOK')}
              onNavigateToException={() => setActiveScreen('EXCECOES')}
              onNavigateToReadingQueue={handleNavigateToReadingQueue}
            />
          )}

          {activeScreen === 'PLAYBOOK' && (
            <PlaybookScreen
              state={state}
              onToggleLei14905={handleToggleLei14905}
              onInspectPlaybookInMatrix={(clauseKey) => {
                setActiveScreen('MATRIZ');
                setSelectedCellCoord({ contractId: 'CTR_ALPHA', clauseKey });
              }}
            />
          )}

          {activeScreen === 'EXCECOES' && (
            <ExceptionsScreen
              state={state}
              onToggleSimulateExpired={handleToggleSimulateExpired}
              onToggleSimulateWrongClient={handleToggleSimulateWrongClient}
              onInspectExceptionInMatrix={(contractId, clauseKey) => {
                setActiveScreen('MATRIZ');
                setSelectedCellCoord({ contractId, clauseKey });
              }}
              onOpenContractExcerpt={handleOpenContractExcerpt}
              onNavigateToClientRadar={(clientName, contractId) => {
                setRadarClientFilter(clientName);
                setExpandedContractId(contractId);
                setActiveScreen('RADAR');
              }}
            />
          )}

          {activeScreen === 'GOVERNANCA' && (
            <GovernanceScreen
              state={state}
              onSelectRole={handleSelectRole}
              onSubmitBlindAudit={handleSubmitBlindAudit}
              onTriggerCalibrationEvent={handleTriggerCalibrationEvent}
              onRunRecalibration={handleRunRecalibration}
            />
          )}
        </main>
      </div>

      {/* Right Slide-Over Inspector Drawer */}
      <InspectorDrawer
        cell={currentEvaluatedCell}
        state={state}
        onClose={() => setSelectedCellCoord(null)}
        onApprovePlaybook={handleApprovePlaybook}
        onEscalateToPartner={handleEscalateToPartner}
        onResetPlaybookDate={handleResetPlaybookDate}
        onOpenContractExcerpt={(contractId, clauseKey) => {
          setSelectedCellCoord(null);
          handleOpenContractExcerpt(contractId, clauseKey);
        }}
        onOpenInvestigativeAgent={handleOpenInvestigativeAgent}
        onOpenReadingQueue={(cellId) => {
          setSelectedCellCoord(null);
          handleNavigateToReadingQueue(cellId);
        }}
      />

      {/* Deep-Linked Contract Excerpt Viewer Modal */}
      <ContractExcerptModal
        isOpen={excerptModalState.isOpen}
        contractId={excerptModalState.contractId}
        focusedClauseKey={excerptModalState.clauseKey}
        state={state}
        onClose={() => setExcerptModalState((prev) => ({ ...prev, isOpen: false }))}
        onChangeFocusedClause={(clauseKey) =>
          setExcerptModalState((prev) => ({ ...prev, clauseKey }))
        }
        onNavigateToRadarClient={(clientName, contractId) => {
          setRadarClientFilter(clientName);
          if (contractId) setExpandedContractId(contractId);
          setActiveScreen('RADAR');
        }}
        onNavigateToPlaybook={() => setActiveScreen('PLAYBOOK')}
        onNavigateToException={() => setActiveScreen('EXCECOES')}
        onOpenInvestigativeAgent={handleOpenInvestigativeAgent}
        onApprovePlaybook={handleApprovePlaybook}
        onEscalateToPartner={handleEscalateToPartner}
      />
    </div>
  );
}
