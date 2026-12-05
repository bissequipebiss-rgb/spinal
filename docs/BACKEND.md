# Guia de implementação do backend — SPINAL

Este documento descreve o que o frontend já faz em memória e o que o backend precisa assumir: persistência, autenticação, permissões, motor de regras, pipeline de leitura por IA e trilha de auditoria.

**Fonte da verdade hoje:** `src/engine/governanceEngine.ts` (tipos, seed, regras), `src/engine/spinalSearchEngine.ts` (dataset da Mesa de Revisão e busca) e os handlers `handle*` em `src/App.tsx` (toda mutação de estado). Cada seção abaixo aponta o símbolo correspondente.

---

## 1. Situação atual

| Aspecto | Hoje | Alvo |
| --- | --- | --- |
| Dados | Seed fixo em `createInitialGovernanceState()` e `SPINAL_DATA` | Banco de dados |
| Estado | `useState<GovernanceState>` em `App.tsx`; reinicia a cada reload | API + persistência |
| Login | E-mail/senha comparados no navegador (`src/auth/session.ts`) | Autenticação real no servidor |
| Perfil (RBAC) | Seletor livre na sidebar (`handleSelectRole`) | Perfil vem do usuário autenticado |
| Regras | `evaluateCell()` roda no cliente | Rodar no servidor (cliente só exibe) |
| Leitura por IA | Leituras 5x pré-gravadas no seed | Pipeline real com LLM (o seed cita `gemini-2.5-pro-legal-ptbr`) |
| Auditoria | Array `auditLogs` em memória | Tabela append-only |

**Atenção — dois datasets diferentes.** A Mesa de Revisão (`RadarScreen`) usa `SPINAL_DATA` (clientes `ALFA/BETA/GAMA/DELTA`, contratos `C001…`, posições `P1…P6`, data 05/12/2026). As demais telas usam `GovernanceState` (clientes `Cliente Alpha/Beta/Gama`, contratos `CTR_*`, posições `P01…P04`, data de referência 2026-05-15). O backend deve ter **um único modelo**; a seção 3 já propõe o modelo unificado.

---

## 2. Autenticação e permissões

### 2.1 Autenticação
- Substituir `authenticate()`/`readSession()` de `src/auth/session.ts` por login no servidor (sessão com cookie `HttpOnly` ou JWT de curta duração + refresh).
- Senhas com hash (argon2id ou bcrypt). Bloqueio após tentativas falhas.
- Endpoints: `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` (retorna usuário, perfil e escopo).
- O usuário de demonstração atual é `joao@reisebalbinoadv.com`; cadastrar via seed/admin, nunca no código.

### 2.2 Perfis (`RoleId`) e permissões (`PersonaProfile`)

| Permissão | `SOCIO_APROVADOR` | `ADVOGADO_SENIOR` | `ADVOGADO_JUNIOR` | `COMERCIAL` |
| --- | :-: | :-: | :-: | :-: |
| Carteiras (`allowedClients`) | todas (`*`) | Alpha, Gama | Alpha | Alpha, Gama |
| Contratos atribuídos (`assignedContractIds`) | — | — | `CTR_ALPHA`, `CTR_ALPHA_SAAS` | — |
| `canReadGlobalContext` | sim | não | não | não |
| `canViewThirdPartyExceptions` | sim | não | não | não |
| `canInvokeAI` | sim | sim | sim | não |
| `canReviewReadings` | sim | sim | sim | não |
| `canRegisterCentralEvents` | sim | sim | sim | não |
| `canApprovePlaybook` | sim | não | não | não |
| `canDecideExceptionDrafts` | sim | não | não | não |
| `canManageCalibrationAndBlindAudit` | sim | não | não | não |
| `canCreateException` | sim | não | não | sim |
| `canSimulateLaw` | sim | sim | sim | não |

Regras de escopo (implementar como filtro de consulta no servidor, não só na UI):
- `canProfileAccessContractRow`: júnior só vê contratos em `assignedContractIds`.
- `isCellRestrictedForProfile`: fora das carteiras permitidas, as cláusulas `INCIDENTE_LGPD` e `LIMITE_RESP` ficam `RESTRITO` (regra R04).
- `isExceptionVisibleToProfile`: exceções só aparecem para quem tem a carteira do cliente.
- **Filtro pré-IA:** nada fora do escopo do perfil pode entrar em prompt de IA (`buildAIContextPayload` remove exceções de terceiros e informa a contagem filtrada).

**Toda permissão deve ser verificada no servidor.** Ação negada gera log `ACAO_BLOQUEADA` (ver `handleEscalateToPartner`).

---

## 3. Modelo de dados

Nomes de campos seguem os tipos TypeScript para facilitar a integração. Tipos completos em `governanceEngine.ts`.

| Tabela | Origem no código | Campos principais |
| --- | --- | --- |
| `users` | `src/auth/session.ts` | `id`, `email`, `password_hash`, `name`, `role` (`RoleId`), `active` |
| `user_client_scope` | `PersonaProfile.allowedClients` | `user_id`, `client_id` (ou flag global) |
| `user_contract_assignment` | `assignedContractIds` | `user_id`, `contract_id` |
| `clients` | `SpinalClient` | `id`, `name`, `domicile` |
| `contracts` | `ContractRow` + `SpinalContract` | `id`, `client_id`, `title`, `contract_type`, `version_label`, `supplier`, `nickname`, `category`, `annual_value`, `assigned_lawyer`, `effective_period`, `renewal_notice_window`, `last_review_date`, `pdf_storage_key` |
| `contract_pages` | `SpinalDocumentPage` | `contract_id`, `page_number`, `header` |
| `contract_clauses` | `ContractRow.clauses[ClauseKey]`, `SpinalDocumentPageClause` | `contract_id`, `clause_key`, `clause_number`, `title`, `current_draft_text`, `page_number`, `exception_id` (nullable), `other_alert_trigger` (JSON, regra R05) |
| `playbook_positions` | `PlaybookPosition` | `id`, `code`, `clause_key`, `title`, `owner`, `last_review_date`, `version_label`, `linked_norm_id`, `standard_text`, `updated_proposed_text`, `rationale` |
| `legal_norms` | `LegalNorm` | `id`, `code`, `title`, `effective_date`, `previous_text`, `current_text`, `impact_summary` + N:N com `playbook_positions` |
| `legal_exceptions` | `LegalException` | `id`, `code`, `channel` (`WHATSAPP`/`EMAIL`/`DECISAO_SOCIO`), `sender`, `captured_at`, `message_quote`, `owner`, `client_id`, `contract_id`, `clause_key`, `playbook_id`, `valid_until`, `rule_summary`, `proposed_clause_text` |
| `exception_drafts` | `ExceptionDraftRequest` | `id`, `contract_id`, `playbook_id`, `clause_key`, `client_id`, `contract_value`, `supplier_category`, `requested_by`, `business_justification`, `requested_wording`, `status` (`PENDENTE_SOCIO`/`APROVADO`/`APROVADO_COM_PRAZO`/`RECUSADO`), `decision_id` |
| `partner_decisions` | `PartnerDecisionRecord` | `id`, `draft_id`, `decision` (`aprovar`/`recusar`/`aprovar_com_prazo`), `valid_until`, `created_exception_id`, `predicted_approval_chance`, `partner_user_id`, `created_at` |
| `clause_readings` | `ClauseReadingRecord` | `cell_id` (`{contractId}__{clauseKey}`), `status_leitura` (`auto`/`revisar`/`confirmado_humano`), `concordancia`, `valor_final`, `modelo_id`, `prompt_versao`, `calibracao_id`, `revisado_por`, `timestamp_leitura`, `timestamp_confirmacao`, `has_rule_conflict_after_confirmation` |
| `clause_reading_runs` | `RawLLMReadingRun` | `cell_id`, `run_index` (1..5), `extracted_value`, `extracted_normalized_key`, `cited_excerpt`, `agrees_with_majority`, `confidence_note` |
| `calibrations` | `CalibrationRecord` | `id`, `modelo_id`, `prompt_versao`, `tipo_contrato`, `limite_concordancia`, `limites_por_posicao` (JSON), `taxa_aceite_auto`, `n_leituras_avaliadas`, `n_erros`, `clopper_pearson_upper_95`, `meta_erro_maximo`, `rotulos_desde_calibracao`, `origem`, `status` (`ativa`/`arquivada`), `protecao_automatica_ativa`, `triggers_ativos` (JSON) |
| `blind_audits` | `BlindSampleAuditRecord` | `id`, `week_ref`, `cell_id`, `reviewer_options` (JSON), `valor_aceito_auto`, `valor_revisor_cego`, `status_auditoria`, `erro_detectado`, `calibracao_id`, `reviewer_user_id`, `completed_at` |
| `alert_events` | `CentralAlertEvent` | `id`, `alert_id`, `alert_type` (`LEGISLACAO`/`EXCECAO`/`OUTROS`), `playbook_id`, `action` (`resolvido`/`nao_se_aplica`/`adiado`), `user_id`, `role`, `created_at` |
| `deadlines` | `ContractDeadline` | `id`, `contract_id`, `type`, `due_date`, `target_clause_key`, `linked_exception_id`, `linked_playbook_id` (urgência e dias restantes são calculados) |
| `audit_log` | `AuditLogEntry` | `id`, `created_at`, `actor_user_id`, `actor_role`, `event_type`, `summary`, `rule_reference`, `severity`, `payload` (JSON) |
| `settings` | `GovernanceState.modo_operacao` | `modo_operacao` (`simulacao`/`piloto_sombra`/`producao`) por escritório |

Observações:
- Valores derivados no seed (`formattedReviewDate`, `daysUntilExpiration`, `daysRemaining`, `urgency`) devem ser **calculados** a partir das datas, não armazenados.
- `ClauseKey` hoje é um enum fixo (`JUROS_MORA`, `INCIDENTE_LGPD`, `MULTA_RESCISORIA`, `LIMITE_RESP`) e `CLAUSE_COLUMNS` define as colunas da Matriz. No banco, trate como tabela de referência para permitir novas cláusulas.
- `audit_log` é **append-only** (sem UPDATE/DELETE).

---

## 4. Motor de regras (`evaluateCell`)

O status de cada célula (contrato × cláusula) é calculado nesta ordem; a primeira regra que casar define o resultado:

| Ordem | Regra | Condição | Status |
| :-: | --- | --- | --- |
| 1 | **R04** Isolamento de carteira | `isCellRestrictedForProfile` | `RESTRITO` |
| 2 | **G01** Portão estatístico | `getEffectiveReadingStatus() == 'revisar'` | `AGUARDANDO_CONFIRMACAO_LEITURA` |
| 3 | **R01** Vigência normativa | `norma.effective_date > playbook.last_review_date` | `QUEBRADO` |
| 4 | **R02** Exceção | cláusula tem exceção; se `valid_until < hoje` ou `client_id` diferente do contrato → `QUEBRADO`; senão → `EXCECAO` | `QUEBRADO` / `EXCECAO` |
| 5 | **R05** Integridade documental | cláusula tem `other_alert_trigger` e a leitura confirmada não removeu o conflito | `QUEBRADO` |
| 6 | **R03** Conformidade | nenhuma das anteriores | `VIGENTE` |

Requisitos:
- Executar no servidor e devolver o `EvaluatedCell` (ou um DTO equivalente) para a UI. A regra G01 é **pré-condição**: nenhuma regra jurídica roda sobre leitura não confirmada.
- **Generalizar os pontos fixos do protótipo:** R01 hoje só considera `JUROS_MORA` e os contratos `CTR_ALPHA`/`CTR_BETA` e depende do flag `lei14905Active`. No backend, R01 vale para qualquer cláusula cuja norma vinculada ao playbook tenha vigência posterior à última revisão do playbook.
- Reavaliar células afetadas quando mudar: norma, playbook, exceção, leitura ou calibração. Pode ser síncrono (volume pequeno) ou materializado em uma tabela `cell_status` atualizada por eventos.
- Textos de análise (`aiAnalysis`, `ruleExpression`, `ruleResultText`) hoje são montados no código; o servidor pode retornar só os campos estruturados e deixar a redação para a UI.

---

## 5. Pipeline de leitura e portão estatístico

### 5.1 Extração
1. Ao receber um contrato (upload de PDF), extrair o texto por página e segmentar as cláusulas.
2. Para cada cláusula relevante, rodar **5 leituras independentes** do LLM com o mesmo `prompt_versao` (`RawLLMReadingRun`).
3. `concordancia` = fração das 5 leituras que concordam com a maioria (`extracted_normalized_key`). Ex.: 4/5 = 0,80.
4. Gravar `clause_readings` com `modelo_id`, `prompt_versao` e o `calibracao_id` ativo.

Rodar em fila assíncrona (worker), com status de processamento por contrato. A chave do LLM fica **só no servidor** (`GEMINI_API_KEY` no `.env.example` hoje não é usada pelo frontend).

### 5.2 Status efetivo (`getEffectiveReadingStatus`)
- `confirmado_humano` permanece.
- `modo_operacao == 'piloto_sombra'` → toda leitura não confirmada fica `revisar`.
- Senão: `auto` se `concordancia >= max(limite_concordancia, limites_por_posicao[playbook])`, senão `revisar`.

### 5.3 Confirmação humana (`handleConfirmReading`)
- Grava `valor_final`, `revisado_por`, `timestamp_confirmacao`, `status_leitura = 'confirmado_humano'`.
- Incrementa `rotulos_desde_calibracao` da calibração ativa; ao chegar em 200, ativa o gatilho `limite_200_rotulos`.
- Log `PORTAO_ESTATISTICO`.

### 5.4 Calibração e Clopper-Pearson
- `calculateClopperPearsonUpper95(k, n)`: limite superior unilateral de 95% da taxa de erro (equivale a `scipy.stats.beta.ppf(0.95, k+1, n-k)`). Os testes em `governanceEngine.test.ts` têm valores de referência; reaproveite-os nos testes do backend.
- Gatilhos de recalibração (`triggers_ativos`): troca de modelo ou prompt, novo tipo de contrato, 200 rótulos desde a calibração, erro amostral acima da meta.
- Recalibrar (`handleRunRecalibration`, só sócio): arquiva a calibração ativa, cria uma nova com contadores zerados e gatilhos desligados. Log `RECALIBRACAO`.

### 5.5 Auditoria amostral cega (`handleSubmitBlindAudit`)
- Semanalmente, sortear ~5% das leituras aceitas como `auto` e criar `blind_audits` com `status = PENDENTE_CEGO`.
- **O servidor não pode enviar `valor_aceito_auto` ao cliente enquanto a auditoria estiver pendente.**
- Ao submeter: `erro_detectado` = valor do revisor diferente do aceito (comparação normalizada); `n += 1`, `k += erro`; recalcular o limite superior.
- **Proteção automática:** se houve erro ou o limite superior passou de `meta_erro_maximo`, elevar `limite_concordancia` para 1,00 e ligar `protecao_automatica_ativa`. Log `AUDITORIA_AMOSTRAL`.

---

## 6. API

Todas as rotas exigem autenticação, aplicam o escopo do perfil (seção 2) e gravam `audit_log` quando mudam estado. Prefixo sugerido: `/api/v1`.

### 6.1 Consultas

| Método e rota | Substitui no frontend | Observação |
| --- | --- | --- |
| `GET /auth/me` | `PERSONA_PROFILES[activeRole]` | Perfil, permissões e escopo |
| `GET /dashboard/metrics?client=` | `computeRadarMetrics` | Contadores da sidebar e do Radar |
| `GET /clients` | `SPINAL_DATA.clientes` | |
| `GET /contracts?client=&status=` | `state.contracts`, `SPINAL_DATA.contratos` | Lista filtrada pelo escopo |
| `GET /contracts/:id` | — | Inclui cláusulas, páginas e itens de pendência |
| `GET /contracts/:id/document` | `SpinalPdfDocumentView` | Páginas/cláusulas ou URL assinada do PDF |
| `GET /contracts/:id/clauses/:clauseKey/excerpt` | `ContractExcerptModal` | Texto antes/depois e destaque; log `DEEP_LINK_INSPECAO` |
| `GET /matrix?client=` | `MatrixScreen` + `evaluateCell` | Uma célula avaliada por contrato × cláusula |
| `GET /matrix/cells/:cellId` | `InspectorDrawer` | `EvaluatedCell` completo |
| `GET /alerts?client=` | `getCategorizedAlertsForScope` | Ordenados por `priorityScore` (seção 7) |
| `GET /deadlines?client=` | `getDeadlinesForScope` | Urgência calculada |
| `GET /reading-queue?client=` | `getPendingReadingReviewsForScope` | Inclui as 5 leituras brutas |
| `GET /playbook` · `GET /norms` | `PlaybookScreen` | |
| `GET /exceptions` | `ExceptionsScreen` | Só as visíveis ao perfil |
| `GET /exception-drafts` | `GovernanceScreen` | Inclui `calculateExceptionApprovalChance` |
| `GET /governance/calibration` | `getActiveCalibration` | Ativa + histórico |
| `GET /governance/blind-audits` | `GovernanceScreen` | Sem `valor_aceito_auto` se pendente |
| `GET /governance/decisions` | `state.decisoes_socio` | |
| `GET /audit-log?type=&page=` | `state.auditLogs` | Paginado |
| `GET /search?q=` | `buscar`, `resumoLocal`, `gerarRespostaSintese` | Busca determinística (seção 8) |

### 6.2 Ações

| Método e rota | Handler atual | Permissão | Efeitos |
| --- | --- | --- | --- |
| `POST /contracts` (multipart) | — (novo) | sócio/sênior | Cria contrato e enfileira extração (seção 5.1) |
| `POST /reading-queue/:cellId/confirm` `{valor, runIndex \| "MANUAL", hasRuleConflict}` | `handleConfirmReading` | `canReviewReadings` | Seção 5.3 |
| `PUT /settings/operation-mode` `{mode}` | `handleChangeOperationMode` | `canManageCalibrationAndBlindAudit` (sugerido; hoje sem trava na UI) | Atualiza modo e `origem` da calibração ativa; log `PORTAO_ESTATISTICO` |
| `POST /alerts/:alertId/events` `{action}` | `handleRegisterCentralEvent` | `canRegisterCentralEvents` | Grava `alert_events`; log `EVENTO_CENTRAL` |
| `POST /playbook/:id/approve` | `handleApprovePlaybook` | `canApprovePlaybook` | `standard_text = updated_proposed_text`, `last_review_date = hoje`; reavalia células; log `APROVACAO_PLAYBOOK` |
| `POST /playbook/:id/escalate` | `handleEscalateToPartner` | quem não tem alçada | Notifica sócio; log `ACAO_BLOQUEADA` |
| `POST /exception-drafts` | `handleRequestCommercialException` | `canCreateException` | **Hoje só grava log.** Deve criar `exception_drafts` com status `PENDENTE_SOCIO`; log `NOVA_EXCECAO` |
| `POST /exception-drafts/:id/decision` `{decision, validUntil?}` | `handleDecideExceptionDraft` | `canDecideExceptionDrafts` | **Transação única:** atualiza rascunho, grava `partner_decisions` com a chance prevista e, se aprovado, cria `legal_exceptions`, vincula à cláusula e limpa `other_alert_trigger`. Log `DECISAO_SOCIO` |
| `POST /exceptions` | — (novo) | `canCreateException` | Registro manual de exceção capturada (WhatsApp/e-mail) |
| `POST /governance/blind-audits/:id/submit` `{valor}` | `handleSubmitBlindAudit` | `canManageCalibrationAndBlindAudit` | Seção 5.5 |
| `POST /governance/recalibrate` | `handleRunRecalibration` | `canManageCalibrationAndBlindAudit` | Seção 5.4 |
| `POST /agent/query` `{contractId, question}` | `runInvestigativeAgentQuery` | `canInvokeAI` | Seção 8; log `CONSULTA_AGENTE` |

Erros: `401` sem sessão, `403` sem permissão (com log `ACAO_BLOQUEADA`), `404` fora do escopo (não revelar a existência), `409` conflito de estado (ex.: decidir rascunho já decidido), `422` validação.

---

## 7. Priorização de alertas (`calculateAlertPriorityScore`)

- Base: `LEGISLACAO` 100, `EXCECAO` 80, `OUTROS` 75.
- Evento no próprio alerta: `resolvido` −120, `nao_se_aplica` −90, `adiado` −45.
- Eventos na mesma categoria ou posição do playbook: cada `resolvido` +12, cada `nao_se_aplica` −18.
- Alertas só são gerados para células que passaram pelo portão (nunca para `RESTRITO` ou `AGUARDANDO_CONFIRMACAO_LEITURA`).

(O comentário acima da função no código cita pesos antigos; os valores corretos são os do corpo da função, listados aqui.)

## 8. Busca e agente investigativo

- **Busca (`buscar`)** é determinística: detecta contrato (id `^[A-Z]\d+$`, apelido ou fornecedor), cliente (primeiro nome ou id), temas por palavras-chave (`TEMAS_KEYWORDS`) e tipo de pendência. Pode ser portada como está para o servidor; depois evoluir para busca full-text (ex.: `tsvector` no Postgres).
- **Agente (`runInvestigativeAgentQuery`)** monta uma timeline do contrato respeitando o portão estatístico: se houver leitura pendente, responde `AGUARDANDO_LEITURA` e aponta para a fila. Para usar um LLM de verdade:
  - montar o contexto com `buildAIContextPayload` (só dados do escopo do perfil);
  - exigir citações das fontes (playbook, norma, exceção) na resposta;
  - registrar pergunta, contexto enviado e resposta no `audit_log`.

## 9. Trilha de auditoria

`AuditLogEntry.eventType`: `ALERTA_CASCATA`, `ACAO_BLOQUEADA`, `APROVACAO_PLAYBOOK`, `SIMULACAO_EXCECAO`, `TROCA_PERFIL`, `NOVA_EXCECAO`, `DEEP_LINK_INSPECAO`, `CONSULTA_AGENTE`, `PORTAO_ESTATISTICO`, `EVENTO_CENTRAL`, `DECISAO_SOCIO`, `AUDITORIA_AMOSTRAL`, `RECALIBRACAO`. Severidades: `INFO`, `WARNING`, `CRITICAL`, `SUCCESS`.

Gravar na **mesma transação** da ação, com o usuário real, data/hora do servidor e um `payload` JSON com os dados antes e depois.

## 10. Recursos de demonstração que não vão para produção

| No protótipo | Tratamento no backend |
| --- | --- |
| Seletor de perfil na sidebar (`handleSelectRole`, log `TROCA_PERFIL`) | Remover; o perfil vem do usuário. Opcional: "ver como" só para admin |
| Toggle "Lei 14.905" (`handleToggleLei14905`) e `lei14905Active` | Substituir pelo cadastro real de normas com data de vigência (R01 genérica) |
| `handleResetPlaybookDate` | Remover |
| `simulatedExpired` / `simulatedWrongClient` (`handleToggleSimulate*`) | Remover; expiração e escopo vêm das datas e do cliente reais. Se quiserem simulação, isolar em `modo_operacao = 'simulacao'` sem gravar dados reais |
| `handleTriggerCalibrationEvent` | Gatilhos devem ser detectados pelo sistema (troca de modelo/prompt, novo tipo de contrato) |
| Datas fixas (`referenceToday = '2026-05-15'`, `'15/05/2026'`, `daysUntilExpiration: 230`, validade padrão `2026-12-31`) | Usar a data do servidor e calcular prazos |
| IDs com `Date.now()` | UUID/sequência no banco |
| Nomes de escritório diferentes nos dois datasets | Configuração por escritório (tenant) |

## 11. Integração com o frontend

1. Extrair os tipos de `src/engine/governanceEngine.ts` e `spinalSearchEngine.ts` para um contrato de API (OpenAPI ou pacote de tipos compartilhado) e manter os nomes de campos.
2. Criar uma camada `src/api/` no frontend e trocar, tela a tela, as chamadas às funções do engine pelas rotas da seção 6. Os handlers de `App.tsx` passam a chamar a API e recarregar os dados.
3. Trocar `src/auth/session.ts` pelas rotas de autenticação.
4. Variáveis de ambiente: `VITE_API_URL` no frontend; `DATABASE_URL`, `GEMINI_API_KEY`, segredo de sessão e storage de arquivos no backend.

## 12. Ordem sugerida de entrega

| Fase | Entrega | Destrava |
| :-: | --- | --- |
| 1 | Auth, usuários, perfis e escopo; CRUD de clientes, contratos e cláusulas; `audit_log` | Login real e filtros por perfil |
| 2 | Playbook, normas, exceções, prazos; motor de regras no servidor; `GET /matrix`, `/alerts`, `/deadlines`, `/dashboard/metrics` | Matriz, Radar e Cofre com dados reais |
| 3 | Rascunhos de exceção, decisão de sócio (transacional), eventos da central | Fluxos de aprovação |
| 4 | Upload de PDF, pipeline 5x LLM, fila de conferência, calibração, auditoria cega | Portão estatístico real |
| 5 | Busca no servidor e agente com LLM | Assistente & Timeline |

## 13. Testes

- Portar os casos de `src/engine/governanceEngine.test.ts` (Clopper-Pearson, portão estatístico, regras) e `spinalSearchEngine.test.ts` (busca) para a suíte do backend.
- Testar cada regra da seção 4 isoladamente e a ordem de precedência.
- Testar escopo: cada perfil só recebe contratos, células e exceções permitidos, inclusive no contexto enviado à IA.
- Testar a atomicidade de `POST /exception-drafts/:id/decision` (falha no meio não deixa exceção órfã).

## Decisões sobre sugestões de redação

Na visualização do contrato (`#c-<ID>`, `SpinalPdfDocumentView`), cada ponto do contrato tem um fluxo de decisão. Hoje o estado fica no `localStorage` (`spinal.decisions.<contractId>`) e cada ação gera um evento `DECISAO_SUGESTAO` na trilha de auditoria. O backend deve persistir isso.

| Status | Significado | Quem pode chegar nele |
|---|---|---|
| `pendente` | Sugestão ainda não decidida | estado inicial, "Desfazer", "Reabrir", "Devolver" |
| `aceita` | Sugestão aceita sem alteração | Associado, Sênior, Sócio |
| `ajustada` | Redação editada pelo advogado | Associado, Sênior, Sócio |
| `enviada` | Associado enviou para aplicação | Associado |
| `aplicada` | Redação aplicada ao contrato | Sênior, Sócio |
| `recusada` | Recusada com motivo obrigatório | Associado, Sênior, Sócio |

O Comercial só visualiza.

**Tabela sugerida:** `suggestion_decisions` (`id`, `contract_id`, `clause_number`, `item_index`, `status`, `text`, `refusal_reason`, `updated_by`, `updated_at`) e `suggestion_decision_events` (`decision_id`, `actor_id`, `action`, `created_at`).

**Rotas sugeridas:**
- `GET /api/contracts/:id/suggestions`: lista as sugestões com o status atual e o histórico.
- `POST /api/contracts/:id/suggestions/:itemId/decision` com `{ action: 'accept' | 'adjust' | 'send' | 'apply' | 'refuse' | 'reopen' | 'undo', text?, reason? }`.
- `POST /api/contracts/:id/suggestions/bulk` com `{ action: 'accept' | 'send' | 'apply' }`.

O backend deve validar a alçada pelo perfil (403 + evento `ACAO_BLOQUEADA` quando faltar permissão). `apply` deve gerar uma nova versão do documento.
